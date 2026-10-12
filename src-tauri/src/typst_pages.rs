// Raster page delivery for the live preview. Every page of a preview compile is keyed by a hash of what it looks
// like, so a page an edit did not touch keeps its key and the frontend never fetches it again. The pages of the
// last few compiles stay in memory, and the `typstpage` URI scheme renders one on request to a PNG at the pixel
// density the frontend displays it at. A URL names a hash, so its bytes never change and the webview may cache
// it forever.

use std::collections::{HashMap, HashSet, VecDeque};
use std::sync::{Arc, Mutex, OnceLock};

use serde::Serialize;
use tauri::http::{header, Response, StatusCode};
use typst::foundations::Label;
use typst_layout::{Page, PagedDocument};
pub use typst_raster::{render_page_png, visual_hash};

use crate::lock_recovery::lock_or_recover;
use crate::typst_lift::{lifted_page, parse_lift_path, LiftPart};

// ####################
// # CONSTANTS
// ####################

/// The URI scheme the page images are served under. A page URL reads `<hash>/<pixels per pt x 1000>.png`; the
/// two halves of a lifted item are served under `lift/...` (see typst_lift.rs).
pub const PAGE_SCHEME: &str = "typstpage";

/// How many preview compiles keep their pages in the store. The frontend only asks for the pages of the result
/// it shows, which is the newest one or close to it, so a few are enough and memory stays bounded.
const RETAINED_COMPILES: usize = 4;

/// How many encoded PNGs are kept, by hash and density: the visible pages at the displayed density, plus the
/// ones a pane resize or a second pane asks for again.
const PNG_CACHE_ENTRIES: usize = 24;

/// The most encoded bytes the PNG cache holds. A page zoomed to 300% on a 2x display is a raster of up to 32
/// megapixels, several MB once encoded, so a count alone does not bound the memory. The newest image is always
/// kept, even one past the budget by itself.
const PNG_CACHE_BYTES: usize = 192 * 1024 * 1024;

/// Bounds on a requested density and on the raster it yields, so a malformed URL cannot ask for a raster the
/// size of the machine's memory.
const MIN_PIXELS_PER_PT: f64 = 0.25;
const MAX_PIXELS_PER_PT: f64 = 16.0;
const MAX_RASTER_PIXELS: f64 = 40_000_000.0;

/// The hash as it travels in JSON and in a page URL: 32 lowercase hex digits.
fn hash_hex(hash: u128) -> String {
  format!("{hash:032x}")
}

/// Reads a hash written by `hash_hex`.
pub fn parse_hash(hex: &str) -> Option<u128> {
  if hex.len() != 32 {
    return None;
  }
  u128::from_str_radix(hex, 16).ok()
}

/// The density a URL's thousandths of a pixel per pt stand for, or `None` out of bounds.
pub fn pixels_per_pt_of(milli_pixels_per_pt: u32) -> Option<f64> {
  let pixels_per_pt = f64::from(milli_pixels_per_pt) / 1000.0;
  (MIN_PIXELS_PER_PT..=MAX_PIXELS_PER_PT).contains(&pixels_per_pt).then_some(pixels_per_pt)
}

// ####################
// # PAGE STORE
// ####################

/// One preview page as the frontend receives it: its visual hash, which names its image, and its size in pt,
/// which gives the image box its aspect ratio and the click-map its pt->px scale.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PageDescriptor {
  pub hash:      String,
  pub width_pt:  f64,
  pub height_pt: f64,
}

/// The pages of the last few preview compiles by visual hash. A page is cheap to hold: its frame is shared with
/// the compiled document, not copied.
#[derive(Default)]
struct PageStore {
  pages:           HashMap<u128, Page>,
  recent_compiles: VecDeque<Vec<u128>>,
}

