// In-process Typst compiler for the live document preview. The frontend emits a `.typ` source from the
// current document and hands it here; the preview compile describes each page by a visual hash and its size
// (the page images are served separately, see typst_pages.rs), the math block preview gets one SVG per page,
// and both carry their diagnostics, so a compile failure surfaces as readable errors rather than a crash.
// Raster images are registered once into the world's asset store and named by path in the source, so their
// bytes are not re-sent and re-parsed on every compile.

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{Mutex, OnceLock};
use std::time::Instant;

use serde::Serialize;
use typst::diag::{FileError, FileResult, Severity, SourceDiagnostic, SourceResult, Warned};
use typst::foundations::{Bytes, Datetime, Label, Str};
use typst::layout::{Frame, FrameItem, Point};
use typst::syntax::{
  DiagSpan, DiagSpanKind, FileId, LinkedNode, RootedPath, Source, SyntaxKind, VirtualPath, VirtualRoot,
};
use typst::text::{Font, FontBook};
use typst::utils::LazyHash;
use typst::{Library, LibraryExt, World};
use typst_layout::PagedDocument;
use typst_svg::SvgOptions;

use crate::typst_pages::{remember_pages, PageDescriptor};

// ####################
// # EMBEDDED FONTS
// ####################
// The document typography the app renders with: Inter for body and headings, JetBrains Mono for code,
// metadata, level-3 headings and table headers (see the document CSS in src/lib/export.ts). Both are
// variable fonts; Typst 0.15 instances every weight the emitter asks for from the single file. Bundled at
// build time so the compiler is self-contained and the preview matches the exported document. The paths
// resolve relative to this source file.
//
// Equations need a font with an OpenType MATH table, which neither text font has; Typst sets equations in New
// Computer Modern Math by default, so that one face (from typst-assets, GUST Font License) is bundled too.

const INTER_FONT: &[u8] = include_bytes!("../fonts/Inter[opsz,wght].ttf");
const MONO_FONT: &[u8] = include_bytes!("../fonts/JetBrainsMono[wght].ttf");
const MATH_FONT: &[u8] = include_bytes!("../fonts/NewCMMath-Regular.otf");

/// How many compiles a memoized result survives before comemo evicts it, bounding memory while preserving the
/// warm world's incremental reuse: a fresh edit reuses the previous compile's memoized work (font loading,
/// unchanged blocks, per-page layout), so it recompiles only what changed instead of the whole document.
const COMEMO_EVICT_MAX_AGE: usize = 16;

/// The virtual path of the single in-memory main source. It never changes, so the source keeps one stable
/// `FileId` across edits, which is what lets comemo validate and reuse the previous compile's work.
const MAIN_PATH: &str = "/main.typ";

/// The virtual folder every registered asset lives under. The frontend names an image by its content hash
/// inside it (`/assets/<hash>.<ext>`), so a path always maps to the same bytes.
const ASSET_DIRECTORY: &str = "/assets/";

/// The IPC header carrying an asset's virtual path; the request body carries its raw bytes.
const ASSET_PATH_HEADER: &str = "asset-path";

// ####################
// # PERSISTENT WORLD
// ####################

/// The persistent Typst compile world: the standard library, the font book, the parsed fonts, the one
/// mutable main source, and the raster assets the source names by path. Everything but the source and the
/// assets is built once. An edit replaces the source text in place (an incremental reparse under the same
/// `FileId`); the following compile then reuses the memoized layout of the unchanged parts instead of starting
/// cold. Held behind a mutex and kept alive across command calls, so the memo cache stays warm; without this
/// the world (and its cache) was rebuilt every compile.
struct CompileWorld {
  library: LazyHash<Library>,
  book:    LazyHash<FontBook>,
  fonts:   Vec<Font>,
  main:    FileId,
  source:  Source,
  /// Image bytes registered once per session, so a compile reads them here instead of from the source.
  assets:  HashMap<FileId, Bytes>,
}

impl CompileWorld {
  fn new() -> Self {
    // Parsing the bundled fonts is a real per-compile cost that only needs doing once.
    let fonts: Vec<Font> = Font::iter(Bytes::new(INTER_FONT.to_vec()))
      .chain(Font::iter(Bytes::new(MONO_FONT.to_vec())))
      .chain(Font::iter(Bytes::new(MATH_FONT.to_vec())))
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
      assets: HashMap::new(),
    }
  }

  /// Replace the main source in place (an incremental reparse), keeping the same `FileId`.
  fn set_source(&mut self, text: &str) {
    self.source.replace(text);
  }

  /// Store an asset's bytes under its virtual path. A path already held is left as is: the path is a content
  /// hash, so the bytes are the same, and keeping the stored `Bytes` keeps its cached hash for comemo.
  fn add_asset(&mut self, id: FileId, bytes: Vec<u8>) {
    self.assets.entry(id).or_insert_with(|| Bytes::new(bytes));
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
    // The searched path keeps its leading slash so a missing asset reads `/assets/...` in the diagnostic,
    // which the frontend matches to re-register its assets after this store was lost.
    self
      .assets
      .get(&id)
      .cloned()
      .ok_or_else(|| FileError::NotFound(PathBuf::from(id.vpath().get_with_slash())))
  }
  fn font(&self, index: usize) -> Option<Font> {
    self.fonts.get(index).cloned()
  }
  fn today(&self, _offset: Option<typst::foundations::Duration>) -> Option<Datetime> {
    None
  }
}

