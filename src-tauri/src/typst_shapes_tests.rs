// The shapes pass test, native half. shapesGate.test.ts writes a letterhead whose template draws its decor with shape
// items of every kind over two pages of text: the preview bundle with its node table, and the standalone export. Both
// must compile with no warning. In the preview each item's labelled box is its frame (a line's has no height); each
// kind draws its own frame item (a rectangle, a curve for a rounded rectangle, an ellipse, a polygon and a star, a line
// as long as the frame is wide); the dashed hexagon's stroke carries its dash, cap and join; the seal's fill keeps 40 %
// of its stored alpha; no clip surrounds a shape; and the items paint in their list's order, behind the text or in
// front of it by their layer, the first-page item on the first page only.

use std::path::PathBuf;

use typst::layout::{Frame, FrameItem, Point, Transform};
use typst::visualize::{Geometry, LineCap, LineJoin, Paint, Shape};
use typst_layout::PagedDocument;

use crate::typst_compile::{compile_bundle_for_tests, compile_files_to_preview, SourceFile};
use crate::typst_gate_support::{compiled, gate_folder, source_files};
use crate::typst_regions::NodeEntry;

// ####################
// # THE LETTERHEAD
// ####################

const PT_PER_MM: f64 = 72.0 / 25.4;

/// How far a box may sit from its frame, in points.
const SLACK: f64 = 0.01;

/// What each kind draws, by the frame item Typst lays it out as.
#[derive(Clone, Copy, Debug, PartialEq)]
enum Drawn {
  Rect,
  Curve,
  Line,
}

/// Each item: its id, its frame's top left and size in millimetres (a line's height 0), and what it draws.
const ITEMS: [(&str, f64, f64, f64, f64, Drawn); 11] = [
  ("band", 0.0, 0.0, 210.0, 30.0, Drawn::Rect),
  ("halo", 13.5, 2.0, 26.0, 26.0, Drawn::Curve),
  ("rule", 25.0, 38.0, 160.0, 0.0, Drawn::Line),
  ("seal", 160.0, 40.0, 30.0, 28.5, Drawn::Curve),
  ("hexagon", 160.0, 80.0, 26.0, 30.0, Drawn::Curve),
  ("card", 150.0, 120.0, 50.0, 30.0, Drawn::Curve),
  ("turned", 165.0, 160.0, 20.0, 19.0, Drawn::Curve),
  ("under-a", 150.0, 200.0, 30.0, 20.0, Drawn::Rect),
  ("under-b", 165.0, 210.0, 30.0, 20.0, Drawn::Rect),
  ("front", 25.0, 60.0, 40.0, 10.0, Drawn::Rect),
  ("first-mark", 150.0, 250.0, 40.0, 15.0, Drawn::Curve),
];

/// The items behind the text; the others paint in front of it.
const FRONT: &str = "front";

fn folder() -> PathBuf {
  gate_folder("shapes")
}

fn bundle() -> Vec<SourceFile> {
  source_files(&folder().join("bundle"))
}

fn document() -> PagedDocument {
  compile_bundle_for_tests(&bundle()).unwrap_or_else(|errors| panic!("the bundle compiles: {errors:?}"))
}

// ####################
// # WALK
// ####################

/// What a page paints, in order: a placed item's labelled box (its id, page-space origin and frame), or a run of text.
enum Painted {
  Item { id: String, origin: Point, frame: Frame },
  Text,
}

fn walk(frame: &Frame, ts: Transform, painted: &mut Vec<Painted>) {
  for (position, item) in frame.items() {
    let item_ts = ts.pre_concat(Transform::translate(position.x, position.y));
    match item {
      FrameItem::Group(group) => {
        let group_ts = item_ts.pre_concat(group.transform);
        if let Some(id) = group.label.and_then(|label| label.resolve().as_str().strip_prefix("place-").map(str::to_string)) {
          painted.push(Painted::Item { id, origin: Point::zero().transform(group_ts), frame: group.frame.clone() });
        }
        walk(&group.frame, group_ts, painted);
      }
      FrameItem::Text(_) => painted.push(Painted::Text),
      _ => {}
    }
  }
}

fn painted_pages(document: &PagedDocument) -> Vec<Vec<Painted>> {
  document
    .pages()
    .iter()
    .map(|page| {
      let mut painted = Vec::new();
      walk(&page.frame, Transform::identity(), &mut painted);
      painted
    })
    .collect()
}

/// Where an item paints on a page, in the page's paint order, and its labelled box.
fn item_on<'pages>(page: &'pages [Painted], wanted: &str) -> Option<(usize, Point, &'pages Frame)> {
  page.iter().enumerate().find_map(|(order, painted)| match painted {
    Painted::Item { id, origin, frame } if id == wanted => Some((order, *origin, frame)),
    _ => None,
  })
}

/// Every shape a frame draws at any depth, and whether any group in it clips.
fn shapes_in(frame: &Frame, shapes: &mut Vec<Shape>) -> bool {
  let mut clips = false;
  for (_, item) in frame.items() {
    match item {
      FrameItem::Group(group) => clips |= group.clip.is_some() | shapes_in(&group.frame, shapes),
      FrameItem::Shape(shape, _) => shapes.push(shape.clone()),
      _ => {}
    }
  }
  clips
}

