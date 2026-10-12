// The panic hook: a Rust panic anywhere in the app (a compile, a page image request, a command) is written to
// the error log as an entry, with its location and backtrace, then announced to the frontend, which adds it to
// the session under the same id. Without it a panic's cause goes nowhere the user can reach: a release build has
// no console. The default hook still runs after it.

use std::hash::{BuildHasher, Hasher};
use std::path::{Path, PathBuf};
use std::sync::TryLockError;

use serde::Serialize;
use serde_json::json;

use crate::error_log::{append_lines, log_lock, now_ms};

/// The event the frontend listens on for a panic.
pub const PANIC_EVENT: &str = "rust-panic";

const MAX_MESSAGE_CHARS: usize = 2000;
const MAX_BACKTRACE_CHARS: usize = 4000;

/// One panic as the frontend receives it.
#[derive(Debug, Clone, Serialize)]
pub struct PanicRecord {
  pub id: String,
  pub message: String,
  pub backtrace: String,
}

/// Called with each panic after it is written to the log.
pub type PanicNotifier = Box<dyn Fn(&PanicRecord) + Send + Sync>;

// ####################
// # TEXT
// ####################

/// A fresh `E-XXXX` id in the frontend's alphabet (Crockford base 32).
fn panic_entry_id() -> String {
  const ALPHABET: &[u8] = b"0123456789ABCDEFGHJKMNPQRSTVWXYZ";
  let mut hasher = std::collections::hash_map::RandomState::new().build_hasher();
  hasher.write_u64(now_ms());
  let mut value = hasher.finish();
  let mut id = String::from("E-");
  for _ in 0..4 {
    id.push(ALPHABET[(value % 32) as usize] as char);
    value /= 32;
  }
  id
}

/// `text` with `home` replaced by `~`, whichever slash a path in it uses.
pub fn shorten_home(text: &str, home: Option<&str>) -> String {
  let Some(home) = home.map(|home| home.trim_end_matches(['\\', '/'])).filter(|home| home.len() > 1) else {
    return text.to_string();
  };
  let forward = home.replace('\\', "/");
  let backward = home.replace('/', "\\");
  text.replace(&backward, "~").replace(&forward, "~")
}

fn home_directory() -> Option<String> {
  std::env::var("USERPROFILE").ok().or_else(|| std::env::var("HOME").ok())
}

/// `text` cut to `limit` characters, the cut marked.
fn capped(text: &str, limit: usize) -> String {
  if text.chars().count() <= limit {
    return text.to_string();
  }
  let mut cut: String = text.chars().take(limit.saturating_sub(3)).collect();
  cut.push_str("...");
  cut
}

/// The panic's text in the standard form, `panicked at <file>:<line>:<column>: <message>`.
pub fn panic_message(payload: &(dyn std::any::Any + Send), location: Option<String>) -> String {
  let message = payload
    .downcast_ref::<&str>()
    .map(|text| text.to_string())
    .or_else(|| payload.downcast_ref::<String>().cloned())
    .unwrap_or_else(|| "a panic with a non-text payload".to_string());
  match location {
    Some(location) => format!("panicked at {location}: {message}"),
    None => format!("panicked: {message}"),
  }
}

/// The log line for a panic, in the frontend's entry shape. The time is written in UTC: the native side does not
/// know the local offset.
pub fn panic_entry_line(record: &PanicRecord, app_version: &str, at_ms: u64) -> String {
  json!({
    "id": record.id,
    "sessionId": format!("native-{}", std::process::id()),
    "operation": "rust.panic",
    "kind": "failure",
    "source": "rust-panic",
    "name": "RustPanic",
    "message": record.message,
    "causes": [],
    "stack": record.backtrace,
    "context": {},
    "firstSeen": at_ms,
    "lastSeen": at_ms,
    "utcOffsetMinutes": 0,
    "count": 1,
    "appVersion": app_version,
    "appTarget": "desktop",
    "platform": format!("{}, {}", std::env::consts::OS, std::env::consts::ARCH),
    "language": "",
  })
  .to_string()
}

// ####################
// # HOOK
// ####################

/// Appends a panic's line to the log. Never waits on the log lock: the panicking thread may hold it, so a lock
/// held elsewhere is skipped and the line appended anyway.
fn write_panic_line(directory: &Path, line: String) {
  let guard = match log_lock().try_lock() {
    Ok(guard) => Some(guard),
    Err(TryLockError::Poisoned(poisoned)) => Some(poisoned.into_inner()),
    Err(TryLockError::WouldBlock) => None,
  };
  let _ = append_lines(directory, &[line]);
  drop(guard);
}

/// Installs the hook: each panic is written to the log in `log_directory`, then handed to `notify`, then to the
/// hook that was installed before.
pub fn install_panic_hook(log_directory: PathBuf, app_version: String, notify: PanicNotifier) {
  let previous = std::panic::take_hook();
  std::panic::set_hook(Box::new(move |info| {
    let home = home_directory();
    let location = info.location().map(|location| format!("{}:{}:{}", location.file(), location.line(), location.column()));
    let message = panic_message(info.payload(), location);
    let backtrace = std::backtrace::Backtrace::force_capture().to_string();
    let record = PanicRecord {
      id: panic_entry_id(),
      message: capped(&shorten_home(&message, home.as_deref()), MAX_MESSAGE_CHARS),
      backtrace: capped(&shorten_home(&backtrace, home.as_deref()), MAX_BACKTRACE_CHARS),
    };
    write_panic_line(&log_directory, panic_entry_line(&record, &app_version, now_ms()));
    notify(&record);
    previous(info);
  }));
}

#[cfg(test)]
#[path = "panic_hook_tests.rs"]
mod tests;
