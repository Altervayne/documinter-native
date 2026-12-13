// Preview sessions: what the native side keeps between the live preview compiles of one frontend session (a
// document tab in one load of the app). The session keeps the sources it was sent last, so a compile can send a
// changed file as one splice of that text, which Typst reparses incrementally, and the walk caches of its pages.
// A splice names the version of the text it applies to, and carries the new text's length and a hash of the text
// around the edit, both in UTF-16 units as the frontend counts them; a splice that does not apply leaves the file
// as it was and asks the frontend for the full text. Only the most recently used sessions are kept.
//
// A session also keeps the node and leaf tables it was sent last. A keystroke moves every byte range after the edit,
// so the frontend sends the tables as a patch of the last ones: the session moves each range of a spliced file by the
// splice, then takes the rows the frontend sends in place of the moved ones, which are those the move does not
// predict (a row whose text changed, a range the edit cut into). A patch of tables the session does not hold, or one
// that leaves a range the move cannot place without a row in its place, is refused, and the frontend sends the
// tables in full.

use std::collections::hash_map::Entry;
use std::collections::{HashMap, HashSet};
use std::sync::{Arc, Mutex, OnceLock};

use serde::Deserialize;
use typst::syntax::{FileId, Lines, Source};

use crate::lock_recovery::lock_or_reset;
use crate::typst_compile::source_file_id;
use crate::typst_page_delta::WalkCaches;
use crate::typst_regions::NodeEntry;
use crate::typst_text_geometry::LeafEntry;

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

/// The sources a compile runs on, the walk caches of their session, and the byte edits the request's splices made,
/// per path.
pub struct PreparedSources {
  pub sources: Vec<Source>,
  pub caches: Arc<Mutex<WalkCaches>>,
  pub edits: HashMap<String, ByteEdit>,
}

/// A splice in UTF-8 bytes of the text it was applied to: `start..end` replaced by `inserted` bytes.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct ByteEdit {
  pub start: usize,
  pub end: usize,
  pub inserted: usize,
}

impl ByteEdit {
  fn delta(&self) -> isize {
    self.inserted as isize - (self.end - self.start) as isize
  }

  fn moved(&self, offset: usize) -> usize {
    offset.saturating_add_signed(self.delta())
  }

  /// Where the edit moves the first byte of a range: before the edit it stays, at or after its end it moves with
  /// the text, inside the replaced bytes it has no place.
  pub fn move_start(&self, offset: usize) -> Option<usize> {
    if offset <= self.start {
      Some(offset)
    } else if offset >= self.end {
      Some(self.moved(offset))
    } else {
      None
    }
  }

  /// Where the edit moves the end of a range: an end at the start of a replacement stays before it, an end at an
  /// insertion grows with it.
  pub fn move_end(&self, offset: usize) -> Option<usize> {
    if offset < self.start || (offset == self.start && self.start != self.end) {
      Some(offset)
    } else if offset >= self.end {
      Some(self.moved(offset))
    } else {
      None
    }
  }
}

/// The node and leaf tables of a request: in full, or as a patch of the version the session holds.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TablePatch {
  pub base: u64,
  pub nodes: Vec<(usize, NodeEntry)>,
  pub node_count: usize,
  #[serde(default)]
  pub leaves: Vec<(usize, LeafEntry)>,
  #[serde(default)]
  pub leaf_count: usize,
}

/// The tables a compile reads.
#[derive(Debug, Clone)]
pub struct Tables {
  pub nodes: Vec<NodeEntry>,
  pub leaves: Option<Vec<LeafEntry>>,
}

struct SessionFile {
  source: Source,
  version: u64,
}

struct SessionTables {
  version: u64,
  tables: Tables,
}

struct Session {
  files: HashMap<String, SessionFile>,
  caches: Arc<Mutex<WalkCaches>>,
  tables: Option<SessionTables>,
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

  /// The tables of a request, kept by its session under `version`: `full` as sent, or else `patch` applied to the
  /// tables the session holds, moved by `edits`. `None` when the patch cannot apply; the session then holds no
  /// tables, so the frontend sends them in full.
  pub fn tables(&self, session_id: &str, version: u64, full: Tables, patch: Option<TablePatch>, edits: &HashMap<String, ByteEdit>) -> Option<Tables> {
    let mut store = lock_or_reset(&self.0, |store| *store = Sessions::default());
    let session = store.session(session_id);
    let tables = match patch {
      None => Some(full),
      Some(patch) => session.tables.take().filter(|held| held.version == patch.base).and_then(|held| patched(held.tables, patch, edits)),
    };
    session.tables = tables.clone().map(|tables| SessionTables { version, tables });
    tables
  }
}