fn drawn_by(shape: &Shape) -> Drawn {
  match shape.geometry {
    Geometry::Rect(_) => Drawn::Rect,
    Geometry::Curve(_) => Drawn::Curve,
    Geometry::Line(_) => Drawn::Line,
  }
}

// ####################
// # TESTS
// ####################

#[test]
fn the_export_and_the_preview_compile_with_no_warning() {
  compiled(&folder(), "standalone.typ", &[]);
  let text = std::fs::read_to_string(folder().join("nodes.json")).expect("shapes/nodes.json is readable");
  let table: Vec<NodeEntry> = serde_json::from_str(&text).expect("shapes/nodes.json parses");
  let result = compile_files_to_preview(&bundle(), table);
  assert!(result.ok, "the preview compiles: {:?}", result.errors);
  assert!(result.warnings.is_empty(), "the preview compiles with no warning: {:?}", result.warnings);
}

#[test]
fn each_box_is_its_frame_and_each_kind_draws_its_own_frame_item_with_no_clip() {
  let pages = painted_pages(&document());
  for (id, x, y, width, height, drawn) in ITEMS {
    let (_, origin, frame) = item_on(&pages[0], id).unwrap_or_else(|| panic!("{id} paints on page one"));
    let expected = [x * PT_PER_MM, y * PT_PER_MM, width * PT_PER_MM, height * PT_PER_MM];
    let actual = [origin.x.to_pt(), origin.y.to_pt(), frame.width().to_pt(), frame.height().to_pt()];
    for (got, want) in actual.iter().zip(expected) {
      assert!((got - want).abs() <= SLACK, "{id}: the box {actual:?} is the frame {expected:?}");
    }
    let mut shapes = Vec::new();
    assert!(!shapes_in(frame, &mut shapes), "{id}: no clip surrounds the shape");
    assert!(!shapes.is_empty() && shapes.iter().all(|shape| drawn_by(shape) == drawn), "{id} draws a {drawn:?}: {shapes:?}");
    if let Geometry::Line(delta) = shapes[0].geometry {
      assert!((delta.x.to_pt() - expected[2]).abs() <= SLACK && delta.y.to_pt().abs() <= SLACK, "{id}: the line runs the frame's width: {delta:?}");
    }
  }
}

#[test]
fn the_dashed_hexagon_strokes_with_its_dash_cap_and_join() {
  let pages = painted_pages(&document());
  let (_, _, frame) = item_on(&pages[0], "hexagon").expect("the hexagon paints");
  let mut shapes = Vec::new();
  shapes_in(frame, &mut shapes);
  let stroke = shapes.iter().find_map(|shape| shape.stroke.clone()).expect("the hexagon has a stroke");
  assert!(stroke.dash.is_some(), "the stroke is dashed: {stroke:?}");
  assert_eq!((stroke.cap, stroke.join), (LineCap::Round, LineJoin::Round), "round caps and joins");
  assert!((stroke.thickness.to_pt() - 1.5).abs() < 1e-6, "the stroke width is stored, never scaled: {stroke:?}");
}

#[test]
fn the_seal_fills_at_forty_percent_of_its_stored_alpha() {
  let pages = painted_pages(&document());
  let (_, _, frame) = item_on(&pages[0], "seal").expect("the seal paints");
  let mut shapes = Vec::new();
  shapes_in(frame, &mut shapes);
  let fill = shapes.iter().find_map(|shape| shape.fill.clone()).expect("the seal has a fill");
  let Paint::Solid(color) = fill else { panic!("the seal's fill is a plain color: {fill:?}") };
  let alpha = color.alpha().expect("an RGB color has an alpha");
  assert!((alpha - 0.4).abs() <= 1.0 / 255.0, "the seal's alpha is 40 % of opaque: {alpha}");
}

#[test]
fn items_paint_in_list_order_behind_the_text_or_in_front_of_it() {
  let pages = painted_pages(&document());
  assert!(pages.len() >= 2, "the letter runs onto a second page");
  let first = &pages[0];
  let text: Vec<usize> = first.iter().enumerate().filter(|(_, painted)| matches!(painted, Painted::Text)).map(|(order, _)| order).collect();
  let (first_text, last_text) = (*text.first().expect("page one prints text"), *text.last().expect("page one prints text"));
  let order = |id: &str| item_on(first, id).unwrap_or_else(|| panic!("{id} paints on page one")).0;
  for (id, ..) in ITEMS.iter().filter(|(id, ..)| *id != FRONT) {
    assert!(order(id) < first_text, "{id} paints behind the text");
  }
  assert!(order(FRONT) > last_text, "{FRONT} paints in front of the text");
  let behind: Vec<usize> = ITEMS.iter().filter(|(id, ..)| *id != FRONT && *id != "first-mark").map(|(id, ..)| order(id)).collect();
  assert!(behind.windows(2).all(|pair| pair[0] < pair[1]), "the items of every page paint in their list's order: {behind:?}");
  assert!(order("under-a") < order("under-b"), "the later of two overlapping items paints over the earlier");
  assert!(order("under-b") < order("first-mark"), "the first page's items paint after every page's");
  assert!(item_on(&pages[1], "first-mark").is_none() && item_on(&pages[1], "band").is_some(), "the first-page item prints on page one only");
}