impl PageStore {
  /// Adds one compile's pages, under their visual hashes, and drops every page no retained compile references
  /// any more. A hash already known takes the newest page: the visual hash ignores labels, and the lift finds an
  /// item on the page the frontend shows by its label, which an older look-alike page may not carry.
  fn remember(&mut self, pages: &[Page], hashes: &[u128]) -> Vec<PageDescriptor> {
    for (page, hash) in pages.iter().zip(hashes) {
      self.pages.insert(*hash, page.clone());
    }
    self.recent_compiles.push_back(hashes.to_vec());
    if self.recent_compiles.len() > RETAINED_COMPILES {
      self.recent_compiles.pop_front();
      let referenced: HashSet<u128> = self.recent_compiles.iter().flatten().copied().collect();
      self.pages.retain(|hash, _| referenced.contains(hash));
    }
    pages
      .iter()
      .zip(hashes)
      .map(|(page, hash)| {
        let size = page.frame.size();
        PageDescriptor { hash: hash_hex(*hash), width_pt: size.x.to_pt(), height_pt: size.y.to_pt() }
      })
      .collect()
  }

  fn page(&self, hash: u128) -> Option<Page> {
    self.pages.get(&hash).cloned()
  }
}

// Every update inserts or drops whole pages, so a store poisoned by a panicking holder is kept as it is.
fn page_store() -> &'static Mutex<PageStore> {
  static STORE: OnceLock<Mutex<PageStore>> = OnceLock::new();
  STORE.get_or_init(|| Mutex::new(PageStore::default()))
}

/// Keeps a preview compile's pages for the image requests that follow, and describes them for the frontend.
/// `hashes` are the pages' visual hashes, in page order.
pub fn remember_hashed_pages(document: &PagedDocument, hashes: &[u128]) -> Vec<PageDescriptor> {
  lock_or_recover(page_store()).remember(document.pages(), hashes)
}

/// A page of a retained compile by its visual hash.
pub fn retained_page(hash: u128) -> Option<Page> {
  lock_or_recover(page_store()).page(hash)
}

#[cfg(test)]
fn remember_pages(document: &PagedDocument) -> Vec<PageDescriptor> {
  let hashes: Vec<u128> = document.pages().iter().map(visual_hash).collect();
  remember_hashed_pages(document, &hashes)
}

// ####################
// # PNG CACHE
// ####################

/// An image's identity: its page's visual hash, its density in thousandths of a pixel per pt, and for one half of
/// a lift, the lifted label and the half.
type PngKey = (u128, u32, Option<(Label, LiftPart)>);

/// The encoded PNGs most recently served, least recently used first, and their size in bytes. A hit moves to the
/// back.
#[derive(Default)]
struct PngCache {
  entries:     VecDeque<(PngKey, Arc<Vec<u8>>)>,
  total_bytes: usize,
}

impl PngCache {
  fn get(&mut self, key: PngKey) -> Option<Arc<Vec<u8>>> {
    let index = self.entries.iter().position(|(entry_key, _)| *entry_key == key)?;
    let entry = self.entries.remove(index)?;
    let bytes = Arc::clone(&entry.1);
    self.entries.push_back(entry);
    Some(bytes)
  }

  fn insert(&mut self, key: PngKey, bytes: Arc<Vec<u8>>) {
    self.insert_within(key, bytes, PNG_CACHE_ENTRIES, PNG_CACHE_BYTES);
  }

  /// Adds an image, then drops the least recently used ones until the cache is within `max_entries` and
  /// `max_bytes`, never the image just added.
  fn insert_within(&mut self, key: PngKey, bytes: Arc<Vec<u8>>, max_entries: usize, max_bytes: usize) {
    if let Some(index) = self.entries.iter().position(|(entry_key, _)| *entry_key == key) {
      if let Some((_, replaced)) = self.entries.remove(index) {
        self.total_bytes -= replaced.len();
      }
    }
    self.total_bytes += bytes.len();
    self.entries.push_back((key, bytes));
    while self.entries.len() > 1 && (self.entries.len() > max_entries || self.total_bytes > max_bytes) {
      if let Some((_, dropped)) = self.entries.pop_front() {
        self.total_bytes -= dropped.len();
      }
    }
  }
}

