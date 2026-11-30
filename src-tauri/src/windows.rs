//! Helpers for the three windows: `main`, `popup` (call detected), `recordbar`.

use tauri::{AppHandle, Manager, WebviewWindow};

#[cfg(target_os = "macos")]
mod macos;
#[cfg(target_os = "macos")]
use objc2_foundation::NSSize;
#[cfg(not(target_os = "macos"))]
use tauri::PhysicalPosition;

#[cfg(not(target_os = "macos"))]
const MARGIN: i32 = 16;

fn window(app: &AppHandle, label: &str) -> Option<WebviewWindow> {
    app.get_webview_window(label)
}

/// Work-area rectangle of the monitor showing `hwnd` (Windows only).
#[cfg(windows)]
fn monitor_rect_for_hwnd(hwnd: isize) -> Option<(i32, i32, u32, u32)> {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::Graphics::Gdi::{GetMonitorInfoW, MonitorFromWindow, MONITORINFO, MONITOR_DEFAULTTONULL};
    if hwnd == 0 {
        return None;
    }
    // SAFETY: plain Win32 queries on a window handle we just enumerated; results are checked.
    unsafe {
        let hmon = MonitorFromWindow(HWND(hwnd as *mut _), MONITOR_DEFAULTTONULL);
        if hmon.is_invalid() {
            return None;
        }
        let mut info = MONITORINFO { cbSize: std::mem::size_of::<MONITORINFO>() as u32, ..Default::default() };
        if !GetMonitorInfoW(hmon, &mut info).as_bool() {
            return None;
        }
        let r = info.rcWork;
        Some((r.left, r.top, (r.right - r.left).max(0) as u32, (r.bottom - r.top).max(0) as u32))
    }
}

#[cfg(not(any(windows, target_os = "macos")))]
fn monitor_rect_for_hwnd(_hwnd: isize) -> Option<(i32, i32, u32, u32)> {
    None
}

/// Place `w` at a screen corner of the monitor the main window is on (or primary).
#[cfg(not(target_os = "macos"))]
fn place(w: &WebviewWindow, bottom: bool, right: bool) {
    let monitor = w.current_monitor().ok().flatten().or_else(|| w.primary_monitor().ok().flatten());
    let Some(m) = monitor else { return };
    let Ok(size) = w.outer_size() else { return };
    let ms = m.size();
    let mp = m.position();
    let x = if right { mp.x + ms.width as i32 - size.width as i32 - MARGIN } else { mp.x + MARGIN };
    let y = if bottom { mp.y + ms.height as i32 - size.height as i32 - MARGIN - 48 } else { mp.y + MARGIN };
    let _ = w.set_position(PhysicalPosition::new(x, y));
}

#[cfg(target_os = "macos")]
pub fn picker_is_focused(app: &AppHandle) -> bool {
    window(app, "popup").is_some_and(|w| w.is_focused().unwrap_or(false))
}

/// Display the manual picker or the automatic meeting offer.
pub fn show_popup_near(app: &AppHandle, hwnd: isize, manual: bool) {
    #[cfg(target_os = "macos")]
    {
        let _ = hwnd;
        if manual {
            expand_popup(app);
        } else if let Some(w) = window(app, "popup") {
            macos::show_island(w, NSSize::new(400.0, 52.0), false);
        }
    }

    #[cfg(not(target_os = "macos"))]
    let _ = manual;
    #[cfg(not(target_os = "macos"))]
    if let Some(w) = window(app, "popup") {
        if let Some((x, y, width, height)) = monitor_rect_for_hwnd(hwnd) {
            if let Ok(size) = w.outer_size() {
                let px = x + width as i32 - size.width as i32 - MARGIN;
                let py = y + height as i32 - size.height as i32 - MARGIN - 48;
                let _ = w.set_position(PhysicalPosition::new(px, py));
            }
        } else {
            place(&w, true, true);
        }
        let _ = w.show();
        let _ = w.set_always_on_top(true);
    }
}

pub fn expand_popup(app: &AppHandle) {
    #[cfg(target_os = "macos")]
    if let Some(w) = window(app, "popup") {
        macos::show_island(w, NSSize::new(400.0, 212.0), true);
    }
    #[cfg(not(target_os = "macos"))]
    let _ = app;
}

pub fn hide_popup(app: &AppHandle) {
    if let Some(w) = window(app, "popup") {
        let _ = w.hide();
    }
}

pub fn show_recordbar(app: &AppHandle) {
    if let Some(w) = window(app, "recordbar") {
        #[cfg(target_os = "macos")]
        macos::show_island(w, NSSize::new(484.0, 52.0), false);
        #[cfg(not(target_os = "macos"))]
        {
            place(&w, false, true);
            let _ = w.show();
            let _ = w.set_always_on_top(true);
        }
    }
}

pub fn hide_recordbar(app: &AppHandle) {
    if let Some(w) = window(app, "recordbar") {
        let _ = w.hide();
    }
}

pub fn focus_main(app: &AppHandle) {
    if let Some(w) = window(app, "main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}
