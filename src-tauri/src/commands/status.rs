//! Agent/session status backbone.
//!
//! Scans `~/.claude/projects` (read-only) for coarse per-session status, overlays
//! hook-fed "attention" (needs-you) state, and additionally correlates hook
//! events back to a specific noir agent card via the `noir_agent_id` the hooks
//! stamp in (from the `NOIR_AGENT_ID` env var we set per card). Drives the
//! dashboard, per-card highlight, desktop notifications, and the tray badge.

use std::collections::HashMap;
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, State};

use crate::domain::prefs::{NotificationPrefs, SharedPrefs};
use crate::infra::paths;

const ACTIVE_WINDOW_MS: u64 = 15_000;
const SCAN_INTERVAL_SECS: u64 = 4;

#[derive(Clone, Serialize, PartialEq, specta::Type)]
#[serde(rename_all = "lowercase")]
pub enum AgentState {
    Active,
    Idle,
}

#[derive(Clone, Serialize, PartialEq, specta::Type)]
pub struct SessionStatus {
    pub session_id: String,
    pub project: String,
    pub title: String,
    pub last_modified_ms: u64,
    pub message_count: usize,
    pub state: AgentState,
    pub attention: bool,
}

/// Title and message count of each transcript, keyed by path and recomputed only
/// when the file's modified time or size changes.
type ScanCache = HashMap<PathBuf, (u64, u64, String, usize)>;

#[derive(Default)]
pub struct StatusState {
    /// Per-transcript cache for [`scan_statuses`].
    scan_cache: Arc<Mutex<ScanCache>>,
    /// session_id -> needs-attention (drives the dashboard; all sessions).
    pub attention: Arc<Mutex<HashMap<String, bool>>>,
    /// noir agent card id -> needs-attention (drives per-card highlight).
    pub agent_attention: Arc<Mutex<HashMap<String, bool>>>,
    /// noir agent card id -> display name (for notifications).
    pub agent_names: Arc<Mutex<HashMap<String, String>>>,
}

#[derive(Deserialize, specta::Type)]
pub struct AgentInfo {
    pub id: String,
    pub name: String,
}

fn claude_projects_dir() -> Option<PathBuf> {
    paths::claude_projects_dir().ok()
}