// Entries are whole encoded images, so a cache poisoned by a panicking holder is kept as it is.
fn png_cache() -> &'static Mutex<PngCache> {
  static CACHE: OnceLock<Mutex<PngCache>> = OnceLock::new();
  CACHE.get_or_init(|| Mutex::new(PngCache::default()))
}

// ####################
// # URI SCHEME
// ####################

/// Reads `<hash>/<pixels per pt x 1000>.png` from a request path. The frontend builds the URL with Tauri's
/// `convertFileSrc`, which percent-encodes the whole path, so the separator arrives as `%2F`.
fn parse_page_path(path: &str) -> Option<(u128, u32)> {
  let trimmed = path.trim_start_matches('/');
  let (hash, density) = trimmed.split_once("%2F").or_else(|| trimmed.split_once("%2f")).or_else(|| trimmed.split_once('/'))?;
  let hash = parse_hash(hash)?;
  let milli_pixels_per_pt: u32 = density.strip_suffix(".png")?.parse().ok()?;
  Some((hash, milli_pixels_per_pt))
}

/// Reads a page path or a lift path (see typst_lift.rs) into the image's key.
fn parse_image_path(path: &str) -> Option<PngKey> {
  if let Some(request) = parse_lift_path(path) {
    return Some((request.hash, request.milli_pixels_per_pt, Some((request.label, request.part))));
  }
  parse_page_path(path).map(|(hash, milli_pixels_per_pt)| (hash, milli_pixels_per_pt, None))
}

/// Answers one image request, a page or one half of a lift: the PNG for a known hash (and a label the page
/// carries) at a density in bounds, 404 for a hash no retained compile produced or a label its page does not
/// carry, 400 for a malformed or out-of-bounds request. Renders on the calling thread, so the caller runs it off
/// the main thread.
pub fn serve_page(path: &str) -> Response<Vec<u8>> {
  let Some(key) = parse_image_path(path) else {
    return plain_response(StatusCode::BAD_REQUEST, "malformed page image path");
  };
  let (hash, milli_pixels_per_pt, lift) = key;
  let Some(pixels_per_pt) = pixels_per_pt_of(milli_pixels_per_pt) else {
    return plain_response(StatusCode::BAD_REQUEST, "page image density out of bounds");
  };

  let cached = lock_or_recover(png_cache()).get(key);
  if let Some(bytes) = cached {
    return png_response(bytes.as_ref().clone());
  }

  let Some(page) = retained_page(hash) else {
    return plain_response(StatusCode::NOT_FOUND, "no retained page has this hash");
  };
  let image = match lift {
    None => page,
    Some((label, part)) => match lifted_page(&page, label, part, pixels_per_pt) {
      Some(image) => image,
      None => return plain_response(StatusCode::NOT_FOUND, "the page carries no item with this label"),
    },
  };
  let size = image.frame.size();
  if size.x.to_pt() * size.y.to_pt() * pixels_per_pt * pixels_per_pt > MAX_RASTER_PIXELS {
    return plain_response(StatusCode::BAD_REQUEST, "page image too large");
  }
  match render_page_png(&image, pixels_per_pt) {
    Ok(bytes) => {
      let bytes = Arc::new(bytes);
      lock_or_recover(png_cache()).insert(key, Arc::clone(&bytes));
      png_response(bytes.as_ref().clone())
    }
    Err(error) => plain_response(StatusCode::INTERNAL_SERVER_ERROR, &error),
  }
}

/// `serve_page`, answering 500 when it panics. A panic would otherwise drop the request unanswered and leave the
/// page image waiting for good; the panic hook has written it to the error log by the time this answers.
pub fn serve_page_guarded(path: &str) -> Response<Vec<u8>> {
  std::panic::catch_unwind(|| serve_page(path))
    .unwrap_or_else(|_| plain_response(StatusCode::INTERNAL_SERVER_ERROR, "the page image request panicked"))
}

