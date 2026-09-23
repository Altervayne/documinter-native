// In-process Typst compiler for the live document preview. The frontend emits a `.typ` source from the
// current document and hands it here; this renders it to one SVG per page plus any diagnostics, so the
// preview shows the real Typst output and a compile failure surfaces as readable errors rather than a crash.

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{Mutex, OnceLock};

use serde::Serialize;
use typst::diag::{FileError, FileResult, SourceResult, Warned};
use typst::foundations::{Bytes, Datetime, Label, Str};
use typst::layout::{Frame, FrameItem, Point};
use typst::syntax::{FileId, RootedPath, Source, VirtualPath, VirtualRoot};
use typst::text::{Font, FontBook};
use typst::utils::LazyHash;
use typst::{Library, LibraryExt, World};
use typst_layout::PagedDocument;
use typst_svg::SvgOptions;

// ####################
// # EMBEDDED FONTS
// ####################
// The document typography the app renders with: Inter for body and headings, JetBrains Mono for code,
// metadata, level-3 headings and table headers (see the document CSS in src/lib/export.ts). Both are
// variable fonts; Typst 0.15 instances every weight the emitter asks for from the single file. Bundled at
// build time so the compiler is self-contained and the preview matches the exported document. The paths
// resolve relative to this source file.

const INTER_FONT: &[u8] = include_bytes!("../fonts/Inter[opsz,wght].ttf");
const MONO_FONT: &[u8] = include_bytes!("../fonts/JetBrainsMono[wght].ttf");

/// How many compiles a memoized result survives before comemo evicts it, bounding memory while preserving the
/// warm world's incremental reuse: a fresh edit reuses the previous compile's memoized work (font loading,
/// unchanged blocks, per-page layout), so it recompiles only what changed instead of the whole document.
const COMEMO_EVICT_MAX_AGE: usize = 16;

/// The virtual path of the single in-memory main source. It never changes, so the source keeps one stable
/// `FileId` across edits, which is what lets comemo validate and reuse the previous compile's work.
const MAIN_PATH: &str = "/main.typ";

// ####################
// # PERSISTENT WORLD
// ####################

/// The persistent Typst compile world: the standard library, the font book, the parsed fonts, and the one
/// mutable main source. Everything but the source is built once. An edit replaces the source text in place
/// (an incremental reparse under the same `FileId`); the following compile then reuses the memoized layout of
/// the unchanged parts instead of starting cold. Held behind a mutex and kept alive across command calls, so
/// the memo cache stays warm; without this the world (and its cache) was rebuilt every compile.
struct CompileWorld {
  library: LazyHash<Library>,
  book:    LazyHash<FontBook>,
  fonts:   Vec<Font>,
  main:    FileId,
  source:  Source,
}

impl CompileWorld {
  fn new() -> Self {
    // Parsing the two variable fonts is a real per-compile cost that only needs doing once.
    let fonts: Vec<Font> = Font::iter(Bytes::new(INTER_FONT.to_vec()))
      .chain(Font::iter(Bytes::new(MONO_FONT.to_vec())))
      .collect();
    let book = FontBook::from_fonts(&fonts);
    let vpath = VirtualPath::new(MAIN_PATH).expect("the main virtual path is valid");
    let main = RootedPath::new(VirtualRoot::Project, vpath).intern();
    let source = Source::new(main, String::new());
    Self {
      library: LazyHash::new(Library::builder().build()),
      book: LazyHash::new(book),
      fonts,
      main,
      source,
    }
  }

  /// Replace the main source in place (an incremental reparse), keeping the same `FileId`.
  fn set_source(&mut self, text: &str) {
    self.source.replace(text);
  }
}

impl World for CompileWorld {
  fn library(&self) -> &LazyHash<Library> {
    &self.library
  }
  fn book(&self) -> &LazyHash<FontBook> {
    &self.book
  }
  fn main(&self) -> FileId {
    self.main
  }
  fn source(&self, id: FileId) -> FileResult<Source> {
    if id == self.main {
      Ok(self.source.clone())
    } else {
      Err(FileError::NotFound(PathBuf::from(id.vpath().get_without_slash())))
    }
  }
  fn file(&self, id: FileId) -> FileResult<Bytes> {
    // Images ride inline in the source as `bytes(...)`, so there are no external files to resolve.
    Err(FileError::NotFound(PathBuf::from(id.vpath().get_without_slash())))
  }
  fn font(&self, index: usize) -> Option<Font> {
    self.fonts.get(index).cloned()
  }
  fn today(&self, _offset: Option<typst::foundations::Duration>) -> Option<Datetime> {
    None
  }
}

