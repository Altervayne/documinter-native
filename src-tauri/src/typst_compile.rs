// In-process Typst compiler for the live document preview. The frontend emits a bundle of `.typ` files (a main
// source and the side files it includes) and hands it here with a node table: the byte range each model node
// occupies in each file. The preview compile describes each page by a visual hash and its size (the page images
// are served separately, see typst_pages.rs), returns each node's boxes on the pages (see typst_regions.rs), and
// reports every diagnostic as a file byte range with its line and node, so a compile failure surfaces as readable
// errors rather than a crash. Nothing here knows the model: ids are opaque strings from the table. Raster images
// are registered once into the world's asset store and named by path in the source, so their bytes are not
// re-sent and re-parsed on every compile; the frontend evicts the ones no open document names any more. A preview
// compile belongs to a session, which keeps the sources sent last (an edit travels as a splice, see
// typst_preview_session.rs) and the boxes and fields of the pages the frontend already holds (see
// typst_page_delta.rs), so a compile sends what the edit changed rather than the whole document.

use std::collections::{HashMap, HashSet};
use std::ops::Range;
use std::path::PathBuf;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, OnceLock};
use std::time::{Instant, SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use typst::diag::{FileError, FileResult, Severity, SourceDiagnostic, SourceResult, Warned};
use typst::foundations::{Bytes, Datetime};
use typst::syntax::{DiagSpan, DiagSpanKind, FileId, RootedPath, Source, VirtualPath, VirtualRoot};
use typst::text::{Font, FontBook};
use typst::utils::LazyHash;
use typst::{Library, LibraryExt, World};
use typst_layout::PagedDocument;
use typst_svg::SvgOptions;

use crate::lock_recovery::lock_or_reset;
use crate::typst_page_delta::{page_delta, FieldData, HeldKeys, PageData, WalkCaches};
use crate::typst_pages::{priority_page_image, remember_hashed_pages, visual_hashes, PageDescriptor, PageImage, PriorityImage};
use crate::typst_preview_session::{preview_sessions, FileUpdate, PreviewSessions, SessionRefusal, TablePatch, Tables};
use crate::typst_regions::{ClickRegion, NodeEntry, NodeTable};
use crate::typst_text_geometry::{FieldGeometry, LeafEntry, LeafTable};

// ####################
// # EMBEDDED FONTS
// ####################
// The document typography the app renders with: Inter (upright and italic) for body and headings, JetBrains Mono for code,
// metadata, level-3 headings and table headers (see the document CSS in src/lib/export.ts). Both are
// variable fonts; Typst 0.15 instances every weight the emitter asks for from the single file. Bundled at
// build time so the compiler is self-contained and the preview matches the exported document. The paths
// resolve relative to this source file.
//
// Equations need a font with an OpenType MATH table, which neither text font has; Typst sets equations in New
// Computer Modern Math by default, so that one face (from typst-assets, GUST Font License) is bundled too.
// A document may also name a serif, Libertinus Serif: the very static files the stock compiler embeds (from
// typst-assets, OFL 1.1), so the preview and an export set it alike and no export carries them.
// Each font's licence text sits beside it in the fonts folder.

pub(crate) const INTER_FONT: &[u8] = include_bytes!("../fonts/Inter[opsz,wght].ttf");
// Typst never fakes a slant, so emphasis only reads as italic with the real italic face beside the upright one.
pub(crate) const INTER_ITALIC_FONT: &[u8] = include_bytes!("../fonts/Inter-Italic[opsz,wght].ttf");
pub(crate) const MONO_FONT: &[u8] = include_bytes!("../fonts/JetBrainsMono[wght].ttf");
pub(crate) const MATH_FONT: &[u8] = include_bytes!("../fonts/NewCMMath-Regular.otf");
/// The serif faces. Of two weights as close to the one asked for, Typst takes the earlier, so the lighter comes first.
pub(crate) const SERIF_FONTS: [&[u8]; 6] = [
  include_bytes!("../fonts/LibertinusSerif-Regular.otf"),
  include_bytes!("../fonts/LibertinusSerif-Italic.otf"),
  include_bytes!("../fonts/LibertinusSerif-Semibold.otf"),
  include_bytes!("../fonts/LibertinusSerif-SemiboldItalic.otf"),
  include_bytes!("../fonts/LibertinusSerif-Bold.otf"),
  include_bytes!("../fonts/LibertinusSerif-BoldItalic.otf"),
];

/// How many evictions a memoized result survives unused before comemo drops it, bounding memory while preserving
/// the warm world's incremental reuse: a fresh edit reuses the previous compile's memoized work (font loading,
/// unchanged blocks, per-page layout), so it recompiles only what changed instead of the whole document. With an
/// eviction every `COMPILES_PER_EVICTION` compiles, a result survives about 16 compiles.
const COMEMO_EVICT_MAX_AGE: usize = 4;

/// How many compiles run between two evictions. An eviction walks the whole memo cache (a few ms on a long
/// document), so it is not paid on every keystroke, and a preview compile pays it after its response has gone.
const COMPILES_PER_EVICTION: usize = 4;

/// The virtual path of the main source. Every path keeps one stable `FileId` across edits, which is what lets
/// comemo validate and reuse the previous compile's work.
const MAIN_PATH: &str = "/main.typ";

/// The virtual folder every registered asset lives under. The frontend names an image by its content hash
/// inside it (`/assets/<hash>.<ext>`), so a path always maps to the same bytes.
const ASSET_DIRECTORY: &str = "/assets/";

/// The IPC header carrying an asset's virtual path; the request body carries its raw bytes.
const ASSET_PATH_HEADER: &str = "asset-path";

// ####################
// # PERSISTENT WORLD
// ####################

/// One source file of a compile bundle: its virtual path and its text.
#[derive(Debug, Clone, Deserialize)]
pub struct SourceFile {
  pub path: String,
  pub text: String,
}

/// The persistent Typst compile world: the standard library, the font book, the parsed fonts, the source files
/// of the current bundle, and the raster assets the sources name by path. Everything but the sources and the
/// assets is built once. An edit replaces each file's text in place (an incremental reparse under the same
/// `FileId`); the following compile then reuses the memoized layout of the unchanged parts instead of starting
/// cold. Held behind a mutex and kept alive across command calls, so the memo cache stays warm.
struct CompileWorld {
  library: LazyHash<Library>,
  book:    LazyHash<FontBook>,
  fonts:   Vec<Font>,
  main:    FileId,
  sources: HashMap<FileId, Source>,
  /// Image bytes registered once per session, so a compile reads them here instead of from the source.
  assets:  HashMap<FileId, Bytes>,
}

fn project_file_id(vpath: VirtualPath) -> FileId {
  RootedPath::new(VirtualRoot::Project, vpath).intern()
}

/// The id of a bundle file's path. Refuses a path that is not absolute, that normalizes to another path (a `..`
/// segment), or that sits in the asset folder, so no source can shadow an asset.
pub(crate) fn source_file_id(path: &str) -> Result<FileId, String> {
  let vpath = VirtualPath::new(path).map_err(|error| format!("invalid source path {path}: {error:?}"))?;
  if !path.starts_with('/') || vpath.get_with_slash() != path {
    return Err(format!("a source path must be absolute and normalized, got {path}"));
  }
  if path.starts_with(ASSET_DIRECTORY) {
    return Err(format!("a source path cannot sit in {ASSET_DIRECTORY}, got {path}"));
  }
  Ok(project_file_id(vpath))
}

impl CompileWorld {
  fn new() -> Self {
    // Parsing the bundled fonts is a real per-compile cost that only needs doing once.
    let fonts: Vec<Font> = Font::iter(Bytes::new(INTER_FONT.to_vec()))
      .chain(Font::iter(Bytes::new(INTER_ITALIC_FONT.to_vec())))
      .chain(Font::iter(Bytes::new(MONO_FONT.to_vec())))
      .chain(Font::iter(Bytes::new(MATH_FONT.to_vec())))
      .chain(SERIF_FONTS.iter().flat_map(|data| Font::iter(Bytes::new(data.to_vec()))))
      .collect();
    let book = FontBook::from_fonts(&fonts);
    let main = project_file_id(VirtualPath::new(MAIN_PATH).expect("the main virtual path is valid"));
    Self {
      library: LazyHash::new(Library::builder().build()),
      book: LazyHash::new(book),
      fonts,
      main,
      sources: HashMap::new(),
      assets: HashMap::new(),
    }
  }

  /// Makes the bundle's files the world's sources: a path already held is replaced in place (same `FileId`), a
  /// new one is added, and one the bundle no longer names is dropped. The whole bundle is refused, leaving the
  /// world as it was, when a path is invalid or the main source is missing.
  fn set_files(&mut self, files: &[SourceFile]) -> Result<(), String> {
    let ids = files.iter().map(|file| source_file_id(&file.path)).collect::<Result<Vec<_>, _>>()?;
    if !ids.contains(&self.main) {
      return Err(format!("a compile bundle needs {MAIN_PATH}"));
    }
    for (file, id) in files.iter().zip(&ids) {
      match self.sources.get_mut(id) {
        Some(source) => {
          source.replace(&file.text);
        }
        None => {
          self.sources.insert(*id, Source::new(*id, file.text.clone()));
        }
      }
    }
    let kept: HashSet<FileId> = ids.into_iter().collect();
    self.sources.retain(|id, _| kept.contains(id));
    Ok(())
  }

  /// Makes these sources, a session's (typst_preview_session.rs), the world's: each replaces the world's source of
  /// its path, and a source no longer among them is dropped. Refused, leaving the world as it was, without the main
  /// source.
  fn set_sources(&mut self, sources: Vec<Source>) -> Result<(), String> {
    if !sources.iter().any(|source| source.id() == self.main) {
      return Err(format!("a compile bundle needs {MAIN_PATH}"));
    }
    let kept: HashSet<FileId> = sources.iter().map(Source::id).collect();
    self.sources.retain(|id, _| kept.contains(id));
    for source in sources {
      self.sources.insert(source.id(), source);
    }
    Ok(())
  }

  /// Store an asset's bytes under its virtual path. A path already held is left as is: the path is a content
  /// hash, so the bytes are the same, and keeping the stored `Bytes` keeps its cached hash for comemo.
  fn add_asset(&mut self, id: FileId, bytes: Vec<u8>) {
    self.assets.entry(id).or_insert_with(|| Bytes::new(bytes));
  }

  /// Drops every stored asset whose id is not in `keep`, returning how many went. A compile that still names a
  /// dropped path fails with a missing-file diagnostic, which the frontend answers by registering it again.
  fn retain_assets(&mut self, keep: &HashSet<FileId>) -> usize {
    let before = self.assets.len();
    self.assets.retain(|id, _| keep.contains(id));
    before - self.assets.len()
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
    self.sources.get(&id).cloned().ok_or_else(|| FileError::NotFound(PathBuf::from(id.vpath().get_with_slash())))
  }
  fn file(&self, id: FileId) -> FileResult<Bytes> {
    // The searched path keeps its leading slash so a missing asset reads `/assets/...` in the diagnostic,
    // which the frontend matches to re-register its assets after this store was lost.
    if let Some(bytes) = self.assets.get(&id) {
      return Ok(bytes.clone());
    }
    self
      .sources
      .get(&id)
      .map(|source| Bytes::new(source.text().as_bytes().to_vec()))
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

/// Locks a compile world. `typst::compile` only reads the world, so the one write a panic can cut short is
/// `set_files` replacing a source (its text updated, its tree not yet reparsed). A poisoned world therefore drops
/// its sources and keeps the rest: the library, fonts and book are never written after `new`, assets are only
/// added or dropped whole, and every compile sets all of its sources again. comemo needs no eviction, it stores a
/// result only once the memoized call returns.
fn lock_world(world: &Mutex<CompileWorld>) -> MutexGuard<'_, CompileWorld> {
  lock_or_reset(world, |world| world.sources.clear())
}

// ####################
// # RESULT
// ####################
// Serialized to the frontend with camelCase keys to match the TypeScript result type. `ok` distinguishes a
// clean render (pages populated, errors empty) from a compile failure (pages empty, errors populated);
// warnings are carried in both cases. `diagnostics` repeats the same messages with their severity and place;
// `errors` and `warnings` stay as plain lines for the callers that only print.

/// One compile: the pages (an SVG document each for the math preview, a `PageDescriptor` each for the live
/// preview), any diagnostics, each node's boxes on the pages (empty without a node table), and where each text field
/// prints (empty, and left out, without a leaf table). The live preview sends the boxes and fields as a page delta
/// instead: every page's key and the data of the keys the frontend does not hold, leaving `click_map` empty.
/// `resync` names the files whose splice did not apply, in a result that compiled nothing. `page_image` describes the
/// priority page's image when one goes back; its bytes, `image_bytes`, travel after the JSON (see
/// `preview_response_body`).
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TypstCompileResult<Page> {
  pub ok: bool,
  pub pages: Vec<Page>,
  pub errors: Vec<String>,
  pub warnings: Vec<String>,
  pub diagnostics: Vec<TypstDiagnostic>,
  pub click_map: Vec<ClickRegion>,
  #[serde(skip_serializing_if = "Vec::is_empty")]
  pub text_geometry: Vec<FieldGeometry>,
  #[serde(skip_serializing_if = "Vec::is_empty")]
  pub page_keys: Vec<String>,
  #[serde(skip_serializing_if = "Vec::is_empty")]
  pub page_data: Vec<PageData>,
  #[serde(skip_serializing_if = "Vec::is_empty")]
  pub field_data: Vec<FieldData>,
  #[serde(skip_serializing_if = "Vec::is_empty")]
  pub resync: Vec<String>,
  /// The table patch did not apply: the result compiled nothing, and the next request sends the tables in full.
  #[serde(skip_serializing_if = "std::ops::Not::not")]
  pub tables_resync: bool,
  pub timings: CompileTimings,
  #[serde(skip_serializing_if = "Option::is_none")]
  pub page_image: Option<PageImage>,
  #[serde(skip)]
  pub image_bytes: Option<Arc<Vec<u8>>>,
  /// The memo cache is due an eviction (see `evict_memo`), which the preview command runs once it has answered.
  #[serde(skip)]
  pub evicts_memo: bool,
}

/// One compiler diagnostic and where it points: the file's virtual path, the UTF-8 byte range in it, the 1-based
/// line and column (in characters) of the range's start, and the innermost node of the table holding it. All of
/// them are `None` for a diagnostic that points nowhere. `hints` are the compiler's follow-up suggestions.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TypstDiagnostic {
  pub message: String,
  pub severity: DiagnosticSeverity,
  pub hints: Vec<String>,
  pub file: Option<String>,
  pub start: Option<usize>,
  pub end: Option<usize>,
  pub line: Option<usize>,
  pub column: Option<usize>,
  pub node: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum DiagnosticSeverity {
  Error,
  Warning,
}

/// Where the native time of one compile went, in milliseconds, for the frontend's latency trace. `render_ms`
/// is the SVG rendering, or for the live preview the page hashing; `regions_ms` the node boxes' walk. Both are
/// zero when the compile failed. `geometry_ms` is the text fields' walk, present only when a leaf table was sent;
/// `image_ms` the priority page's raster, diff and encode, present only when a priority page was asked for.
/// `entered_at_ms` and `exited_at_ms` are wall clock times (milliseconds since the Unix epoch) at which the preview
/// command's handler started and finished its work, the latter taken just before the response is serialized; the
/// frontend splits its invoke round trip with them. Absent outside the preview command.
#[derive(Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CompileTimings {
  pub compile_ms: f64,
  pub render_ms: f64,
  pub regions_ms: f64,
  #[serde(skip_serializing_if = "Option::is_none")]
  pub geometry_ms: Option<f64>,
  #[serde(skip_serializing_if = "Option::is_none")]
  pub image_ms: Option<f64>,
  #[serde(skip_serializing_if = "Option::is_none")]
  pub entered_at_ms: Option<f64>,
  #[serde(skip_serializing_if = "Option::is_none")]
  pub exited_at_ms: Option<f64>,
}

/// The page the frontend wants to show first (the caret's), by index, the density it shows it at, in thousandths of
/// a pixel per pt, and the generation of the raster it shows of that page at that density, when it shows one.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
pub struct PriorityPage {
  pub page: usize,
  pub milli: u32,
  #[serde(default)]
  pub base: Option<u64>,
}

/// A live preview compile as the frontend sends it: its session, its files as full texts or splices, the node table
/// and the leaf table (the leaf table when the text fields are wanted) in full or as `table_patch`, a patch of the
/// tables the session holds (see typst_preview_session.rs), the version the session keeps them under, the priority
/// page when one is, the page keys and field keys the frontend holds, and the pages whose fields it asks for (every
/// page when `None`).
#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PreviewRequest {
  pub session: String,
  pub files: Vec<FileUpdate>,
  #[serde(default)]
  pub nodes: Vec<NodeEntry>,
  #[serde(default)]
  pub leaves: Option<Vec<LeafEntry>>,
  #[serde(default)]
  pub tables_version: u64,
  #[serde(default)]
  pub table_patch: Option<TablePatch>,
  #[serde(default)]
  pub priority_page: Option<PriorityPage>,
  #[serde(default)]
  pub held: Vec<String>,
  #[serde(default)]
  pub held_fields: Vec<String>,
  #[serde(default)]
  pub field_pages: Option<Vec<usize>>,
}

