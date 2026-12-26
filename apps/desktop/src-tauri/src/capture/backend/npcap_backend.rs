// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! Capture through Npcap, which the player installs on their own: Npcap's
//! license lets nobody else ship it. Not upstream: upstream's Npcap build
//! links wpcap.lib and needs wpcap.dll to start at all; this loads the DLL at
//! run time from Npcap's own folder in System32 (admin-only), so the app
//! starts and the other ways work on a PC without Npcap.
//!
//! One capture per adapter that is up and has an address, each read on its
//! own thread; the adapters are listed again every few seconds, so one that
//! comes up later (a VPN, Wi-Fi joining) is read too.

use std::collections::HashSet;
use std::ffi::{CStr, CString, c_char, c_int, c_void};
use std::os::windows::ffi::OsStrExt;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock, mpsc};
use std::time::{Duration, Instant};

use windows_sys::Win32::System::LibraryLoader::{
    GetProcAddress, LOAD_LIBRARY_SEARCH_DLL_LOAD_DIR, LOAD_LIBRARY_SEARCH_SYSTEM32, LoadLibraryExW,
};

use super::dedupe::{DEDUPE_CAPACITY, DEDUPE_WINDOW, Deduper};
use super::pktmon_backend::wrap_ip_in_ethernet;
use super::{CaptureBackend, CaptureError, CapturedFrame, DUPLICATES_DROPPED, PORT_RANGE, Result};

/// How often a blocked read returns to see whether the backend is gone.
const READ_TIMEOUT_MS: c_int = 250;
/// Per adapter, as the raw sockets: a login's burst is ~4 MB in a second.
const KERNEL_BUFFER: c_int = 64 * 1024 * 1024;
const SNAPLEN: c_int = 65_535;
const RESCAN_INTERVAL: Duration = Duration::from_secs(5);
const ERRBUF_SIZE: usize = 256;

const PCAP_IF_LOOPBACK: u32 = 0x1;
const PCAP_IF_UP: u32 = 0x2;
const PCAP_IF_RUNNING: u32 = 0x4;
const PCAP_IF_CONNECTION_STATUS: u32 = 0x30;
const PCAP_IF_CONNECTION_STATUS_DISCONNECTED: u32 = 0x20;

const DLT_EN10MB: c_int = 1;
/// Raw IP, which VPN and accelerator adapters (TUN) deliver.
const DLT_RAW: c_int = 12;
const LINKTYPE_RAW: c_int = 101;

const ETHERNET_HEADER_LEN: usize = 14;
const ETHERTYPE_PPPOE_SESSION: [u8; 2] = [0x88, 0x64];
/// PPPoE's own header (6) and the PPP protocol number (2).
const PPPOE_HEADER_LEN: usize = 8;

#[repr(C)]
struct PcapIf {
    next: *mut PcapIf,
    name: *mut c_char,
    description: *mut c_char,
    addresses: *mut c_void,
    flags: u32,
}

#[repr(C)]
struct PcapPkthdr {
    /// A `struct timeval`, whose fields are 32-bit `long`s on Windows.
    ts: [i32; 2],
    caplen: u32,
    len: u32,
}

#[repr(C)]
struct BpfProgram {
    bf_len: u32,
    bf_insns: *mut c_void,
}

type Pcap = c_void;

/// The functions of wpcap.dll this uses, as libpcap's pcap.h declares them.
type FindAllDevs = unsafe extern "C" fn(*mut *mut PcapIf, *mut c_char) -> c_int;
type FreeAllDevs = unsafe extern "C" fn(*mut PcapIf);
type Create = unsafe extern "C" fn(*const c_char, *mut c_char) -> *mut Pcap;
type SetInt = unsafe extern "C" fn(*mut Pcap, c_int) -> c_int;
type OfHandle = unsafe extern "C" fn(*mut Pcap) -> c_int;
type Compile = unsafe extern "C" fn(*mut Pcap, *mut BpfProgram, *const c_char, c_int, u32) -> c_int;
type SetFilter = unsafe extern "C" fn(*mut Pcap, *mut BpfProgram) -> c_int;
type FreeCode = unsafe extern "C" fn(*mut BpfProgram);
type NextEx = unsafe extern "C" fn(*mut Pcap, *mut *mut PcapPkthdr, *mut *const u8) -> c_int;
type GetErr = unsafe extern "C" fn(*mut Pcap) -> *mut c_char;
type Close = unsafe extern "C" fn(*mut Pcap);

