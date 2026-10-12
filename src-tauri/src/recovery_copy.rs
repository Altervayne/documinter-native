// The recovery copies: when the whole app crashes, the frontend writes each open document with unsaved
// changes here before it shows the crash screen, so the next launch can offer them. One JSON file per copy in
// the app's own data folder, never the working folder (which may be synced or shared, and may be what
// failed). The frontend builds the text; this side only checks the name and keeps the write whole (written
// beside, then swapped in), since a half-written copy is worse than none. A copy is read back with its name,
// which is what deletes it.

use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::time::SystemTime;

use serde::Serialize;
use tauri::Manager;

pub const RECOVERY_FOLDER_NAME: &str = "recovery";
const COPY_EXTENSION: &str = "json";
const STAGING_EXTENSION: &str = "json.tmp";
/// The longest name a copy takes (a tab key is a 36-character uuid).
const MAX_NAME_LENGTH: usize = 64;

// ####################
// # FILES
// ####################

/// One copy read back: its name (the file stem, what deletes it) and its text.
#[derive(Serialize, Debug, Clone, PartialEq, Eq)]
pub struct StoredCopy {
  pub name: String,
  pub contents: String,
}

/// A copy's name is a tab key: letters, digits and dashes only, so it can never leave the folder.
pub fn is_valid_name(name: &str) -> bool {
  !name.is_empty() && name.len() <= MAX_NAME_LENGTH && name.chars().all(|character| character.is_ascii_alphanumeric() || character == '-')
}

fn checked_name(name: &str) -> io::Result<&str> {
  if is_valid_name(name) {
    Ok(name)
  } else {
    Err(io::Error::new(io::ErrorKind::InvalidInput, format!("not a recovery copy name: {name:?}")))
  }
}

/// Writes the copy `name` in `directory`, creating the folder, and returns its path. A copy of the same
/// name is replaced.
pub fn write_copy(directory: &Path, name: &str, contents: &str) -> io::Result<PathBuf> {
  let name = checked_name(name)?;
  fs::create_dir_all(directory)?;
  let path = directory.join(format!("{name}.{COPY_EXTENSION}"));
  let staging = directory.join(format!("{name}.{STAGING_EXTENSION}"));
  fs::write(&staging, contents)?;
  fs::rename(&staging, &path)?;
  Ok(path)
}

/// Every copy in `directory` with its name, oldest first. A missing folder holds none.
pub fn read_copies(directory: &Path) -> io::Result<Vec<StoredCopy>> {
  let entries = match fs::read_dir(directory) {
    Ok(entries) => entries,
    Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(Vec::new()),
    Err(error) => return Err(error),
  };
  let mut copies: Vec<(SystemTime, String, PathBuf)> = Vec::new();
  for entry in entries {
    let path = entry?.path();
    if !path.extension().is_some_and(|extension| extension == COPY_EXTENSION) {
      continue;
    }
    let Some(name) = path.file_stem().and_then(|stem| stem.to_str()).filter(|stem| is_valid_name(stem)) else {
      continue;
    };
    let name = name.to_owned();
    let modified = fs::metadata(&path)?.modified().unwrap_or(SystemTime::UNIX_EPOCH);
    copies.push((modified, name, path));
  }
  copies.sort();
  copies
    .into_iter()
    .map(|(_, name, path)| fs::read_to_string(path).map(|contents| StoredCopy { name, contents }))
    .collect()
}

/// Deletes the copy `name` in `directory`. A missing copy is already gone.
pub fn delete_copy(directory: &Path, name: &str) -> io::Result<()> {
  let name = checked_name(name)?;
  match fs::remove_file(directory.join(format!("{name}.{COPY_EXTENSION}"))) {
    Err(error) if error.kind() != io::ErrorKind::NotFound => Err(error),
    _ => Ok(()),
  }
}

// ####################
// # COMMANDS
// ####################

fn recovery_directory(app: &tauri::AppHandle) -> Result<PathBuf, String> {
  app
    .path()
    .app_local_data_dir()
    .map(|directory| directory.join(RECOVERY_FOLDER_NAME))
    .map_err(|error| format!("Could not find the app data folder: {error}"))
}

/// Runs a recovery folder operation on the blocking pool, naming the folder in its error.
async fn with_recovery_folder<Output: Send + 'static>(
  app: tauri::AppHandle,
  operation: impl FnOnce(&Path) -> io::Result<Output> + Send + 'static,
) -> Result<Output, String> {
  let directory = recovery_directory(&app)?;
  tauri::async_runtime::spawn_blocking(move || {
    operation(&directory).map_err(|error| format!("Could not use the recovery folder {}: {error}", directory.display()))
  })
  .await
  .map_err(|join_error| join_error.to_string())?
}

/// Writes one recovery copy.
#[tauri::command]
pub async fn write_recovery_copy(app: tauri::AppHandle, name: String, contents: String) -> Result<(), String> {
  with_recovery_folder(app, move |directory| write_copy(directory, &name, &contents).map(|_| ())).await
}

/// Every recovery copy kept with its name, oldest first.
#[tauri::command]
pub async fn read_recovery_copies(app: tauri::AppHandle) -> Result<Vec<StoredCopy>, String> {
  with_recovery_folder(app, read_copies).await
}

/// Deletes one recovery copy.
#[tauri::command]
pub async fn delete_recovery_copy(app: tauri::AppHandle, name: String) -> Result<(), String> {
  with_recovery_folder(app, move |directory| delete_copy(directory, &name)).await
}

#[cfg(test)]
#[path = "recovery_copy_tests.rs"]
mod tests;