// ####################
// # COMPILE
// ####################

/// A compile's outcome with the sources it ran on (cheap shared clones, so the lock is released before spans are
/// read), the milliseconds it took, timed after the lock is taken so a wait behind another compile does not count,
/// and whether the memo cache is due an eviction.
struct Compiled {
  warned: Warned<SourceResult<PagedDocument>>,
  compile_ms: f64,
  sources: HashMap<FileId, Source>,
  eviction_due: bool,
}

static COMPILES_SINCE_EVICTION: AtomicUsize = AtomicUsize::new(0);

/// Counts a compile, true once every `COMPILES_PER_EVICTION` of them.
fn count_compile_for_eviction() -> bool {
  let count = COMPILES_SINCE_EVICTION.fetch_add(1, Ordering::Relaxed) + 1;
  if count < COMPILES_PER_EVICTION {
    return false;
  }
  COMPILES_SINCE_EVICTION.store(0, Ordering::Relaxed);
  true
}

/// Drops the memoized results no recent compile used. comemo guards its caches itself, so this may run beside a
/// compile; that compile only finds fewer results to reuse.
pub fn evict_memo() {
  comemo::evict(COMEMO_EVICT_MAX_AGE);
}

/// Compiles through the persistent warm world: `set` swaps the sources in, then the compile runs. The one place a
/// compile happens, so the previews and the PDF export share it and keep the cache warm together. A refused set
/// leaves the world untouched. The caller evicts when the compile says an eviction is due.
fn compile_with(set: impl FnOnce(&mut CompileWorld) -> Result<(), String>) -> Result<Compiled, String> {
  let mut world = lock_world(compile_world());
  let started = Instant::now();
  set(&mut world)?;
  let warned = typst::compile::<PagedDocument>(&*world);
  Ok(Compiled { warned, compile_ms: elapsed_ms(started), sources: world.sources.clone(), eviction_due: count_compile_for_eviction() })
}