/// The process-wide compile world, built on first use and reused (kept warm) across every compile. Compiles
/// serialize on the mutex, which is fine: the frontend debounces and coalesces them to one at a time.
fn compile_world() -> &'static Mutex<CompileWorld> {
  static WORLD: OnceLock<Mutex<CompileWorld>> = OnceLock::new();
  WORLD.get_or_init(|| Mutex::new(CompileWorld::new()))
}

// ####################
// # RESULT
// ####################
// Serialized to the frontend with camelCase keys to match the TypeScript result type. `ok` distinguishes a
// clean render (pages populated, errors empty) from a compile failure (pages empty, errors populated);
// warnings are carried in both cases.

/// One compiled preview: the rendered pages, any diagnostics, and the click-map tying a rendered region
/// back to the model block that produced it (empty unless labels were requested).
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TypstCompileResult {
  pub ok: bool,
  pub pages: Vec<String>,
  pub errors: Vec<String>,
  pub warnings: Vec<String>,
  pub click_map: Vec<ClickRegion>,
}

/// One labeled model node's on-page footprint: the id it was emitted with, its 0-based page index (aligned
/// with `pages`), and its bounding box in Typst points (the SVG viewBox uses the same unit, so the frontend
/// scales these straight into rendered pixels).
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ClickRegion {
  pub id: String,
  pub page: usize,
  pub x: f64,
  pub y: f64,
  pub width: f64,
  pub height: f64,
}

// ####################
// # COMPILE
// ####################

/// Compiles the document through the persistent warm world: swap the new source in, compile, then evict aged
/// memo entries. The one place a compile happens, so the SVG preview and the PDF export share it and keep the
/// cache warm together. Returns the compiled document (or the compile diagnostics) alongside the warnings;
/// neither surface treats a warning as a failure. Holding the lock across the compile serializes compiles.
fn compile_document(source: &str) -> Warned<SourceResult<PagedDocument>> {
  let mut world = compile_world().lock().expect("the compile world mutex is not poisoned");
  world.set_source(source);
  let compiled = typst::compile::<PagedDocument>(&*world);
  comemo::evict(COMEMO_EVICT_MAX_AGE);
  compiled
}

/// Compiles a Typst source string to one SVG document per page, plus a click-map for the requested labels.
///
/// `labels` are the label names the emitter tagged blocks with (in the editor-instrumented emission); each
/// one found in the compiled layout yields a `ClickRegion`. An empty `labels` skips the frame walk entirely.
/// Never panics on bad input: an invalid document returns `ok = false` with the collected error messages,
/// reserving a genuine failure for the caller to treat as a host error. Warnings are always collected.
pub fn compile_source_to_svg(source: &str, labels: &[String]) -> TypstCompileResult {
  let Warned { output, warnings } = compile_document(source);
  let warnings = diagnostic_messages(&warnings);

  match output {
    Ok(document) => {
      let options = SvgOptions::default();
      let pages: Vec<String> = document
        .pages()
        .iter()
        .map(|page| typst_svg::svg(page, &options))
        .collect();
      let click_map = collect_click_regions(&document, labels);
      TypstCompileResult { ok: true, pages, errors: Vec::new(), warnings, click_map }
    }
    Err(diagnostics) => {
      let errors = diagnostic_messages(&diagnostics);
      TypstCompileResult { ok: false, pages: Vec::new(), errors, warnings, click_map: Vec::new() }
    }
  }
}

// ####################
// # CLICK-MAP
// ####################

/// Builds the click-map for the requested labels by walking each page frame. A label the emitter tagged a
/// block with lays out as a labeled group whose frame size is the block's bounding box; the walk matches
/// those groups against the requested names. Empty when no labels are requested.
fn collect_click_regions(document: &PagedDocument, labels: &[String]) -> Vec<ClickRegion> {
  if labels.is_empty() {
    return Vec::new();
  }
  // Labels arrive as strings, but the layout carries interned `Label`s, so build a lookup keyed by the
  // constructed label (there is no label -> string path to read the name back out during the walk).
  let label_map: HashMap<Label, String> = labels
    .iter()
    .filter_map(|name| Label::construct(Str::from(name.as_str())).ok().map(|label| (label, name.clone())))
    .collect();

  let mut regions = Vec::new();
  for (page_index, page) in document.pages().iter().enumerate() {
    walk_frame(&page.frame, Point::zero(), page_index, &label_map, &mut regions);
  }
  regions
}

/// Recursively walks a frame, accumulating absolute positions, and records a `ClickRegion` for every
/// labeled group whose label is in `label_map`. A group's `frame.size()` is its bounding box; the position
/// is the running sum of the local offsets down the group tree.
fn walk_frame(
  frame: &Frame,
  origin: Point,
  page_index: usize,
  label_map: &HashMap<Label, String>,
  regions: &mut Vec<ClickRegion>,
) {
  for (offset, item) in frame.items() {
    let position = Point::new(origin.x + offset.x, origin.y + offset.y);
    if let FrameItem::Group(group) = item {
      if let Some(label) = group.label {
        if let Some(id) = label_map.get(&label) {
          let size = group.frame.size();
          regions.push(ClickRegion {
            id: id.clone(),
            page: page_index,
            x: position.x.to_pt(),
            y: position.y.to_pt(),
            width: size.x.to_pt(),
            height: size.y.to_pt(),
          });
        }
      }
      walk_frame(&group.frame, position, page_index, label_map, regions);
    }
  }
}

