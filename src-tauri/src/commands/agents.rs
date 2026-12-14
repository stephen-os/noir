use crate::domain::saved_agents::{self, Agent, AgentRun};
use crate::infra::db::{self, Database};
use crate::infra::{paths, process, settings_file};
use anyhow::Result;
use chrono;
use log::{debug, error, info, warn};
use rusqlite::{params, Connection};
use serde_json::Value as JsonValue;
use std::process::Stdio;
use std::sync::Mutex;
use tauri::ipc::Channel;
use tauri::{AppHandle, Manager, State};
// Sidecar support removed; using system binary execution only
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader as TokioBufReader};
use tokio::process::Command;

/// What a run sends over the Channel passed to `execute_agent`. Being a Channel,
/// nothing sent before the frontend starts reading is lost.
#[derive(Clone, serde::Serialize, specta::Type)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum RunEvent {
    /// A line of `claude -p --output-format stream-json` output.
    Output { line: String },
    /// A line claude wrote to stderr.
    Error { line: String },
    /// The run ended: `completed`, `failed` or `cancelled`.
    Finished { status: String },
}

/// The run's status in the database (`running` until something ends it).
fn run_status(db_path: &std::path::Path, run_id: i64) -> String {
    Connection::open(db_path)
        .and_then(|conn| {
            conn.query_row(
                "SELECT status FROM agent_runs WHERE id = ?1",
                params![run_id],
                |row| row.get::<_, String>(0),
            )
        })
        .unwrap_or_else(|_| "failed".to_string())
}

/// The `claude` executable noir uses (the one picked in Preferences, or found).
/// Finding it can run `where` and `claude --version`, so it runs off the async runtime.
async fn find_claude_binary(app_handle: &AppHandle) -> Result<String, String> {
    let stored = app_handle
        .state::<crate::domain::prefs::SharedPrefs>()
        .get()
        .claude_binary_path;
    super::blocking("find claude", move || {
        crate::domain::claude_binary::find_claude_binary(stored.as_deref())
    })
    .await
}

/// Read JSONL content from a session file
pub async fn read_session_jsonl(session_id: &str, project_path: &str) -> Result<String, String> {
    let claude_dir = paths::claude_projects_dir()?;

    // Encode project path to match Claude Code's directory naming
    let session_file = crate::domain::projects::path_decode::session_jsonl_path(
        &claude_dir,
        project_path,
        session_id,
    );

    if !session_file.exists() {
        return Err(format!(
            "Session file not found: {}",
            session_file.display()
        ));
    }

    match tokio::fs::read_to_string(&session_file).await {
        Ok(content) => Ok(content),
        Err(e) => Err(format!("Failed to read session file: {}", e)),
    }
}

/// Execute a CC agent with streaming output
#[tauri::command]
pub async fn execute_agent(
    app: AppHandle,
    agent_id: i64,
    project_path: String,
    task: String,
    model: Option<String>,
    on_event: Channel<RunEvent>,
    db: State<'_, Database>,
    registry: State<'_, crate::process::ProcessRegistryState>,
) -> Result<i64, String> {
    info!("Executing agent {} with task: {}", agent_id, task);

    // Get the agent from database
    let agent = {
        let conn = db.0.lock().map_err(|e| e.to_string())?;
        saved_agents::get(&conn, agent_id)?
    };
    let execution_model = model.unwrap_or(agent.model.clone());

    // Create .claude/settings.json with agent hooks if it doesn't exist
    if let Some(hooks_json) = &agent.hooks {
        let settings_path = std::path::Path::new(&project_path)
            .join(".claude")
            .join("settings.json");
        if !settings_path.exists() {
            let hooks: serde_json::Value = serde_json::from_str(hooks_json)
                .map_err(|e| format!("Failed to parse agent hooks: {}", e))?;
            settings_file::update(&settings_path, |settings| {
                settings.insert("hooks".to_string(), hooks);
                Ok(())
            })?;
            info!(
                "Created settings.json with agent hooks at: {:?}",
                settings_path
            );
        } else {
            info!("settings.json already exists at: {:?}", settings_path);
        }
    }

    // Create a new run record
    let run_id = {
        let conn = db.0.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO agent_runs (agent_id, agent_name, agent_icon, task, model, project_path, session_id) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![agent_id, agent.name, agent.icon, task, execution_model, project_path, ""],
        )
        .map_err(|e| e.to_string())?;
        conn.last_insert_rowid()
    };

    // Find Claude binary
    info!("Running agent '{}'", agent.name);
    let claude_path = match find_claude_binary(&app).await {
        Ok(path) => path,
        Err(e) => {
            error!("Failed to find claude binary: {}", e);
            return Err(e);
        }
    };

    let prompt_file = system_prompt_file(run_id);
    std::fs::write(&prompt_file, &agent.system_prompt)
        .map_err(|e| format!("Couldn't write the system prompt for the run: {e}"))?;
    let args = run_args(&prompt_file, &execution_model);

    // Always use system binary execution (sidecar removed)
    spawn_agent_system(
        app,
        run_id,
        agent_id,
        agent.name.clone(),
        claude_path,
        args,
        project_path,
        task,
        execution_model,
        on_event,
        db,
        registry,
    )
    .await
}