/// A compile of full texts, evicting at once when an eviction is due.
fn compile_files(files: &[SourceFile]) -> Result<Compiled, String> {
  let compiled = compile_with(|world| world.set_files(files))?;
  if compiled.eviction_due {
    evict_memo();
  }
  Ok(compiled)
}

fn main_only(source: &str) -> Vec<SourceFile> {
  vec![SourceFile { path: MAIN_PATH.to_string(), text: source.to_string() }]
}

fn elapsed_ms(started: Instant) -> f64 {
  started.elapsed().as_secs_f64() * 1000.0
}

/// Milliseconds since the Unix epoch, for the stamps the frontend lines up with its own clock; None when the system
/// clock reads before the epoch.
fn wall_clock_ms() -> Option<f64> {
  SystemTime::now().duration_since(UNIX_EPOCH).ok().map(|since| since.as_secs_f64() * 1000.0)
}

/// A refused bundle, reported like a compile failure.
fn refused<Page>(message: String) -> TypstCompileResult<Page> {
  TypstCompileResult {
    ok: false,
    pages: Vec::new(),
    errors: vec![message],
    warnings: Vec::new(),
    diagnostics: Vec::new(),
    click_map: Vec::new(),
    text_geometry: Vec::new(),
    page_keys: Vec::new(),
    page_data: Vec::new(),
    field_data: Vec::new(),
    resync: Vec::new(),
    tables_resync: false,
    timings: CompileTimings::default(),
    page_image: None,
    image_bytes: None,
    evicts_memo: false,
  }
}

