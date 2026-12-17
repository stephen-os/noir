//! Claude Code's session transcripts, `~/.claude/projects/<project>/<session>.jsonl`:
//! the one place that walks them, and that reads what an append-only JSONL file
//! (a transcript, or noir's hook events) gained since it was last read.

use std::fs;
use std::io::{self, Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};

/// The project folders in `projects` (`~/.claude/projects`), each with its
/// name, which is the project id.
pub fn project_dirs(projects: &Path) -> io::Result<impl Iterator<Item = (String, PathBuf)>> {
    Ok(fs::read_dir(projects)?.flatten().filter_map(|entry| {
        let is_dir = entry.file_type().ok()?.is_dir();
        is_dir.then(|| {
            (
                entry.file_name().to_string_lossy().into_owned(),
                entry.path(),
            )
        })
    }))
}

/// The session transcripts directly in a project folder, each with its session id.
pub fn session_files(project_dir: &Path) -> io::Result<impl Iterator<Item = (String, PathBuf)>> {
    Ok(fs::read_dir(project_dir)?.flatten().filter_map(|entry| {
        let path = entry.path();
        if !entry.file_type().ok()?.is_file() || path.extension()? != "jsonl" {
            return None;
        }
        let session_id = path.file_stem()?.to_str()?.to_string();
        Some((session_id, path))
    }))
}

/// A session's transcript, in whichever project folder holds it.
pub fn find_session(projects: &Path, session_id: &str) -> Option<PathBuf> {
    let file = format!("{session_id}.jsonl");
    project_dirs(projects)
        .ok()?
        .map(|(_, dir)| dir.join(&file))
        .find(|path| path.is_file())
}

/// The complete lines added to `path` since `offset`, moving `offset` past them.
/// A last line without its newline is still being written, so it waits for the
/// next call; a file that got shorter is read again from the top. Bytes that
/// aren't UTF-8 are replaced, so one bad line can't stop the reading.
pub fn read_new_lines(path: &Path, offset: &mut u64) -> Option<String> {
    let len = fs::metadata(path).ok()?.len();
    if len < *offset {
        // Truncated or replaced: start again from the top.
        *offset = 0;
    }
    if len == *offset {
        return None;
    }
    let mut f = fs::File::open(path).ok()?;
    f.seek(SeekFrom::Start(*offset)).ok()?;
    let mut bytes = Vec::new();
    f.take(len - *offset).read_to_end(&mut bytes).ok()?;
    let end = bytes.iter().rposition(|&b| b == b'\n')? + 1;
    *offset += end as u64;
    bytes.truncate(end);
    Some(
        String::from_utf8(bytes)
            .unwrap_or_else(|e| String::from_utf8_lossy(e.as_bytes()).into_owned()),
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    #[test]
    fn walks_project_folders_and_their_session_transcripts() {
        let tmp = tempfile::TempDir::new().unwrap();
        let projects = tmp.path();
        let app = projects.join("C--dev-app");
        fs::create_dir_all(app.join("s1").join("subagents")).unwrap();
        fs::write(app.join("s1.jsonl"), "{}\n").unwrap();
        fs::write(app.join("s1").join("subagents").join("a.jsonl"), "{}\n").unwrap();
        fs::write(app.join("notes.txt"), "").unwrap();
        fs::write(projects.join("stray.jsonl"), "").unwrap();

        let dirs: Vec<_> = project_dirs(projects).unwrap().collect();
        assert_eq!(dirs, vec![("C--dev-app".to_string(), app.clone())]);
        // Only the transcripts directly in the folder, not files in subfolders or of other kinds.
        let sessions: Vec<_> = session_files(&app).unwrap().collect();
        assert_eq!(sessions, vec![("s1".to_string(), app.join("s1.jsonl"))]);

        assert_eq!(find_session(projects, "s1"), Some(app.join("s1.jsonl")));
        assert_eq!(find_session(projects, "missing"), None);
    }

    #[test]
    fn new_lines_survive_bad_bytes_and_wait_for_whole_lines() {
        let tmp = tempfile::TempDir::new().unwrap();
        let path = tmp.path().join("hook-events.jsonl");
        let append = |bytes: &[u8]| {
            let mut f = fs::OpenOptions::new()
                .create(true)
                .append(true)
                .open(&path)
                .unwrap();
            f.write_all(bytes).unwrap();
        };
        let mut offset = 0;

        // Not UTF-8 (a "–" written in cp1252), then a good line: both come through.
        append(b"{\"prompt\":\"1\x96 3\"}\n{\"session_id\":\"a\"}\n");
        let lines = read_new_lines(&path, &mut offset).unwrap();
        assert_eq!(lines.lines().nth(1), Some(r#"{"session_id":"a"}"#));

        // A line still being written waits until its newline arrives.
        append(b"{\"session_id\":");
        assert_eq!(read_new_lines(&path, &mut offset), None);
        append(b"\"b\"}\n");
        assert_eq!(
            read_new_lines(&path, &mut offset).as_deref(),
            Some("{\"session_id\":\"b\"}\n")
        );

        // A truncated file is read again from the top.
        fs::write(&path, "{}\n").unwrap();
        assert_eq!(read_new_lines(&path, &mut offset).as_deref(), Some("{}\n"));
    }
}