/// A node row moved by the edit of its file; `None` when an end has no place.
fn moved_node(entry: &NodeEntry, edits: &HashMap<String, ByteEdit>) -> Option<NodeEntry> {
  let Some(edit) = edits.get(&entry.file) else {
    return Some(entry.clone());
  };
  Some(NodeEntry { start: edit.move_start(entry.start)?, end: edit.move_end(entry.end)?, ..entry.clone() })
}

/// A leaf moved by the edit of its file: each segment's source range moves, its model range stays.
fn moved_leaf(entry: &LeafEntry, edits: &HashMap<String, ByteEdit>) -> Option<LeafEntry> {
  let Some(edit) = edits.get(&entry.file) else {
    return Some(entry.clone());
  };
  let segments = entry
    .segments
    .iter()
    .map(|(start, end, model_start, model_end, kind)| Some((edit.move_start(*start)?, edit.move_end(*end)?, *model_start, *model_end, kind.clone())))
    .collect::<Option<Vec<_>>>()?;
  Some(LeafEntry { segments, ..entry.clone() })
}

/// The rows of a table moved by the edits, with the patch's rows in place of theirs: `None` when the count differs
/// from `count`, a patch row lies past it, or a moved row has no place and no patch row stands in for it.
fn patched_rows<Row>(held: &[Row], rows: Vec<(usize, Row)>, count: usize, moved: impl Fn(&Row) -> Option<Row>) -> Option<Vec<Row>> {
  if held.len() != count {
    return None;
  }
  let mut table: Vec<Option<Row>> = held.iter().map(moved).collect();
  for (index, row) in rows {
    *table.get_mut(index)? = Some(row);
  }
  table.into_iter().collect()
}

fn patched(held: Tables, patch: TablePatch, edits: &HashMap<String, ByteEdit>) -> Option<Tables> {
  let nodes = patched_rows(&held.nodes, patch.nodes, patch.node_count, |entry| moved_node(entry, edits))?;
  let leaves = match held.leaves {
    Some(leaves) => Some(patched_rows(&leaves, patch.leaves, patch.leaf_count, |entry| moved_leaf(entry, edits))?),
    None if patch.leaves.is_empty() && patch.leaf_count == 0 => None,
    None => return None,
  };
  Some(Tables { nodes, leaves })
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

fn apply_splice(file: &mut SessionFile, splice: &Splice, version: u64) -> (SpliceOutcome, Option<ByteEdit>) {
  let lines = file.source.lines();
  if file.version != splice.base || splice.start > splice.end {
    return (SpliceOutcome::Refused, None);
  }
  let (Some(start), Some(end)) = (exact_byte(lines, splice.start), exact_byte(lines, splice.end)) else {
    return (SpliceOutcome::Refused, None);
  };
  let inserted = splice.insert.encode_utf16().count();
  if lines.len_utf16() - (splice.end - splice.start) + inserted != splice.length {
    return (SpliceOutcome::Refused, None);
  }
  let edit = (start != end || !splice.insert.is_empty()).then_some(ByteEdit { start, end, inserted: splice.insert.len() });
  if edit.is_some() {
    file.source.edit(start..end, &splice.insert);
  }
  if splice_check(file.source.lines(), splice.start, inserted) != Some(splice.check) {
    return (SpliceOutcome::Broken, None);
  }
  file.version = version;
  (SpliceOutcome::Applied, edit)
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
      .or_insert_with(|| Session { files: HashMap::new(), caches: Arc::new(Mutex::new(WalkCaches::default())), tables: None, used });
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
    let mut edits = HashMap::new();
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
        Some((SpliceOutcome::Applied, edit)) => {
          if let Some(edit) = edit {
            edits.insert(update.path.clone(), edit);
          }
        }
        Some((SpliceOutcome::Broken, _)) => {
          session.files.remove(&update.path);
          resync.push(update.path.clone());
        }
        Some((SpliceOutcome::Refused, _)) | None => resync.push(update.path.clone()),
      }
    }
    let named: HashSet<&str> = files.iter().map(|file| file.path.as_str()).collect();
    session.files.retain(|path, _| named.contains(path.as_str()));
    if !resync.is_empty() {
      return Err(SessionRefusal::Resync(resync));
    }
    let sources = files.iter().filter_map(|file| session.files.get(&file.path)).map(|file| file.source.clone()).collect();
    Ok(PreparedSources { sources, caches: session.caches.clone(), edits })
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
