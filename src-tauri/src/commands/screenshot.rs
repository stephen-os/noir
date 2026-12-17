//! Screenshot snip → PNG file, for feeding visual context to agents.
//!
//! Triggers the Windows screen-snip overlay (region select → clipboard), waits
//! for the new image to land on the clipboard, saves it as a PNG under
//! ~/.noir/snips/, and returns the file path. The frontend inserts that path
//! into the focused agent's terminal (Claude reads local image files).

use crate::error::AppError;
use std::time::{Duration, Instant};

use crate::infra::paths;

/// Windows bumps this on every clipboard change, so a new snip is noticed even
/// when it's the same size as the image already there (a second full-screen snip).
fn clipboard_sequence() -> u32 {
    #[link(name = "user32")]
    extern "system" {
        fn GetClipboardSequenceNumber() -> u32;
    }
    unsafe { GetClipboardSequenceNumber() }
}

#[tauri::command]
pub async fn snip_capture() -> Result<String, AppError> {
    use arboard::Clipboard;

    // The clipboard as it was before the snip, so we can tell when the new one arrives.
    let baseline = clipboard_sequence();

    // Open the Windows region-snip overlay (selection lands on the clipboard).
    std::process::Command::new("explorer")
        .arg("ms-screenclip:")
        .spawn()
        .map_err(|e| format!("failed to launch snip tool: {}", e))?;

    let deadline = Instant::now() + Duration::from_secs(45);
    loop {
        if Instant::now() > deadline {
            return Err("Snip cancelled or timed out".into());
        }
        tokio::time::sleep(Duration::from_millis(400)).await;
        if clipboard_sequence() == baseline {
            continue; // nothing new on the clipboard yet
        }

        let img = {
            let mut cb = match Clipboard::new() {
                Ok(c) => c,
                Err(_) => continue,
            };
            match cb.get_image() {
                Ok(i) => i,
                Err(_) => continue,
            }
        };
        let dir = paths::noir_snips_dir()?;
        std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let fname = format!("snip-{}.png", chrono::Local::now().format("%Y%m%d-%H%M%S"));
        let path = dir.join(fname);

        let w = img.width as u32;
        let h = img.height as u32;
        let buf = image::RgbaImage::from_raw(w, h, img.bytes.into_owned())
            .ok_or("failed to decode clipboard image")?;
        buf.save(&path).map_err(|e| e.to_string())?;

        return Ok(path.to_string_lossy().to_string());
    }
}
