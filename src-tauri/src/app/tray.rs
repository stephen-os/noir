//! The system tray: restore the window, jump to a waiting agent, toggle the
//! status widget, quit; and its badge counting the agents that need you.

use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{App, AppHandle, Manager};
use tauri_specta::Event;

use super::window::{show_main_window, toggle_floating_window};
use crate::domain::prefs::SharedPrefs;
use crate::domain::status::StatusState;
use crate::events::TrayFocusAgent;

pub const TRAY_ID: &str = "main-tray";

/// Builds the tray. Menu items failing to build is an error; the tray itself
/// failing is only logged, so the app still starts without one.
pub fn build(app: &App) -> tauri::Result<()> {
    let show_item = MenuItem::with_id(app, "show", "Show Noir", true, None::<&str>)?;
    let focus_item = MenuItem::with_id(
        app,
        "focus_needs_you",
        "Go to a waiting agent",
        true,
        None::<&str>,
    )?;
    let widget_item = MenuItem::with_id(
        app,
        "toggle_widget",
        "Toggle status widget",
        true,
        None::<&str>,
    )?;
    let quit_item = MenuItem::with_id(app, "quit", "Quit Noir", true, None::<&str>)?;
    let tray_menu = Menu::with_items(app, &[&show_item, &focus_item, &widget_item, &quit_item])?;
    if let Err(e) = TrayIconBuilder::with_id(TRAY_ID)
        .icon(
            app.default_window_icon()
                .cloned()
                .expect("failed to get default window icon"),
        )
        .tooltip("Noir")
        .menu(&tray_menu)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "show" => show_main_window(app),
            "focus_needs_you" => {
                show_main_window(app);
                // Tell the UI to jump to the first agent that's waiting.
                if let Some(state) = app.try_state::<StatusState>() {
                    if let Some(card) = state.first_needing_you() {
                        let _ = TrayFocusAgent(card).emit(app);
                    }
                }
            }
            "toggle_widget" => toggle_floating_window(app),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            // Left-click the tray icon to bring the main window back.
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_main_window(tray.app_handle());
            }
        })
        .build(app)
    {
        log::error!("Failed to create system tray: {e}");
    }
    Ok(())
}

/// The tray badge: how many cards need you, or none when the tray badge is off.
pub fn refresh_tray(app: &AppHandle, state: &StatusState) {
    let count = if app.state::<SharedPrefs>().get().notifications.tray_badge {
        state.needs_you_count()
    } else {
        0
    };
    update_tray_attention(app, count);
}

fn update_tray_attention(app: &AppHandle, count: usize) {
    if let Some(tray) = app.tray_by_id(TRAY_ID) {
        let tip = if count > 0 {
            format!(
                "Noir — {} agent{} need you",
                count,
                if count == 1 { "" } else { "s" }
            )
        } else {
            "Noir".to_string()
        };
        let _ = tray.set_tooltip(Some(tip.as_str()));
        // Paint an amber dot on the tray icon while agents are waiting; restore
        // the plain icon once nothing needs attention.
        if count > 0 {
            if let Some(icon) = badged_icon(app, count) {
                let _ = tray.set_icon(Some(icon));
            }
        } else if let Some(icon) = app.default_window_icon().cloned() {
            let _ = tray.set_icon(Some(icon));
        }
    }
}

/// The app icon with the "needs you" badge for `count` agents.
fn badged_icon(app: &AppHandle, count: usize) -> Option<tauri::image::Image<'static>> {
    let base = app.default_window_icon()?;
    let (w, h) = (base.width(), base.height());
    let mut img = image::RgbaImage::from_raw(w, h, base.rgba().to_vec())?;
    paint_badge(&mut img, count);
    Some(tauri::image::Image::new_owned(img.into_raw(), w, h))
}

const BADGE_INK: image::Rgba<u8> = image::Rgba([0x10, 0x10, 0x12, 0xff]);
const BADGE_AMBER: image::Rgba<u8> = image::Rgba([0xf5, 0x9e, 0x0b, 0xff]);