fn now_ms() -> u64 {
    use std::time::{SystemTime, UNIX_EPOCH};
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn snippet(s: &str) -> String {
    let t = s.trim().replace('\n', " ");
    if t.chars().count() > 60 {
        format!("{}…", t.chars().take(60).collect::<String>())
    } else {
        t
    }
}

fn first_message_title(path: &Path) -> String {
    use std::io::{BufRead, BufReader};
    if let Ok(file) = std::fs::File::open(path) {
        let reader = BufReader::new(file);
        for line in reader.lines().map_while(Result::ok).take(50) {
            if let Ok(v) = serde_json::from_str::<serde_json::Value>(&line) {
                let content = v.get("message").and_then(|m| m.get("content"));
                if let Some(text) = content.and_then(|c| c.as_str()) {
                    return snippet(text);
                }
                if let Some(arr) = content.and_then(|c| c.as_array()) {
                    for block in arr {
                        if let Some(t) = block.get("text").and_then(|t| t.as_str()) {
                            return snippet(t);
                        }
                    }
                }
            }
        }
    }
    "(session)".to_string()
}

fn count_lines(path: &Path) -> usize {
    use std::io::{BufRead, BufReader};
    std::fs::File::open(path)
        .map(|f| BufReader::new(f).lines().count())
        .unwrap_or(0)
}

/// Every session under ~/.claude/projects, newest first. Reads the files, so call
/// it off the async runtime ([`snapshot`]).
pub fn scan_statuses(cache: &Mutex<ScanCache>) -> Vec<SessionStatus> {
    match claude_projects_dir() {
        Some(projects) => scan_projects(&projects, cache),
        None => Vec::new(),
    }
}

fn scan_projects(projects: &Path, cache: &Mutex<ScanCache>) -> Vec<SessionStatus> {
    let mut out = Vec::new();
    let now = now_ms();
    let Ok(entries) = std::fs::read_dir(projects) else {
        return out;
    };
    let mut cache = cache
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    let mut seen = ScanCache::new();
    for proj in entries.flatten() {
        let proj_path = proj.path();
        if !proj_path.is_dir() {
            continue;
        }
        let project_name = proj_path
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_default();
        let Ok(files) = std::fs::read_dir(&proj_path) else {
            continue;
        };
        for f in files.flatten() {
            let p = f.path();
            if p.extension().and_then(|e| e.to_str()) != Some("jsonl") {
                continue;
            }
            let session_id = p
                .file_stem()
                .map(|s| s.to_string_lossy().to_string())
                .unwrap_or_default();
            let meta = f.metadata().ok();
            let len = meta.as_ref().map(|m| m.len()).unwrap_or(0);
            let modified_ms = meta
                .as_ref()
                .and_then(|m| m.modified().ok())
                .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                .map(|d| d.as_millis() as u64)
                .unwrap_or(0);
            let state = if now.saturating_sub(modified_ms) < ACTIVE_WINDOW_MS {
                AgentState::Active
            } else {
                AgentState::Idle
            };
            let (title, message_count) = match cache.get(&p) {
                Some((m, l, title, count)) if *m == modified_ms && *l == len => {
                    (title.clone(), *count)
                }
                _ => (first_message_title(&p), count_lines(&p)),
            };
            seen.insert(p.clone(), (modified_ms, len, title.clone(), message_count));
            out.push(SessionStatus {
                session_id,
                project: project_name.clone(),
                title,
                last_modified_ms: modified_ms,
                message_count,
                state,
                attention: false,
            });
        }
    }
    *cache = seen;
    out.sort_by(|a, b| b.last_modified_ms.cmp(&a.last_modified_ms));
    out
}

/// All session statuses, scanned on the blocking pool, with the sessions the
/// hooks flagged as needing attention marked.
async fn snapshot(state: &StatusState) -> Vec<SessionStatus> {
    let cache = state.scan_cache.clone();
    let mut snap = tauri::async_runtime::spawn_blocking(move || scan_statuses(&cache))
        .await
        .unwrap_or_default();
    if let Ok(att) = state.attention.lock() {
        for s in &mut snap {
            if let Some(&a) = att.get(&s.session_id) {
                s.attention = a;
            }
        }
    }
    snap
}

#[tauri::command]
pub async fn get_agent_statuses(
    state: State<'_, StatusState>,
) -> Result<Vec<SessionStatus>, String> {
    Ok(snapshot(&state).await)
}

/// Frontend registers the current agent cards so notifications can use their names.
#[tauri::command]
pub fn register_agents(
    state: State<'_, StatusState>,
    agents: Vec<AgentInfo>,
) -> Result<(), String> {
    if let Ok(mut names) = state.agent_names.lock() {
        names.clear();
        for a in agents {
            names.insert(a.id, a.name);
        }
    }
    Ok(())
}

/// Saves the notification preferences to prefs.json.
#[tauri::command]
pub fn set_noir_prefs(
    shared: State<'_, SharedPrefs>,
    prefs: NotificationPrefs,
) -> Result<(), String> {
    shared.update(|p| p.notifications = prefs)?;
    Ok(())
}

/// The notification preferences from prefs.json.
#[tauri::command]
pub fn get_noir_prefs(shared: State<'_, SharedPrefs>) -> Result<NotificationPrefs, String> {
    Ok(shared.get().notifications)
}

fn update_tray_attention(app: &AppHandle, count: usize) {
    if let Some(tray) = app.tray_by_id("main-tray") {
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
            if let Some(icon) = badged_icon(app) {
                let _ = tray.set_icon(Some(icon));
            }
        } else if let Some(icon) = app.default_window_icon().cloned() {
            let _ = tray.set_icon(Some(icon));
        }
    }
}