/// Compiles a single Typst source to one SVG document per page. The math block preview's path: its page is
/// tiny, and its SVG inherits the surrounding text color.
pub fn compile_source_to_svg(source: &str) -> TypstCompileResult<String> {
  let compiled = match compile_files(&main_only(source)) {
    Ok(compiled) => compiled,
    Err(message) => return refused(message),
  };
  let table = NodeTable::new(Vec::new());
  finish(compiled, &table, |document, _sources| {
    let started = Instant::now();
    let options = SvgOptions::default();
    let pages = document.pages().iter().map(|page| typst_svg::svg(page, &options)).collect();
    LaidOut {
      pages,
      click_map: Vec::new(),
      text_geometry: Vec::new(),
      page_keys: Vec::new(),
      page_data: Vec::new(),
      field_data: Vec::new(),
      render_ms: elapsed_ms(started),
      regions_ms: 0.0,
      geometry_ms: None,
      image: None,
    }
  })
}

/// The session tests compile through, each request sending full texts.
#[cfg(test)]
const TEST_SESSION: &str = "tests";

/// Compiles a bundle for the live preview: each page is kept in the page store and described by its visual hash
/// and size, and each node of `nodes` gets its boxes. The frontend then fetches only the page images whose hash
/// it has not shown yet.
#[cfg(test)]
pub fn compile_files_to_preview(files: &[SourceFile], nodes: Vec<NodeEntry>) -> TypstCompileResult<PageDescriptor> {
  compile_files_to_preview_with_geometry(files, nodes, Vec::new())
}

