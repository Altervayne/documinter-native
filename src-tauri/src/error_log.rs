// The error log on disk: one JSON line per entry in the app's log folder (never the working folder, which may
// be synced or shared). The frontend appends each new or updated entry; an entry written again keeps its id, and
// the newest line per id wins. The file rotates past 1 MB, keeping one previous file, and reading it back keeps
// the entries of the last 30 days, at most 200, rewriting the files to just those. The native panic hook writes
// to the same file. Lines are checked to be entries before they are written; their content is the frontend's
// already scrubbed text.

use std::collections::HashMap;
use std::fs::{self, OpenOptions};
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use serde_json::Value;
use tauri::Manager;

use crate::lock_recovery::lock_or_recover;

pub const LOG_FILE_NAME: &str = "errors.jsonl";
pub const PREVIOUS_LOG_FILE_NAME: &str = "errors.1.jsonl";
const COMPACTING_FILE_NAME: &str = "errors.jsonl.tmp";

/// The size past which the log rotates to its previous file.
pub const MAX_LOG_BYTES: u64 = 1024 * 1024;
/// The most entries a read keeps.
pub const MAX_ENTRIES: usize = 200;
/// How long an entry is kept after it was last seen.
pub const MAX_AGE_MS: u64 = 30 * 24 * 60 * 60 * 1000;
/// A line longer than this is refused: no real entry comes close.
const MAX_LINE_BYTES: usize = 64 * 1024;

// ####################
// # FILES
// ####################

/// Serializes every access to the log files, so a compaction never drops a line appended while it runs.
pub fn log_lock() -> &'static Mutex<()> {
  static LOCK: Mutex<()> = Mutex::new(());
  &LOCK
}

/// Milliseconds since the Unix epoch.
pub fn now_ms() -> u64 {
  SystemTime::now().duration_since(UNIX_EPOCH).map(|elapsed| elapsed.as_millis() as u64).unwrap_or(0)
}

/// The id and last-seen time of a log line, or `None` for a line that is not an entry.
fn line_key(line: &str) -> Option<(String, f64)> {
  let value: Value = serde_json::from_str(line).ok()?;
  let id = value.get("id")?.as_str()?.to_string();
  let last_seen = value.get("lastSeen")?.as_f64()?;
  Some((id, last_seen))
}

fn is_entry_line(line: &str) -> bool {
  line.len() <= MAX_LINE_BYTES && !line.contains(['\n', '\r']) && line_key(line).is_some()
}

/// Appends the entry lines among `lines` to the log in `directory`, creating it, and rotates the file once it
/// passes `MAX_LOG_BYTES`. Lines that are not entries are skipped.
pub fn append_lines(directory: &Path, lines: &[String]) -> io::Result<()> {
  let mut buffer = String::new();
  for line in lines.iter().filter(|line| is_entry_line(line)) {
    buffer.push_str(line);
    buffer.push('\n');
  }
  if buffer.is_empty() {
    return Ok(());
  }
  fs::create_dir_all(directory)?;
  let path = directory.join(LOG_FILE_NAME);
  let mut file = OpenOptions::new().create(true).append(true).open(&path)?;
  file.write_all(buffer.as_bytes())?;
  drop(file);
  if fs::metadata(&path)?.len() > MAX_LOG_BYTES {
    // Replaces the older previous file: only one is kept.
    fs::rename(&path, directory.join(PREVIOUS_LOG_FILE_NAME))?;
  }
  Ok(())
}

fn read_lines(path: &Path) -> io::Result<Vec<String>> {
  match fs::read_to_string(path) {
    Ok(text) => Ok(text.lines().filter(|line| !line.trim().is_empty()).map(str::to_string).collect()),
    Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(Vec::new()),
    Err(error) => Err(error),
  }
}

fn remove_if_present(path: &Path) -> io::Result<()> {
  match fs::remove_file(path) {
    Err(error) if error.kind() != io::ErrorKind::NotFound => Err(error),
    _ => Ok(()),
  }
}

