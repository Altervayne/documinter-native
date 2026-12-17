// The bookmarks outline of a printed PDF: the print engine writes the file without one, and this side opens it,
// adds a flat `/Outlines` tree from the entries the frontend sends, and swaps the result in over the original.
// The file is the user's saved export, so every refusal (unreadable, encrypted, a page count other than the one
// the entries were built for, an entry past the last page) leaves it byte-identical, and the patched bytes are
// parsed back before they are written beside the original and renamed over it. An outline already in the file
// is replaced, never merged.

use std::collections::{BTreeMap, HashSet};
use std::fmt;
use std::fs;
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use lopdf::{Dictionary, Document, Object, ObjectId, StringFormat};
use serde::Deserialize;

/// How far up the page tree an inherited page box is looked for.
const MAX_TREE_DEPTH: usize = 64;

// ####################
// # ENTRIES
// ####################

/// One bookmark, in outline order.
#[derive(Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct OutlineEntry {
  pub title: String,
  pub target: OutlineTarget,
}

/// Where a bookmark goes: the top of a page (0-based index) or an external address.
#[derive(Deserialize, Debug, Clone, PartialEq, Eq)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum OutlineTarget {
  Page {
    #[serde(rename = "pageIndex")]
    page_index: u32,
  },
  Url {
    href: String,
  },
}

#[derive(Debug)]
pub enum OutlineError {
  Unreadable(String),
  Encrypted,
  PageCountMismatch { expected: u32, found: u32 },
  PageOutOfRange { page: u32, pages: u32 },
  Write(String),
}

impl fmt::Display for OutlineError {
  fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
    match self {
      OutlineError::Unreadable(reason) => write!(formatter, "the PDF could not be read: {reason}"),
      OutlineError::Encrypted => write!(formatter, "the PDF is encrypted"),
      OutlineError::PageCountMismatch { expected, found } => {
        write!(formatter, "the PDF has {found} pages where {expected} were expected")
      }
      OutlineError::PageOutOfRange { page, pages } => {
        write!(formatter, "a bookmark points at page index {page} of a {pages}-page PDF")
      }
      OutlineError::Write(reason) => write!(formatter, "the PDF could not be rewritten: {reason}"),
    }
  }
}

impl std::error::Error for OutlineError {}

// ####################
// # PATCH
// ####################

/// Writes `entries` as the PDF's bookmarks at `path`. An empty list leaves the file untouched; any error
/// leaves it as it was.
pub fn add_outline(path: &Path, entries: &[OutlineEntry], expected_pages: u32) -> Result<(), OutlineError> {
  if entries.is_empty() {
    return Ok(());
  }
  let original = fs::read(path).map_err(|error| OutlineError::Unreadable(error.to_string()))?;
  let mut document = Document::load_mem(&original).map_err(|error| OutlineError::Unreadable(error.to_string()))?;
  if document.was_encrypted() || document.is_encrypted() {
    return Err(OutlineError::Encrypted);
  }

  let pages = document.get_pages();
  let page_count = pages.len() as u32;
  if page_count != expected_pages {
    return Err(OutlineError::PageCountMismatch { expected: expected_pages, found: page_count });
  }
  if let Some(page) = entries.iter().find_map(|entry| match entry.target {
    OutlineTarget::Page { page_index } if page_index >= page_count => Some(page_index),
    _ => None,
  }) {
    return Err(OutlineError::PageOutOfRange { page, pages: page_count });
  }

  write_outline(&mut document, &pages, entries)?;
  let mut patched = Vec::new();
  document.save_to(&mut patched).map_err(|error| OutlineError::Write(error.to_string()))?;

  // The bytes about to replace the user's file must open as the same document.
  let reread = Document::load_mem(&patched).map_err(|error| OutlineError::Write(error.to_string()))?;
  if reread.get_pages().len() as u32 != page_count {
    return Err(OutlineError::Write("the rewritten PDF lost pages".to_owned()));
  }
  replace_file(path, &patched).map_err(|error| OutlineError::Write(error.to_string()))
}

/// The command's entry point: bookmarks for the PDF just printed at `path`. Returns the reason the file has
/// none, or `None` when the outline is written or there was nothing to write. A failure never touches the file.
pub fn apply_outline(path: &Path, entries: Vec<OutlineEntry>, expected_pages: u32) -> Option<String> {
  let safe: Vec<OutlineEntry> = entries.into_iter().filter(has_safe_target).collect();
  add_outline(path, &safe, expected_pages).err().map(|error| error.to_string())
}

/// A page target always passes; an address only with a scheme that opens a web page or a mail draft, whatever
/// the frontend sent.
fn has_safe_target(entry: &OutlineEntry) -> bool {
  match &entry.target {
    OutlineTarget::Page { .. } => true,
    OutlineTarget::Url { href } => {
      let lowered = href.trim_start().to_ascii_lowercase();
      ["http:", "https:", "mailto:"].iter().any(|scheme| lowered.starts_with(scheme))
    }
  }
}