/// The live preview compile, plus where each text field of `leaves` prints, walked from this compile's own pages
/// and sources. An empty leaf table walks nothing.
#[cfg(test)]
pub fn compile_files_to_preview_with_geometry(
  files: &[SourceFile],
  nodes: Vec<NodeEntry>,
  leaves: Vec<LeafEntry>,
) -> TypstCompileResult<PageDescriptor> {
  compile_files_to_preview_with_priority(files, nodes, leaves, None)
}

/// The live preview compile of full texts with nothing held, its page delta laid out as one box list and one field
/// list in page order, plus the image of `priority` when one is asked for.
#[cfg(test)]
pub fn compile_files_to_preview_with_priority(
  files: &[SourceFile],
  nodes: Vec<NodeEntry>,
  leaves: Vec<LeafEntry>,
  priority: Option<PriorityPage>,
) -> TypstCompileResult<PageDescriptor> {
  let files = files.iter().map(|file| FileUpdate { path: file.path.clone(), version: 0, text: Some(file.text.clone()), splice: None }).collect();
  let request = PreviewRequest { session: TEST_SESSION.to_string(), files, nodes, leaves: Some(leaves), priority_page: priority, ..PreviewRequest::default() };
  let mut result = compile_preview(request);
  let by_key: HashMap<&str, &PageData> = result.page_data.iter().map(|data| (data.key.as_str(), data)).collect();
  let fields: HashMap<&str, &FieldGeometry> = result.field_data.iter().map(|data| (data.key.as_str(), &data.geometry)).collect();
  let (mut click_map, mut text_geometry) = (Vec::new(), Vec::new());
  for (index, key) in result.page_keys.iter().enumerate() {
    let data = by_key[key.as_str()];
    click_map.extend(data.regions.iter().cloned().map(|region| ClickRegion { page: index, ..region }));
    for field_key in data.fields.iter().flatten() {
      text_geometry.push(FieldGeometry { page: index, ..fields[field_key.as_str()].clone() });
    }
  }
  result.click_map = click_map;
  result.text_geometry = text_geometry;
  result
}

/// The live preview compile of a request: its session's sources brought up to its files, each page kept in the page
/// store and described by its visual hash and size, the page delta of its node boxes and text fields, and the image
/// of its priority page when one is asked for (see `priority_page_image`), handed back in `page_image` and
/// `image_bytes`. A page index past the last page, or a density the scheme would refuse, rasterizes nothing. A
/// request whose splices do not apply compiles nothing and names their files in `resync`.
pub fn compile_preview(request: PreviewRequest) -> TypstCompileResult<PageDescriptor> {
  compile_preview_in(preview_sessions(), request)
}

