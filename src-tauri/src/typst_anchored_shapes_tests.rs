// The anchored shapes pass test, native half. anchoredShapesGate.test.ts writes a report whose paragraphs carry shapes
// behind the text (a card, a line, an open and a closed path, a star on right-aligned text that wraps, an ellipse on a
// later page): the preview bundle with its node table, the standalone export, and each shape's anchor, offsets and size
// (expected.json). Both must compile with no warning. In the preview each shape's box sits on its anchor's page at its
// offsets from the anchor's line top on its side, which is where a drop computed them from; it paints before every run
// of text; and the click map carries its box, a line's included.

use std::path::PathBuf;

use typst::layout::{Frame, FrameItem, Point, Transform};

use crate::typst_compile::{compile_bundle_for_tests, compile_files_to_preview, SourceFile};
use crate::typst_gate_support::{compiled, gate_folder, source_files};
use crate::typst_regions::{ClickRegion, NodeEntry};

const PT_PER_MM: f64 = 72.0 / 25.4;

/// How far a paragraph's line top sits below its glyph box, in points: the share a drop counts from, at 11 pt.
const LINE_TOP: f64 = 0.242 * 11.0;

/// How far a shape may land from where it was dropped, in points.
const SLACK: f64 = 0.1;

fn folder() -> PathBuf {
  gate_folder("anchored-shapes")
}

fn bundle() -> Vec<SourceFile> {
  source_files(&folder().join("bundle"))
}

fn read(name: &str) -> String {
  std::fs::read_to_string(folder().join(name)).unwrap_or_else(|error| panic!("anchored-shapes/{name} is readable: {error}"))
}

fn expected() -> Vec<serde_json::Value> {
  serde_json::from_str(&read("expected.json")).expect("anchored-shapes/expected.json parses")
}

fn text<'value>(value: &'value serde_json::Value, key: &str) -> &'value str {
  value[key].as_str().expect("a string")
}

fn points(value: &serde_json::Value, key: &str) -> f64 {
  value[key].as_f64().expect("a number") * PT_PER_MM
}

fn page_of(value: &serde_json::Value) -> usize {
  value["page"].as_u64().expect("a page") as usize
}

/// The click map of the preview, which must compile with no error and no warning.
fn click_map() -> Vec<ClickRegion> {
  let table: Vec<NodeEntry> = serde_json::from_str(&read("nodes.json")).expect("anchored-shapes/nodes.json parses");
  let result = compile_files_to_preview(&bundle(), table);
  assert!(result.ok, "the preview compiles: {:?}", result.errors);
  assert!(result.warnings.is_empty(), "the preview compiles with no warning: {:?}", result.warnings);
  result.click_map
}

/// What a page paints, in order: a placed item's labelled box (its id, page-space origin and size), or a run of text.
enum Painted {
  Item { id: String, origin: Point, width: f64, height: f64 },
  Text,
}

fn walk(frame: &Frame, ts: Transform, painted: &mut Vec<Painted>) {
  for (position, item) in frame.items() {
    let item_ts = ts.pre_concat(Transform::translate(position.x, position.y));
    match item {
      FrameItem::Group(group) => {
        let group_ts = item_ts.pre_concat(group.transform);
        if let Some(id) = group.label.and_then(|label| label.resolve().as_str().strip_prefix("place-").map(str::to_string)) {
          let size = group.frame.size();
          painted.push(Painted::Item { id, origin: Point::zero().transform(group_ts), width: size.x.to_pt(), height: size.y.to_pt() });
        }
        walk(&group.frame, group_ts, painted);
      }
      FrameItem::Text(_) => painted.push(Painted::Text),
      _ => {}
    }
  }
}

#[test]
fn the_export_compiles_with_no_warning() {
  assert_eq!(compiled(&folder(), "standalone.typ", &[]).pages().len(), 2);
}

#[test]
fn each_shape_lands_at_its_offsets_from_its_anchor_behind_the_text() {
  let regions = click_map();
  let document = compile_bundle_for_tests(&bundle()).unwrap_or_else(|errors| panic!("the bundle compiles: {errors:?}"));
  let pages: Vec<Vec<Painted>> = document
    .pages()
    .iter()
    .map(|page| {
      let mut painted = Vec::new();
      walk(&page.frame, Transform::identity(), &mut painted);
      painted
    })
    .collect();
  for shape in expected() {
    let (id, anchor_id, page) = (text(&shape, "id"), text(&shape, "anchor"), page_of(&shape));
    let anchor = regions.iter().find(|region| region.id == anchor_id && region.page == page).unwrap_or_else(|| panic!("{anchor_id} prints on page {page}"));
    let (width, height) = (points(&shape, "width"), points(&shape, "height"));
    let side = if text(&shape, "side") == "right" { anchor.x + anchor.width - width } else { anchor.x };
    let wanted = [side + points(&shape, "dx"), anchor.y + LINE_TOP + points(&shape, "dy"), width, height];

    let drawn: Vec<(usize, usize, [f64; 4])> = pages
      .iter()
      .enumerate()
      .flat_map(|(index, painted)| {
        painted.iter().enumerate().filter_map(move |(order, entry)| match entry {
          Painted::Item { id: found, origin, width, height } if found == id => Some((index, order, [origin.x.to_pt(), origin.y.to_pt(), *width, *height])),
          _ => None,
        })
      })
      .collect();
    assert_eq!(drawn.len(), 1, "{id} is drawn once: {drawn:?}");
    let (drawn_page, order, actual) = drawn[0];
    assert_eq!(drawn_page, page, "{id} prints on its anchor's page");
    for (got, want) in actual.iter().zip(wanted) {
      assert!((got - want).abs() <= SLACK, "{id}: the box {actual:?} is where it was dropped, {wanted:?}");
    }
    let first_text = pages[page].iter().position(|entry| matches!(entry, Painted::Text)).expect("the page prints text");
    assert!(order < first_text, "{id} paints behind the text");
  }
}

#[test]
fn the_click_map_carries_each_shape_once_on_its_page() {
  let regions = click_map();
  for shape in expected() {
    let id = text(&shape, "id");
    let found: Vec<&ClickRegion> = regions.iter().filter(|region| region.id == id).collect();
    assert_eq!(found.len(), 1, "{id} has one box");
    assert_eq!(found[0].page, page_of(&shape), "{id}'s box is on its anchor's page");
    assert!(found[0].width + SLACK >= points(&shape, "width"), "{id}'s box is as wide as its frame: {}", found[0].width);
  }
}