/// 3×5 pixel glyphs, one row per entry, the high bit on the left: 0–9, then `+`.
const GLYPHS: [[u8; 5]; 11] = [
    [0b111, 0b101, 0b101, 0b101, 0b111],
    [0b010, 0b110, 0b010, 0b010, 0b111],
    [0b111, 0b001, 0b111, 0b100, 0b111],
    [0b111, 0b001, 0b111, 0b001, 0b111],
    [0b101, 0b101, 0b111, 0b001, 0b001],
    [0b111, 0b100, 0b111, 0b001, 0b111],
    [0b111, 0b100, 0b111, 0b101, 0b111],
    [0b111, 0b001, 0b001, 0b001, 0b001],
    [0b111, 0b101, 0b111, 0b101, 0b111],
    [0b111, 0b101, 0b111, 0b001, 0b111],
    [0b000, 0b010, 0b111, 0b010, 0b000],
];

/// Paints an amber dot (dark-rimmed for contrast) in the icon's lower-right
/// corner, with `count` in it: 1–9, or "9+".
fn paint_badge(img: &mut image::RgbaImage, count: usize) {
    let (w, h) = (img.width() as i32, img.height() as i32);
    let r = ((w.min(h) as f32) * 0.30) as i32;
    let (cx, cy) = (w - r - 2, h - r - 2);
    for y in (cy - r).max(0)..(cy + r).min(h) {
        for x in (cx - r).max(0)..(cx + r).min(w) {
            let d2 = (x - cx).pow(2) + (y - cy).pow(2);
            if d2 <= r * r {
                let px = if d2 >= (r - 1) * (r - 1) {
                    BADGE_INK
                } else {
                    BADGE_AMBER
                };
                img.put_pixel(x as u32, y as u32, px);
            }
        }
    }

    let glyphs: Vec<usize> = if count > 9 { vec![9, 10] } else { vec![count] };
    // Glyph pixels as square cells: the text is about 60% of the dot's height,
    // and narrow enough to stay inside it.
    let cols = glyphs.len() as i32 * 4 - 1;
    let diameter = (2 * r) as f32;
    let cell = (diameter * 0.6 / 5.0)
        .min(diameter * 0.7 / cols as f32)
        .floor()
        .max(1.0) as i32;
    let (left, top) = (cx - cols * cell / 2, cy - 5 * cell / 2);
    for (i, glyph) in glyphs.iter().enumerate() {
        for (row, bits) in GLYPHS[*glyph].iter().enumerate() {
            for col in 0..3 {
                if bits & (0b100 >> col) == 0 {
                    continue;
                }
                let x0 = left + (i as i32 * 4 + col) * cell;
                let y0 = top + row as i32 * cell;
                for y in y0.max(0)..(y0 + cell).min(h) {
                    for x in x0.max(0)..(x0 + cell).min(w) {
                        img.put_pixel(x as u32, y as u32, BADGE_INK);
                    }
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The badge painted on a blank 32×32 icon, as the dark pixels inside the dot.
    fn badge_ink(count: usize) -> Vec<(u32, u32)> {
        let mut img = image::RgbaImage::new(32, 32);
        paint_badge(&mut img, count);
        let (r, c) = (9i64, 32 - 9 - 2);
        img.enumerate_pixels()
            .filter(|(x, y, px)| {
                let d2 = (*x as i64 - c).pow(2) + (*y as i64 - c).pow(2);
                **px == BADGE_INK && d2 < (r - 1) * (r - 1)
            })
            .map(|(x, y, _)| (x, y))
            .collect()
    }

    #[test]
    fn the_tray_badge_shows_the_count() {
        let one = badge_ink(1);
        assert!(!one.is_empty(), "a digit is drawn inside the dot");
        assert_ne!(one, badge_ink(8), "different counts look different");
        assert_ne!(badge_ink(9), badge_ink(12), "past nine it reads 9+");
        assert_eq!(badge_ink(12), badge_ink(40));
    }
}