struct Wpcap {
    findalldevs: FindAllDevs,
    freealldevs: FreeAllDevs,
    create: Create,
    set_snaplen: SetInt,
    set_timeout: SetInt,
    set_immediate_mode: SetInt,
    set_buffer_size: SetInt,
    activate: OfHandle,
    datalink: OfHandle,
    compile: Compile,
    setfilter: SetFilter,
    freecode: FreeCode,
    next_ex: NextEx,
    geterr: GetErr,
    close: Close,
}

/// wpcap.dll in Npcap's folder in System32, where only an administrator can
/// write; `None` when the system folder can't be read.
pub fn wpcap_path() -> Option<PathBuf> {
    crate::win::capture::system_dir().map(|dir| dir.join("Npcap").join("wpcap.dll"))
}

/// Whether Npcap is installed, by its DLL being there.
pub fn installed() -> bool {
    wpcap_path().is_some_and(|path| path.is_file())
}

/// Whether Npcap was installed for administrators only. Read from where its
/// installer writes it, not tried: opening an adapter without administrator
/// rights then has Npcap's own helper ask for them, at every try.
pub fn admin_only() -> bool {
    winreg::HKLM
        .open_subkey(r"SYSTEM\CurrentControlSet\Services\npcap\Parameters")
        .and_then(|key| key.get_value::<u32, _>("AdminOnly"))
        .is_ok_and(|value| value != 0)
}

/// Kept once loaded; a failure is not, so a retry after Npcap is installed
/// loads it.
fn wpcap() -> std::result::Result<&'static Wpcap, String> {
    static WPCAP: OnceLock<Wpcap> = OnceLock::new();
    if let Some(wpcap) = WPCAP.get() {
        return Ok(wpcap);
    }
    let loaded = load()?;
    Ok(WPCAP.get_or_init(|| loaded))
}

fn load() -> std::result::Result<Wpcap, String> {
    let path = wpcap_path().ok_or("the system folder could not be read")?;
    let wide: Vec<u16> = path.as_os_str().encode_wide().chain(Some(0)).collect();
    // SAFETY: `wide` is a NUL-terminated UTF-16 path that outlives the call.
    // Packet.dll, which wpcap.dll imports, is looked for next to it.
    let module = unsafe {
        LoadLibraryExW(
            wide.as_ptr(),
            std::ptr::null_mut(),
            LOAD_LIBRARY_SEARCH_DLL_LOAD_DIR | LOAD_LIBRARY_SEARCH_SYSTEM32,
        )
    };
    if module.is_null() {
        return Err(format!(
            "Npcap is not installed ({})",
            std::io::Error::last_os_error()
        ));
    }
    // Never freed: the functions are used until the process ends.
    macro_rules! function {
        ($name:literal, $type:ty) => {{
            // SAFETY: `module` is a loaded module and the name is NUL-terminated.
            let address = unsafe { GetProcAddress(module, concat!($name, "\0").as_ptr()) }
                .ok_or(concat!("wpcap.dll has no ", $name))?;
            // SAFETY: the function has the signature of the field it goes into,
            // as libpcap's pcap.h declares it.
            unsafe { std::mem::transmute::<unsafe extern "system" fn() -> isize, $type>(address) }
        }};
    }
    Ok(Wpcap {
        findalldevs: function!("pcap_findalldevs", FindAllDevs),
        freealldevs: function!("pcap_freealldevs", FreeAllDevs),
        create: function!("pcap_create", Create),
        set_snaplen: function!("pcap_set_snaplen", SetInt),
        set_timeout: function!("pcap_set_timeout", SetInt),
        set_immediate_mode: function!("pcap_set_immediate_mode", SetInt),
        set_buffer_size: function!("pcap_set_buffer_size", SetInt),
        activate: function!("pcap_activate", OfHandle),
        datalink: function!("pcap_datalink", OfHandle),
        compile: function!("pcap_compile", Compile),
        setfilter: function!("pcap_setfilter", SetFilter),
        freecode: function!("pcap_freecode", FreeCode),
        next_ex: function!("pcap_next_ex", NextEx),
        geterr: function!("pcap_geterr", GetErr),
        close: function!("pcap_close", Close),
    })
}