/// Adds the outline objects and points the catalog at them, dropping any outline tree already there.
fn write_outline(document: &mut Document, pages: &BTreeMap<u32, ObjectId>, entries: &[OutlineEntry]) -> Result<(), OutlineError> {
  let catalog_id = document
    .trailer
    .get(b"Root")
    .and_then(Object::as_reference)
    .map_err(|error| OutlineError::Unreadable(format!("no catalog: {error}")))?;
  let previous_root = document.get_dictionary(catalog_id).ok().and_then(|catalog| catalog.get(b"Outlines").ok()).and_then(|outlines| outlines.as_reference().ok());
  if let Some(previous_root) = previous_root {
    remove_outline_tree(document, previous_root);
  }

  let root_id = document.new_object_id();
  let item_ids: Vec<ObjectId> = entries.iter().map(|_| document.new_object_id()).collect();
  for (index, entry) in entries.iter().enumerate() {
    let mut title = Vec::new();
    lopdf::encode_utf16_be(&entry.title, &mut title);
    let mut item = Dictionary::new();
    item.set("Title", Object::String(title, StringFormat::Hexadecimal));
    item.set("Parent", root_id);
    if index > 0 {
      item.set("Prev", item_ids[index - 1]);
    }
    if index + 1 < item_ids.len() {
      item.set("Next", item_ids[index + 1]);
    }
    match &entry.target {
      OutlineTarget::Page { page_index } => {
        let page_id = pages[&(page_index + 1)];
        let top = page_top(document, page_id).map(Object::Real).unwrap_or(Object::Null);
        item.set("Dest", vec![Object::Reference(page_id), "XYZ".into(), Object::Null, top, Object::Null]);
      }
      OutlineTarget::Url { href } => {
        let mut action = Dictionary::new();
        action.set("S", "URI");
        action.set("URI", Object::String(uri_bytes(href), StringFormat::Literal));
        item.set("A", action);
      }
    }
    document.objects.insert(item_ids[index], Object::Dictionary(item));
  }

  let mut root = Dictionary::new();
  root.set("Type", "Outlines");
  root.set("First", item_ids[0]);
  root.set("Last", item_ids[item_ids.len() - 1]);
  root.set("Count", item_ids.len() as i64);
  document.objects.insert(root_id, Object::Dictionary(root));

  let catalog = document
    .get_object_mut(catalog_id)
    .and_then(Object::as_dict_mut)
    .map_err(|error| OutlineError::Unreadable(format!("no catalog: {error}")))?;
  catalog.set("Outlines", root_id);
  catalog.set("PageMode", "UseOutlines");
  Ok(())
}

/// Removes an outline root and every item reachable through `/First` and `/Next`, guarding against cycles.
fn remove_outline_tree(document: &mut Document, root: ObjectId) {
  let mut pending = vec![root];
  let mut seen = HashSet::new();
  while let Some(id) = pending.pop() {
    if !seen.insert(id) {
      continue;
    }
    if let Ok(item) = document.get_dictionary(id) {
      for key in [b"First".as_slice(), b"Next".as_slice()] {
        if let Ok(next) = item.get(key).and_then(Object::as_reference) {
          pending.push(next);
        }
      }
    }
    document.objects.remove(&id);
  }
}

/// The top edge of the page's visible box (crop box, else media box, either inherited), so a bookmark lands
/// at the top of the page instead of keeping the viewer's current offset.
fn page_top(document: &Document, page_id: ObjectId) -> Option<f64> {
  let page_box = inherited_page_value(document, page_id, b"CropBox").or_else(|| inherited_page_value(document, page_id, b"MediaBox"))?;
  let corners = page_box.as_array().ok()?;
  let lower = corners.get(1)?.as_float_f64().ok()?;
  let upper = corners.get(3)?.as_float_f64().ok()?;
  Some(lower.max(upper))
}

fn inherited_page_value<'document>(document: &'document Document, page_id: ObjectId, key: &[u8]) -> Option<&'document Object> {
  let mut node_id = page_id;
  for _ in 0..MAX_TREE_DEPTH {
    let node = document.get_dictionary(node_id).ok()?;
    if let Ok(value) = node.get(key) {
      return document.dereference(value).ok().map(|(_, resolved)| resolved);
    }
    node_id = node.get(b"Parent").and_then(Object::as_reference).ok()?;
  }
  None
}

/// A URI string is 7-bit ASCII: any other byte of the address, spaces included, is percent-encoded.
fn uri_bytes(url: &str) -> Vec<u8> {
  let mut bytes = Vec::with_capacity(url.len());
  for byte in url.bytes() {
    if (0x21..=0x7E).contains(&byte) {
      bytes.push(byte);
    } else {
      bytes.extend_from_slice(format!("%{byte:02X}").as_bytes());
    }
  }
  bytes
}

// ####################
// # FILE SWAP
// ####################

/// Writes `contents` beside `path` and renames it over the original, so the file is either the old one or
/// the whole new one. The staging file is removed when any step fails.
fn replace_file(path: &Path, contents: &[u8]) -> io::Result<()> {
  let staging = staging_path(path)?;
  let result = (|| {
    let mut file = fs::File::create_new(&staging)?;
    file.write_all(contents)?;
    file.sync_all()?;
    drop(file);
    fs::rename(&staging, path)
  })();
  if result.is_err() {
    let _ = fs::remove_file(&staging);
  }
  result
}

fn staging_path(path: &Path) -> io::Result<PathBuf> {
  let name = path
    .file_name()
    .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidInput, format!("not a file path: {}", path.display())))?;
  let stamp = SystemTime::now().duration_since(UNIX_EPOCH).map(|elapsed| elapsed.as_nanos()).unwrap_or(0);
  let staging_name = format!(".{}.{}-{stamp}.outline.tmp", name.to_string_lossy(), std::process::id());
  Ok(path.with_file_name(staging_name))
}

#[cfg(test)]
#[path = "pdf_outline_tests.rs"]
mod tests;