/// The process-wide compile world, built on first use and reused (kept warm) across every compile. Compiles
/// serialize on the mutex, which is fine: the frontend keeps one preview compile in flight at a time.
fn compile_world() -> &'static Mutex<CompileWorld> {
  static WORLD: OnceLock<Mutex<CompileWorld>> = OnceLock::new();
  WORLD.get_or_init(|| Mutex::new(CompileWorld::new()))
}

// ####################
// # RESULT
// ####################
// Serialized to the frontend with camelCase keys to match the TypeScript result type. `ok` distinguishes a
// clean render (pages populated, errors empty) from a compile failure (pages empty, errors populated);
// warnings are carried in both cases. `diagnostics` repeats the same messages with their severity and the
// block each one points into; `errors` and `warnings` stay as plain lines for the callers that only print.

/// One compile: the pages (an SVG document each for the math preview, a `PageDescriptor` each for the live
/// preview), any diagnostics, and the click-map tying a rendered region back to the model block that produced
/// it (empty unless labels were requested).
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TypstCompileResult<Page> {
  pub ok: bool,
  pub pages: Vec<Page>,
  pub errors: Vec<String>,
  pub warnings: Vec<String>,
  pub diagnostics: Vec<TypstDiagnostic>,
  pub click_map: Vec<ClickRegion>,
  pub timings: CompileTimings,
}

/// One compiler diagnostic and the model block it points into: `block_id` is the bare block id (without the
/// `blk-` label prefix), or `None` when the diagnostic sits outside every labeled block (the preamble, a
/// section heading, or a span the compiler could not place in the main source). `block_line` is the 1-based
/// line of the diagnostic counted from the start of that block's content, `None` with no block. `hints` are the
/// compiler's follow-up suggestions, in order, possibly empty.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TypstDiagnostic {
  pub message: String,
  pub severity: DiagnosticSeverity,
  pub block_id: Option<String>,
  pub block_line: Option<u32>,
  pub hints: Vec<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum DiagnosticSeverity {
  Error,
  Warning,
}

/// Where the native time of one preview compile went, in milliseconds, for the frontend's latency trace.
/// `render_ms` is the SVG rendering, or for the live preview the page hashing; zero when the compile failed.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CompileTimings {
  pub compile_ms: f64,
  pub render_ms: f64,
}

/// One labeled model node's on-page footprint: the id it was emitted with, its 0-based page index (aligned
/// with `pages`), and its bounding box in Typst points (the page size is in the same unit, so the frontend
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
/// Also returns the milliseconds spent compiling, timed after the lock is taken so a wait behind another
/// compile does not count, and the parsed main source the diagnostics' spans resolve against (a cheap
/// shared clone, so the lock can be released before the spans are read).
fn compile_document(source: &str) -> (Warned<SourceResult<PagedDocument>>, f64, Source) {
  let mut world = compile_world().lock().expect("the compile world mutex is not poisoned");
  let started = Instant::now();
  world.set_source(source);
  let compiled = typst::compile::<PagedDocument>(&*world);
  comemo::evict(COMEMO_EVICT_MAX_AGE);
  (compiled, elapsed_ms(started), world.source.clone())
}

fn elapsed_ms(started: Instant) -> f64 {
  started.elapsed().as_secs_f64() * 1000.0
}

/// Compiles a Typst source string to one SVG document per page, plus a click-map for the requested labels.
/// The math block preview's path: its page is tiny, and its SVG inherits the surrounding text color.
pub fn compile_source_to_svg(source: &str, labels: &[String]) -> TypstCompileResult<String> {
  compile_source_with_pages(source, labels, |document| {
    let options = SvgOptions::default();
    document.pages().iter().map(|page| typst_svg::svg(page, &options)).collect()
  })
}

/// Compiles a Typst source string for the live preview: each page is kept in the page store and described by
/// its visual hash and size, plus a click-map for the requested labels. The frontend then fetches only the
/// page images whose hash it has not shown yet.
pub fn compile_source_to_preview(source: &str, labels: &[String]) -> TypstCompileResult<PageDescriptor> {
  compile_source_with_pages(source, labels, remember_pages)
}

