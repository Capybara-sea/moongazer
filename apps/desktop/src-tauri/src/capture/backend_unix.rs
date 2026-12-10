// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! Capturing on Linux through an `AF_PACKET` raw socket. One socket, bound to
//! no interface, sees every interface's frames; only UDP to or from the game's
//! ports is passed on, as complete Ethernet frames, which is what the decoder
//! reads. Needs CAP_NET_RAW, so the capture mode runs elevated.

use std::io;
use std::os::fd::{AsRawFd, FromRawFd, OwnedFd};
use std::time::{Duration, Instant};

use anyhow::Error;

use super::{CaptureBackend, CaptureError, CapturedFrame, PORT_RANGE, Result};

pub struct UnixBackend {
    socket: OwnedFd,
}

impl UnixBackend {
    pub fn new() -> Result<Self> {
        // SAFETY: a plain socket(2) call; the return is checked before use.
        let fd = unsafe {
            libc::socket(
                libc::AF_PACKET,
                libc::SOCK_RAW | libc::SOCK_CLOEXEC,
                i32::from((libc::ETH_P_ALL as u16).to_be()),
            )
        };
        if fd < 0 {
            return Err(failed(io::Error::last_os_error()));
        }
        // SAFETY: fd is a newly opened socket that nothing else owns.
        let socket = unsafe { OwnedFd::from_raw_fd(fd) };
        let size: libc::c_int = 64 * 1024 * 1024;
        // SAFETY: the option value points at a live c_int for the call.
        let set = unsafe {
            libc::setsockopt(
                socket.as_raw_fd(),
                libc::SOL_SOCKET,
                libc::SO_RCVBUF,
                (&raw const size).cast(),
                std::mem::size_of_val(&size) as libc::socklen_t,
            )
        };
        if set != 0 {
            tracing::warn!(
                error = %io::Error::last_os_error(),
                "could not raise the capture socket's receive buffer"
            );
        }
        Ok(Self { socket })
    }
}

impl CaptureBackend for UnixBackend {
    fn next_packet(&mut self, timeout: Duration) -> Result<Option<CapturedFrame>> {
        let deadline = Instant::now() + timeout;
        let mut buffer = vec![0u8; 256 * 1024];
        loop {
            let left = deadline.saturating_duration_since(Instant::now());
            if left.is_zero() {
                return Ok(None);
            }
            let millis = i32::try_from(left.as_millis()).unwrap_or(i32::MAX).max(1);
            let mut pollfd = libc::pollfd {
                fd: self.socket.as_raw_fd(),
                events: libc::POLLIN,
                revents: 0,
            };
            // SAFETY: pollfd points at one initialized entry for the call.
            let ready = unsafe { libc::poll(&mut pollfd, 1, millis) };
            if ready < 0 {
                let err = io::Error::last_os_error();
                if err.kind() == io::ErrorKind::Interrupted {
                    continue;
                }
                return Err(failed(err));
            }
            if ready == 0 {
                return Ok(None);
            }
            // SAFETY: the buffer is live and the socket wrote at most its length.
            let read = unsafe {
                libc::recv(
                    self.socket.as_raw_fd(),
                    buffer.as_mut_ptr().cast(),
                    buffer.len(),
                    0,
                )
            };
            if read < 0 {
                let err = io::Error::last_os_error();
                match err.kind() {
                    io::ErrorKind::Interrupted | io::ErrorKind::WouldBlock => continue,
                    _ => return Err(failed(err)),
                }
            }
            let read = usize::try_from(read).unwrap_or(0);
            if let Some(frame) = game_frame(&buffer[..read]) {
                return Ok(Some(CapturedFrame::plain(frame)));
            }
        }
    }
}

fn failed(error: io::Error) -> CaptureError {
    CaptureError::Capture {
        has_captured: false,
        error: Error::from(error),
    }
}

/// The Ethernet frame without VLAN tags, when it carries a UDP datagram to or
/// from a game port; `None` for everything else.
fn game_frame(frame: &[u8]) -> Option<Vec<u8>> {
    if frame.len() < 14 {
        return None;
    }
    let mut ethertype = u16::from_be_bytes([frame[12], frame[13]]);
    let mut payload = 14;
    while ethertype == 0x8100 || ethertype == 0x88a8 {
        if frame.len() < payload + 4 {
            return None;
        }
        ethertype = u16::from_be_bytes([frame[payload + 2], frame[payload + 3]]);
        payload += 4;
    }
    let ip = &frame[payload..];
    let (protocol, ports) = match ethertype {
        0x0800 if ip.len() >= 20 && ip[0] >> 4 == 4 => {
            let header_len = usize::from(ip[0] & 0x0F) * 4;
            if header_len < 20 || ip.len() < header_len + 8 {
                return None;
            }
            // A non-first fragment has no UDP header to read.
            let fragment = u16::from_be_bytes([ip[6], ip[7]]) & 0x1FFF;
            if fragment != 0 {
                return None;
            }
            (ip[9], &ip[header_len..])
        }
        0x86DD if ip.len() >= 48 && ip[0] >> 4 == 6 => (ip[6], &ip[40..]),
        _ => return None,
    };
    if protocol != 17 {
        return None;
    }
    let source = u16::from_be_bytes([ports[0], ports[1]]);
    let destination = u16::from_be_bytes([ports[2], ports[3]]);
    let games = PORT_RANGE.0..=PORT_RANGE.1;
    if !games.contains(&source) && !games.contains(&destination) {
        return None;
    }
    let mut stripped = Vec::with_capacity(14 + ip.len());
    stripped.extend_from_slice(&frame[..12]);
    stripped.extend_from_slice(&ethertype.to_be_bytes());
    stripped.extend_from_slice(ip);
    Some(stripped)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn udp_frame(vlan: bool, source: u16, destination: u16) -> Vec<u8> {
        let mut frame = vec![0u8; 12];
        if vlan {
            frame.extend_from_slice(&0x8100u16.to_be_bytes());
            frame.extend_from_slice(&[0x00, 0x05]);
        }
        frame.extend_from_slice(&0x0800u16.to_be_bytes());
        let mut ip = vec![0u8; 20];
        ip[0] = 0x45;
        ip[9] = 17;
        frame.extend_from_slice(&ip);
        frame.extend_from_slice(&source.to_be_bytes());
        frame.extend_from_slice(&destination.to_be_bytes());
        frame.extend_from_slice(&[0; 4]);
        frame
    }

    #[test]
    fn a_game_datagram_is_kept_without_its_vlan_tag() {
        let plain = game_frame(&udp_frame(false, 55584, 22101)).unwrap();
        assert_eq!(&plain[12..14], &[0x08, 0x00]);
        let tagged = game_frame(&udp_frame(true, 55584, 22101)).unwrap();
        assert_eq!(tagged, plain);
    }

    #[test]
    fn other_traffic_is_dropped() {
        assert!(game_frame(&udp_frame(false, 55584, 443)).is_none());
        assert!(game_frame(&[]).is_none());
    }
}
