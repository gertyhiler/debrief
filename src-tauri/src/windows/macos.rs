use objc2::MainThreadMarker;
use objc2_app_kit::{NSScreen, NSWindow, NSWindowCollectionBehavior};
use objc2_foundation::{NSPoint, NSRect, NSSize};
use tauri::WebviewWindow;

const GAP_BELOW_MENU_BAR: f64 = 6.0;

pub(super) fn show_island(window: WebviewWindow, size: NSSize, activate: bool) {
    let island = window.clone();
    if let Err(error) = window.run_on_main_thread(move || {
        let Some(main) = MainThreadMarker::new() else {
            return;
        };
        let Ok(native) = island.ns_window() else {
            return;
        };
        // Tauri owns this NSWindow. The retained WebviewWindow and main-thread
        // callback keep it available throughout the placement and ordering calls.
        let native = unsafe { &*native.cast::<NSWindow>() };

        let screens = NSScreen::screens(main);
        let screen = screens
            .iter()
            .find(|screen| screen.safeAreaInsets().top > 0.0)
            .or_else(|| NSScreen::mainScreen(main))
            .or_else(|| screens.firstObject());

        if let Some(screen) = screen {
            let frame = island_frame(
                screen.frame(),
                screen.visibleFrame(),
                screen.safeAreaInsets().top,
                size,
            );
            native.setFrame_display(frame, false);
        }
        let behavior = native.collectionBehavior() & !NSWindowCollectionBehavior::MoveToActiveSpace;
        native.setCollectionBehavior(
            behavior
                | NSWindowCollectionBehavior::CanJoinAllSpaces
                | NSWindowCollectionBehavior::FullScreenAuxiliary,
        );

        if activate {
            native.makeKeyAndOrderFront(None);
        } else {
            native.orderFrontRegardless();
        }
    }) {
        log::warn!("recording island: {error}");
    }
}

fn island_frame(screen: NSRect, visible: NSRect, safe_top: f64, size: NSSize) -> NSRect {
    let width = size.width.min(visible.size.width);
    let left = (screen.origin.x + (screen.size.width - width) / 2.0).clamp(
        visible.origin.x,
        visible.origin.x + visible.size.width - width,
    );
    let top = (screen.origin.y + screen.size.height - safe_top)
        .min(visible.origin.y + visible.size.height)
        - GAP_BELOW_MENU_BAR;
    let height = size.height.min(top - visible.origin.y);
    NSRect::new(NSPoint::new(left, top - height), NSSize::new(width, height))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn anchors_every_state_below_the_camera_even_when_the_menu_bar_is_hidden() {
        let screen = NSRect::new(NSPoint::new(-1440.0, 100.0), NSSize::new(1440.0, 900.0));
        let visible = NSRect::new(NSPoint::new(-1440.0, 120.0), NSSize::new(1440.0, 880.0));

        for size in [
            NSSize::new(400.0, 52.0),
            NSSize::new(400.0, 212.0),
            NSSize::new(484.0, 52.0),
        ] {
            let frame = island_frame(screen, visible, 38.0, size);
            assert_eq!(frame.origin.x + frame.size.width / 2.0, -720.0);
            assert_eq!(frame.origin.y + frame.size.height, 956.0);
        }
    }

    #[test]
    fn respects_the_menu_bar_and_a_dock_at_the_screen_edge() {
        let screen = NSRect::new(NSPoint::new(0.0, 0.0), NSSize::new(640.0, 480.0));
        let visible = NSRect::new(NSPoint::new(130.0, 0.0), NSSize::new(510.0, 454.0));
        let frame = island_frame(screen, visible, 0.0, NSSize::new(484.0, 52.0));

        assert_eq!(frame.origin.x, 130.0);
        assert_eq!(frame.origin.y + frame.size.height, 448.0);
    }
}