/// The shared compile behind both result shapes, with `pages_of` turning a compiled document into its pages.
///
/// `labels` are the label names the emitter tagged blocks with (in the editor-instrumented emission); each
/// one found in the compiled layout yields a `ClickRegion`. An empty `labels` skips the frame walk entirely.
/// Never panics on bad input: an invalid document returns `ok = false` with the collected error messages,
/// reserving a genuine failure for the caller to treat as a host error. Warnings are always collected.
fn compile_source_with_pages<Page>(
  source: &str,
  labels: &[String],
  pages_of: impl FnOnce(&PagedDocument) -> Vec<Page>,
) -> TypstCompileResult<Page> {
  let (Warned { output, warnings: warning_diagnostics }, compile_ms, parsed) = compile_document(source);
  let warnings = diagnostic_messages(&warning_diagnostics);

  match output {
    Ok(document) => {
      let render_started = Instant::now();
      let pages = pages_of(&document);
      let timings = CompileTimings { compile_ms, render_ms: elapsed_ms(render_started) };
      let click_map = collect_click_regions(&document, labels);
      let diagnostics = locate_diagnostics(&parsed, labels, &warning_diagnostics);
      TypstCompileResult { ok: true, pages, errors: Vec::new(), warnings, diagnostics, click_map, timings }
    }
    Err(error_diagnostics) => {
      let errors = diagnostic_messages(&error_diagnostics);
      let timings = CompileTimings { compile_ms, render_ms: 0.0 };
      let all_diagnostics: Vec<SourceDiagnostic> =
        error_diagnostics.iter().chain(warning_diagnostics.iter()).cloned().collect();
      let diagnostics = locate_diagnostics(&parsed, labels, &all_diagnostics);
      TypstCompileResult { ok: false, pages: Vec::new(), errors, warnings, diagnostics, click_map: Vec::new(), timings }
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

// ####################
// # DIAGNOSTIC BLOCKS
// ####################
// The emitter wraps each block as `#block[...] <blk-{id}>`, so a block's label always FOLLOWS its content and a
// container child's label comes before its container's. The block owning a byte offset is therefore the first
// label at or after it whose block also starts at or before it: the innermost labeled block around it.

/// One labeled block's extent in the main source: where its label sits, and where its `#block[` call begins
/// when the parse tree still pairs the two (`None` when a broken parse swallowed the label).
struct LabeledBlockSpan {
  block_id:    String,
  label_start: usize,
  block_start: Option<usize>,
}

/// Maps each diagnostic to its severity and the block it points into. Labels are found in the source text
/// rather than in the parse tree, so a block whose own syntax is broken is still located.
fn locate_diagnostics(source: &Source, labels: &[String], diagnostics: &[SourceDiagnostic]) -> Vec<TypstDiagnostic> {
  let spans = if labels.is_empty() || diagnostics.is_empty() { Vec::new() } else { labeled_block_spans(source, labels) };
  diagnostics
    .iter()
    .map(|diagnostic| {
      let owner = diagnostic_range(source, diagnostic.span)
        .and_then(|range| owning_block(&spans, range.start).map(|span| (span, range.start)));
      let block_id = owner.map(|(span, _)| span.block_id.clone());
      let block_line = owner.and_then(|(span, offset)| block_relative_line(source.text(), span, offset));
      let severity = match diagnostic.severity {
        Severity::Error => DiagnosticSeverity::Error,
        Severity::Warning => DiagnosticSeverity::Warning,
      };
      let hints = diagnostic.hints.iter().map(|hint| hint.v.to_string()).collect();
      TypstDiagnostic { message: diagnostic.message.to_string(), severity, block_id, block_line, hints }
    })
    .collect()
}

/// The 1-based line of `offset` counted from the start of its block's content, just after the `#block[` that
/// opens it. When a broken parse left the label unpaired, the nearest `#block[` before the offset stands in
/// for the block's own opening.
fn block_relative_line(text: &str, span: &LabeledBlockSpan, offset: usize) -> Option<u32> {
  const BLOCK_OPENING: &str = "#block[";
  let content_start = match span.block_start {
    Some(start) => start + text.get(start..)?.find('[')? + 1,
    None => text.get(..offset)?.rfind(BLOCK_OPENING)? + BLOCK_OPENING.len(),
  };
  let before_offset = text.get(content_start..offset.max(content_start))?;
  u32::try_from(before_offset.matches('\n').count()).ok().map(|newlines| newlines + 1)
}

/// The byte range a diagnostic points at in the main source, or `None` for a detached span or one in
/// another file.
fn diagnostic_range(source: &Source, span: DiagSpan) -> Option<std::ops::Range<usize>> {
  match span.get() {
    DiagSpanKind::Number { id, num, sub_range } if id == source.id() => source.range(num, sub_range),
    DiagSpanKind::Range { id, range } if id == source.id() => Some(range),
    _ => None,
  }
}

/// Every occurrence of a requested label in the source text, in source order, paired with the start of the
/// block call it closes.
fn labeled_block_spans(source: &Source, labels: &[String]) -> Vec<LabeledBlockSpan> {
  let mut block_starts = HashMap::new();
  collect_block_starts(&LinkedNode::new(source.root()), &mut block_starts);

  let text = source.text();
  let mut spans: Vec<LabeledBlockSpan> = labels
    .iter()
    .flat_map(|label| {
      let block_id = label.strip_prefix("blk-").unwrap_or(label);
      let needle = format!("<{label}>");
      text
        .match_indices(&needle)
        .map(|(label_start, _)| LabeledBlockSpan {
          block_id: block_id.to_string(),
          label_start,
          block_start: block_starts.get(&label_start).copied(),
        })
        .collect::<Vec<_>>()
    })
    .collect();
  spans.sort_by_key(|span| span.label_start);
  spans
}

/// Records, for every label node in the tree, the offset of the expression it is attached to (its previous
/// non-trivia sibling), keyed by the label's own offset.
fn collect_block_starts(node: &LinkedNode, block_starts: &mut HashMap<usize, usize>) {
  if node.kind() == SyntaxKind::Label {
    if let Some(previous) = node.prev_sibling() {
      block_starts.insert(node.offset(), previous.offset());
    }
  }
  for child in node.children() {
    collect_block_starts(&child, block_starts);
  }
}

fn owning_block(spans: &[LabeledBlockSpan], offset: usize) -> Option<&LabeledBlockSpan> {
  spans
    .iter()
    .find(|span| span.label_start >= offset && span.block_start.map_or(true, |start| start <= offset))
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
  let (Warned { output, .. }, _compile_ms, _parsed) = compile_document(source);
  let document = match output {
    Ok(document) => document,
    Err(diagnostics) => return Err(join_diagnostics(&diagnostics)),
  };

  typst_pdf::pdf(&document, &typst_pdf::PdfOptions::default())
    .map_err(|diagnostics| join_diagnostics(&diagnostics))
}

/// Compiles through the shared warm world and hands back the document, for tests that inspect pages.
#[cfg(test)]
pub(crate) fn compile_document_for_tests(source: &str) -> Option<PagedDocument> {
  compile_document(source).0.output.ok()
}

// ####################
// # ASSETS
// ####################

/// Registers one asset's bytes under a virtual path inside the asset folder, for every later compile to read.
/// Rejects a path outside that folder, so no registration can shadow the main source.
pub fn register_asset(path: &str, bytes: Vec<u8>) -> Result<(), String> {
  let vpath = VirtualPath::new(path).map_err(|error| format!("invalid asset path {path}: {error:?}"))?;
  // Checked after normalization, so a `..` segment cannot climb out of the folder.
  if !path.starts_with(ASSET_DIRECTORY) || !vpath.get_with_slash().starts_with(ASSET_DIRECTORY) {
    return Err(format!("an asset path must sit in {ASSET_DIRECTORY}, got {path}"));
  }
  let id = RootedPath::new(VirtualRoot::Project, vpath).intern();
  let mut world = compile_world().lock().expect("the compile world mutex is not poisoned");
  world.add_asset(id, bytes);
  Ok(())
}

// ####################
// # COMMAND
// ####################

/// Compiles a Typst source to per-page SVG for the math block preview. The compile is CPU-bound, so it runs
/// on the blocking pool to keep the async runtime and the UI responsive. The returned `Err` is reserved for a
/// host failure (the worker could not run); a document that fails to compile still resolves to `Ok` with
/// `ok = false` and the error messages.
#[tauri::command]
pub async fn compile_typst_to_svg(source: String, labels: Vec<String>) -> Result<TypstCompileResult<String>, String> {
  tauri::async_runtime::spawn_blocking(move || compile_source_to_svg(&source, &labels))
    .await
    .map_err(|join_error| join_error.to_string())
}

/// Compiles a Typst source for the live preview panes: page descriptors, click-map and diagnostics, with the
/// page images left to the `typstpage` URI scheme. Runs on the blocking pool, and fails like
/// `compile_typst_to_svg`.
#[tauri::command]
pub async fn compile_typst_preview(
  source: String,
  labels: Vec<String>,
) -> Result<TypstCompileResult<PageDescriptor>, String> {
  tauri::async_runtime::spawn_blocking(move || compile_source_to_preview(&source, &labels))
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

/// Registers one image asset for the compiles that follow. The bytes arrive as the raw IPC body and the virtual
/// path in the `Asset-Path` header, so a large image crosses the bridge once, never as a JSON number array.
/// Registering waits on the compile world's lock, so it runs on the blocking pool rather than stall the async
/// runtime behind a compile in progress.
#[tauri::command]
pub async fn register_typst_assets(request: tauri::ipc::Request<'_>) -> Result<(), String> {
  let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
    return Err("register_typst_assets expects a raw binary body".to_string());
  };
  let path = request
    .headers()
    .get(ASSET_PATH_HEADER)
    .and_then(|value| value.to_str().ok())
    .ok_or_else(|| format!("register_typst_assets expects an {ASSET_PATH_HEADER} header"))?
    .to_string();
  let bytes = bytes.clone();
  tauri::async_runtime::spawn_blocking(move || register_asset(&path, bytes))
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
  fn reports_native_timings_with_the_result() {
    let result = compile_source_to_svg("#set page(width: 200pt, height: 200pt)\nTimed.", &[]);
    assert!(result.ok, "expected a clean compile, got errors: {:?}", result.errors);
    assert!(result.timings.compile_ms > 0.0, "a compile takes measurable time: {:?}", result.timings);
    assert!(result.timings.render_ms >= 0.0, "render time is never negative: {:?}", result.timings);

    let broken = compile_source_to_svg("#let broken = (", &[]);
    assert_eq!(broken.timings.render_ms, 0.0, "a failed compile renders nothing");
  }

  #[test]
  fn describes_preview_pages_by_hash_and_size() {
    let source = "#set page(width: 200pt, height: 300pt)\n#block[One.] <blk-aaa>\n#pagebreak()\n#block[Two.] <blk-bbb>";
    let result = compile_source_to_preview(source, &labels_of(&["aaa", "bbb"]));
    assert!(result.ok, "expected a clean compile, got errors: {:?}", result.errors);
    assert_eq!(result.pages.len(), 2, "one descriptor per page");
    assert_ne!(result.pages[0].hash, result.pages[1].hash, "different pages look different");
    assert!(result.pages.iter().all(|page| (page.width_pt - 200.0).abs() < 0.01 && (page.height_pt - 300.0).abs() < 0.01));
    assert_eq!(result.click_map.len(), 2, "the click map comes with the descriptors");

    let broken = compile_source_to_preview("#let broken = (", &[]);
    assert!(!broken.ok && broken.pages.is_empty(), "a failed compile describes no pages");
    assert_eq!(broken.timings.render_ms, 0.0, "a failed compile hashes nothing");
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

  #[test]
  fn typesets_equations_with_the_bundled_math_font() {
    let in_document = compile_source_to_svg(
      "#set text(font: \"Inter\")\nInline $x^2 + y^2 = z^2$ and display:\n\n$ sum_(i=1)^n x_i = integral_0^1 f(t) dif t $",
      &[],
    );
    assert!(in_document.ok, "equations in a document should compile: {:?}", in_document.errors);

    let scaled = compile_source_to_svg("#text(size: 1.5em)[$ x^2 $]", &[]);
    assert!(scaled.ok, "a scaled equation should compile: {:?}", scaled.errors);

    // The math block preview's source shape (src/lib/typst/compileMathPreview.ts): a transparent page, and a
    // sentinel ink the frontend swaps for currentColor, so it must reach the SVG as that literal hex.
    let math_block_preview = compile_source_to_svg(
      "#set page(width: auto, height: auto, margin: 0pt, fill: none)\n#set text(size: 11pt, fill: rgb(\"#010203\"))\n$ a/b + sqrt(c) $",
      &[],
    );
    assert!(math_block_preview.ok, "the math block preview should compile: {:?}", math_block_preview.errors);
    let svg = &math_block_preview.pages[0];
    assert!(svg.contains("#010203"), "the sentinel ink should appear literally in the SVG");
    assert!(!svg.to_lowercase().contains("#ffffff"), "a transparent page should paint no white background");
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

  fn labels_of(ids: &[&str]) -> Vec<String> {
    ids.iter().map(|id| format!("blk-{id}")).collect()
  }

  fn error_block_ids(result: &TypstCompileResult<String>) -> Vec<Option<&str>> {
    result
      .diagnostics
      .iter()
      .filter(|diagnostic| diagnostic.severity == DiagnosticSeverity::Error)
      .map(|diagnostic| diagnostic.block_id.as_deref())
      .collect()
  }

  #[test]
  fn maps_an_error_to_the_block_that_holds_it() {
    let source = "#set page(width: 300pt, height: 400pt)\n#block[First paragraph.] <blk-aaa>\n\n#block[#(1 +)] <blk-bbb>";
    let result = compile_source_to_svg(source, &labels_of(&["aaa", "bbb"]));
    assert!(!result.ok, "expected the broken second block to fail the compile");
    let block_ids = error_block_ids(&result);
    assert!(!block_ids.is_empty(), "a failed compile carries error diagnostics");
    assert!(block_ids.iter().all(|id| *id == Some("bbb")), "every error belongs to the second block: {block_ids:?}");
    assert_eq!(result.errors.len(), block_ids.len(), "the plain error lines stay in step with the diagnostics");
  }

  #[test]
  fn maps_an_error_in_a_container_child_to_the_child() {
    let source = "#set page(width: 300pt, height: 400pt)\n#block[Intro.] <blk-intro>\n\n#block[#grid(\n  columns: (50%, 50%),\n  [#block[Left.] <blk-left>],\n  [#block[#(1 +)] <blk-right>],\n)] <blk-box>";
    let result = compile_source_to_svg(source, &labels_of(&["intro", "box", "left", "right"]));
    assert!(!result.ok, "expected the broken child to fail the compile");
    let block_ids = error_block_ids(&result);
    assert!(!block_ids.is_empty(), "a failed compile carries error diagnostics");
    assert!(block_ids.iter().all(|id| *id == Some("right")), "the error belongs to the nested child: {block_ids:?}");
  }

  #[test]
  fn leaves_a_preamble_error_at_document_level() {
    let source = "#let accent = rgb(\"#zz\")\n#set page(width: 300pt, height: 400pt)\n#block[First.] <blk-aaa>\n\n#block[Second.] <blk-bbb>";
    let result = compile_source_to_svg(source, &labels_of(&["aaa", "bbb"]));
    assert!(!result.ok, "expected the invalid color to fail the compile");
    let block_ids = error_block_ids(&result);
    assert!(!block_ids.is_empty(), "a failed compile carries error diagnostics");
    assert!(block_ids.iter().all(Option::is_none), "a preamble error belongs to no block: {block_ids:?}");
  }

  #[test]
  fn a_valid_document_carries_no_error_diagnostics() {
    let source = "#set page(width: 300pt, height: 400pt)\n#block[First.] <blk-aaa>\n\n#block[Second.] <blk-bbb>";
    let result = compile_source_to_svg(source, &labels_of(&["aaa", "bbb"]));
    assert!(result.ok, "expected a clean compile, got errors: {:?}", result.errors);
    assert!(error_block_ids(&result).is_empty(), "a clean compile has no error diagnostics: {:?}", result.diagnostics);
    assert_eq!(result.diagnostics.len(), result.warnings.len(), "any diagnostic left is a warning");
  }

  #[test]
  fn serializes_diagnostics_in_camel_case() {
    let result = compile_source_to_svg("#block[#(1 +)] <blk-aaa>", &labels_of(&["aaa"]));
    let json = serde_json::to_value(&result).expect("the result serializes");
    let first = &json["diagnostics"][0];
    assert_eq!(first["severity"], "error");
    assert_eq!(first["blockId"], "aaa");
    assert_eq!(first["blockLine"], 1);
    assert!(first["message"].is_string(), "a diagnostic carries its message: {first}");
  }

  fn error_block_lines(result: &TypstCompileResult<String>) -> Vec<Option<u32>> {
    result
      .diagnostics
      .iter()
      .filter(|diagnostic| diagnostic.severity == DiagnosticSeverity::Error)
      .map(|diagnostic| diagnostic.block_line)
      .collect()
  }

  #[test]
  fn counts_the_error_line_from_the_start_of_its_block() {
    let source = "#set page(width: 300pt, height: 400pt)\n#block[First.\n\nStill first.] <blk-aaa>\n\n#block[Line one\n\nline three #(1 +)] <blk-bbb>";
    let result = compile_source_to_svg(source, &labels_of(&["aaa", "bbb"]));
    assert!(!result.ok, "expected the broken second block to fail the compile");
    let lines = error_block_lines(&result);
    assert!(!lines.is_empty(), "a failed compile carries error diagnostics");
    assert!(lines.iter().all(|line| *line == Some(3)), "the error sits on the block's third line: {lines:?}");
  }

  #[test]
  fn puts_an_error_on_the_first_line_of_a_one_line_block() {
    let source = "#set page(width: 300pt, height: 400pt)\n\n\n#block[#(1 +)] <blk-aaa>";
    let result = compile_source_to_svg(source, &labels_of(&["aaa"]));
    let lines = error_block_lines(&result);
    assert!(!lines.is_empty(), "a failed compile carries error diagnostics");
    assert!(lines.iter().all(|line| *line == Some(1)), "the error sits on the block's first line: {lines:?}");
  }

  #[test]
  fn counts_the_error_line_inside_a_container_child() {
    let source = "#set page(width: 300pt, height: 400pt)\n#block[#grid(\n  columns: (50%, 50%),\n  [#block[Left.] <blk-left>],\n  [#block[Right\n\n#(1 +)] <blk-right>],\n)] <blk-box>";
    let result = compile_source_to_svg(source, &labels_of(&["box", "left", "right"]));
    let block_ids = error_block_ids(&result);
    assert!(block_ids.iter().all(|id| *id == Some("right")), "the error belongs to the nested child: {block_ids:?}");
    let lines = error_block_lines(&result);
    assert!(!lines.is_empty() && lines.iter().all(|line| *line == Some(3)), "line counted from the child's content: {lines:?}");
  }

  #[test]
  fn leaves_a_document_level_error_without_a_block_line() {
    let source = "#let accent = rgb(\"#zz\")\n#set page(width: 300pt, height: 400pt)\n#block[First.] <blk-aaa>";
    let result = compile_source_to_svg(source, &labels_of(&["aaa"]));
    let lines = error_block_lines(&result);
    assert!(!lines.is_empty(), "a failed compile carries error diagnostics");
    assert!(lines.iter().all(Option::is_none), "a preamble error has no block line: {lines:?}");
  }

  #[test]
  fn places_an_error_whose_broken_parse_swallows_the_label() {
    let source = "#set page(width: 300pt, height: 400pt)\n#block[First.] <blk-aaa>\n\n#block[One\n\n#(1 + ] <blk-bbb>";
    let result = compile_source_to_svg(source, &labels_of(&["aaa", "bbb"]));
    assert!(!result.ok, "expected the unclosed delimiter to fail the compile");
    let located: Vec<(Option<&str>, Option<u32>)> = result
      .diagnostics
      .iter()
      .filter(|diagnostic| diagnostic.severity == DiagnosticSeverity::Error)
      .map(|diagnostic| (diagnostic.block_id.as_deref(), diagnostic.block_line))
      .collect();
    assert!(located.iter().any(|(id, _)| *id == Some("bbb")), "the error belongs to the broken block: {located:?}");
    assert!(
      located.iter().filter(|(id, _)| *id == Some("bbb")).all(|(_, line)| line.is_some_and(|value| value >= 1)),
      "a located error carries a block line: {located:?}",
    );
  }

  // The frontend's quarantine stub: an empty block of the failing block's last height, keeping its label, so
  // the page keeps its layout and the click map still yields the block's region at that height.
  #[test]
  fn maps_a_quarantine_stub_to_a_region_of_its_height() {
    let source = "#set page(width: 300pt, height: 400pt)\n#block[First.] <blk-aaa>\n\n#block(width: 100%, height: 42pt)[] <blk-bbb>";
    let result = compile_source_to_svg(source, &labels_of(&["aaa", "bbb"]));
    assert!(result.ok, "a stub compiles: {:?}", result.errors);
    let stub = result.click_map.iter().find(|region| region.id == "blk-bbb").expect("the stub keeps its region");
    assert!((stub.height - 42.0).abs() < 0.01, "the stub region has the stub height: {stub:?}");
  }

  #[test]
  fn carries_the_compiler_hints_of_a_diagnostic() {
    let result = compile_source_to_svg("#block[$ ab $] <blk-aaa>", &labels_of(&["aaa"]));
    assert!(!result.ok, "a multi-letter math variable fails the compile");
    let error = result
      .diagnostics
      .iter()
      .find(|diagnostic| diagnostic.severity == DiagnosticSeverity::Error)
      .expect("a failed compile carries an error diagnostic");
    assert!(!error.hints.is_empty(), "the unknown variable error comes with hints: {error:?}");
    assert!(error.hints.iter().all(|hint| !hint.is_empty()), "no hint is blank: {:?}", error.hints);

    let json = serde_json::to_value(&result).expect("the result serializes");
    let hints = json["diagnostics"][0]["hints"].as_array().expect("hints serialize as an array");
    assert_eq!(hints.len(), error.hints.len());

    let clean = compile_source_to_svg("#block[#(1 +)] <blk-aaa>", &labels_of(&["aaa"]));
    let json = serde_json::to_value(&clean).expect("the result serializes");
    assert!(json["diagnostics"][0]["hints"].is_array(), "a diagnostic without hints still carries the array");
  }

  // The frontend's quarantine error panel (errorPanelToTypst in src/lib/typst/emitter.ts), with the document
  // colors of each theme: a warning-glyph title, a two-line message, a hint, and a message written to break out
  // of its string. It compiles, keeps its labeled region at full width, and grows with its text.
  fn error_panel_source(colors: (&str, &str, &str, &str), message: &str) -> String {
    let (fill, accent, text, muted) = colors;
    format!(
      "#set page(width: 300pt, height: 400pt, margin: 20pt)\n#set text(font: \"Inter\")\n#block[Before.] <blk-aaa>\n\n\
       #block(width: 100%, fill: rgb(\"{fill}\"), stroke: (left: 3pt + rgb(\"{accent}\"), rest: 0.75pt + rgb(\"{accent}\").transparentize(55%)), \
       radius: 3pt, inset: (x: 10pt, y: 8pt))[#{{ set text(size: 0.8em); set par(spacing: 0.45em); \
       text(weight: 600, fill: rgb(\"{accent}\"), \"\u{26A0} Math error - line 3\"); parbreak(); {message}; parbreak(); \
       text(fill: rgb(\"{muted}\"), \"Hint: close the bracket\") }}] <blk-bbb>\n\n#block[After.] <blk-ccc>",
      message = message.replace("TEXT", text),
    )
  }

  #[test]
  fn compiles_a_quarantine_error_panel_in_both_themes() {
    const LIGHT: (&str, &str, &str, &str) = ("#fff1f2", "#e11d48", "#374151", "#6b7280");
    const DARK: (&str, &str, &str, &str) = ("#1f0a0a", "#f85149", "#c9d1d9", "#8b949e");
    let one_line = r#"text(fill: rgb("TEXT"), "unclosed delimiter")"#;
    let two_lines = r#"text(fill: rgb("TEXT"), "expected expression"); linebreak(); text(fill: rgb("TEXT"), "\"); panic(\"pwned\") }] <blk-ccc> #let x = \\")"#;
    let labels = labels_of(&["aaa", "bbb", "ccc"]);

    for colors in [LIGHT, DARK] {
      let short = compile_source_to_svg(&error_panel_source(colors, one_line), &labels);
      let tall = compile_source_to_svg(&error_panel_source(colors, two_lines), &labels);
      for result in [&short, &tall] {
        assert!(result.ok, "the error panel compiles: {:?}", result.errors);
        let ids: Vec<&str> = result.click_map.iter().map(|region| region.id.as_str()).collect();
        assert_eq!(ids.iter().filter(|id| **id == "blk-ccc").count(), 1, "the hostile message adds no label: {ids:?}");
      }
      let panel_of = |result: &TypstCompileResult<String>| {
        result.click_map.iter().find(|region| region.id == "blk-bbb").map(|region| (region.width, region.height)).expect("the panel keeps its region")
      };
      let (short_width, short_height) = panel_of(&short);
      let (_, tall_height) = panel_of(&tall);
      assert!((short_width - 260.0).abs() < 0.01, "the panel spans the text width: {short_width}");
      assert!(tall_height > short_height + 5.0, "a second message line grows the panel ({short_height} -> {tall_height})");
    }
  }

  #[test]
  fn covers_the_error_panel_warning_glyph_with_a_bundled_font() {
    let world = CompileWorld::new();
    assert!(
      world.fonts.iter().any(|font| font.info().coverage.contains(0x26A0)),
      "a bundled font draws the warning sign",
    );
  }

  // A 1x1 grayscale PNG with valid chunk checksums. Each asset test registers under its own path, since the
  // world is shared by every test.
  const PNG_1X1: &[u8] = &[
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52, 0x00, 0x00,
    0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x00, 0x00, 0x00, 0x00, 0x3a, 0x7e, 0x9b, 0x55, 0x00, 0x00, 0x00,
    0x0a, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x68, 0x00, 0x00, 0x00, 0x82, 0x00, 0x81, 0x77, 0xcd, 0x72,
    0xb6, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
  ];

  fn image_source(path: &str) -> String {
    format!("#set page(width: 200pt, height: 200pt, margin: 20pt)\n#block[#align(center)[#image(\"{path}\", width: 50%)]] <blk-img>")
  }

  #[test]
  fn compiles_an_image_from_a_registered_asset() {
    register_asset("/assets/registered-test.png", PNG_1X1.to_vec()).expect("a valid asset path registers");
    let result = compile_source_to_svg(&image_source("/assets/registered-test.png"), &labels_of(&["img"]));
    assert!(result.ok, "a registered asset compiles: {:?}", result.errors);
    assert_eq!(result.pages.len(), 1, "expected one page");
    let region = result.click_map.iter().find(|region| region.id == "blk-img").expect("the image block has a region");
    assert!((region.height - 80.0).abs() < 0.01, "a square image at half of the 160pt text width is 80pt tall: {region:?}");
  }

  #[test]
  fn keeps_serving_a_registered_asset_across_compiles() {
    register_asset("/assets/kept-test.png", PNG_1X1.to_vec()).expect("a valid asset path registers");
    let first = compile_source_to_svg(&image_source("/assets/kept-test.png"), &[]);
    assert!(first.ok, "the first compile reads the asset: {:?}", first.errors);
    let unrelated = compile_source_to_svg("#set page(width: 200pt, height: 200pt)\nNo image.", &[]);
    assert!(unrelated.ok, "an unrelated compile runs in between: {:?}", unrelated.errors);
    let again = compile_source_to_svg(&image_source("/assets/kept-test.png"), &[]);
    assert!(again.ok, "a later compile still reads the asset: {:?}", again.errors);
    register_asset("/assets/kept-test.png", PNG_1X1.to_vec()).expect("registering a held path again is harmless");
    let after_repeat = compile_source_to_pdf(&image_source("/assets/kept-test.png")).expect("the PDF export reads the asset");
    assert!(after_repeat.starts_with(b"%PDF"), "expected the PDF magic header");
  }

  #[test]
  fn reports_a_missing_asset_as_a_block_diagnostic_naming_its_path() {
    let result = compile_source_to_svg(&image_source("/assets/never-registered.png"), &labels_of(&["img"]));
    assert!(!result.ok, "an unregistered asset fails the compile");
    let error = result
      .diagnostics
      .iter()
      .find(|diagnostic| diagnostic.severity == DiagnosticSeverity::Error)
      .expect("a failed compile carries an error diagnostic");
    assert!(
      error.message.contains("file not found (searched at /assets/never-registered.png)"),
      "the message names the missing asset path: {}",
      error.message,
    );
    assert_eq!(error.block_id.as_deref(), Some("img"), "the error sits in the image block");

    let pdf_error = compile_source_to_pdf(&image_source("/assets/never-registered.png")).expect_err("the PDF export fails too");
    assert!(pdf_error.contains("searched at /assets/never-registered.png"), "the PDF error names the path: {pdf_error}");
  }

  #[test]
  fn rejects_an_asset_path_outside_the_asset_folder() {
    assert!(register_asset("/main.typ", PNG_1X1.to_vec()).is_err(), "the main source cannot be shadowed");
    assert!(register_asset("assets/relative.png", PNG_1X1.to_vec()).is_err(), "a path must be rooted in the asset folder");
    assert!(register_asset("/assets/../main.typ", PNG_1X1.to_vec()).is_err(), "a path cannot climb out of the folder");
  }

  #[test]
  fn omits_the_click_map_when_no_labels_are_requested() {
    let result = compile_source_to_svg("#block[Labeled.] <blk-aaa>", &[]);
    assert!(result.ok, "expected a clean compile, got errors: {:?}", result.errors);
    assert!(result.click_map.is_empty(), "no labels requested means an empty click map");
  }
}
