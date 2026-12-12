//! Session names you set, kept in Claude Code's own format: a
//! `{"type":"custom-title",…}` line in the session's transcript, which is what
//! Claude Code's rename writes and what `claude --resume` shows.

use std::collections::HashMap;
use std::fs::{self, File, OpenOptions};
use std::io::{BufRead, BufReader, Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};

/// How far each transcript has been read, and the last name found so far.
type TitleCache = HashMap<PathBuf, (u64, Option<String>)>;
static TITLES: OnceLock<Mutex<TitleCache>> = OnceLock::new();

/// The name last given to a session, if any. Transcripts only grow, so each
/// call reads just the complete lines added since the last one.
pub fn custom_title(transcript: &Path) -> Option<String> {
    let len = fs::metadata(transcript).ok()?.len();
    let cache = TITLES.get_or_init(Default::default);
    let (start, mut title) = match cache.lock().ok()?.get(transcript) {
        Some((read, title)) if *read <= len => (*read, title.clone()),
        // New to us, or rewritten shorter: read it all.
        _ => (0, None),
    };
    let mut read = start;
    if start < len {
        if let Ok(mut file) = File::open(transcript) {
            if file.seek(SeekFrom::Start(start)).is_ok() {
                let mut lines = BufReader::new(file.take(len - start));
                let mut line = Vec::new();
                loop {
                    line.clear();
                    match lines.read_until(b'\n', &mut line) {
                        // A line without its newline is still being written.
                        Ok(n) if n > 0 && line.ends_with(b"\n") => {
                            read += n as u64;
                            if let Some(t) = title_in(&line) {
                                title = Some(t);
                            }
                        }
                        _ => break,
                    }
                }
            }
        }
    }
    cache
        .lock()
        .ok()?
        .insert(transcript.to_path_buf(), (read, title.clone()));
    title
}

/// The name in one transcript line, if it's a `custom-title` line.
fn title_in(line: &[u8]) -> Option<String> {
    let text = std::str::from_utf8(line).ok()?;
    if !text.contains("\"custom-title\"") {
        return None;
    }
    let entry: serde_json::Value = serde_json::from_str(text).ok()?;
    if entry.get("type")?.as_str()? != "custom-title" {
        return None;
    }
    let title = entry.get("customTitle")?.as_str()?.trim();
    (!title.is_empty()).then(|| title.to_string())
}

/// Names a session the way Claude Code does: appends a `custom-title` line to
/// its transcript.
pub fn rename(transcript: &Path, session_id: &str, title: &str) -> Result<(), String> {
    let title = title.trim();
    if title.is_empty() {
        return Err("A session name can't be empty".to_string());
    }
    let line = serde_json::json!({
        "type": "custom-title",
        "customTitle": title,
        "sessionId": session_id,
    });
    let mut file = OpenOptions::new()
        .append(true)
        .open(transcript)
        .map_err(|e| format!("Couldn't open {}: {e}", transcript.display()))?;
    // Start on a line of its own, even if the last one has no newline.
    let lead = if ends_with_newline(transcript) {
        ""
    } else {
        "\n"
    };
    writeln!(file, "{lead}{line}")
        .map_err(|e| format!("Couldn't write {}: {e}", transcript.display()))
}

fn ends_with_newline(path: &Path) -> bool {
    let Ok(mut file) = File::open(path) else {
        return true;
    };
    if file.seek(SeekFrom::End(-1)).is_err() {
        return true; // empty
    }
    let mut last = [0u8; 1];
    file.read_exact(&mut last).is_err() || last[0] == b'\n'
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;

    fn transcript(dir: &TempDir, text: &str) -> PathBuf {
        let path = dir.path().join("s1.jsonl");
        fs::write(&path, text).unwrap();
        path
    }

    #[test]
    fn no_title_until_one_is_set() {
        let dir = TempDir::new().unwrap();
        let path = transcript(
            &dir,
            "{\"type\":\"user\",\"message\":{\"content\":\"hi\"}}\n",
        );
        assert_eq!(custom_title(&path), None);
    }

    #[test]
    fn rename_appends_claudes_line_and_the_newest_name_wins() {
        let dir = TempDir::new().unwrap();
        // No trailing newline: the name still goes on a line of its own.
        let path = transcript(&dir, "{\"type\":\"user\"}");
        rename(&path, "s1", "  First name ").unwrap();
        assert_eq!(custom_title(&path).as_deref(), Some("First name"));
        rename(&path, "s1", "Second name").unwrap();
        assert_eq!(custom_title(&path).as_deref(), Some("Second name"));

        let text = fs::read_to_string(&path).unwrap();
        let last: serde_json::Value = serde_json::from_str(text.lines().last().unwrap()).unwrap();
        assert_eq!(
            last,
            serde_json::json!({ "type": "custom-title", "customTitle": "Second name", "sessionId": "s1" })
        );
        assert_eq!(text.lines().count(), 3);
    }

    #[test]
    fn a_line_still_being_written_is_read_once_finished() {
        let dir = TempDir::new().unwrap();
        let path = transcript(&dir, "{\"type\":\"custom-title\",\"customTitle\":\"Half");
        assert_eq!(custom_title(&path), None);
        let mut file = OpenOptions::new().append(true).open(&path).unwrap();
        writeln!(file, " done\"}}").unwrap();
        assert_eq!(custom_title(&path).as_deref(), Some("Half done"));
    }

    #[test]
    fn an_empty_name_is_refused() {
        let dir = TempDir::new().unwrap();
        let path = transcript(&dir, "");
        assert!(rename(&path, "s1", "   ").is_err());
    }
}
