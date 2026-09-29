// The paper pass test, native half. paperGate.test.ts writes a one-line document on every paper of the catalog in
// both orientations and on two custom sizes, each a standalone export with margins scaled to its paper, beside the
// size its page must print at. Every file must compile with no warning to one page of exactly that size, the way
// the preview compiles it and the way the stock `typst` command does: a named paper turned by `flipped` only when
// Typst draws it the other way, DL and a custom paper by their width and height.

use typst_layout::PagedDocument;

use crate::typst_compile::{compile_bundle_for_tests, SourceFile};
use crate::typst_gate_support::{compiled, gate_folder};

/// Points in a millimetre, as Typst converts them.
const POINTS_PER_MM: f64 = 72.0 / 25.4;

/// How far a page may be from its size and still count as that size, in points.
const TOLERANCE: f64 = 0.01;

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct PaperPage {
  file:      String,
  width_mm:  f64,
  height_mm: f64,
}

fn paper_pages() -> Vec<PaperPage> {
  let text = std::fs::read_to_string(gate_folder("papers").join("pages.json")).expect("pages.json is readable");
  serde_json::from_str(&text).expect("pages.json parses")
}

fn assert_one_page_of_size(document: &PagedDocument, page: &PaperPage, how: &str) {
  assert_eq!(document.pages().len(), 1, "{} prints one page {how}", page.file);
  let size = document.pages()[0].frame.size();
  let (width, height) = (page.width_mm * POINTS_PER_MM, page.height_mm * POINTS_PER_MM);
  assert!(
    (size.x.to_pt() - width).abs() <= TOLERANCE && (size.y.to_pt() - height).abs() <= TOLERANCE,
    "{} prints at {} x {} pt {how}, not {width} x {height} pt",
    page.file,
    size.x.to_pt(),
    size.y.to_pt(),
  );
}

#[test]
fn every_paper_prints_one_page_at_its_size_in_the_preview_compile() {
  let pages = paper_pages();
  assert_eq!(pages.len(), 30, "every paper in both orientations, and two custom sizes");
  for page in &pages {
    let text = std::fs::read_to_string(gate_folder("papers").join(&page.file)).expect("the export is readable");
    let document = compile_bundle_for_tests(&[SourceFile { path: "/main.typ".to_string(), text }])
      .unwrap_or_else(|errors| panic!("{} compiles: {errors:?}", page.file));
    assert_one_page_of_size(&document, page, "in the preview compile");
  }
}

#[test]
fn every_paper_compiles_standalone_as_the_stock_command_does() {
  for page in &paper_pages() {
    let document = compiled(&gate_folder("papers"), &page.file, &[]);
    assert_one_page_of_size(&document, page, "in the stock compile");
  }
}