/// Flattens a set of Typst diagnostics to their plain message lines.
fn diagnostic_messages(diagnostics: &[typst::diag::SourceDiagnostic]) -> Vec<String> {
  diagnostics
    .iter()
    .map(|diagnostic| diagnostic.message.to_string())
    .collect()
}

/// Joins a set of diagnostics into one readable error line, one message per `; ` segment. Falls back to a
/// generic message so a failure never surfaces as an empty string.
fn join_diagnostics(diagnostics: &[typst::diag::SourceDiagnostic]) -> String {
  let joined = diagnostic_messages(diagnostics).join("; ");
  if joined.is_empty() {
    "typst compilation failed with no diagnostics".to_string()
  } else {
    joined
  }
}

// ####################
// # PDF EXPORT
// ####################

/// Compiles a Typst source string to a single PDF document.
///
/// Returns the PDF bytes on a clean compile, or an `Err` carrying the joined diagnostic messages when the
/// source fails to compile or the PDF writer rejects the document. This is the export path, so a failure is
/// a plain `Err` rather than the preview's `ok = false` result. Warnings never fail the export.
pub fn compile_source_to_pdf(source: &str) -> Result<Vec<u8>, String> {
  let Warned { output, .. } = compile_document(source);
  let document = match output {
    Ok(document) => document,
    Err(diagnostics) => return Err(join_diagnostics(&diagnostics)),
  };

  typst_pdf::pdf(&document, &typst_pdf::PdfOptions::default())
    .map_err(|diagnostics| join_diagnostics(&diagnostics))
}

// ####################
// # COMMAND
// ####################

/// Compiles a Typst source to per-page SVG for the preview panel. The compile is CPU-bound, so it runs on
/// the blocking pool to keep the async runtime and the UI responsive. The returned `Err` is reserved for a
/// host failure (the worker could not run); a document that fails to compile still resolves to `Ok` with
/// `ok = false` and the error messages.
#[tauri::command]
pub async fn compile_typst_to_svg(source: String, labels: Vec<String>) -> Result<TypstCompileResult, String> {
  tauri::async_runtime::spawn_blocking(move || compile_source_to_svg(&source, &labels))
    .await
    .map_err(|join_error| join_error.to_string())
}

/// Compiles a Typst source to a single PDF document for the export flow. The compile and the PDF write are
/// CPU-bound, so they run on the blocking pool to keep the async runtime and the UI responsive. Unlike the
/// preview command, a compile or write failure resolves to `Err` with a readable message; success resolves
/// to the PDF bytes, which Tauri delivers to the frontend as a byte array. The outer `Err` also covers a
/// host failure where the worker itself could not run.
#[tauri::command]
pub async fn compile_typst_to_pdf(source: String) -> Result<Vec<u8>, String> {
  tauri::async_runtime::spawn_blocking(move || compile_source_to_pdf(&source))
    .await
    .map_err(|join_error| join_error.to_string())?
}