/// The file a run's system prompt is passed in, removed when the run's output ends.
///
/// The prompts go in a file and on stdin rather than as arguments: with an npm
/// install `claude` is `claude.cmd`, and an argument to a batch file can't hold a
/// newline (Rust refuses to start it), so a multi-line prompt couldn't run.
fn system_prompt_file(run_id: i64) -> std::path::PathBuf {
    std::env::temp_dir().join(format!("noir-run-{run_id}-system-prompt.md"))
}

/// A run's arguments. The task isn't one of them: it goes in on stdin ([`send_task`]).
fn run_args(system_prompt_file: &std::path::Path, model: &str) -> Vec<String> {
    vec![
        "-p".to_string(),
        "--system-prompt-file".to_string(),
        system_prompt_file.to_string_lossy().into_owned(),
        "--model".to_string(),
        model.to_string(),
        "--output-format".to_string(),
        "stream-json".to_string(),
        "--verbose".to_string(),
        "--dangerously-skip-permissions".to_string(),
    ]
}

/// Writes the task to the run's stdin and closes it, which ends the prompt.
fn send_task(child: &mut tokio::process::Child, task: String) {
    if let Some(mut stdin) = child.stdin.take() {
        tokio::spawn(async move {
            if let Err(e) = stdin.write_all(task.as_bytes()).await {
                error!("Couldn't send the task to Claude: {e}");
            }
        });
    }
}

/// Creates a system binary command for agent execution
fn create_agent_system_command(
    claude_path: &str,
    args: Vec<String>,
    project_path: &str,
) -> Command {
    let mut cmd = process::command(claude_path);

    // Add all arguments
    for arg in args {
        cmd.arg(arg);
    }

    cmd.current_dir(project_path)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    cmd
}