fn failed(error: impl Into<anyhow::Error>) -> CaptureError {
    CaptureError::Capture {
        has_captured: false,
        error: error.into(),
    }
}

/// The adapters to read: up, running, connected, with an address, and not
/// loopback (nothing from the game there).
fn adapters(wpcap: &Wpcap) -> std::result::Result<Vec<String>, String> {
    let mut list: *mut PcapIf = std::ptr::null_mut();
    let mut errbuf = [0 as c_char; ERRBUF_SIZE];
    // SAFETY: both pointers are valid for the call; the list is freed below.
    if unsafe { (wpcap.findalldevs)(&raw mut list, errbuf.as_mut_ptr()) } != 0 {
        // SAFETY: libpcap wrote a NUL-terminated message into `errbuf`.
        return Err(unsafe { CStr::from_ptr(errbuf.as_ptr()) }
            .to_string_lossy()
            .into_owned());
    }
    let mut names = Vec::new();
    let mut entry = list;
    while !entry.is_null() {
        // SAFETY: `entry` is a node of the list libpcap returned, alive until freed.
        let device = unsafe { &*entry };
        let flags = device.flags;
        let wanted = flags & PCAP_IF_LOOPBACK == 0
            && flags & PCAP_IF_UP != 0
            && flags & PCAP_IF_RUNNING != 0
            && flags & PCAP_IF_CONNECTION_STATUS != PCAP_IF_CONNECTION_STATUS_DISCONNECTED
            && !device.addresses.is_null();
        if wanted && !device.name.is_null() {
            // SAFETY: a device's name is a NUL-terminated string in the list.
            let name = unsafe { CStr::from_ptr(device.name) };
            names.push(name.to_string_lossy().into_owned());
        }
        entry = device.next;
    }
    // SAFETY: the list came from pcap_findalldevs and is not used after this.
    unsafe { (wpcap.freealldevs)(list) };
    Ok(names)
}

/// The game's packets, and on Ethernet also those inside PPPoE: a PC that
/// dials the broadband connection itself has them only in that form on its
/// adapter. `pppoes` moves the offsets of all that follows it, so it is last.
fn filter(raw_ip: bool) -> String {
    let game = format!("udp and portrange {}-{}", PORT_RANGE.0, PORT_RANGE.1);
    if raw_ip {
        return game;
    }
    format!("({game}) or (pppoes and {game})")
}

/// The IP packet a PPPoE session frame carries, `None` for any other frame.
fn ip_in_pppoe(frame: &[u8]) -> Option<&[u8]> {
    if frame.get(12..ETHERNET_HEADER_LEN)? != ETHERTYPE_PPPOE_SESSION {
        return None;
    }
    frame.get(ETHERNET_HEADER_LEN + PPPOE_HEADER_LEN..)
}

/// An activated capture on one adapter, closed on drop.
struct Handle {
    wpcap: &'static Wpcap,
    pcap: *mut Pcap,
    /// The adapter delivers raw IP, which is wrapped in Ethernet here.
    raw_ip: bool,
}

// SAFETY: a pcap_t is used by one thread at a time: the one this moves to.
unsafe impl Send for Handle {}

impl Drop for Handle {
    fn drop(&mut self) {
        // SAFETY: `pcap` came from pcap_create and is closed only here.
        unsafe { (self.wpcap.close)(self.pcap) };
    }
}

impl Handle {
    fn error(&self) -> String {
        // SAFETY: pcap_geterr returns a NUL-terminated buffer owned by `pcap`.
        unsafe { CStr::from_ptr((self.wpcap.geterr)(self.pcap)) }
            .to_string_lossy()
            .into_owned()
    }

