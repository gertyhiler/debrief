//! Detects meeting apps in the background and offers to record. On macOS,
//! the offer is surfaced in the menu bar until the user opens it.

use crate::events::DetectionPayload;
#[cfg(not(target_os = "macos"))]
use crate::events;
#[cfg(target_os = "macos")]
use crate::tray;
use crate::state::AppState;
use crate::windows;
use hark_detect::{AudioActivity, Debouncer, Detected, PatternSet};
use std::sync::atomic::Ordering;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Manager};
#[cfg(not(target_os = "macos"))]
use tauri::Emitter;

const POLL: Duration = Duration::from_secs(2);
const AUDIO_PROBE_EVERY: Duration = Duration::from_secs(10);
const AUDIO_PROBE_LEN: Duration = Duration::from_millis(600);
const REEMIT_AFTER: Duration = Duration::from_secs(60);

pub fn spawn(app: AppHandle) {
    std::thread::Builder::new()
        .name("hark-detector".into())
        .spawn(move || run(app))
        .expect("spawn detector");
}

fn run(app: AppHandle) {
    let patterns = PatternSet::builtin();
    let mut debouncer = Debouncer::new(REEMIT_AFTER);
    let mut activity = AudioActivity::new(-45.0, Duration::from_secs(10), Duration::from_secs(30));
    let mut last_probe = Instant::now() - AUDIO_PROBE_EVERY;

    loop {
        std::thread::sleep(POLL);
        let state = app.state::<AppState>();
        let settings = state.settings.read().clone();
        let enabled = settings.detection_enabled && !state.detection_paused.load(Ordering::SeqCst);
        #[cfg(target_os = "macos")]
        tray::expire_offer(&app, enabled);
        if !enabled {
            debouncer.reset();
            activity.reset();
            continue;
        }
        if let Some(until) = *state.snooze_until.lock() {
            if Instant::now() < until {
                continue;
            }
            *state.snooze_until.lock() = None;
        }

        let now = Instant::now();
        let windows_now = hark_detect::list_visible_windows();
        let mut det = patterns.match_windows(&windows_now).filter(|d| !settings.never_apps.contains(&d.app));

        // Audio-activity fallback: only when no app matched, probed sparsely.
        if det.is_none()
            && settings.background_audio_detection
            && now.duration_since(last_probe) >= AUDIO_PROBE_EVERY
        {
            last_probe = now;
            let (mic, sys) = hark_capture::probe::sample_levels(
                settings.mic_device.as_deref(),
                settings.loopback_device.as_deref(),
                AUDIO_PROBE_LEN,
            );
            if activity.push(now, mic, sys) && !settings.never_apps.contains(&"unknown".to_string()) {
                det = Some(Detected {
                    app: "unknown".into(),
                    label: "Possible call".into(),
                    title: "Microphone and speakers are both active".into(),
                    confidence: 0.5,
                    hwnd: 0,
                });
            }
        } else if det.is_some() || !settings.background_audio_detection {
            activity.reset();
        }

        #[cfg(target_os = "macos")]
        if det.is_some() && windows::picker_is_focused(&app) {
            continue;
        }

        if let Some(d) = debouncer.observe(now, det.as_ref()) {
            log::info!("meeting detected: {} ({})", d.label, d.title);
            let detection = DetectionPayload {
                app: d.app.clone(),
                label: d.label.clone(),
                title: d.title.clone(),
                confidence: d.confidence,
                event: crate::calendar::current_event(&state).map(|e| e.title),
            };
            #[cfg(target_os = "macos")]
            tray::offer_meeting(&app, detection);
            #[cfg(not(target_os = "macos"))]
            {
                let _ = app.emit(events::DETECTION, detection);
                windows::show_legacy_popup(&app, d.hwnd);
            }
        }
    }
}
