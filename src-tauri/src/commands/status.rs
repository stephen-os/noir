//! Agent/session status backbone.
//!
//! Scans `~/.claude/projects` (read-only) for coarse per-session status, overlays
//! hook-fed activity (working / needs you / your turn), and additionally correlates hook
//! events back to a specific noir agent card via the `noir_agent_id` the hooks
//! stamp in (from the `NOIR_AGENT_ID` env var we set per card). Drives the
//! dashboard, per-card highlight, desktop notifications, and the tray badge.

use std::collections::HashMap;
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, State};
use tauri_specta::Event;

use crate::domain::activity::{self, Activity};
use crate::domain::prefs::SharedPrefs;
use crate::domain::projects::path_decode::resolve_project_path;
use crate::domain::projects::titles::custom_title;
use crate::events::{AgentActivity, AgentSession, StatusUpdate};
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
    /// The `~/.claude/projects` folder the transcript is in.
    pub project_id: String,
    /// The directory the session ran in, resolved from that folder (not a lossy decode).
    pub project_path: String,
    pub title: String,
    pub last_modified_ms: u64,
    pub message_count: usize,
    pub state: AgentState,
    /// What its agent is doing, from noir's status hooks; `None` until a hook reports.
    pub activity: Option<Activity>,
}

/// Title and message count of each transcript, keyed by path and recomputed only
/// when the file's modified time or size changes.
type ScanCache = HashMap<PathBuf, (u64, u64, String, usize)>;

#[derive(Default)]
pub struct StatusState {
    /// Per-transcript cache for [`scan_statuses`].
    scan_cache: Arc<Mutex<ScanCache>>,
    /// session_id -> its activity and when it began (the dashboard; all sessions).
    pub activity: Arc<Mutex<HashMap<String, (Activity, u64)>>>,
    /// noir agent card id -> its activity and session (the cards, the tray).
    pub agent_activity: Arc<Mutex<HashMap<String, (Activity, String)>>>,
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
        let project_path = resolve_project_path(&proj_path, &project_name);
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
                _ => (
                    custom_title(&p).unwrap_or_else(|| first_message_title(&p)),
                    count_lines(&p),
                ),
            };
            seen.insert(p.clone(), (modified_ms, len, title.clone(), message_count));
            out.push(SessionStatus {
                session_id,
                project_id: project_name.clone(),
                project_path: project_path.clone(),
                title,
                last_modified_ms: modified_ms,
                message_count,
                state,
                activity: None,
            });
        }
    }
    *cache = seen;
    out.sort_by(|a, b| b.last_modified_ms.cmp(&a.last_modified_ms));
    out
}

/// All session statuses, scanned on the blocking pool, with what the hooks said
/// each one is doing.
async fn snapshot(state: &StatusState) -> Vec<SessionStatus> {
    let cache = state.scan_cache.clone();
    let mut snap = tauri::async_runtime::spawn_blocking(move || scan_statuses(&cache))
        .await
        .unwrap_or_default();
    if let Ok(activity) = state.activity.lock() {
        for s in &mut snap {
            s.activity = activity.get(&s.session_id).map(|(a, _)| *a);
        }
    }
    snap
}

/// Sessions blocked on you whose transcript has since moved on (you answered and
/// they kept working) go back to working, in `state` and `snap`. Returns the
/// cards that changed.
fn release_moved_on(state: &StatusState, snap: &mut [SessionStatus]) -> Vec<String> {
    let mut released_sessions = Vec::new();
    if let Ok(mut activity) = state.activity.lock() {
        for s in snap.iter_mut() {
            if let Some((a, since)) = activity.get_mut(&s.session_id) {
                if *a == Activity::NeedsYou && activity::moved_on(*since, s.last_modified_ms) {
                    *a = Activity::Working;
                    *since = s.last_modified_ms;
                    s.activity = Some(Activity::Working);
                    released_sessions.push(s.session_id.clone());
                }
            }
        }
    }
    let mut released_agents = Vec::new();
    if let Ok(mut agents) = state.agent_activity.lock() {
        for (aid, (a, sid)) in agents.iter_mut() {
            if *a == Activity::NeedsYou && released_sessions.contains(sid) {
                *a = Activity::Working;
                released_agents.push(aid.clone());
            }
        }
    }
    released_agents
}

