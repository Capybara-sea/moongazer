// SPDX-License-Identifier: MIT

#[path = "../../../apps/desktop/src-tauri/src/win/capture.rs"]
pub mod capture;
#[path = "../../../apps/desktop/src-tauri/src/win/grant.rs"]
pub mod grant;

/// Lets Windows decommit free heap pages after a capture session releases memory.
pub fn release_heap_cache() {
    use windows_sys::Win32::System::Memory::{HeapOptimizeResources, HeapSetInformation};

    // HEAP_OPTIMIZE_RESOURCES_INFORMATION consists of Version and Flags.
    let information = [1u32, 0];
    // SAFETY: the buffer holds the two DWORDs the API expects. A null handle
    // asks Windows to optimize the process's low-fragmentation heaps.
    unsafe {
        HeapSetInformation(
            std::ptr::null_mut(),
            HeapOptimizeResources,
            information.as_ptr().cast(),
            size_of_val(&information),
        );
    }
}

fn wide(text: &str) -> Vec<u16> {
    text.encode_utf16().chain(std::iter::once(0)).collect()
}
