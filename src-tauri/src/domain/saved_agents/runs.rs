//! A saved agent's runs in `agent_runs`, and every change to their status:
//! `pending` when created, `running` once claude starts, then one of
//! `completed`, `failed` or `cancelled`. Only a running run can end, so the
//! first ending wins (Stop marks it cancelled before the run's output ends).

use rusqlite::{params, Connection};

use super::Agent;

/// How a run ended.
#[derive(Clone, Copy)]
pub enum RunEnd {
    Completed,
    Failed,
    Cancelled,
}

impl RunEnd {
    fn status(self) -> &'static str {
        match self {
            RunEnd::Completed => "completed",
            RunEnd::Failed => "failed",
            RunEnd::Cancelled => "cancelled",
        }
    }
}

/// Records a new, pending run and returns its id.
pub fn insert(
    conn: &Connection,
    agent: &Agent,
    task: &str,
    model: &str,
    project_path: &str,
) -> Result<i64, String> {
    conn.execute(
        "INSERT INTO agent_runs (agent_id, agent_name, agent_icon, task, model, project_path, session_id)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, '')",
        params![agent.id, agent.name, agent.icon, task, model, project_path],
    )
    .map_err(|e| e.to_string())?;
    Ok(conn.last_insert_rowid())
}

/// claude started for the run, as process `pid`.
pub fn mark_running(conn: &Connection, id: i64, pid: u32) -> Result<(), String> {
    conn.execute(
        "UPDATE agent_runs SET status = 'running', pid = ?1, process_started_at = ?2 WHERE id = ?3",
        params![pid as i64, chrono::Utc::now().to_rfc3339(), id],
    )
    .map(|_| ())
    .map_err(|e| e.to_string())
}

/// The Claude session the run's transcript is in.
pub fn set_session_id(conn: &Connection, id: i64, session_id: &str) -> Result<(), String> {
    conn.execute(
        "UPDATE agent_runs SET session_id = ?1 WHERE id = ?2",
        params![session_id, id],
    )
    .map(|_| ())
    .map_err(|e| e.to_string())
}

/// Ends a running run. Returns false when it wasn't running, e.g. already stopped.
pub fn finish(conn: &Connection, id: i64, end: RunEnd) -> Result<bool, String> {
    conn.execute(
        "UPDATE agent_runs SET status = ?1, completed_at = CURRENT_TIMESTAMP
         WHERE id = ?2 AND status = 'running'",
        params![end.status(), id],
    )
    .map(|changed| changed > 0)
    .map_err(|e| e.to_string())
}

/// The run's status, or None when it can't be read.
pub fn status(conn: &Connection, id: i64) -> Option<String> {
    conn.query_row(
        "SELECT status FROM agent_runs WHERE id = ?1",
        params![id],
        |row| row.get(0),
    )
    .ok()
}

/// At startup, marks runs still "running" or "pending" as failed: noir quit or
/// crashed during them, or they never started, and no process of theirs is
/// tracked any more. Returns how many there were.
pub fn fail_interrupted(conn: &Connection) -> Result<usize, String> {
    conn.execute(
        "UPDATE agent_runs SET status = 'failed', completed_at = CURRENT_TIMESTAMP
         WHERE status IN ('running', 'pending')",
        [],
    )
    .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn db_with_agent() -> (Connection, Agent) {
        let conn = Connection::open_in_memory().unwrap();
        crate::infra::db::migrate(&conn).unwrap();
        let agent = super::super::create(
            &conn,
            "Reviewer".into(),
            "bot".into(),
            "You review code.".into(),
            None,
            None,
            None,
            None,
            None,
            None,
        )
        .unwrap();
        (conn, agent)
    }

    #[test]
    fn a_run_goes_from_pending_to_running_to_one_ending() {
        let (conn, agent) = db_with_agent();
        let id = insert(&conn, &agent, "Review", "sonnet", "C:\\x").unwrap();
        assert_eq!(status(&conn, id).as_deref(), Some("pending"));
        assert!(
            !finish(&conn, id, RunEnd::Completed).unwrap(),
            "not running yet"
        );

        mark_running(&conn, id, 42).unwrap();
        set_session_id(&conn, id, "s1").unwrap();
        assert!(finish(&conn, id, RunEnd::Cancelled).unwrap());
        // The output ending afterwards doesn't overwrite the stop.
        assert!(!finish(&conn, id, RunEnd::Completed).unwrap());
        assert_eq!(status(&conn, id).as_deref(), Some("cancelled"));
    }

    #[test]
    fn runs_interrupted_by_a_restart_are_marked_failed() {
        let (conn, agent) = db_with_agent();
        let pending = insert(&conn, &agent, "t", "sonnet", "C:\\x").unwrap();
        let running = insert(&conn, &agent, "t", "sonnet", "C:\\x").unwrap();
        mark_running(&conn, running, 1).unwrap();
        let done = insert(&conn, &agent, "t", "sonnet", "C:\\x").unwrap();
        mark_running(&conn, done, 2).unwrap();
        finish(&conn, done, RunEnd::Completed).unwrap();

        assert_eq!(fail_interrupted(&conn).unwrap(), 2);
        assert_eq!(status(&conn, pending).as_deref(), Some("failed"));
        assert_eq!(status(&conn, running).as_deref(), Some("failed"));
        assert_eq!(status(&conn, done).as_deref(), Some("completed"));
    }
}