    fn open(wpcap: &'static Wpcap, name: &str) -> std::result::Result<Self, String> {
        let source = CString::new(name).map_err(|e| e.to_string())?;
        let mut errbuf = [0 as c_char; ERRBUF_SIZE];
        // SAFETY: both strings outlive the call.
        let pcap = unsafe { (wpcap.create)(source.as_ptr(), errbuf.as_mut_ptr()) };
        if pcap.is_null() {
            // SAFETY: libpcap wrote a NUL-terminated message into `errbuf`.
            return Err(unsafe { CStr::from_ptr(errbuf.as_ptr()) }
                .to_string_lossy()
                .into_owned());
        }
        let mut handle = Self {
            wpcap,
            pcap,
            raw_ip: false,
        };
        // SAFETY: `pcap` is a created, not yet activated handle; these only
        // set options and fail on an activated one.
        unsafe {
            (wpcap.set_snaplen)(pcap, SNAPLEN);
            (wpcap.set_timeout)(pcap, READ_TIMEOUT_MS);
            (wpcap.set_immediate_mode)(pcap, 1);
            (wpcap.set_buffer_size)(pcap, KERNEL_BUFFER);
        }
        // SAFETY: as above. A positive result is a warning, still activated.
        if unsafe { (wpcap.activate)(pcap) } < 0 {
            return Err(handle.error());
        }
        // SAFETY: an activated handle.
        handle.raw_ip = match unsafe { (wpcap.datalink)(pcap) } {
            DLT_EN10MB => false,
            DLT_RAW | LINKTYPE_RAW => true,
            other => return Err(format!("link type {other} is not read")),
        };
        let filter = CString::new(filter(handle.raw_ip)).map_err(|e| e.to_string())?;
        let mut program = BpfProgram {
            bf_len: 0,
            bf_insns: std::ptr::null_mut(),
        };
        // SAFETY: an activated handle, a NUL-terminated filter, and a program
        // freed below. 0xFFFFFFFF is PCAP_NETMASK_UNKNOWN.
        if unsafe { (wpcap.compile)(pcap, &raw mut program, filter.as_ptr(), 1, u32::MAX) } != 0 {
            return Err(handle.error());
        }
        // SAFETY: a compiled program, freed right after: setfilter copies it.
        let set = unsafe { (wpcap.setfilter)(pcap, &raw mut program) };
        // SAFETY: as above.
        unsafe { (wpcap.freecode)(&raw mut program) };
        if set != 0 {
            return Err(handle.error());
        }
        Ok(handle)
    }

    /// The next frame as Ethernet, `Ok(None)` when the read timed out.
    fn next(&mut self) -> std::result::Result<Option<Vec<u8>>, String> {
        let mut header: *mut PcapPkthdr = std::ptr::null_mut();
        let mut data: *const u8 = std::ptr::null();
        // SAFETY: an activated handle; both out pointers are valid.
        match unsafe { (self.wpcap.next_ex)(self.pcap, &raw mut header, &raw mut data) } {
            1 => {}
            0 => return Ok(None),
            _ => return Err(self.error()),
        }
        // SAFETY: on 1 libpcap points both at a packet valid until the next
        // call on this handle; `caplen` bytes of it are there.
        let packet = unsafe {
            let length = usize::try_from((*header).caplen).unwrap_or(0);
            std::slice::from_raw_parts(data, length)
        };
        if self.raw_ip {
            return Ok(wrap_ip_in_ethernet(packet));
        }
        if let Some(ip) = ip_in_pppoe(packet) {
            return Ok(wrap_ip_in_ethernet(ip));
        }
        Ok(Some(packet.to_vec()))
    }
}

pub struct NpcapBackend {
    rx: mpsc::Receiver<Vec<u8>>,
    /// Set on drop; the readers and the rescan end at their next wake.
    stop: Arc<AtomicBool>,
    dedupe: Deduper,
}

impl NpcapBackend {
    pub fn new() -> Result<Self> {
        let wpcap = wpcap().map_err(|e| failed(anyhow::anyhow!(e)))?;
        let (tx, rx) = mpsc::channel();
        let stop = Arc::new(AtomicBool::new(false));
        let live = Arc::new(Mutex::new(HashSet::new()));
        let opened = open_new(wpcap, &live, &tx, &stop)
            .map_err(|e| failed(anyhow::anyhow!("can't list the adapters: {e}")))?;
        if opened == 0 {
            return Err(failed(anyhow::anyhow!(
                "no adapter could be read through Npcap"
            )));
        }
        let rescan_stop = stop.clone();
        std::thread::Builder::new()
            .name("moongazer-npcap-rescan".to_string())
            .spawn(move || {
                while !rescan_stop.load(Ordering::Relaxed) {
                    std::thread::sleep(RESCAN_INTERVAL);
                    if rescan_stop.load(Ordering::Relaxed) {
                        break;
                    }
                    if let Err(e) = open_new(wpcap, &live, &tx, &rescan_stop) {
                        tracing::warn!("npcap could not list the adapters again: {e}");
                    }
                }
            })
            .map_err(|e| {
                stop.store(true, Ordering::Relaxed);
                failed(anyhow::anyhow!(
                    "can't start the adapter rescan thread: {e}"
                ))
            })?;
        Ok(Self {
            rx,
            stop,
            dedupe: Deduper::new(DEDUPE_CAPACITY, DEDUPE_WINDOW),
        })
    }
}