/// Spawn agent using system binary command
async fn spawn_agent_system(
    app: AppHandle,
    run_id: i64,
    agent_id: i64,
    agent_name: String,
    claude_path: String,
    args: Vec<String>,
    project_path: String,
    task: String,
    execution_model: String,
    on_event: Channel<RunEvent>,
    db: State<'_, Database>,
    registry: State<'_, crate::process::ProcessRegistryState>,
) -> Result<i64, String> {
    // Build the command
    let mut cmd = create_agent_system_command(&claude_path, args, &project_path);

    // Spawn the process
    info!("🚀 Spawning Claude system process...");
    let mut child = cmd.spawn().map_err(|e| {
        error!("❌ Failed to spawn Claude process: {}", e);
        let _ = std::fs::remove_file(system_prompt_file(run_id));
        format!("Failed to spawn Claude: {}", e)
    })?;
    send_task(&mut child, task.clone());

    // Get the PID and register the process
    let pid = child.id().unwrap_or(0);
    let now = chrono::Utc::now().to_rfc3339();
    info!("✅ Claude process spawned successfully with PID: {}", pid);

    // Update the database with PID and status
    {
        let conn = db.0.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "UPDATE agent_runs SET status = 'running', pid = ?1, process_started_at = ?2 WHERE id = ?3",
            params![pid as i64, now, run_id],
        ).map_err(|e| e.to_string())?;
        info!("📝 Updated database with running status and PID");
    }

    // Get stdout and stderr
    let stdout = child.stdout.take().ok_or("Failed to get stdout")?;
    let stderr = child.stderr.take().ok_or("Failed to get stderr")?;
    info!("📡 Set up stdout/stderr readers");

    // Create readers
    let stdout_reader = TokioBufReader::new(stdout);
    let stderr_reader = TokioBufReader::new(stderr);

    // Create variables we need for the spawned tasks
    let db_path = db::path(&app)?;

    // Shared state for collecting session ID and live output
    let session_id = std::sync::Arc::new(Mutex::new(String::new()));
    let live_output = std::sync::Arc::new(Mutex::new(String::new()));
    let start_time = std::time::Instant::now();

    // Spawn tasks to read stdout and stderr
    let output_channel = on_event.clone();
    let session_id_clone = session_id.clone();
    let live_output_clone = live_output.clone();
    let registry_clone = registry.0.clone();
    let first_output = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
    let first_output_clone = first_output.clone();
    let db_path_for_stdout = db_path.clone(); // Clone the db_path for the stdout task

    let stdout_task = tokio::spawn(async move {
        info!("📖 Starting to read Claude stdout...");
        let mut lines = stdout_reader.lines();
        let mut line_count = 0;

        while let Ok(Some(line)) = lines.next_line().await {
            line_count += 1;

            // Log first output
            if !first_output_clone.load(std::sync::atomic::Ordering::Relaxed) {
                info!(
                    "🎉 First output received from Claude process! Line: {}",
                    line
                );
                first_output_clone.store(true, std::sync::atomic::Ordering::Relaxed);
            }

            if line_count <= 5 {
                info!("stdout[{}]: {}", line_count, line);
            } else {
                debug!("stdout[{}]: {}", line_count, line);
            }

            // Store live output in both local buffer and registry
            if let Ok(mut output) = live_output_clone.lock() {
                output.push_str(&line);
                output.push('\n');
            }

            // Also store in process registry for cross-session access
            let _ = registry_clone.append_live_output(run_id, &line);

            // Extract session ID from JSONL output
            if let Ok(json) = serde_json::from_str::<JsonValue>(&line) {
                // Claude Code uses "session_id" (underscore), not "sessionId"
                if json.get("type").and_then(|t| t.as_str()) == Some("system")
                    && json.get("subtype").and_then(|s| s.as_str()) == Some("init")
                {
                    if let Some(sid) = json.get("session_id").and_then(|s| s.as_str()) {
                        if let Ok(mut current_session_id) = session_id_clone.lock() {
                            if current_session_id.is_empty() {
                                *current_session_id = sid.to_string();
                                info!("🔑 Extracted session ID: {}", sid);

                                // Update database immediately with session ID
                                if let Ok(conn) = Connection::open(&db_path_for_stdout) {
                                    match conn.execute(
                                        "UPDATE agent_runs SET session_id = ?1 WHERE id = ?2",
                                        params![sid, run_id],
                                    ) {
                                        Ok(rows) => {
                                            if rows > 0 {
                                                info!("✅ Updated agent run {} with session ID immediately", run_id);
                                            }
                                        }
                                        Err(e) => {
                                            error!(
                                                "❌ Failed to update session ID immediately: {}",
                                                e
                                            );
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }

            let _ = output_channel.send(RunEvent::Output { line });
        }

        info!(
            "📖 Finished reading Claude stdout. Total lines: {}",
            line_count
        );
        // The output ends when the process does, so its system prompt file is done with.
        let _ = std::fs::remove_file(system_prompt_file(run_id));
    });

    let error_channel = on_event.clone();
    let first_error = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
    let first_error_clone = first_error.clone();

    let stderr_task = tokio::spawn(async move {
        info!("📖 Starting to read Claude stderr...");
        let mut lines = stderr_reader.lines();
        let mut error_count = 0;

        while let Ok(Some(line)) = lines.next_line().await {
            error_count += 1;

            // Log first error
            if !first_error_clone.load(std::sync::atomic::Ordering::Relaxed) {
                warn!("⚠️ First error output from Claude process! Line: {}", line);
                first_error_clone.store(true, std::sync::atomic::Ordering::Relaxed);
            }

            error!("stderr[{}]: {}", error_count, line);
            let _ = error_channel.send(RunEvent::Error { line });
        }

        if error_count > 0 {
            warn!(
                "📖 Finished reading Claude stderr. Total error lines: {}",
                error_count
            );
        } else {
            info!("📖 Finished reading Claude stderr. No errors.");
        }
    });

    // Register the process in the registry for live output tracking (after stdout/stderr setup)
    registry
        .0
        .register_process(
            run_id,
            agent_id,
            agent_name,
            pid,
            project_path.clone(),
            task.clone(),
            execution_model.clone(),
            child,
        )
        .map_err(|e| format!("Failed to register process: {}", e))?;
    info!("📋 Registered process in registry");

    let db_path_for_monitor = db_path.clone(); // Clone for the monitor task
    let registry_for_monitor = registry.0.clone();

    // Monitor process status and wait for completion
    tokio::spawn(async move {
        info!("🕐 Starting process monitoring...");

        // Wait for first output with timeout
        for i in 0..300 {
            // 30 seconds (300 * 100ms)
            // Output arrived, or the process already ended (stopped, or it failed at once).
            if first_output.load(std::sync::atomic::Ordering::Relaxed) || stdout_task.is_finished()
            {
                info!(
                    "✅ Output detected after {}ms, continuing normal execution",
                    i * 100
                );
                break;
            }

            if i == 299 {
                warn!("⏰ TIMEOUT: No output from Claude process after 30 seconds");
                warn!("💡 This usually means:");
                warn!("   1. Claude process is waiting for user input");
                warn!("   3. Claude failed to initialize but didn't report an error");
                warn!("   4. Network connectivity issues");
                warn!("   5. Authentication issues (API key not found/invalid)");

                // Process timed out - kill it via PID
                warn!(
                    "🔍 Process likely stuck waiting for input, attempting to kill PID: {}",
                    pid
                );
                match process::kill_tree(pid) {
                    Ok(true) => warn!("Killed the stuck process"),
                    Ok(false) => warn!("taskkill could not kill PID {}", pid),
                    Err(e) => warn!("Error killing process: {}", e),
                }

                // Update database
                if let Ok(conn) = Connection::open(&db_path_for_monitor) {
                    let _ = conn.execute(
                        "UPDATE agent_runs SET status = 'failed', completed_at = CURRENT_TIMESTAMP WHERE id = ?1 AND status = 'running'",
                        params![run_id],
                    );
                }

                let _ = on_event.send(RunEvent::Finished {
                    status: run_status(&db_path_for_monitor, run_id),
                });
                let _ = registry_for_monitor.unregister_process(run_id);
                return;
            }

            tokio::time::sleep(tokio::time::Duration::from_millis(100)).await;
        }

        // Wait for reading tasks to complete
        info!("⏳ Waiting for stdout/stderr reading to complete...");
        let _ = stdout_task.await;
        let _ = stderr_task.await;

        let duration_ms = start_time.elapsed().as_millis() as i64;
        info!("⏱️ Process execution took {} ms", duration_ms);

        // Get the session ID that was extracted
        let extracted_session_id = if let Ok(sid) = session_id.lock() {
            sid.clone()
        } else {
            String::new()
        };

        // Wait for process completion and update status
        info!("✅ Claude process execution monitoring complete");

        // Update the run record with session ID and mark as completed - open a new connection
        if let Ok(conn) = Connection::open(&db_path_for_monitor) {
            info!(
                "🔄 Updating database with extracted session ID: {}",
                extracted_session_id
            );
            // A run that was stopped keeps its `cancelled` status.
            let _ = conn.execute(
                "UPDATE agent_runs SET status = 'completed', completed_at = CURRENT_TIMESTAMP WHERE id = ?1 AND status = 'running'",
                params![run_id],
            );
            match conn.execute(
                "UPDATE agent_runs SET session_id = ?1 WHERE id = ?2",
                params![extracted_session_id, run_id],
            ) {
                Ok(rows_affected) => {
                    if rows_affected > 0 {
                        info!(
                            "✅ Successfully updated agent run {} with session ID: {}",
                            run_id, extracted_session_id
                        );
                    } else {
                        warn!(
                            "⚠️ No rows affected when updating agent run {} with session ID",
                            run_id
                        );
                    }
                }
                Err(e) => {
                    error!(
                        "❌ Failed to update agent run {} with session ID: {}",
                        run_id, e
                    );
                }
            }
        } else {
            error!(
                "❌ Failed to open database to update session ID for run {}",
                run_id
            );
        }

        // The run is over. Once its transcript exists, get_session_output reads that,
        // so drop the run and its buffered output; without one, keep the buffer.
        if !extracted_session_id.is_empty() {
            let _ = registry_for_monitor.unregister_process(run_id);
        }

        let _ = on_event.send(RunEvent::Finished {
            status: run_status(&db_path_for_monitor, run_id),
        });
    });

    Ok(run_id)
}

/// Kill a running agent session
#[tauri::command]
pub async fn kill_agent_session(
    db: State<'_, Database>,
    registry: State<'_, crate::process::ProcessRegistryState>,
    run_id: i64,
) -> Result<bool, String> {
    info!("Attempting to kill agent session {}", run_id);

    // Marked cancelled first, so the run's monitor, seeing the output end, doesn't
    // record it as completed.
    let updated = {
        let conn = db.0.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "UPDATE agent_runs SET status = 'cancelled', completed_at = CURRENT_TIMESTAMP WHERE id = ?1 AND status = 'running'",
            params![run_id],
        )
        .map_err(|e| e.to_string())?
    };

    // Only a run this noir started is in the registry, so only it is killed. The pid
    // stored for an older run (one noir quit or crashed during) may by now belong
    // to an unrelated program, so that run is just marked cancelled above.
    let killed_via_registry = match registry.0.kill_process(run_id).await {
        Ok(success) => {
            if success {
                info!("Successfully killed process {} via registry", run_id);
                true
            } else {
                warn!("Process {} not found in registry", run_id);
                false
            }
        }
        Err(e) => {
            warn!("Failed to kill process {} via registry: {}", run_id, e);
            false
        }
    };

    Ok(updated > 0 || killed_via_registry)
}

/// Get real-time output for a running session by reading its JSONL file with live output fallback
#[tauri::command]
pub async fn get_session_output(
    db: State<'_, Database>,
    registry: State<'_, crate::process::ProcessRegistryState>,
    run_id: i64,
) -> Result<String, String> {
    let run = {
        let conn = db.0.lock().map_err(|e| e.to_string())?;
        saved_agents::get_run(&conn, run_id)?
    };

    // If no session ID yet, try to get live output from registry
    if run.session_id.is_empty() {
        let live_output = registry.0.get_live_output(run_id)?;
        if !live_output.is_empty() {
            return Ok(live_output);
        }
        return Ok(String::new());
    }

    // Get the Claude directory
    let claude_dir = paths::claude_dir()?;

    // Find the correct project directory by searching for the session file
    let projects_dir = claude_dir.join("projects");

    // Check if projects directory exists
    if !projects_dir.exists() {
        log::error!("Projects directory not found at: {:?}", projects_dir);
        return Err("Projects directory not found".to_string());
    }

    // Search for the session file in all project directories
    let mut session_file_path = None;
    log::info!(
        "Searching for session file {} in all project directories",
        run.session_id
    );

    if let Ok(entries) = std::fs::read_dir(&projects_dir) {
        for entry in entries.filter_map(Result::ok) {
            let path = entry.path();
            if path.is_dir() {
                let dir_name = path.file_name().unwrap_or_default().to_string_lossy();
                log::debug!("Checking project directory: {}", dir_name);

                let potential_session_file = path.join(format!("{}.jsonl", run.session_id));
                if potential_session_file.exists() {
                    log::info!("Found session file at: {:?}", potential_session_file);
                    session_file_path = Some(potential_session_file);
                    break;
                } else {
                    log::debug!("Session file not found in: {}", dir_name);
                }
            }
        }
    } else {
        log::error!("Failed to read projects directory");
    }

    // If we found the session file, read it
    if let Some(session_path) = session_file_path {
        match tokio::fs::read_to_string(&session_path).await {
            Ok(content) => Ok(content),
            Err(e) => {
                log::error!(
                    "Failed to read session file {}: {}",
                    session_path.display(),
                    e
                );
                // Fallback to live output if file read fails
                let live_output = registry.0.get_live_output(run_id)?;
                Ok(live_output)
            }
        }
    } else {
        // If session file not found, try the old method as fallback
        log::warn!(
            "Session file not found for {}, trying legacy method",
            run.session_id
        );
        match read_session_jsonl(&run.session_id, &run.project_path).await {
            Ok(content) => Ok(content),
            Err(_) => {
                // Final fallback to live output
                let live_output = registry.0.get_live_output(run_id)?;
                Ok(live_output)
            }
        }
    }
}

/// Export agent to file with native dialog
#[tauri::command]
pub async fn export_agent_to_file(
    db: State<'_, Database>,
    id: i64,
    file_path: String,
) -> Result<(), String> {
    // Get the JSON data
    let json_data = {
        let conn = db.0.lock().map_err(|e| e.to_string())?;
        saved_agents::export(&conn, id)?
    };

    // Write to file
    std::fs::write(&file_path, json_data).map_err(|e| format!("Failed to write file: {}", e))?;

    Ok(())
}

/// Import agent from file
#[tauri::command]
pub async fn import_agent_from_file(
    db: State<'_, Database>,
    file_path: String,
) -> Result<Agent, String> {
    // Read the file
    let mut json_data =
        std::fs::read_to_string(&file_path).map_err(|e| format!("Failed to read file: {}", e))?;

    // Normalize potential BOM and whitespace issues
    if json_data.starts_with('\u{feff}') {
        json_data = json_data.trim_start_matches('\u{feff}').to_string();
    }
    // Also trim leading/trailing whitespace to avoid parse surprises
    json_data = json_data.trim().to_string();

    // Import the agent
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    saved_agents::import(&conn, json_data)
}

/// List all agents
#[tauri::command]
pub async fn list_agents(db: State<'_, Database>) -> Result<Vec<Agent>, String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    saved_agents::list(&conn)
}

/// Create a new agent
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn create_agent(
    db: State<'_, Database>,
    name: String,
    icon: String,
    system_prompt: String,
    default_task: Option<String>,
    model: Option<String>,
    enable_file_read: Option<bool>,
    enable_file_write: Option<bool>,
    enable_network: Option<bool>,
    hooks: Option<String>,
) -> Result<Agent, String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    saved_agents::create(
        &conn,
        name,
        icon,
        system_prompt,
        default_task,
        model,
        enable_file_read,
        enable_file_write,
        enable_network,
        hooks,
    )
}

/// Update an existing agent
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn update_agent(
    db: State<'_, Database>,
    id: i64,
    name: String,
    icon: String,
    system_prompt: String,
    default_task: Option<String>,
    model: Option<String>,
    enable_file_read: Option<bool>,
    enable_file_write: Option<bool>,
    enable_network: Option<bool>,
    hooks: Option<String>,
) -> Result<Agent, String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    saved_agents::update(
        &conn,
        id,
        name,
        icon,
        system_prompt,
        default_task,
        model,
        enable_file_read,
        enable_file_write,
        enable_network,
        hooks,
    )
}

/// Delete an agent
#[tauri::command]
pub async fn delete_agent(db: State<'_, Database>, id: i64) -> Result<(), String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    saved_agents::delete(&conn, id)
}

/// List agent runs (optionally filtered by agent_id)
#[tauri::command]
pub async fn list_agent_runs(
    db: State<'_, Database>,
    agent_id: Option<i64>,
) -> Result<Vec<AgentRun>, String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    saved_agents::list_runs(&conn, agent_id)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// An npm install runs claude through `claude.cmd`: a multi-line task and system
    /// prompt must still reach it whole.
    #[tokio::test]
    async fn multi_line_prompts_run_through_a_cmd_shim() {
        let tmp = tempfile::TempDir::new().unwrap();
        // Prints its arguments, then whatever comes in on stdin.
        let shim = tmp.path().join("claude.cmd");
        std::fs::write(&shim, "@echo off\r\necho ARGS %*\r\nmore\r\n").unwrap();
        let prompt_file = tmp.path().join("system-prompt.md");
        std::fs::write(&prompt_file, "You review code.\nBe brief.").unwrap();

        let mut child = create_agent_system_command(
            &shim.to_string_lossy(),
            run_args(&prompt_file, "sonnet"),
            &tmp.path().to_string_lossy(),
        )
        .spawn()
        .expect("a .cmd starts with these arguments");
        send_task(&mut child, "Review the diff.\nThen list the risks.".into());
        let out = child.wait_with_output().await.unwrap();
        let out = String::from_utf8_lossy(&out.stdout);

        assert!(out.contains("--system-prompt-file"), "{out}");
        assert!(out.contains("Review the diff."), "{out}");
        assert!(out.contains("Then list the risks."), "{out}");
    }
}