/// The live preview compile of a request through the sessions of `sessions`.
pub fn compile_preview_in(sessions: &PreviewSessions, request: PreviewRequest) -> TypstCompileResult<PageDescriptor> {
  let PreviewRequest { session, files, nodes, leaves, tables_version, table_patch, priority_page, held, held_fields, field_pages } = request;
  let started = Instant::now();
  let prepared = match sessions.prepare(&session, &files) {
    Ok(prepared) => prepared,
    Err(SessionRefusal::Invalid(message)) => return refused(message),
    Err(SessionRefusal::Resync(paths)) => {
      let message = format!("the preview session needs the full text of {}", paths.join(", "));
      return TypstCompileResult { resync: paths, ..refused(message) };
    }
  };
  // A file sent in full moved its ranges in a way no splice says, so only a request of splices can patch the tables.
  let is_patch_placeable = table_patch.is_none() || files.iter().all(|file| file.text.is_none());
  let tables = if is_patch_placeable { sessions.tables(&session, tables_version, Tables { nodes, leaves }, table_patch, &prepared.edits) } else { None };
  let Some(Tables { nodes, leaves }) = tables else {
    let message = "the preview session needs the full node and leaf tables".to_string();
    return TypstCompileResult { tables_resync: true, ..refused(message) };
  };
  let prepare_ms = elapsed_ms(started);
  let caches = prepared.caches;
  let mut compiled = match compile_with(|world| world.set_sources(prepared.sources)) {
    Ok(compiled) => compiled,
    Err(message) => return refused(message),
  };
  compiled.compile_ms += prepare_ms;
  let table = NodeTable::new(nodes);
  let leaf_table = leaves.map(LeafTable::new).filter(|table| !table.is_empty());
  let held = HeldKeys {
    pages: held.into_iter().collect(),
    fields: held_fields.into_iter().collect(),
    field_pages: field_pages.map(|pages| pages.into_iter().collect()),
  };
  let eviction_due = compiled.eviction_due;
  let result = finish(compiled, &table, |document, sources| {
    let render_started = Instant::now();
    let hashes = visual_hashes(document);
    let pages = remember_hashed_pages(document, &hashes);
    let render_ms = elapsed_ms(render_started);
    // A walk cut short by a panic can leave a half-walked page in the caches.
    let mut walk_caches = lock_or_reset(&caches, |walk_caches| *walk_caches = WalkCaches::default());
    let delta = page_delta(document, sources, &table, leaf_table.as_ref(), &hashes, &mut walk_caches, &held);
    drop(walk_caches);
    let image = priority_page.map(|priority| {
      let image_started = Instant::now();
      let image = document
        .pages()
        .get(priority.page)
        .and_then(|page| priority_page_image(&session, priority.page, page, hashes[priority.page], priority.milli, priority.base));
      (image, elapsed_ms(image_started))
    });
    LaidOut {
      pages,
      click_map: Vec::new(),
      text_geometry: Vec::new(),
      page_keys: delta.keys,
      page_data: delta.data,
      field_data: delta.fields,
      render_ms,
      regions_ms: delta.regions_ms,
      geometry_ms: delta.geometry_ms,
      image,
    }
  });
  TypstCompileResult { evicts_memo: eviction_due, ..result }
}

/// What a compiled document gave: its pages, its node boxes and text fields (or their page delta), the priority
/// page's image when one was asked for, and the time each took.
struct LaidOut<Page> {
  pages: Vec<Page>,
  click_map: Vec<ClickRegion>,
  text_geometry: Vec<FieldGeometry>,
  page_keys: Vec<String>,
  page_data: Vec<PageData>,
  field_data: Vec<FieldData>,
  render_ms: f64,
  regions_ms: f64,
  geometry_ms: Option<f64>,
  image: Option<(Option<PriorityImage>, f64)>,
}

/// Builds a result from a compile: `pages_of` turns a compiled document into what it laid out. Never panics on bad
/// input: an invalid document returns `ok = false` with its errors.
fn finish<Page>(
  compiled: Compiled,
  table: &NodeTable,
  pages_of: impl FnOnce(&PagedDocument, &HashMap<FileId, Source>) -> LaidOut<Page>,
) -> TypstCompileResult<Page> {
  let Compiled { warned: Warned { output, warnings: warning_diagnostics }, compile_ms, sources, .. } = compiled;
  let warnings = diagnostic_messages(&warning_diagnostics);
  match output {
    Ok(document) => {
      let LaidOut { pages, click_map, text_geometry, page_keys, page_data, field_data, render_ms, regions_ms, geometry_ms, image } = pages_of(&document, &sources);
      let diagnostics = locate_diagnostics(&sources, table, &warning_diagnostics);
      let (page_image, image_bytes, image_ms) = match image {
        Some((Some((page_image, bytes)), image_ms)) => (Some(page_image), Some(bytes), Some(image_ms)),
        Some((None, image_ms)) => (None, None, Some(image_ms)),
        None => (None, None, None),
      };
      let timings = CompileTimings { compile_ms, render_ms, regions_ms, geometry_ms, image_ms, ..CompileTimings::default() };
      TypstCompileResult {
        ok: true,
        pages,
        errors: Vec::new(),
        warnings,
        diagnostics,
        click_map,
        text_geometry,
        page_keys,
        page_data,
        field_data,
        resync: Vec::new(),
        tables_resync: false,
        timings,
        page_image,
        image_bytes,
        evicts_memo: false,
      }
    }
    Err(error_diagnostics) => {
      let errors = diagnostic_messages(&error_diagnostics);
      let all_diagnostics: Vec<SourceDiagnostic> =
        error_diagnostics.iter().chain(warning_diagnostics.iter()).cloned().collect();
      let diagnostics = locate_diagnostics(&sources, table, &all_diagnostics);
      let timings = CompileTimings { compile_ms, ..CompileTimings::default() };
      TypstCompileResult { errors, warnings, diagnostics, timings, ..refused(String::new()) }
    }
  }
}

// ####################
// # DIAGNOSTICS
// ####################

/// Places each diagnostic in its file, line and node.
fn locate_diagnostics(
  sources: &HashMap<FileId, Source>,
  table: &NodeTable,
  diagnostics: &[SourceDiagnostic],
) -> Vec<TypstDiagnostic> {
  diagnostics
    .iter()
    .map(|diagnostic| {
      let place = diagnostic_place(sources, diagnostic.span);
      let line_column = place.as_ref().and_then(|(id, range)| sources.get(id)?.lines().byte_to_line_column(range.start));
      let node = place.as_ref().and_then(|(id, range)| node_at_range(table, *id, range)).or_else(|| calling_node(sources, table, diagnostic));
      let severity = match diagnostic.severity {
        Severity::Error => DiagnosticSeverity::Error,
        Severity::Warning => DiagnosticSeverity::Warning,
      };
      TypstDiagnostic {
        message: diagnostic.message.to_string(),
        severity,
        hints: diagnostic.hints.iter().map(|hint| hint.v.to_string()).collect(),
        file: place.as_ref().map(|(id, _)| id.vpath().get_with_slash().to_string()),
        start: place.as_ref().map(|(_, range)| range.start),
        end: place.as_ref().map(|(_, range)| range.end),
        line: line_column.map(|(line, _)| line + 1),
        column: line_column.map(|(_, column)| column + 1),
        node: node.map(str::to_string),
      }
    })
    .collect()
}

