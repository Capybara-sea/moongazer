// SPDX-License-Identifier: MIT
//! Local, per-user pipe. The same bounded framing is used by both binaries.
#![allow(unsafe_code)]

use std::fs::{File, OpenOptions};
use std::io::{self, Read, Write};
use std::os::windows::fs::OpenOptionsExt;
use std::os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle};
use std::ptr::{null, null_mut};
use std::thread;
use std::time::{Duration, Instant};

use serde::{Serialize, de::DeserializeOwned};
use windows_sys::Win32::Foundation::{
    ERROR_NO_DATA, ERROR_PIPE_CONNECTED, ERROR_PIPE_LISTENING, HANDLE_FLAG_INHERIT,
    INVALID_HANDLE_VALUE, LocalFree, SetHandleInformation,
};
use windows_sys::Win32::Security::Authorization::ConvertStringSecurityDescriptorToSecurityDescriptorW;
use windows_sys::Win32::Security::SECURITY_ATTRIBUTES;
use windows_sys::Win32::Storage::FileSystem::{
    FILE_FLAG_FIRST_PIPE_INSTANCE, PIPE_ACCESS_DUPLEX, SECURITY_IDENTIFICATION,
    SECURITY_SQOS_PRESENT,
};
use windows_sys::Win32::System::Console::{
    GetStdHandle, STD_ERROR_HANDLE, STD_INPUT_HANDLE, STD_OUTPUT_HANDLE,
};
use windows_sys::Win32::System::Pipes::{
    ConnectNamedPipe, CreateNamedPipeW, DisconnectNamedPipe, GetNamedPipeServerProcessId,
    PIPE_NOWAIT, PIPE_REJECT_REMOTE_CLIENTS, SetNamedPipeHandleState,
};
use windows_sys::Win32::System::Threading::{
    GetExitCodeProcess, OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION, WaitForSingleObject,
};

use crate::api::{Command, MAX_MESSAGE, Reply, Request, VERSION};

const POLL: Duration = Duration::from_millis(12);
const IO_TIMEOUT: Duration = Duration::from_secs(15);
// Keep each nonblocking I/O request below the pipe's 64 KiB buffer.
const IO_CHUNK: usize = 8 * 1024;

pub fn name() -> io::Result<String> {
    Ok(format!(
        r"\\.\pipe\moongazer-core-v1-{}",
        crate::identity::user_sid()?
    ))
}

/// A caller such as Python may make the CLI's stdout pipe inheritable.
/// A detached Core must not keep that pipe alive after the CLI exits.
pub fn keep_cli_stdio_local() -> io::Result<()> {
    for which in [STD_INPUT_HANDLE, STD_OUTPUT_HANDLE, STD_ERROR_HANDLE] {
        // SAFETY: the flags are cleared only on this process's standard handles.
        unsafe {
            let handle = GetStdHandle(which);
            if !handle.is_null()
                && handle != INVALID_HANDLE_VALUE
                && SetHandleInformation(handle, HANDLE_FLAG_INHERIT, 0) == 0
            {
                return Err(io::Error::last_os_error());
            }
        }
    }
    Ok(())
}

fn wide(text: &str) -> Vec<u16> {
    text.encode_utf16().chain(std::iter::once(0)).collect()
}

pub fn listen(name: &str) -> io::Result<File> {
    let sid = crate::identity::user_sid()?;
    // The client only needs read and write. No Everyone or remote access.
    let sddl = wide(&format!("D:P(A;;GRGW;;;{sid})"));
    let path = wide(name);
    let mut descriptor = null_mut();
    // SAFETY: the input strings are NUL terminated. LocalFree owns the descriptor
    // after conversion. CreateNamedPipe copies the security attributes.
    unsafe {
        if ConvertStringSecurityDescriptorToSecurityDescriptorW(
            sddl.as_ptr(),
            1,
            &mut descriptor,
            null_mut(),
        ) == 0
        {
            return Err(io::Error::last_os_error());
        }
        let attrs = SECURITY_ATTRIBUTES {
            nLength: std::mem::size_of::<SECURITY_ATTRIBUTES>() as u32,
            lpSecurityDescriptor: descriptor,
            bInheritHandle: 0,
        };
        let handle = CreateNamedPipeW(
            path.as_ptr(),
            PIPE_ACCESS_DUPLEX | FILE_FLAG_FIRST_PIPE_INSTANCE,
            PIPE_NOWAIT | PIPE_REJECT_REMOTE_CLIENTS,
            1,
            65536,
            65536,
            0,
            &attrs,
        );
        let error = io::Error::last_os_error();
        LocalFree(descriptor);
        if handle == INVALID_HANDLE_VALUE {
            return Err(error);
        }
        Ok(File::from_raw_handle(handle))
    }
}

pub fn accept(pipe: &File) -> io::Result<bool> {
    // SAFETY: this is the server's live, nonblocking pipe handle.
    if unsafe { ConnectNamedPipe(pipe.as_raw_handle(), null_mut()) } != 0 {
        return Ok(true);
    }
    let error = io::Error::last_os_error();
    match error.raw_os_error().map(|code| code as u32) {
        Some(ERROR_PIPE_CONNECTED) => Ok(true),
        Some(ERROR_PIPE_LISTENING) => Ok(false),
        Some(ERROR_NO_DATA) => {
            disconnect(pipe);
            Ok(false)
        }
        _ => Err(error),
    }
}