/// Every Claude session's status, newest first.
#[tauri::command]
pub async fn status_list(state: State<'_, StatusState>) -> Result<Vec<SessionStatus>, String> {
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
/// Cards blocked on you whose session has since moved on go back to working.
pub fn spawn_status_watcher(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        loop {
            if let Some(state) = app.try_state::<StatusState>() {
                let mut snap = snapshot(&state).await;
                let released = release_moved_on(&state, &mut snap);
                for aid in &released {
                    let _ = AgentActivity {
                        agent_id: aid.clone(),
                        activity: Activity::Working,
                    }
                    .emit(&app);
                }
                if !released.is_empty() {
                    refresh_tray(&app, &state);
                }
                let _ = StatusUpdate(snap).emit(&app);
            }
            tokio::time::sleep(Duration::from_secs(SCAN_INTERVAL_SECS)).await;
        }
    });
}

/// The tray badge: how many cards need you, when the tray badge is on.
fn refresh_tray(app: &AppHandle, state: &StatusState) {
    if !app.state::<SharedPrefs>().get().notifications.tray_badge {
        return;
    }
    let count = state
        .agent_activity
        .lock()
        .map(|m| m.values().filter(|(a, _)| *a == Activity::NeedsYou).count())
        .unwrap_or(0);
    update_tray_attention(app, count);
}

/// Watches ~/.noir/hook-events.jsonl and keeps each session's and card's
/// activity (`domain::activity`): emits `agent:activity` + `status:update`, and
/// notifies and updates the tray per the prefs when a card starts needing you
/// or finishes its turn.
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

            let now = now_ms();
            let mut session_changed = false;
            // (agent_id, activity, whether it changed) for each event from a card.
            let mut agent_events: Vec<(String, Activity, bool)> = Vec::new();
            // (agent_id, session_id) pairs seen this batch, for resume + jump.
            let mut session_links: Vec<(String, String)> = Vec::new();
            {
                let mut sessions = state.activity.lock().ok();
                let mut agents = state.agent_activity.lock().ok();
                for line in buf.lines() {
                    let Ok(v) = serde_json::from_str::<serde_json::Value>(line.trim()) else {
                        continue;
                    };
                    let sid = v.get("session_id").and_then(|x| x.as_str()).unwrap_or("");
                    let aid = v
                        .get("noir_agent_id")
                        .and_then(|x| x.as_str())
                        .unwrap_or("");
                    if !aid.is_empty() && !sid.is_empty() {
                        session_links.push((aid.to_string(), sid.to_string()));
                    }
                    let Some(activity) = activity::activity_for(&v) else {
                        continue;
                    };
                    if !sid.is_empty() {
                        if let Some(m) = sessions.as_mut() {
                            m.insert(sid.to_string(), (activity, now));
                            session_changed = true;
                        }
                    }
                    if !aid.is_empty() {
                        if let Some(m) = agents.as_mut() {
                            let before = m.insert(aid.to_string(), (activity, sid.to_string()));
                            let changed = before.map(|(a, _)| a) != Some(activity);
                            agent_events.push((aid.to_string(), activity, changed));
                        }
                    }
                }
            }

            let prefs = app.state::<SharedPrefs>().get().notifications;
            let agent_name = |aid: &str| -> String {
                state
                    .agent_names
                    .lock()
                    .ok()
                    .and_then(|n| n.get(aid).cloned())
                    .unwrap_or_else(|| "An agent".to_string())
            };

            for (aid, sid) in &session_links {
                let _ = AgentSession {
                    agent_id: aid.clone(),
                    session_id: sid.clone(),
                }
                .emit(&app);
            }

            for (aid, activity, changed) in &agent_events {
                let _ = AgentActivity {
                    agent_id: aid.clone(),
                    activity: *activity,
                }
                .emit(&app);
                // One notification per change: a permission prompt sends two events.
                let notice = match activity {
                    Activity::NeedsYou if *changed && prefs.notify_on_attention => {
                        Some(("Noir — agent needs you", "needs your input"))
                    }
                    Activity::YourTurn if *changed && prefs.notify_on_finish => {
                        Some(("Noir — agent finished", "finished its turn"))
                    }
                    _ => None,
                };
                if let Some((title, what)) = notice {
                    let _ = app
                        .notification()
                        .builder()
                        .title(title)
                        .body(format!("{} {what}", agent_name(aid)))
                        .show();
                }
            }

            if !agent_events.is_empty() {
                refresh_tray(&app, &state);
            }

            if session_changed {
                let _ = StatusUpdate(snapshot(&state).await).emit(&app);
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
