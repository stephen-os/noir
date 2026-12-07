//! Screenshot snip → PNG file, for feeding visual context to agents.
//!
//! Triggers the Windows screen-snip overlay (region select → clipboard), waits
//! for the new image to land on the clipboard, saves it as a PNG under
//! ~/.noir/snips/, and returns the file path. The frontend inserts that path
//! into the focused agent's terminal (Claude reads local image files).

use std::time::{Duration, Instant};

#[tauri::command]
pub async fn capture_snip() -> Result<String, String> {
    use arboard::Clipboard;

    // Signature of whatever image is already on the clipboard, so we can tell
    // when the user's new snip arrives.
    let baseline = {
        let mut cb = Clipboard::new().map_err(|e| e.to_string())?;
        cb.get_image()
            .ok()
            .map(|img| (img.width, img.height, img.bytes.len()))
    };

    // Open the Windows region-snip overlay (selection lands on the clipboard).
    #[cfg(windows)]
    std::process::Command::new("explorer")
        .arg("ms-screenclip:")
        .spawn()
        .map_err(|e| format!("failed to launch snip tool: {}", e))?;

    let deadline = Instant::now() + Duration::from_secs(45);
    loop {
        if Instant::now() > deadline {
            return Err("Snip cancelled or timed out".to_string());
        }
        tokio::time::sleep(Duration::from_millis(400)).await;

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
        let sig = (img.width, img.height, img.bytes.len());
        if Some(sig) == baseline {
            continue; // same image as before the snip; keep waiting
        }

        let dir = dirs::home_dir()
            .ok_or("could not resolve home directory")?
            .join(".noir")
            .join("snips");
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
