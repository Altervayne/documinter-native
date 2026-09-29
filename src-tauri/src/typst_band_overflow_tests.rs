// The band overflow pass test, native half. bandOverflowGate.test.ts writes the preview bundle of a document whose
// page templates hold, in their header and footer bands, an image with no file, a real image far taller than the
// band, a wide image strip that fits, a graph, an empty equation and a diagram, in margins of 20 mm and of 8 mm.
// Compiled here the way the preview compiles it, every block a band holds must get a box inside its page: nothing
// above the paper's top edge, nothing below its bottom edge. Every picture must be drawn whole inside the page,
// never cropped by the band it overflows: a figure too tall for its band is written at the band's height.

use typst::layout::{Frame, FrameItem, Transform};

use crate::typst_compile::{compile_bundle_for_tests, compile_files_to_preview, SourceFile};
use crate::typst_gate_support::{gate_folder, source_files};
use crate::typst_regions::NodeEntry;

/// How far a box may reach past the paper and still count as inside it, in points.
const TOLERANCE: f64 = 0.01;

fn bundle() -> Vec<SourceFile> {
  source_files(&gate_folder("band-overflow").join("bundle"))
}

fn read_json<Value: for<'de> serde::Deserialize<'de>>(file: &str) -> Value {
  let text = std::fs::read_to_string(gate_folder("band-overflow").join(file)).unwrap_or_else(|error| panic!("{file} is readable: {error}"));
  serde_json::from_str(&text).unwrap_or_else(|error| panic!("{file} parses: {error}"))
}

/// The top and bottom of every picture drawn in `frame`, in page points.
fn picture_extents(frame: &Frame, transform: Transform, extents: &mut Vec<(f64, f64)>) {
  for (position, item) in frame.items() {
    let placed = transform.pre_concat(Transform::translate(position.x, position.y));
    match item {
      FrameItem::Group(group) => picture_extents(&group.frame, placed.pre_concat(group.transform), extents),
      FrameItem::Image(_, size, _) => extents.push((placed.ty.to_pt(), placed.ty.to_pt() + size.y.to_pt())),
      _ => {}
    }
  }
}

#[test]
fn every_band_block_stays_inside_its_page() {
  let nodes: Vec<NodeEntry> = read_json("nodes.json");
  let band_ids: Vec<String> = read_json("band-nodes.json");
  let result = compile_files_to_preview(&bundle(), nodes);
  assert!(result.ok, "the document compiles: {:?}", result.errors);
  assert!(result.warnings.is_empty(), "the document compiles with no warning: {:?}", result.warnings);
  assert_eq!(result.pages.len(), 3, "one page for each template");
  for id in &band_ids {
    let boxes: Vec<_> = result.click_map.iter().filter(|region| &region.id == id).collect();
    assert!(!boxes.is_empty(), "{id} has a box");
    for region in boxes {
      let page = &result.pages[region.page];
      assert!(region.width > 0.0 && region.height > 0.0, "{id} has a box of non-zero size: {region:?}");
      assert!(region.y >= -TOLERANCE, "{id} starts on the page, not above it: {region:?}");
      assert!(region.y + region.height <= page.height_pt + TOLERANCE, "{id} ends on the page, not below it: {region:?}");
      assert!(region.x >= -TOLERANCE && region.x + region.width <= page.width_pt + TOLERANCE, "{id} stays within the paper's width: {region:?}");
    }
  }
}

#[test]
fn every_band_picture_is_drawn_whole_inside_its_page() {
  let document = compile_bundle_for_tests(&bundle()).unwrap_or_else(|errors| panic!("the bundle compiles: {errors:?}"));
  let mut pictures = 0;
  for (index, page) in document.pages().iter().enumerate() {
    let height = page.frame.size().y.to_pt();
    let mut extents = Vec::new();
    picture_extents(&page.frame, Transform::identity(), &mut extents);
    for (top, bottom) in extents {
      assert!(top >= -TOLERANCE && bottom <= height + TOLERANCE, "page {index} draws a picture from {top} to {bottom}, inside 0 to {height}");
      pictures += 1;
    }
  }
  assert_eq!(pictures, 4, "the graph, the diagram and the two images are drawn");
}