/// The PNG of page `page_hash` of a retained compile at `pixels_per_pt`, the very image the scheme serves under
/// the same path, or the reason it is not there (an unknown hash, a density out of bounds).
pub fn page_png(page_hash: &str, pixels_per_pt: f64) -> Result<Vec<u8>, String> {
  if !pixels_per_pt.is_finite() || !(MIN_PIXELS_PER_PT..=MAX_PIXELS_PER_PT).contains(&pixels_per_pt) {
    return Err("page image density out of bounds".to_string());
  }
  let milli_pixels_per_pt = (pixels_per_pt * 1000.0).round() as u32;
  let response = serve_page(&format!("{page_hash}/{milli_pixels_per_pt}.png"));
  if response.status() == StatusCode::OK {
    Ok(response.into_body())
  } else {
    Err(String::from_utf8_lossy(response.body()).into_owned())
  }
}

/// A page image as a raw byte body the frontend receives as an ArrayBuffer, for an image it keeps (a template's
/// thumbnail) rather than displays by URL. Renders off the main thread.
#[tauri::command]
pub async fn typst_page_png(page_hash: String, pixels_per_pt: f64) -> Result<tauri::ipc::Response, String> {
  let bytes = tauri::async_runtime::spawn_blocking(move || page_png(&page_hash, pixels_per_pt))
    .await
    .map_err(|error| error.to_string())??;
  Ok(tauri::ipc::Response::new(bytes))
}

fn png_response(bytes: Vec<u8>) -> Response<Vec<u8>> {
  Response::builder()
    .status(StatusCode::OK)
    .header(header::CONTENT_TYPE, "image/png")
    .header(header::CACHE_CONTROL, "public, max-age=31536000, immutable")
    .body(bytes)
    .expect("a response built from constant headers is valid")
}

// An error is never cached: the same hash can become known after the next compile.
fn plain_response(status: StatusCode, message: &str) -> Response<Vec<u8>> {
  Response::builder()
    .status(status)
    .header(header::CONTENT_TYPE, "text/plain")
    .header(header::CACHE_CONTROL, "no-store")
    .body(message.as_bytes().to_vec())
    .expect("a response built from constant headers is valid")
}

// ####################
// # TESTS
// ####################

#[cfg(test)]
mod tests {
  use super::*;
  use crate::typst_compile::compile_document_for_tests;

  fn compiled(source: &str) -> PagedDocument {
    compile_document_for_tests(source).expect("the test source compiles")
  }

  fn hashes_of(document: &PagedDocument) -> Vec<u128> {
    document.pages().iter().map(visual_hash).collect()
  }

  const THREE_PAGES: &str = "#set page(width: 200pt, height: 200pt)\nFirst page.\n#pagebreak()\nSecond page.\n#pagebreak()\nThird page.";

  #[test]
  fn hashes_identical_compiles_identically() {
    let first = hashes_of(&compiled(THREE_PAGES));
    let second = hashes_of(&compiled(THREE_PAGES));
    assert_eq!(first.len(), 3, "expected three pages");
    assert_eq!(first, second, "the same source hashes the same");
  }

  #[test]
  fn changes_the_hash_when_the_content_changes() {
    let before = hashes_of(&compiled(THREE_PAGES));
    let after = hashes_of(&compiled(&THREE_PAGES.replace("Second page.", "Second page, edited.")));
    assert_eq!(before[0], after[0], "the untouched first page keeps its hash");
    assert_ne!(before[1], after[1], "the edited page gets a new hash");
    assert_eq!(before[2], after[2], "the untouched last page keeps its hash");
  }

  #[test]
  fn keeps_earlier_hashes_when_the_last_page_is_edited() {
    let before = hashes_of(&compiled(THREE_PAGES));
    let after = hashes_of(&compiled(&THREE_PAGES.replace("Third page.", "Third page, with more words.")));
    assert_eq!(before[..2], after[..2], "pages before the edit keep their hashes");
    assert_ne!(before[2], after[2], "the edited last page changes");
  }