impl Drop for NpcapBackend {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::Relaxed);
    }
}

/// Opens and starts a reader for each adapter that has none; returns how
/// many were opened. An adapter that refuses is tried again next time.
fn open_new(
    wpcap: &'static Wpcap,
    live: &Arc<Mutex<HashSet<String>>>,
    tx: &mpsc::Sender<Vec<u8>>,
    stop: &Arc<AtomicBool>,
) -> std::result::Result<usize, String> {
    let mut opened = 0;
    for name in adapters(wpcap)? {
        if live
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .contains(&name)
        {
            continue;
        }
        let handle = match Handle::open(wpcap, &name) {
            Ok(handle) => handle,
            Err(e) => {
                tracing::debug!("npcap could not open an adapter: {e}");
                continue;
            }
        };
        live.lock()
            .unwrap_or_else(|e| e.into_inner())
            .insert(name.clone());
        let (tx, stop, shared) = (tx.clone(), stop.clone(), live.clone());
        let spawned = std::thread::Builder::new()
            .name("moongazer-npcap".to_string())
            .spawn(move || {
                read_loop(handle, &tx, &stop);
                shared
                    .lock()
                    .unwrap_or_else(|e| e.into_inner())
                    .remove(&name);
            });
        if let Err(e) = spawned {
            return Err(format!("can't start a capture thread: {e}"));
        }
        opened += 1;
    }
    if opened > 0 {
        tracing::info!(adapters = opened, "npcap capture open");
    }
    Ok(opened)
}

fn read_loop(mut handle: Handle, tx: &mpsc::Sender<Vec<u8>>, stop: &AtomicBool) {
    while !stop.load(Ordering::Relaxed) {
        match handle.next() {
            Ok(Some(frame)) => {
                if tx.send(frame).is_err() {
                    break;
                }
            }
            Ok(None) => {}
            Err(e) => {
                tracing::warn!("npcap stopped reading an adapter: {e}");
                break;
            }
        }
    }
}

impl CaptureBackend for NpcapBackend {
    fn next_packet(&mut self, timeout: Duration) -> Result<Option<CapturedFrame>> {
        let deadline = Instant::now() + timeout;
        loop {
            let remaining = deadline.saturating_duration_since(Instant::now());
            let frame = match self.rx.recv_timeout(remaining) {
                Ok(frame) => frame,
                Err(mpsc::RecvTimeoutError::Timeout) => return Ok(None),
                Err(mpsc::RecvTimeoutError::Disconnected) => {
                    return Err(CaptureError::CaptureClosed);
                }
            };
            // Two adapters can carry the same packet (a bridge).
            if self.dedupe.is_duplicate(&frame, Instant::now()) {
                DUPLICATES_DROPPED.fetch_add(1, Ordering::Relaxed);
                continue;
            }
            return Ok(Some(CapturedFrame::plain(frame)));
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_pppoe_frame_gives_the_ip_packet_inside() {
        let ip = [0x45, 0, 0, 20];
        let mut frame = vec![0u8; 12];
        frame.extend_from_slice(&ETHERTYPE_PPPOE_SESSION);
        frame.extend_from_slice(&[0x11, 0x00, 0x00, 0x01, 0x00, 0x06, 0x00, 0x21]);
        frame.extend_from_slice(&ip);
        assert_eq!(ip_in_pppoe(&frame), Some(&ip[..]));
        assert_eq!(ip_in_pppoe(&frame[..18]), None);
    }

    #[test]
    fn a_plain_ethernet_frame_is_not_pppoe() {
        let mut frame = vec![0u8; 12];
        frame.extend_from_slice(&[0x08, 0x00, 0x45, 0, 0, 20]);
        assert_eq!(ip_in_pppoe(&frame), None);
    }
}