/// The innermost node of the table holding the start of a range. An empty range at a node's very end (an unclosed
/// delimiter at the end of a side file) belongs to that node.
fn node_at_range<'table>(table: &'table NodeTable, id: FileId, range: &Range<usize>) -> Option<&'table str> {
  table.node_at(id, range.start).or_else(|| range.start.checked_sub(1).and_then(|before| table.node_at(id, before)))
}

/// For a diagnostic raised outside every node, typically inside a helper the preamble defines, the node holding the
/// nearest call on its trace, so the error lands on the node that called the helper and only that node is held
/// out. `None` when no call on the trace sits in a node: the error then belongs to the document.
fn calling_node<'table>(
  sources: &HashMap<FileId, Source>,
  table: &'table NodeTable,
  diagnostic: &SourceDiagnostic,
) -> Option<&'table str> {
  diagnostic.trace.iter().find_map(|point| {
    let id = point.span.id()?;
    let range = sources.get(&id)?.find(point.span)?.range();
    node_at_range(table, id, &range)
  })
}

/// The file and byte range a diagnostic points at, or `None` for a detached span or a file the bundle does not
/// hold.
fn diagnostic_place(sources: &HashMap<FileId, Source>, span: DiagSpan) -> Option<(FileId, Range<usize>)> {
  match span.get() {
    DiagSpanKind::Number { id, num, sub_range } => sources.get(&id)?.range(num, sub_range).map(|range| (id, range)),
    DiagSpanKind::Range { id, range } => Some((id, range)),
    DiagSpanKind::Detached => None,
  }
}

/// Flattens a set of Typst diagnostics to their plain message lines.
fn diagnostic_messages(diagnostics: &[SourceDiagnostic]) -> Vec<String> {
  diagnostics.iter().map(|diagnostic| diagnostic.message.to_string()).collect()
}