  #[test]
  fn changes_the_hash_when_only_the_page_fill_changes() {
    let light = hashes_of(&compiled("#set page(width: 200pt, height: 200pt, fill: rgb(\"#ffffff\"))\nSame text."));
    let dark = hashes_of(&compiled("#set page(width: 200pt, height: 200pt, fill: rgb(\"#161b22\"))\nSame text."));
    assert_ne!(light[0], dark[0], "a new page fill is a new image");
  }

  #[test]
  fn renders_a_page_to_a_png_of_the_expected_size() {
    let document = compiled("#set page(width: 200pt, height: 100pt, fill: white)\nHello.");
    let bytes = render_page_png(&document.pages()[0], 2.0).expect("the page renders");
    let decoder = png::Decoder::new(std::io::Cursor::new(bytes));
    let reader = decoder.read_info().expect("the bytes are a valid PNG");
    let info = reader.info();
    assert_eq!((info.width, info.height), (400, 200), "2 px per pt doubles the pt size");
    assert_eq!(info.color_type, png::ColorType::Rgba);
  }

  #[test]
  fn demultiplies_a_translucent_page() {
    let document = compiled("#set page(width: 20pt, height: 20pt, margin: 0pt, fill: none)\n#rect(width: 100%, height: 100%, fill: rgb(255, 0, 0, 50%))");
    let bytes = render_page_png(&document.pages()[0], 1.0).expect("the page renders");
    let mut reader = png::Decoder::new(std::io::Cursor::new(bytes)).read_info().expect("a valid PNG");
    let mut pixels = vec![0; reader.output_buffer_size().expect("a bounded buffer")];
    reader.next_frame(&mut pixels).expect("the frame decodes");
    let center = (10 * 20 + 10) * 4;
    assert_eq!(pixels[center], 255, "straight red stays full, not halved by the alpha");
    assert!((i32::from(pixels[center + 3]) - 128).abs() <= 1, "alpha is about half: {}", pixels[center + 3]);
  }