// ####################
// # TESTS
// ####################

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn compiles_a_valid_document_to_at_least_one_page() {
    let result = compile_source_to_svg("#set page(width: 200pt, height: 200pt)\n= Title\n\nBody text.", &[]);
    assert!(result.ok, "expected a clean compile, got errors: {:?}", result.errors);
    assert!(!result.pages.is_empty(), "expected at least one rendered page");
    assert!(result.pages[0].contains("<svg"), "expected the page to be an SVG document");
    assert!(result.errors.is_empty(), "a clean compile should have no errors");
  }

  #[test]
  fn reports_errors_for_a_broken_document() {
    let result = compile_source_to_svg("#let broken = (", &[]);
    assert!(!result.ok, "expected a compile failure for malformed source");
    assert!(result.pages.is_empty(), "a failed compile should render no pages");
    assert!(!result.errors.is_empty(), "a failed compile should report at least one error");
  }

  #[test]
  fn compiles_a_valid_document_to_pdf_bytes() {
    let bytes = compile_source_to_pdf("#set page(width: 200pt, height: 200pt)\n= Title\n\nBody text.")
      .expect("expected a valid document to produce PDF bytes");
    assert!(bytes.starts_with(b"%PDF"), "expected the PDF magic header, got {:?}", &bytes[..bytes.len().min(8)]);
  }

  #[test]
  fn reports_a_pdf_error_for_a_broken_document() {
    let error = compile_source_to_pdf("#let x = (").expect_err("expected a broken source to fail");
    assert!(!error.is_empty(), "a failed PDF compile should carry a message");
  }

  #[test]
  fn reuses_the_world_across_changing_sources() {
    // The persistent world swaps its source in place between compiles; sequential, differing, and broken
    // sources must each compile correctly (and the world must recover after a broken one).
    let first = compile_source_to_svg("#set page(width: 200pt, height: 200pt)\n= Alpha\n\nFirst body.", &[]);
    assert!(first.ok && !first.pages.is_empty(), "first source should compile: {:?}", first.errors);

    let second = compile_source_to_svg("#set page(width: 300pt, height: 300pt)\n= Beta\n\nSecond body, longer.\n\nMore.", &[]);
    assert!(second.ok && !second.pages.is_empty(), "a different source should compile: {:?}", second.errors);

    let broken = compile_source_to_svg("#let x = (", &[]);
    assert!(!broken.ok, "a broken source should fail");

    let recovered = compile_source_to_svg("#set page(width: 200pt, height: 200pt)\nRecovered.", &[]);
    assert!(recovered.ok && !recovered.pages.is_empty(), "the world should recover after a broken source: {:?}", recovered.errors);
  }

  #[test]
  fn resolves_the_bundled_font_families() {
    let result = compile_source_to_svg(
      "#set text(font: \"Inter\")\nBody in Inter.\n\n#show raw: set text(font: \"JetBrains Mono\")\n`code in mono`",
      &[],
    );
    assert!(result.ok, "expected a clean compile, got errors: {:?}", result.errors);
    let unknown_font = result
      .warnings
      .iter()
      .any(|warning| warning.to_lowercase().contains("unknown font"));
    assert!(!unknown_font, "the bundled fonts should resolve, warnings: {:?}", result.warnings);
  }

  // Guards the graph / diagram / image embedding path: Typst rasterizes an embedded SVG via resvg using the
  // bundled fonts, so its text must render as real pixels. A rendered raster compresses larger than a blank
  // one, so a clear size delta confirms the text is not silently dropped.
  #[test]
  fn embeds_an_svg_whose_text_renders() {
    fn embedded_svg_length(text_line_count: usize) -> usize {
      let lines: String = (0..text_line_count)
        .map(|row| format!("<text x=\"6\" y=\"{}\" font-family=\"Inter\" font-size=\"18\">The quick brown fox 0123456789</text>", 24 + row * 30))
        .collect();
      let inner_svg = format!("<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"420\" height=\"280\" viewBox=\"0 0 420 280\">{lines}</svg>");
      let escaped = inner_svg.replace('\\', "\\\\").replace('"', "\\\"");
      let source = format!("#set page(width: auto, height: auto, margin: 0pt)\n#image(bytes(\"{escaped}\"), format: \"svg\")");
      let result = compile_source_to_svg(&source, &[]);
      assert!(result.ok, "an embedded svg should compile: {:?}", result.errors);
      assert!(!result.pages.is_empty(), "expected a rendered page");
      result.pages[0].len()
    }
    let blank_length = embedded_svg_length(0);
    let text_length  = embedded_svg_length(8);
    assert!(
      text_length > blank_length + 400,
      "embedded svg text should render as pixels (blank={blank_length}, with text={text_length})",
    );
  }

  #[test]
  fn builds_a_click_map_for_labeled_blocks() {
    let source = "#set page(width: 300pt, height: 400pt)\n#block[First paragraph.] <blk-aaa>\n\n#block[Second paragraph.] <blk-bbb>";
    let labels = vec!["blk-aaa".to_string(), "blk-bbb".to_string()];
    let result = compile_source_to_svg(source, &labels);
    assert!(result.ok, "expected a clean compile, got errors: {:?}", result.errors);
    assert_eq!(result.click_map.len(), 2, "expected one region per labeled block, got {:?}", result.click_map);
    let ids: Vec<&str> = result.click_map.iter().map(|region| region.id.as_str()).collect();
    assert!(ids.contains(&"blk-aaa") && ids.contains(&"blk-bbb"), "both block ids should be mapped, got {ids:?}");
    for region in &result.click_map {
      assert_eq!(region.page, 0, "both blocks are on the first page");
      assert!(region.width > 0.0 && region.height > 0.0, "a region should carry a non-zero bbox: {region:?}");
    }
  }

  #[test]
  fn omits_the_click_map_when_no_labels_are_requested() {
    let result = compile_source_to_svg("#block[Labeled.] <blk-aaa>", &[]);
    assert!(result.ok, "expected a clean compile, got errors: {:?}", result.errors);
    assert!(result.click_map.is_empty(), "no labels requested means an empty click map");
  }
}
