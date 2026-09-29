// The cell drops pass test, native half. cellDropsGate.test.ts writes the preview bundle of a new document holding
// an empty Grid row card, a grid with text in its left cell only, a row whose two cells and a row whose right cell
// were emptied with the Delete key (holding nothing), and an empty Placed item card. Compiled here the way the
// preview compiles it, every grid, every cell's block, every cell holding nothing and the placed item and its block
// must get a box of non-zero size, each inside its grid's box and the placed item's block inside the item's box. The
// page sizes and the click map are held to the checked-in preview.json, which the DOM test (cellDrops.dom.test.ts)
// draws as the canvas draws it; run with UPDATE_PRESS_GATE=1 to write it again after a deliberate change.

use serde::{Deserialize, Serialize};

use crate::typst_compile::compile_files_to_preview;
use crate::typst_gate_support::{gate_folder, source_files};
use crate::typst_regions::{ClickRegion, NodeEntry};

// ####################
// # PREVIEW
// ####################

/// How far a checked-in number may drift and still match, in points.
const TOLERANCE: f64 = 0.01;

#[derive(Serialize, Deserialize, Debug, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
struct PageSize {
  width_pt: f64,
  height_pt: f64,
}

#[derive(Serialize, Deserialize, Debug, Clone, PartialEq)]
struct RegionBox {
  id: String,
  page: usize,
  x: f64,
  y: f64,
  width: f64,
  height: f64,
}

/// What the preview shows of the document: its pages and its click map.
#[derive(Serialize, Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
struct Preview {
  pages: Vec<PageSize>,
  click_map: Vec<RegionBox>,
}

fn rounded(value: f64) -> f64 {
  (value * 1000.0).round() / 1000.0
}

fn region_box(region: &ClickRegion) -> RegionBox {
  RegionBox {
    id: region.id.clone(),
    page: region.page,
    x: rounded(region.x),
    y: rounded(region.y),
    width: rounded(region.width),
    height: rounded(region.height),
  }
}

fn compiled_preview() -> Preview {
  let root = gate_folder("cell-drops").join("source");
  let files = source_files(&root.join("bundle"));
  let nodes_text = std::fs::read_to_string(root.join("nodes.json")).expect("the node table is readable");
  let nodes: Vec<NodeEntry> = serde_json::from_str(&nodes_text).expect("the node table parses");
  let result = compile_files_to_preview(&files, nodes);
  assert!(result.ok, "the document compiles: {:?}", result.errors);
  assert!(result.warnings.is_empty(), "the document compiles with no warning: {:?}", result.warnings);
  Preview {
    pages: result.pages.iter().map(|page| PageSize { width_pt: rounded(page.width_pt), height_pt: rounded(page.height_pt) }).collect(),
    click_map: result.click_map.iter().map(region_box).collect(),
  }
}

fn close(first: f64, second: f64) -> bool {
  (first - second).abs() <= TOLERANCE
}

fn boxes_of<'a>(preview: &'a Preview, id: &str) -> Vec<&'a RegionBox> {
  let boxes: Vec<&RegionBox> = preview.click_map.iter().filter(|region| region.id == id).collect();
  assert!(!boxes.is_empty(), "{id} has a box");
  boxes
}

fn only_box<'a>(preview: &'a Preview, id: &str) -> &'a RegionBox {
  let boxes = boxes_of(preview, id);
  assert_eq!(boxes.len(), 1, "{id} draws one box");
  boxes[0]
}

fn assert_inside(inner: &RegionBox, outer: &RegionBox) {
  assert_eq!(inner.page, outer.page, "{} is on the page of {}", inner.id, outer.id);
  assert!(
    inner.x >= outer.x - TOLERANCE
      && inner.y >= outer.y - TOLERANCE
      && inner.x + inner.width <= outer.x + outer.width + TOLERANCE
      && inner.y + inner.height <= outer.y + outer.height + TOLERANCE,
    "{inner:?} sits inside {outer:?}"
  );
}

// ####################
// # TESTS
// ####################

#[test]
fn every_grid_cell_block_and_placed_body_block_has_a_box_inside_its_container() {
  let preview = compiled_preview();
  for (container, children) in [
    ("row", &["row-left-text", "row-right-text"][..]),
    ("pair", &["pair-left-text", "pair-left-more", "pair-right-text"][..]),
    ("hollow", &["hollow-left", "hollow-right"][..]),
    ("half", &["half-left-text", "half-right"][..]),
    ("stamp", &["stamp-text"][..]),
  ] {
    let outer = only_box(&preview, container);
    assert!(outer.width > 0.0 && outer.height > 0.0, "{container} has a box of non-zero size: {outer:?}");
    for child in children {
      let inner = only_box(&preview, child);
      assert!(inner.width > 0.0 && inner.height > 0.0, "{child} has a box of non-zero size: {inner:?}");
      assert_inside(inner, outer);
    }
  }
}

#[test]
fn the_click_map_matches_the_checked_in_preview() {
  let preview = compiled_preview();
  let path = gate_folder("cell-drops").join("preview.json");
  if std::env::var_os("UPDATE_PRESS_GATE").is_some() {
    let text = serde_json::to_string_pretty(&preview).expect("the preview serializes");
    std::fs::write(&path, format!("{text}\n")).expect("the preview is written");
  }
  let text = std::fs::read_to_string(&path).expect("the checked-in preview is readable");
  let golden: Preview = serde_json::from_str(&text).expect("the checked-in preview parses");
  assert_eq!(golden.pages.len(), preview.pages.len(), "the same number of pages");
  for (expected, actual) in golden.pages.iter().zip(&preview.pages) {
    assert!(close(expected.width_pt, actual.width_pt) && close(expected.height_pt, actual.height_pt), "page {expected:?} is {actual:?}");
  }
  assert_eq!(golden.click_map.len(), preview.click_map.len(), "the same number of boxes: {:?}", preview.click_map);
  for (expected, actual) in golden.click_map.iter().zip(&preview.click_map) {
    let same = expected.id == actual.id
      && expected.page == actual.page
      && close(expected.x, actual.x)
      && close(expected.y, actual.y)
      && close(expected.width, actual.width)
      && close(expected.height, actual.height);
    assert!(same, "box {expected:?} is {actual:?}");
  }
}