  #[test]
  fn hands_over_a_retained_page_as_png_bytes() {
    let document = compiled("#set page(width: 200pt, height: 100pt, fill: white)
Thumbnail.");
    let descriptors = remember_pages(&document);
    let bytes = page_png(&descriptors[0].hash, 0.5).expect("a retained page renders");
    let reader = png::Decoder::new(std::io::Cursor::new(bytes)).read_info().expect("the bytes are a valid PNG");
    assert_eq!((reader.info().width, reader.info().height), (100, 50), "0.5 px per pt halves the pt size");
  }

  #[test]
  fn refuses_an_unknown_page_or_a_density_out_of_bounds() {
    assert!(page_png(&format!("{:032x}", 7_u128), 1.0).is_err(), "no retained compile has this hash");
    let document = compiled("#set page(width: 200pt, height: 100pt)
Bounds.");
    let descriptors = remember_pages(&document);
    assert!(page_png(&descriptors[0].hash, 0.1).is_err(), "below the lowest density");
    assert!(page_png(&descriptors[0].hash, f64::NAN).is_err(), "not a number");
  }

  #[test]
  fn retains_only_the_pages_of_the_last_few_compiles() {
    let mut store = PageStore::default();
    let documents: Vec<PagedDocument> = (0..=RETAINED_COMPILES)
      .map(|index| compiled(&format!("#set page(width: 100pt, height: 100pt)\nDocument {index}.")))
      .collect();
    let descriptors: Vec<Vec<PageDescriptor>> = documents.iter().map(|document| store.remember(document.pages(), &hashes_of(document))).collect();
    let first_hash = u128::from_str_radix(&descriptors[0][0].hash, 16).expect("a hex hash");
    let last_hash = u128::from_str_radix(&descriptors[RETAINED_COMPILES][0].hash, 16).expect("a hex hash");
    assert!(store.page(first_hash).is_none(), "the oldest compile's page is dropped");
    assert!(store.page(last_hash).is_some(), "the newest compile's page is kept");
    assert_eq!(store.pages.len(), RETAINED_COMPILES, "one page per retained compile");
  }

  #[test]
  fn keeps_the_newest_of_two_look_alike_pages_so_its_labels_are_found() {
    let mut store = PageStore::default();
    let older = compiled("#set page(width: 100pt, height: 100pt)
#box[Same.] <place-old>");
    let newer = compiled("#set page(width: 100pt, height: 100pt)
#box[Same.] <place-new>");
    let hashes = hashes_of(&newer);
    assert_eq!(hashes_of(&older), hashes, "a label changes nothing drawn");
    store.remember(older.pages(), &hashes);
    store.remember(newer.pages(), &hashes);
    let kept = store.page(hashes[0]).expect("the page is retained");
    let label = typst::foundations::Label::construct("place-new".into()).expect("a valid label");
    assert!(crate::typst_lift::lifted_page(&kept, label, crate::typst_lift::LiftPart::Base, 1.0).is_some(), "the newest page's label is found");
  }

  #[test]
  fn describes_pages_with_their_size_in_pt() {
    let mut store = PageStore::default();
    let document = compiled("#set page(width: 300pt, height: 150pt)\nWide.");
    let descriptors = store.remember(document.pages(), &hashes_of(&document));
    assert_eq!(descriptors.len(), 1);
    assert_eq!(descriptors[0].hash.len(), 32, "a 128-bit hash in hex");
    assert!((descriptors[0].width_pt - 300.0).abs() < 0.01 && (descriptors[0].height_pt - 150.0).abs() < 0.01);
    let json = serde_json::to_value(&descriptors[0]).expect("a descriptor serializes");
    assert!(json["widthPt"].is_number() && json["heightPt"].is_number() && json["hash"].is_string(), "camelCase keys: {json}");
  }

  #[test]
  fn parses_the_page_path_with_an_encoded_or_plain_separator() {
    let hash = "0123456789abcdef0123456789abcdef";
    let expected = Some((0x0123456789abcdef0123456789abcdef, 2000));
    assert_eq!(parse_page_path(&format!("/{hash}%2F2000.png")), expected);
    assert_eq!(parse_page_path(&format!("/{hash}/2000.png")), expected);
    assert_eq!(parse_page_path("/nothex%2F2000.png"), None);
    assert_eq!(parse_page_path(&format!("/{hash}%2F2000.jpg")), None);
  }

  #[test]
  fn answers_an_unknown_hash_with_not_found() {
    let response = serve_page("/ffffffffffffffffffffffffffffffff%2F2000.png");
    assert_eq!(response.status(), StatusCode::NOT_FOUND);
    assert_eq!(response.headers()[header::CACHE_CONTROL], "no-store");
  }

  #[test]
  fn rejects_a_malformed_or_out_of_bounds_request() {
    assert_eq!(serve_page("/favicon.ico").status(), StatusCode::BAD_REQUEST);
    assert_eq!(serve_page("/ffffffffffffffffffffffffffffffff%2F99000.png").status(), StatusCode::BAD_REQUEST);
  }

  #[test]
  fn serves_a_remembered_page_as_an_immutable_png() {
    let document = compiled("#set page(width: 120pt, height: 80pt)\nServed.");
    let descriptors = remember_pages(&document);
    let response = serve_page(&format!("/{}%2F1500.png", descriptors[0].hash));
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(response.headers()[header::CONTENT_TYPE], "image/png");
    assert_eq!(response.headers()[header::CACHE_CONTROL], "public, max-age=31536000, immutable");
    assert!(response.body().starts_with(b"\x89PNG"), "the body is a PNG");
  }

  #[test]
  fn keeps_the_png_cache_bounded_and_evicts_the_least_recently_used() {
    let mut cache = PngCache::default();
    for index in 0..PNG_CACHE_ENTRIES as u128 {
      cache.insert((index, 1000, None), Arc::new(vec![0]));
    }
    assert!(cache.get((0, 1000, None)).is_some(), "a hit refreshes the oldest entry");
    cache.insert((999, 1000, None), Arc::new(vec![0]));
    assert_eq!(cache.entries.len(), PNG_CACHE_ENTRIES, "the cache stays at its bound");
    assert!(cache.get((0, 1000, None)).is_some(), "the refreshed entry survives");
    assert!(cache.get((1, 1000, None)).is_none(), "the least recently used entry is gone");
    assert!(cache.get((0, 2000, None)).is_none(), "another density is another image");
  }

  #[test]
  fn keeps_the_png_cache_within_its_byte_budget() {
    let mut cache = PngCache::default();
    for index in 0..4_u128 {
      cache.insert_within((index, 1000, None), Arc::new(vec![0; 40]), 24, 100);
    }
    assert_eq!(cache.entries.len(), 2, "two 40-byte images fit a 100-byte budget");
    assert_eq!(cache.total_bytes, 80);
    assert!(cache.get((0, 1000, None)).is_none() && cache.get((1, 1000, None)).is_none(), "the oldest went first");
    assert!(cache.get((2, 1000, None)).is_some() && cache.get((3, 1000, None)).is_some());

    cache.insert_within((9, 1000, None), Arc::new(vec![0; 150]), 24, 100);
    assert_eq!(cache.entries.len(), 1, "an image past the budget by itself pushes out the others");
    assert!(cache.get((9, 1000, None)).is_some(), "but it is kept");
    assert_eq!(cache.total_bytes, 150);

    cache.insert_within((9, 1000, None), Arc::new(vec![0; 10]), 24, 100);
    assert_eq!((cache.entries.len(), cache.total_bytes), (1, 10), "a replaced image no longer counts");
  }

  // Prints render and encode cost on a dense A4 page at 2 px per pt:
  // `cargo test --lib -- --ignored --nocapture times_a_dense_a4_page`.
  #[test]
  #[ignore]
  fn times_a_dense_a4_page() {
    let paragraph = "Typesetting a dense page of justified body text with enough words per line to fill the measure. ".repeat(6);
    let body: String = (0..14).map(|index| format!("== Section {index}\n{paragraph}\n\n")).collect();
    let source = format!("#set page(paper: \"a4\", margin: 20mm, fill: white)\n#set text(font: \"Inter\", size: 10pt)\n#set par(justify: true)\n{body}");
    let document = compiled(&source);
    let page = &document.pages()[0];
    let samples = 7;
    let mut render_ms = Vec::new();
    let mut encode_ms = Vec::new();
    let mut size_bytes = 0;
    for _ in 0..samples {
      let started = std::time::Instant::now();
      let pixmap = typst_render::render(page, &typst_render::RenderOptions { pixel_per_pt: typst::utils::Scalar::new(2.0), render_bleed: false });
      render_ms.push(started.elapsed().as_secs_f64() * 1000.0);
      drop(pixmap);
      let started = std::time::Instant::now();
      let bytes = render_page_png(page, 2.0).expect("the page renders");
      encode_ms.push(started.elapsed().as_secs_f64() * 1000.0);
      size_bytes = bytes.len();
    }
    render_ms.sort_by(f64::total_cmp);
    encode_ms.sort_by(f64::total_cmp);
    let render_median = render_ms[samples / 2];
    let total_median = encode_ms[samples / 2];
    let hash_started = std::time::Instant::now();
    let _ = visual_hash(page);
    println!(
      "dense A4 at 2 px/pt ({} pages): render {:.1} ms, PNG encode {:.1} ms (render + encode {:.1} ms), PNG {} KB, visual hash {:.2} ms",
      document.pages().len(),
      render_median,
      total_median - render_median,
      total_median,
      size_bytes / 1024,
      hash_started.elapsed().as_secs_f64() * 1000.0,
    );
  }
}
