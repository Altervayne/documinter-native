// The shape paths pass test, native half. shapePathsGate.test.ts writes a letterhead whose template draws paths over a
// page of text (a closed wave, an open swoosh, a star converted to a path beside the parametric star, a turned drop):
// the preview bundle with its node table, the standalone export, and each item's frame with the wave's stored nodes
// (expected.json). Both compiles must be clean. In the preview each item's labelled box is its frame and draws a curve
// with no clip around it; the wave's curve passes through each of its stored nodes; a closed path whose last segment
// bends draws that segment back to its first node before it closes, and the open swoosh never closes.

use std::path::PathBuf;

use typst::layout::{Frame, FrameItem, Point, Transform};
use typst::visualize::{Curve, CurveItem, Geometry};
use typst_layout::PagedDocument;

use crate::typst_compile::{compile_bundle_for_tests, compile_files_to_preview, SourceFile};
use crate::typst_gate_support::{compiled, gate_folder, source_files};
use crate::typst_regions::NodeEntry;

// ####################
// # THE LETTERHEAD
// ####################

/// How far a box may sit from its frame, in points.
const SLACK: f64 = 0.01;

/// How far a drawn node may sit from its stored point, in points.
const NODE_SLACK: f64 = 0.05;

fn folder() -> PathBuf {
  gate_folder("shape-paths")
}

fn bundle() -> Vec<SourceFile> {
  source_files(&folder().join("bundle"))
}

fn document() -> PagedDocument {
  compile_bundle_for_tests(&bundle()).unwrap_or_else(|errors| panic!("the bundle compiles: {errors:?}"))
}

fn expected() -> serde_json::Value {
  let text = std::fs::read_to_string(folder().join("expected.json")).expect("shape-paths/expected.json is readable");
  serde_json::from_str(&text).expect("shape-paths/expected.json parses")
}

fn number(value: &serde_json::Value) -> f64 {
  value.as_f64().expect("a number")
}

// ####################
// # WALK
// ####################

/// Every placed item's labelled box on a page: its id, its page-space origin and its frame.
fn labelled_items(frame: &Frame, ts: Transform, found: &mut Vec<(String, Point, Frame)>) {
  for (position, item) in frame.items() {
    if let FrameItem::Group(group) = item {
      let group_ts = ts.pre_concat(Transform::translate(position.x, position.y)).pre_concat(group.transform);
      if let Some(id) = group.label.and_then(|label| label.resolve().as_str().strip_prefix("place-").map(str::to_string)) {
        found.push((id, Point::zero().transform(group_ts), group.frame.clone()));
      }
      labelled_items(&group.frame, group_ts, found);
    }
  }
}

/// Every curve a frame draws at any depth with the transform into the frame's own space, and whether any group in it
/// clips.
fn curves_in(frame: &Frame, ts: Transform, curves: &mut Vec<(Transform, Curve)>) -> bool {
  let mut clips = false;
  for (position, item) in frame.items() {
    let item_ts = ts.pre_concat(Transform::translate(position.x, position.y));
    match item {
      FrameItem::Group(group) => clips |= group.clip.is_some() | curves_in(&group.frame, item_ts.pre_concat(group.transform), curves),
      FrameItem::Shape(shape, _) => {
        if let Geometry::Curve(curve) = &shape.geometry {
          curves.push((item_ts, curve.clone()));
        }
      }
      _ => {}
    }
  }
  clips
}

fn item_on_page_one(document: &PagedDocument, wanted: &str) -> (Point, Frame) {
  let mut found = Vec::new();
  labelled_items(&document.pages()[0].frame, Transform::identity(), &mut found);
  let (_, origin, frame) = found.into_iter().find(|(id, ..)| id == wanted).unwrap_or_else(|| panic!("{wanted} paints on page one"));
  (origin, frame)
}

/// The one curve an item draws, in its unturned box's space.
fn curve_of(document: &PagedDocument, wanted: &str) -> (Transform, Curve) {
  let (_, frame) = item_on_page_one(document, wanted);
  let mut curves = Vec::new();
  curves_in(&frame, Transform::identity(), &mut curves);
  assert_eq!(curves.len(), 1, "{wanted} draws one curve: {curves:?}");
  curves.remove(0)
}