pub fn disconnect(pipe: &File) {
    // SAFETY: the handle remains owned by the listener for its next client.
    unsafe {
        DisconnectNamedPipe(pipe.as_raw_handle());
    }
}

pub fn connect(name: &str) -> io::Result<File> {
    let pipe = OpenOptions::new()
        .read(true)
        .write(true)
        .security_qos_flags(SECURITY_SQOS_PRESENT | SECURITY_IDENTIFICATION)
        .open(name)?;
    // SAFETY: the handle is valid, and mode points to an initialized DWORD.
    if unsafe { SetNamedPipeHandleState(pipe.as_raw_handle(), &PIPE_NOWAIT, null(), null()) } == 0 {
        return Err(io::Error::last_os_error());
    }
    Ok(pipe)
}

pub fn server_process(pipe: &File) -> io::Result<OwnedHandle> {
    let mut pid = 0;
    // SAFETY: pid is writable and the client handle remains live for both calls.
    unsafe {
        if GetNamedPipeServerProcessId(pipe.as_raw_handle(), &mut pid) == 0 {
            return Err(io::Error::last_os_error());
        }
        let handle = OpenProcess(0x0010_0000 | PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if handle.is_null() {
            return Err(io::Error::last_os_error());
        }
        Ok(OwnedHandle::from_raw_handle(handle))
    }
}

pub fn exit_code(process: &OwnedHandle, timeout_ms: u32) -> Option<u32> {
    let mut code = 0;
    // SAFETY: the handle owns the original server process with wait and query
    // access, and code is writable if the process actually exited.
    unsafe {
        (WaitForSingleObject(process.as_raw_handle(), timeout_ms) == 0
            && GetExitCodeProcess(process.as_raw_handle(), &mut code) != 0)
            .then_some(code)
    }
}

fn transfer(
    buf_len: usize,
    deadline: Instant,
    mut step: impl FnMut(usize) -> io::Result<usize>,
) -> io::Result<()> {
    let mut offset = 0;
    while offset < buf_len {
        if Instant::now() >= deadline {
            return Err(io::ErrorKind::TimedOut.into());
        }
        match step(offset) {
            Ok(0) => thread::sleep(POLL),
            Ok(n) => offset += n,
            Err(error) if error.raw_os_error() == Some(ERROR_NO_DATA as i32) => thread::sleep(POLL),
            Err(error) => return Err(error),
        }
    }
    Ok(())
}

pub fn read<T: DeserializeOwned>(pipe: &File) -> io::Result<T> {
    read_with_timeout(pipe, IO_TIMEOUT)
}

fn read_with_timeout<T: DeserializeOwned>(mut pipe: &File, timeout: Duration) -> io::Result<T> {
    let deadline = Instant::now() + timeout;
    let mut size = [0; 4];
    transfer(size.len(), deadline, |offset| {
        pipe.read(&mut size[offset..])
    })?;
    let size = u32::from_le_bytes(size) as usize;
    if !(1..=MAX_MESSAGE).contains(&size) {
        return Err(io::ErrorKind::InvalidData.into());
    }
    let mut body = vec![0; size];
    transfer(body.len(), deadline, |offset| {
        let end = (offset + IO_CHUNK).min(body.len());
        pipe.read(&mut body[offset..end])
    })?;
    serde_json::from_slice(&body).map_err(io::Error::other)
}

pub fn write(mut pipe: &File, value: &impl Serialize) -> io::Result<()> {
    let body = serde_json::to_vec(value).map_err(io::Error::other)?;
    if body.len() > MAX_MESSAGE {
        return Err(io::ErrorKind::InvalidData.into());
    }
    let deadline = Instant::now() + IO_TIMEOUT;
    let size = (body.len() as u32).to_le_bytes();
    transfer(size.len(), deadline, |offset| pipe.write(&size[offset..]))?;
    transfer(body.len(), deadline, |offset| {
        let end = (offset + IO_CHUNK).min(body.len());
        pipe.write(&body[offset..end])
    })
}

pub fn request(mut pipe: &File, command: Command) -> io::Result<Reply> {
    let timeout = if matches!(&command, Command::SnapshotDaily { .. }) {
        Duration::from_secs(60)
    } else {
        IO_TIMEOUT
    };
    write(
        pipe,
        &Request {
            version: VERSION,
            command,
        },
    )?;
    let reply: Reply = read_with_timeout(pipe, timeout)?;
    // Acknowledgement lets the server disconnect without dropping unread data.
    transfer(1, Instant::now() + IO_TIMEOUT, |_| pipe.write(&[1]))?;
    if reply.version != VERSION {
        return Err(io::ErrorKind::InvalidData.into());
    }
    Ok(reply)
}

pub fn acknowledge(mut pipe: &File) -> io::Result<()> {
    transfer(1, Instant::now() + IO_TIMEOUT, |_| pipe.read(&mut [0]))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn transfers_a_reply_larger_than_the_pipe_buffer() {
        let name = format!("{}-test-{}", name().unwrap(), std::process::id());
        let server = listen(&name).unwrap();
        let value = "x".repeat(512 * 1024);
        let expected = value.len();
        let client = thread::spawn(move || {
            let pipe = connect(&name).unwrap();
            let received: String = read(&pipe).unwrap();
            assert_eq!(received, "x".repeat(expected));
        });
        while !accept(&server).unwrap() {
            thread::sleep(POLL);
        }
        write(&server, &value).unwrap();
        client.join().unwrap();
    }
}
