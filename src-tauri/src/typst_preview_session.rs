// Preview sessions: what the native side keeps between the live preview compiles of one frontend session (a
// document tab in one load of the app). The session keeps the sources it was sent last, so a compile can send a
// changed file as one splice of that text, which Typst reparses incrementally, and the walk caches of its pages.
// A splice names the version of the text it applies to, and carries the new text's length and a hash of the text
// around the edit, both in UTF-16 units as the frontend counts them; a splice that does not apply leaves the file
// as it was and asks the frontend for the full text. Only the most recently used sessions are kept.

use std::collections::hash_map::Entry;
use std::collections::{HashMap, HashSet};
use std::sync::{Arc, Mutex, OnceLock};

use serde::Deserialize;
use typst::syntax::{FileId, Lines, Source};

use crate::lock_recovery::lock_or_reset;
use crate::typst_compile::source_file_id;
use crate::typst_page_delta::WalkCaches;

/// How many sessions are kept; the least recently used goes first.
const MAX_SESSIONS: usize = 4;

/// How many UTF-16 units on each side of an edit the splice check hashes.
const CHECK_WINDOW: usize = 32;

/// One file of a preview request: its path and the version the frontend gives the text it now holds, with either
/// the full text or a splice of the previous version.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileUpdate {
  pub path: String,
  pub version: u64,
  #[serde(default)]
  pub text: Option<String>,
  #[serde(default)]
  pub splice: Option<Splice>,
}

/// An edit of the version `base` of a file: the UTF-16 range `start..end` replaced by `insert`, giving a text of
/// `length` units whose window around the edit hashes to `check` (see `splice_check`).
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Splice {
  pub base: u64,
  pub start: usize,
  pub end: usize,
  pub insert: String,
  pub length: usize,
  pub check: u32,
}

/// Why a session gave no sources: a request that can never compile, or the files whose splice did not apply.
#[derive(Debug, PartialEq)]
pub enum SessionRefusal {
  Invalid(String),
  Resync(Vec<String>),
}

/// The sources a compile runs on, and the walk caches of their session.
pub struct PreparedSources {
  pub sources: Vec<Source>,
  pub caches: Arc<Mutex<WalkCaches>>,
}

struct SessionFile {
  source: Source,
  version: u64,
}

struct Session {
  files: HashMap<String, SessionFile>,
  caches: Arc<Mutex<WalkCaches>>,
  used: u64,
}

#[derive(Default)]
struct Sessions {
  sessions: HashMap<String, Session>,
  clock: u64,
}

/// The preview sessions behind their lock. A panic in the middle of an edit can leave a source whose text and tree
/// disagree, so a poisoned store starts over: the next splice of every session finds no file and asks for the full
/// text.
#[derive(Default)]
pub struct PreviewSessions(Mutex<Sessions>);

impl PreviewSessions {
  /// Brings a session's sources up to a request's files (see `Sessions::prepare`).
  pub fn prepare(&self, session_id: &str, files: &[FileUpdate]) -> Result<PreparedSources, SessionRefusal> {
    lock_or_reset(&self.0, |store| *store = Sessions::default()).prepare(session_id, files)
  }
}

/// The sessions of the app's live preview compiles.
pub fn preview_sessions() -> &'static PreviewSessions {
  static SESSIONS: OnceLock<PreviewSessions> = OnceLock::new();
  SESSIONS.get_or_init(PreviewSessions::default)
}

/// FNV-1a over UTF-16 code units.
fn fnv1a_utf16(units: impl Iterator<Item = u16>) -> u32 {
  units.fold(0x811c_9dc5_u32, |hash, unit| (hash ^ u32::from(unit)).wrapping_mul(0x0100_0193))
}

/// The byte of a UTF-16 offset, or of the start of the surrogate pair the offset splits.
fn byte_at_or_before(lines: &Lines<String>, units: usize) -> Option<usize> {
  let byte = lines.utf16_to_byte(units)?;
  // `utf16_to_byte` goes on to the next character; a character it went past is a surrogate pair, four bytes long.
  if lines.byte_to_utf16(byte)? == units { Some(byte) } else { byte.checked_sub(4) }
}

/// The byte of a UTF-16 offset, `None` when the offset splits a surrogate pair or lies past the end.
fn exact_byte(lines: &Lines<String>, units: usize) -> Option<usize> {
  let byte = lines.utf16_to_byte(units)?;
  (lines.byte_to_utf16(byte)? == units).then_some(byte)
}

/// The hash of a text's window around an edit at `start` that inserted `inserted` units: from `CHECK_WINDOW` units
/// before the edit to as many after the inserted text, clamped to the text and widened to whole surrogate pairs.
fn splice_check(lines: &Lines<String>, start: usize, inserted: usize) -> Option<u32> {
  let from = byte_at_or_before(lines, start.saturating_sub(CHECK_WINDOW))?;
  let to = lines.utf16_to_byte((start + inserted + CHECK_WINDOW).min(lines.len_utf16()))?;
  Some(fnv1a_utf16(lines.text().get(from..to)?.encode_utf16()))
}

/// What became of a splice: it applied and the file holds the new version, it did not fit the file's text and left it
/// as it was, or it applied and failed its check, leaving a text no version names.
#[derive(Debug, PartialEq)]
enum SpliceOutcome {
  Applied,
  Refused,
  Broken,
}