/// Joins a set of diagnostics into one readable error line, one message per `; ` segment. Falls back to a
/// generic message so a failure never surfaces as an empty string.
fn join_diagnostics(diagnostics: &[SourceDiagnostic]) -> String {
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

/// Compiles a bundle to a single PDF document.
///
/// Returns the PDF bytes on a clean compile, or an `Err` carrying the joined diagnostic messages when the
/// bundle is refused, fails to compile, or the PDF writer rejects the document. This is the export path, so a
/// failure is a plain `Err` rather than the preview's `ok = false` result. Warnings never fail the export.
pub fn compile_files_to_pdf(files: &[SourceFile]) -> Result<Vec<u8>, String> {
  let document = match compile_files(files)?.warned.output {
    Ok(document) => document,
    Err(diagnostics) => return Err(join_diagnostics(&diagnostics)),
  };
  typst_pdf::pdf(&document, &typst_pdf::PdfOptions::default()).map_err(|diagnostics| join_diagnostics(&diagnostics))
}

/// Compiles one source through the shared warm world and hands back the document, for tests that inspect pages.
#[cfg(test)]
pub(crate) fn compile_document_for_tests(source: &str) -> Option<PagedDocument> {
  compile_files(&main_only(source)).ok()?.warned.output.ok()
}

/// Compiles a bundle through the shared warm world, the app's own compile, and hands back the document or the
/// error messages, for tests that hold the app's pages against another compile.
#[cfg(test)]
pub(crate) fn compile_bundle_for_tests(files: &[SourceFile]) -> Result<PagedDocument, Vec<String>> {
  let compiled = compile_files(files).map_err(|message| vec![message])?;
  compiled.warned.output.map_err(|errors| diagnostic_messages(&errors))
}

/// Compiles a bundle through the app's own compile and hands back the document with the sources it was compiled
/// from, for tests that walk the node boxes through a cache of their own.
#[cfg(test)]
pub(crate) fn compile_bundle_with_sources_for_tests(files: &[SourceFile]) -> Result<(PagedDocument, HashMap<FileId, Source>), Vec<String>> {
  let compiled = compile_files(files).map_err(|message| vec![message])?;
  let sources = compiled.sources;
  compiled.warned.output.map(|document| (document, sources)).map_err(|errors| diagnostic_messages(&errors))
}

// ####################
// # ASSETS
// ####################

/// Registers one asset's bytes under a virtual path inside the asset folder, for every later compile to read.
/// Rejects a path outside that folder, so no registration can shadow a source.
pub fn register_asset(path: &str, bytes: Vec<u8>) -> Result<(), String> {
  let vpath = VirtualPath::new(path).map_err(|error| format!("invalid asset path {path}: {error:?}"))?;
  // Checked after normalization, so a `..` segment cannot climb out of the folder.
  if !path.starts_with(ASSET_DIRECTORY) || !vpath.get_with_slash().starts_with(ASSET_DIRECTORY) {
    return Err(format!("an asset path must sit in {ASSET_DIRECTORY}, got {path}"));
  }
  let id = project_file_id(vpath);
  let mut world = lock_world(compile_world());
  world.add_asset(id, bytes);
  Ok(())
}

/// The ids of the listed asset paths. A path outside the asset folder, or one that does not parse, names nothing
/// the store could hold, so it is left out rather than failing the whole list.
fn asset_ids(paths: &[String]) -> HashSet<FileId> {
  paths
    .iter()
    .filter_map(|path| {
      let vpath = VirtualPath::new(path).ok()?;
      (path.starts_with(ASSET_DIRECTORY) && vpath.get_with_slash().starts_with(ASSET_DIRECTORY)).then(|| project_file_id(vpath))
    })
    .collect()
}

/// Keeps only the listed assets in the store and drops the rest, returning how many were dropped. The frontend
/// lists every asset its open documents still name, so the store holds no image the session no longer shows.
pub fn retain_assets(paths: &[String]) -> usize {
  let keep = asset_ids(paths);
  let mut world = lock_world(compile_world());
  world.retain_assets(&keep)
}

// ####################
// # COMMAND
// ####################

/// Compiles a Typst source to per-page SVG for the math block preview. The compile is CPU-bound, so it runs
/// on the blocking pool to keep the async runtime and the UI responsive. The returned `Err` is reserved for a
/// host failure (the worker could not run); a document that fails to compile still resolves to `Ok` with
/// `ok = false` and the error messages.
#[tauri::command]
pub async fn compile_typst_to_svg(source: String) -> Result<TypstCompileResult<String>, String> {
  tauri::async_runtime::spawn_blocking(move || compile_source_to_svg(&source))
    .await
    .map_err(|join_error| join_error.to_string())
}

/// The preview command's raw body: the result's JSON length as a little-endian u32, the JSON, then the priority
/// page's image bytes, if any, to the end (a PNG or a strip's raw rows, as `page_image` says). The image rides the
/// same response as raw bytes: base64 inside the JSON would add a third to its size and a decode pass on the
/// frontend, and a second request would pay the scheme's round trip.
pub fn preview_response_body(result: &TypstCompileResult<PageDescriptor>) -> Result<Vec<u8>, String> {
  let json = serde_json::to_vec(result).map_err(|error| error.to_string())?;
  let json_length = u32::try_from(json.len()).map_err(|_| "the preview result is too large".to_string())?;
  let image: &[u8] = result.image_bytes.as_deref().map_or(&[], Vec::as_slice);
  let mut body = Vec::with_capacity(4 + json.len() + image.len());
  body.extend_from_slice(&json_length.to_le_bytes());
  body.extend_from_slice(&json);
  body.extend_from_slice(image);
  Ok(body)
}

/// Compiles a `PreviewRequest` for the live preview panes: page descriptors, the page delta of the node boxes and
/// of the text fields' geometry (when `leaves` is sent), diagnostics, and the image of `priority_page` when one is
/// asked for (see `preview_response_body`). Every other page image is left to the `typstpage` URI scheme. The
/// request arrives as the raw IPC body, its JSON, which the frontend serializes once and measures. Runs on the
/// blocking pool, and fails like `compile_typst_to_svg`. A memo eviction the compile made due runs once the response
/// is on its way.
#[tauri::command]
pub async fn compile_typst_preview(request: tauri::ipc::Request<'_>) -> Result<tauri::ipc::Response, String> {
  let entered_at_ms = wall_clock_ms();
  let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
    return Err("compile_typst_preview expects a raw JSON body".to_string());
  };
  let bytes = bytes.clone();
  let body = tauri::async_runtime::spawn_blocking(move || {
    let request: PreviewRequest = serde_json::from_slice(&bytes).map_err(|error| format!("invalid preview request: {error}"))?;
    let mut result = compile_preview(request);
    result.timings.entered_at_ms = entered_at_ms;
    result.timings.exited_at_ms = wall_clock_ms();
    preview_response_body(&result).map(|body| (body, result.evicts_memo))
  })
    .await
    .map_err(|join_error| join_error.to_string())??;
  let (body, evicts_memo) = body;
  // Off the keystroke's path: the eviction runs while the response travels.
  if evicts_memo {
    tauri::async_runtime::spawn_blocking(evict_memo);
  }
  Ok(tauri::ipc::Response::new(body))
}

/// Compiles a bundle to a single PDF document for the export flow. The compile and the PDF write are CPU-bound,
/// so they run on the blocking pool to keep the async runtime and the UI responsive. Unlike the preview command,
/// a compile or write failure resolves to `Err` with a readable message; success resolves to the PDF bytes,
/// which Tauri delivers to the frontend as a byte array. The outer `Err` also covers a host failure where the
/// worker itself could not run.
#[tauri::command]
pub async fn compile_typst_to_pdf(files: Vec<SourceFile>) -> Result<Vec<u8>, String> {
  tauri::async_runtime::spawn_blocking(move || compile_files_to_pdf(&files))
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

/// Evicts every registered asset not in `paths` and resolves to the count evicted. Waits on the compile world's
/// lock, so it runs on the blocking pool like the registration.
#[tauri::command]
pub async fn retain_typst_assets(paths: Vec<String>) -> Result<usize, String> {
  tauri::async_runtime::spawn_blocking(move || retain_assets(&paths))
    .await
    .map_err(|join_error| join_error.to_string())
}

#[cfg(test)]
#[path = "typst_compile_tests.rs"]
mod tests;

#[cfg(test)]
#[path = "typst_font_faces_tests.rs"]
mod font_faces_tests;
