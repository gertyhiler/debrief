use crate::recorder;
use crate::state::AppState;
use crate::windows;
use std::sync::atomic::Ordering;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager};

#[cfg(target_os = "macos")]
use crate::events::{self, DetectionPayload};
#[cfg(target_os = "macos")]
use std::time::{Duration, Instant};
#[cfg(target_os = "macos")]
use tauri::Emitter;

pub const TRAY_ID: &str = "hark-tray";

pub fn build(app: &AppHandle) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "open", "Open Debrief", true, None::<&str>)?;
    let toggle = MenuItem::with_id(app, "toggle", "Start recording", true, None::<&str>)?;
    let detect = MenuItem::with_id(app, "detect", "Pause detection", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
    let menu = Menu::with_items(
        app,
        &[
            &open,
            &toggle,
            &detect,
            &PredefinedMenuItem::separator(app)?,
            &quit,
        ],
    )?;

    TrayIconBuilder::with_id(TRAY_ID)
        .icon(app.default_window_icon().cloned().expect("app icon"))
        .tooltip("Debrief")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(move |app, ev| match ev.id().as_ref() {
            "open" => windows::focus_main(app),
            "toggle" => toggle_recording(app),
            "detect" => {
                let state = app.state::<AppState>();
                let paused = !state.detection_paused.load(Ordering::SeqCst);
                state.detection_paused.store(paused, Ordering::SeqCst);
                #[cfg(target_os = "macos")]
                if paused {
                    clear_offer(app);
                }
                let _ = detect.set_text(if paused {
                    "Resume detection"
                } else {
                    "Pause detection"
                });
            }
            "quit" => {
                if app.state::<AppState>().recording.lock().is_some() {
                    let _ = recorder::stop(app);
                }
                app.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, ev| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = ev
            {
                #[cfg(target_os = "macos")]
                open_status(tray.app_handle());
                #[cfg(not(target_os = "macos"))]
                windows::focus_main(tray.app_handle());
            }
        })
        .build(app)?;
    app.manage(TrayItems {
        toggle,
        #[cfg(target_os = "macos")]
        offer: parking_lot::Mutex::new(None),
    });
    Ok(())
}

pub fn toggle_recording(app: &AppHandle) {
    // Off the main thread: device setup/teardown must never block the event loop.
    let app = app.clone();
    std::thread::spawn(move || {
        let is_recording = app.state::<AppState>().recording.lock().is_some();
        if is_recording {
            if let Err(e) = recorder::stop(&app) {
                recorder::notice(&app, "error", e);
            }
        } else {
            // Never start blind: the picker chooses the window and its audio first.
            recorder::open_picker(&app);
        }
    });
}

/// Keep the menu action and the macOS status item in sync with the recorder.
pub fn refresh(app: &AppHandle) {
    let Some(items) = app.try_state::<TrayItems>() else {
        return;
    };
    let status = recorder::status_payload(&app.state::<AppState>());
    let active = status.state != "idle";
    let _ = items.toggle.set_text(if active {
        "Stop recording"
    } else {
        "Start recording"
    });

    #[cfg(target_os = "macos")]
    if let Some(icon) = app.tray_by_id(TRAY_ID) {
        let (title, tooltip) = match status.state {
            "recording" => ("● REC", "Debrief — Recording"),
            "paused" => ("Ⅱ REC", "Debrief — Recording paused"),
            _ if items.offer.lock().is_some() => ("•", "Debrief — Meeting detected"),
            _ => ("", "Debrief"),
        };
        let _ = icon.set_title(Some(title));
        let _ = icon.set_tooltip(Some(tooltip));
    }
}

#[cfg(target_os = "macos")]
pub fn offer_meeting(app: &AppHandle, detection: DetectionPayload) {
    *app.state::<TrayItems>().offer.lock() =
        Some((Instant::now() + Duration::from_secs(30), detection));
    refresh(app);
}

#[cfg(target_os = "macos")]
pub fn expire_offer(app: &AppHandle, detection_enabled: bool) {
    let items = app.state::<TrayItems>();
    let expired = {
        let mut offer = items.offer.lock();
        if offer
            .as_ref()
            .is_some_and(|(deadline, _)| !detection_enabled || Instant::now() >= *deadline)
        {
            offer.take();
            true
        } else {
            false
        }
    };
    if expired {
        refresh(app);
    }
}

#[cfg(target_os = "macos")]
pub fn clear_offer(app: &AppHandle) {
    expire_offer(app, false);
}

#[cfg(target_os = "macos")]
fn open_status(app: &AppHandle) {
    if app.state::<AppState>().recording.lock().is_some() {
        windows::toggle_recording_controls(app);
        return;
    }
    if !windows::hide_visible_picker(app) {
        expire_offer(app, true);
        let offer = app
            .state::<TrayItems>()
            .offer
            .lock()
            .as_ref()
            .map(|(_, detection)| detection.clone());
        if let Some(detection) = offer {
            let _ = app.emit(events::DETECTION, detection);
            windows::show_meeting_offer(app);
        } else {
            windows::focus_main(app);
        }
    }
}

struct TrayItems {
    toggle: MenuItem<tauri::Wry>,
    #[cfg(target_os = "macos")]
    offer: parking_lot::Mutex<Option<(Instant, DetectionPayload)>>,
}