fn apply_splice(file: &mut SessionFile, splice: &Splice, version: u64) -> SpliceOutcome {
  let lines = file.source.lines();
  if file.version != splice.base || splice.start > splice.end {
    return SpliceOutcome::Refused;
  }
  let (Some(start), Some(end)) = (exact_byte(lines, splice.start), exact_byte(lines, splice.end)) else {
    return SpliceOutcome::Refused;
  };
  let inserted = splice.insert.encode_utf16().count();
  if lines.len_utf16() - (splice.end - splice.start) + inserted != splice.length {
    return SpliceOutcome::Refused;
  }
  if start != end || !splice.insert.is_empty() {
    file.source.edit(start..end, &splice.insert);
  }
  if splice_check(file.source.lines(), splice.start, inserted) != Some(splice.check) {
    return SpliceOutcome::Broken;
  }
  file.version = version;
  SpliceOutcome::Applied
}

impl Sessions {
  /// The session of an id, made when it is new; the least recently used one goes when that makes too many.
  fn session(&mut self, session_id: &str) -> &mut Session {
    self.clock += 1;
    let used = self.clock;
    if !self.sessions.contains_key(session_id) && self.sessions.len() >= MAX_SESSIONS {
      let oldest = self.sessions.iter().min_by_key(|(_, session)| session.used).map(|(id, _)| id.clone());
      if let Some(oldest) = oldest {
        self.sessions.remove(&oldest);
      }
    }
    let session = self
      .sessions
      .entry(session_id.to_string())
      .or_insert_with(|| Session { files: HashMap::new(), caches: Arc::new(Mutex::new(WalkCaches::default())), used });
    session.used = used;
    session
  }

  /// Brings a session's sources up to the request's files and hands them out with the session's walk caches. Files
  /// the request no longer names leave the session. Paths are checked before anything changes; a file whose splice
  /// does not apply is named in `Resync`, the others still taking their new text.
  fn prepare(&mut self, session_id: &str, files: &[FileUpdate]) -> Result<PreparedSources, SessionRefusal> {
    let ids = files.iter().map(|file| source_file_id(&file.path)).collect::<Result<Vec<FileId>, String>>().map_err(SessionRefusal::Invalid)?;
    if let Some(file) = files.iter().find(|file| file.text.is_none() && file.splice.is_none()) {
      return Err(SessionRefusal::Invalid(format!("{} carries neither a text nor a splice", file.path)));
    }
    let session = self.session(session_id);
    let mut resync = Vec::new();
    for (update, id) in files.iter().zip(&ids) {
      if let Some(text) = &update.text {
        match session.files.entry(update.path.clone()) {
          Entry::Occupied(mut entry) => {
            let file = entry.get_mut();
            file.source.replace(text);
            file.version = update.version;
          }
          Entry::Vacant(entry) => {
            entry.insert(SessionFile { source: Source::new(*id, text.clone()), version: update.version });
          }
        }
        continue;
      }
      let Some(splice) = &update.splice else { continue };
      match session.files.get_mut(&update.path).map(|file| apply_splice(file, splice, update.version)) {
        Some(SpliceOutcome::Applied) => {}
        Some(SpliceOutcome::Broken) => {
          session.files.remove(&update.path);
          resync.push(update.path.clone());
        }
        Some(SpliceOutcome::Refused) | None => resync.push(update.path.clone()),
      }
    }
    let named: HashSet<&str> = files.iter().map(|file| file.path.as_str()).collect();
    session.files.retain(|path, _| named.contains(path.as_str()));
    if !resync.is_empty() {
      return Err(SessionRefusal::Resync(resync));
    }
    let sources = files.iter().filter_map(|file| session.files.get(&file.path)).map(|file| file.source.clone()).collect();
    Ok(PreparedSources { sources, caches: session.caches.clone() })
  }
}

/// The file update the frontend sends for an edit from `before` to `after`: the text between their common prefix and
/// suffix in UTF-16 units, neither of which splits a surrogate pair, with the check of the edited text.
#[cfg(test)]
pub(crate) fn splice_between(path: &str, base: u64, version: u64, before: &str, after: &str) -> FileUpdate {
  let (old, new): (Vec<u16>, Vec<u16>) = (before.encode_utf16().collect(), after.encode_utf16().collect());
  let shorter = old.len().min(new.len());
  let is_low = |unit: u16| (0xdc00..0xe000).contains(&unit);
  let mut prefix = old.iter().zip(&new).take_while(|(left, right)| left == right).count();
  if prefix > 0 && prefix < shorter && is_low(old[prefix]) {
    prefix -= 1;
  }
  let mut suffix = old.iter().rev().zip(new.iter().rev()).take(shorter - prefix).take_while(|(left, right)| left == right).count();
  if suffix > 0 && is_low(old[old.len() - suffix]) {
    suffix -= 1;
  }
  let inserted = &new[prefix..new.len() - suffix];
  let insert = String::from_utf16(inserted).expect("the inserted units are whole characters");
  let check = splice_check(&Lines::new(after.to_string()), prefix, inserted.len()).expect("the check is taken on whole characters");
  let splice = Splice { base, start: prefix, end: old.len() - suffix, insert, length: new.len(), check };
  FileUpdate { path: path.to_string(), version, text: None, splice: Some(splice) }
}

#[cfg(test)]
#[path = "typst_preview_session_tests.rs"]
mod tests;