/// Overlay an amber "needs you" dot (dark-rimmed for contrast) in the
/// lower-right corner of the app icon.
fn badged_icon(app: &AppHandle) -> Option<tauri::image::Image<'static>> {
    let base = app.default_window_icon()?;
    let (w, h) = (base.width(), base.height());
    let mut img = image::RgbaImage::from_raw(w, h, base.rgba().to_vec())?;
    let r = ((w.min(h) as f32) * 0.30) as i32;
    let cx = w as i32 - r - 2;
    let cy = h as i32 - r - 2;
    for y in (cy - r).max(0)..(cy + r).min(h as i32) {
        for x in (cx - r).max(0)..(cx + r).min(w as i32) {
            let (dx, dy) = (x - cx, y - cy);
            let d2 = dx * dx + dy * dy;
            if d2 <= r * r {
                let px = if d2 >= (r - 1) * (r - 1) {
                    image::Rgba([0x10, 0x10, 0x12, 0xff])
                } else {
                    image::Rgba([0xf5, 0x9e, 0x0b, 0xff])
                };
                img.put_pixel(x as u32, y as u32, px);
            }
        }
    }
    Some(tauri::image::Image::new_owned(img.into_raw(), w, h))
}

/// Periodic scanner: refreshes status every few seconds and emits `status:update`.
pub fn spawn_status_watcher(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        loop {
            if let Some(state) = app.try_state::<StatusState>() {
                let snapshot = snapshot(&state).await;
                let _ = app.emit("status:update", &snapshot);
            }
            tokio::time::sleep(Duration::from_secs(SCAN_INTERVAL_SECS)).await;
        }
    });
}