/// The points a curve runs through, in order: where it starts and where each segment ends.
fn nodes_of(curve: &Curve) -> Vec<Point> {
  curve
    .0
    .iter()
    .filter_map(|item| match item {
      CurveItem::Move(point) | CurveItem::Line(point) | CurveItem::Cubic(_, _, point) => Some(*point),
      CurveItem::Close => None,
    })
    .collect()
}

// ####################
// # TESTS
// ####################

#[test]
fn the_export_and_the_preview_compile_with_no_warning() {
  compiled(&folder(), "standalone.typ", &[]);
  let text = std::fs::read_to_string(folder().join("nodes.json")).expect("shape-paths/nodes.json is readable");
  let table: Vec<NodeEntry> = serde_json::from_str(&text).expect("shape-paths/nodes.json parses");
  let result = compile_files_to_preview(&bundle(), table);
  assert!(result.ok, "the preview compiles: {:?}", result.errors);
  assert!(result.warnings.is_empty(), "the preview compiles with no warning: {:?}", result.warnings);
}

#[test]
fn each_box_is_its_frame_and_draws_a_curve_with_no_clip() {
  let document = document();
  let expected = expected();
  for frame in expected["frames"].as_array().expect("a list of frames") {
    let id = frame["id"].as_str().expect("an id");
    let (origin, drawn) = item_on_page_one(&document, id);
    let want = [number(&frame["x"]), number(&frame["y"]), number(&frame["width"]), number(&frame["height"])];
    let got = [origin.x.to_pt(), origin.y.to_pt(), drawn.width().to_pt(), drawn.height().to_pt()];
    for (got_value, want_value) in got.iter().zip(want) {
      assert!((got_value - want_value).abs() <= SLACK, "{id}: the box {got:?} is the frame {want:?}");
    }
    let mut curves = Vec::new();
    assert!(!curves_in(&drawn, Transform::identity(), &mut curves), "{id}: no clip surrounds the shape");
    assert_eq!(curves.len(), 1, "{id} draws one curve");
  }
}

#[test]
fn the_wave_runs_through_its_stored_nodes() {
  let document = document();
  let expected = expected();
  let wave = &expected["wave"];
  let frame = expected["frames"].as_array().expect("a list of frames").iter().find(|frame| frame["id"] == wave["id"]).expect("the wave's frame");
  let (width, height) = (number(&frame["width"]), number(&frame["height"]));
  let (ts, curve) = curve_of(&document, "wave");
  let drawn: Vec<Point> = nodes_of(&curve).into_iter().map(|point| point.transform(ts)).collect();
  let stored = wave["nodes"].as_array().expect("the wave's nodes");
  assert_eq!(drawn.len(), stored.len(), "the wave draws one segment end per node: {drawn:?}");
  for (index, (point, node)) in drawn.iter().zip(stored).enumerate() {
    let (x, y) = (number(&node[0]) * width, number(&node[1]) * height);
    assert!((point.x.to_pt() - x).abs() <= NODE_SLACK && (point.y.to_pt() - y).abs() <= NODE_SLACK, "node {index} lands at ({x}, {y}): {point:?}");
  }
  assert!(matches!(curve.0.last(), Some(CurveItem::Close)), "the wave closes");
  assert!(curve.0.iter().any(|item| matches!(item, CurveItem::Cubic(..))), "the wave bends");
}

#[test]
fn a_bent_last_segment_returns_to_the_first_node_and_an_open_path_never_closes() {
  let document = document();
  let (_, drop) = curve_of(&document, "turned");
  let nodes = nodes_of(&drop);
  let cubics = drop.0.iter().filter(|item| matches!(item, CurveItem::Cubic(..))).count();
  assert_eq!(cubics, 2, "the drop is two curves, the second its closing segment: {drop:?}");
  let (first, last) = (nodes[0], nodes[nodes.len() - 1]);
  assert!((first.x - last.x).to_pt().abs() < 1e-6 && (first.y - last.y).to_pt().abs() < 1e-6, "the closing curve ends on the first node: {drop:?}");
  assert!(matches!(drop.0.last(), Some(CurveItem::Close)), "the drop closes");
  let (_, swoosh) = curve_of(&document, "swoosh");
  assert!(!swoosh.0.iter().any(|item| matches!(item, CurveItem::Close)), "the open swoosh never closes: {swoosh:?}");
}