/// The lines worth keeping, oldest first: the newest line of each entry, last seen within `MAX_AGE_MS` of
/// `now_ms`, at most the `MAX_ENTRIES` most recent.
pub fn kept_lines(lines: &[String], now_ms: u64) -> Vec<String> {
  let keys: Vec<Option<(String, f64)>> = lines.iter().map(|line| line_key(line)).collect();
  let mut newest: HashMap<&str, usize> = HashMap::new();
  for (index, key) in keys.iter().enumerate() {
    if let Some((id, _)) = key {
      newest.insert(id.as_str(), index);
    }
  }
  let cutoff = now_ms.saturating_sub(MAX_AGE_MS) as f64;
  let mut kept: Vec<(f64, usize)> = newest
    .values()
    .filter_map(|&index| {
      let (_, last_seen) = keys[index].as_ref()?;
      (*last_seen >= cutoff).then_some((*last_seen, index))
    })
    .collect();
  kept.sort_by(|first, second| first.0.total_cmp(&second.0).then(first.1.cmp(&second.1)));
  let start = kept.len().saturating_sub(MAX_ENTRIES);
  kept[start..].iter().map(|(_, index)| lines[*index].clone()).collect()
}

/// Reads the kept entries of the log in `directory` (see `kept_lines`) and rewrites the files to just those,
/// so the log never holds more than it shows.
pub fn read_and_compact(directory: &Path, now_ms: u64) -> io::Result<Vec<String>> {
  let mut lines = read_lines(&directory.join(PREVIOUS_LOG_FILE_NAME))?;
  lines.extend(read_lines(&directory.join(LOG_FILE_NAME))?);
  let kept = kept_lines(&lines, now_ms);
  if kept.is_empty() {
    clear(directory)?;
    return Ok(kept);
  }
  if kept.len() != lines.len() || directory.join(PREVIOUS_LOG_FILE_NAME).exists() {
    // Written beside the log, then swapped in, so a failure midway leaves the old file whole.
    let staging = directory.join(COMPACTING_FILE_NAME);
    let mut text = kept.join("\n");
    text.push('\n');
    fs::write(&staging, text)?;
    fs::rename(&staging, directory.join(LOG_FILE_NAME))?;
    remove_if_present(&directory.join(PREVIOUS_LOG_FILE_NAME))?;
  }
  Ok(kept)
}

/// Deletes the log files in `directory`. A missing file is already clear.
pub fn clear(directory: &Path) -> io::Result<()> {
  remove_if_present(&directory.join(LOG_FILE_NAME))?;
  remove_if_present(&directory.join(PREVIOUS_LOG_FILE_NAME))
}

// ####################
// # COMMANDS
// ####################

fn log_directory(app: &tauri::AppHandle) -> Result<PathBuf, String> {
  app.path().app_log_dir().map_err(|error| format!("Could not find the app log folder: {error}"))
}

/// Runs a log file operation on the blocking pool, under the log lock, naming the log file in its error.
async fn with_log_files<Output: Send + 'static>(
  app: tauri::AppHandle,
  operation: impl FnOnce(&Path) -> io::Result<Output> + Send + 'static,
) -> Result<Output, String> {
  let directory = log_directory(&app)?;
  tauri::async_runtime::spawn_blocking(move || {
    let _guard = lock_or_recover(log_lock());
    operation(&directory).map_err(|error| format!("Could not use {}: {error}", directory.join(LOG_FILE_NAME).display()))
  })
  .await
  .map_err(|join_error| join_error.to_string())?
}

/// Appends entry lines to the error log.
#[tauri::command]
pub async fn append_error_log(app: tauri::AppHandle, lines: Vec<String>) -> Result<(), String> {
  with_log_files(app, move |directory| append_lines(directory, &lines)).await
}

/// The kept entry lines of the error log, oldest first.
#[tauri::command]
pub async fn read_error_log(app: tauri::AppHandle) -> Result<Vec<String>, String> {
  with_log_files(app, |directory| read_and_compact(directory, now_ms())).await
}

/// Empties the error log.
#[tauri::command]
pub async fn clear_error_log(app: tauri::AppHandle) -> Result<(), String> {
  with_log_files(app, clear).await
}

#[cfg(test)]
#[path = "error_log_tests.rs"]
mod tests;