/// Watches ~/.noir/hook-events.jsonl and drives needs-you state: updates session
/// attention (dashboard) and per-agent attention (cards), emits `agent:attention`
/// + `status:update`, and fires notifications / updates the tray per prefs.
pub fn spawn_hook_watcher(app: AppHandle) {
    use tauri_plugin_notification::NotificationExt;
    tauri::async_runtime::spawn(async move {
        let path = match paths::noir_hook_events_file() {
            Ok(path) => path,
            Err(_) => return,
        };
        let mut offset: u64 = std::fs::metadata(&path).map(|m| m.len()).unwrap_or(0);
        loop {
            tokio::time::sleep(Duration::from_millis(600)).await;
            let len = match std::fs::metadata(&path) {
                Ok(m) => m.len(),
                Err(_) => continue,
            };
            if len < offset {
                offset = 0;
            }
            if len == offset {
                continue;
            }
            let mut buf = String::new();
            {
                let mut f = match std::fs::File::open(&path) {
                    Ok(f) => f,
                    Err(_) => continue,
                };
                if f.seek(SeekFrom::Start(offset)).is_err() {
                    continue;
                }
                if f.read_to_string(&mut buf).is_err() {
                    continue;
                }
            }
            offset = len;

            let Some(state) = app.try_state::<StatusState>() else {
                continue;
            };

            let mut session_changed = false;
            let mut agent_events: Vec<(String, bool)> = Vec::new();
            // (agent_id, session_id) pairs seen this batch, for resume + jump.
            let mut session_links: Vec<(String, String)> = Vec::new();
            // Agent ids that finished their turn this batch (Stop/SubagentStop).
            let mut finished_agents: Vec<String> = Vec::new();
            {
                let mut sess_att = state.attention.lock().ok();
                let mut agent_att = state.agent_attention.lock().ok();
                for line in buf.lines() {
                    let line = line.trim();
                    if line.is_empty() {
                        continue;
                    }
                    let Ok(v) = serde_json::from_str::<serde_json::Value>(line) else {
                        continue;
                    };
                    let event = v
                        .get("hook_event_name")
                        .and_then(|x| x.as_str())
                        .unwrap_or("");
                    let needs = match event {
                        "Notification" => true,
                        "Stop" | "SubagentStop" | "UserPromptSubmit" | "PreToolUse" => false,
                        _ => continue,
                    };
                    let sid = v.get("session_id").and_then(|x| x.as_str()).unwrap_or("");
                    if !sid.is_empty() {
                        if let Some(a) = sess_att.as_mut() {
                            a.insert(sid.to_string(), needs);
                            session_changed = true;
                        }
                    }
                    if let Some(aid) = v.get("noir_agent_id").and_then(|x| x.as_str()) {
                        if !aid.is_empty() {
                            if let Some(a) = agent_att.as_mut() {
                                a.insert(aid.to_string(), needs);
                            }
                            agent_events.push((aid.to_string(), needs));
                            if !sid.is_empty() {
                                session_links.push((aid.to_string(), sid.to_string()));
                            }
                            if event == "Stop" || event == "SubagentStop" {
                                finished_agents.push(aid.to_string());
                            }
                        }
                    }
                }
            }

            let prefs = app.state::<SharedPrefs>().get().notifications;

            // Name lookup used by both attention and finish notifications.
            let agent_name = |aid: &str| -> String {
                state
                    .agent_names
                    .lock()
                    .ok()
                    .and_then(|n| n.get(aid).cloned())
                    .unwrap_or_else(|| "An agent".to_string())
            };

            for (aid, sid) in &session_links {
                let _ = app.emit(
                    "agent:session",
                    serde_json::json!({ "agentId": aid, "sessionId": sid }),
                );
            }

            for (aid, needs) in &agent_events {
                let _ = app.emit(
                    "agent:attention",
                    serde_json::json!({ "agentId": aid, "needs": needs }),
                );
                if *needs && prefs.notify_on_attention {
                    let _ = app
                        .notification()
                        .builder()
                        .title("Noir — agent needs you")
                        .body(format!("{} needs your input", agent_name(aid)))
                        .show();
                }
            }

            if prefs.notify_on_finish {
                for aid in &finished_agents {
                    let _ = app
                        .notification()
                        .builder()
                        .title("Noir — agent finished")
                        .body(format!("{} finished its turn", agent_name(aid)))
                        .show();
                }
            }

            if prefs.tray_badge && !agent_events.is_empty() {
                let count = state
                    .agent_attention
                    .lock()
                    .map(|m| m.values().filter(|&&b| b).count())
                    .unwrap_or(0);
                update_tray_attention(&app, count);
            }

            if session_changed {
                let snapshot = snapshot(&state).await;
                let _ = app.emit("status:update", &snapshot);
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    fn write_session(dir: &Path, lines: &[&str]) {
        let mut f = std::fs::File::create(dir.join("s1.jsonl")).unwrap();
        for l in lines {
            writeln!(f, "{l}").unwrap();
        }
    }

    #[test]
    fn scan_reads_title_and_count_and_rereads_changed_files() {
        let tmp = tempfile::TempDir::new().unwrap();
        let proj = tmp.path().join("C--work-app");
        std::fs::create_dir_all(&proj).unwrap();
        let first = r#"{"message":{"role":"user","content":"Fix the build"}}"#;
        write_session(&proj, &[first, "{}"]);

        let cache = Mutex::new(ScanCache::new());
        let s = &scan_projects(tmp.path(), &cache)[0];
        assert_eq!(
            (s.session_id.as_str(), s.title.as_str(), s.message_count),
            ("s1", "Fix the build", 2)
        );

        // A changed file (here: a different size) is read again, not served from the cache.
        write_session(&proj, &[first, "{}", "{}"]);
        assert_eq!(scan_projects(tmp.path(), &cache)[0].message_count, 3);
    }

    #[test]
    fn scan_forgets_deleted_transcripts() {
        let tmp = tempfile::TempDir::new().unwrap();
        let proj = tmp.path().join("p");
        std::fs::create_dir_all(&proj).unwrap();
        write_session(&proj, &["{}"]);
        let cache = Mutex::new(ScanCache::new());
        assert_eq!(scan_projects(tmp.path(), &cache).len(), 1);
        std::fs::remove_file(proj.join("s1.jsonl")).unwrap();
        assert!(scan_projects(tmp.path(), &cache).is_empty());
        assert!(cache.lock().unwrap().is_empty());
    }
}
