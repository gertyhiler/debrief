use objc2::MainThreadMarker;
use objc2_app_kit::{NSScreen, NSWindow, NSWindowCollectionBehavior};
use objc2_foundation::{NSPoint, NSRect, NSSize};
use tauri::{AppHandle, Manager, WebviewWindow};

const GAP_BELOW_MENU_BAR: f64 = 5.0;

pub(super) fn show_popover(window: WebviewWindow, size: NSSize, toggle: bool) {
    let popover = window.clone();
    if let Err(error) = window.run_on_main_thread(move || {
        let Some(main) = MainThreadMarker::new() else {
            return;
        };
        let Ok(native) = popover.ns_window() else {
            return;
        };
        // Tauri owns the NSWindow. This callback runs on the main thread and
        // keeps the WebviewWindow alive while we position and order it.
        let native = unsafe { &*native.cast::<NSWindow>() };
        if toggle && native.isVisible() {
            let _ = popover.hide();
            return;
        }

        let anchor = status_item_frame(popover.app_handle());
        let screens = NSScreen::screens(main);
        let screen = anchor
            .and_then(|anchor| {
                screens
                    .iter()
                    .find(|screen| contains(screen.frame(), anchor.origin))
            })
            .or_else(|| NSScreen::mainScreen(main));

        if let Some(screen) = screen {
            let frame = popover_frame(screen.frame(), screen.visibleFrame(), anchor, size);
            native.setFrame_display(frame, true);
        }
        native.setHasShadow(false);
        let behavior = native.collectionBehavior() & !NSWindowCollectionBehavior::MoveToActiveSpace;
        native.setCollectionBehavior(
            behavior
                | NSWindowCollectionBehavior::CanJoinAllSpaces
                | NSWindowCollectionBehavior::FullScreenAuxiliary,
        );
        native.makeKeyAndOrderFront(None);
        let _ = popover.set_focus();
    }) {
        log::warn!("recording popover: {error}");
    }
}

fn status_item_frame(app: &AppHandle) -> Option<NSRect> {
    app.tray_by_id(crate::tray::TRAY_ID)?
        .with_inner_tray_icon(|tray| {
            let main = MainThreadMarker::new()?;
            let button = tray.ns_status_item()?.button(main)?;
            let window = button.window()?;
            window.isVisible().then(|| window.frame())
        })
        .ok()
        .flatten()
}

fn contains(frame: NSRect, point: NSPoint) -> bool {
    point.x >= frame.origin.x
        && point.x < frame.origin.x + frame.size.width
        && point.y >= frame.origin.y
        && point.y < frame.origin.y + frame.size.height
}

fn popover_frame(screen: NSRect, visible: NSRect, anchor: Option<NSRect>, size: NSSize) -> NSRect {
    let width = size.width.min(visible.size.width);
    let center = anchor
        .map(|rect| rect.origin.x + rect.size.width / 2.0)
        .unwrap_or(screen.origin.x + screen.size.width / 2.0);
    let left = (center - width / 2.0).clamp(
        visible.origin.x,
        visible.origin.x + visible.size.width - width,
    );
    let visible_top = visible.origin.y + visible.size.height;
    let top =
        anchor.map_or(visible_top, |rect| rect.origin.y.min(visible_top)) - GAP_BELOW_MENU_BAR;
    let height = size.height.min(top - visible.origin.y);
    NSRect::new(NSPoint::new(left, top - height), NSSize::new(width, height))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn anchors_to_the_status_item_on_a_secondary_monitor() {
        let screen = NSRect::new(NSPoint::new(-1440.0, 100.0), NSSize::new(1440.0, 900.0));
        let visible = NSRect::new(NSPoint::new(-1440.0, 120.0), NSSize::new(1440.0, 850.0));
        let anchor = NSRect::new(NSPoint::new(-470.0, 970.0), NSSize::new(40.0, 30.0));
        assert!(contains(screen, anchor.origin));
        let frame = popover_frame(screen, visible, Some(anchor), NSSize::new(320.0, 134.0));
        assert_eq!(frame.origin.x + frame.size.width / 2.0, -450.0);
        assert_eq!(frame.origin.y + frame.size.height, 965.0);
    }

    #[test]
    fn keeps_a_popover_under_an_icon_at_the_right_edge_inside_the_screen() {
        let screen = NSRect::new(NSPoint::new(0.0, 0.0), NSSize::new(640.0, 480.0));
        let visible = NSRect::new(NSPoint::new(0.0, 0.0), NSSize::new(640.0, 454.0));
        let anchor = NSRect::new(NSPoint::new(610.0, 454.0), NSSize::new(30.0, 26.0));
        let frame = popover_frame(screen, visible, Some(anchor), NSSize::new(320.0, 134.0));
        assert_eq!(frame.origin.x + frame.size.width, 640.0);
        assert_eq!(frame.origin.y + frame.size.height, 449.0);
    }
}
