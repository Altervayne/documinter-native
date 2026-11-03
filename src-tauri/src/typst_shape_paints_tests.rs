// The shape paints pass test, native half. shapePaintsGate.test.ts writes a letterhead whose template fills its decor
// with gradients and tilings over a page of text: the preview bundle with its node table, and the standalone export.
// Both must compile with no warning. In the preview the band fills with a linear gradient, the seal with a radial one
// and the halo with a conic one, each with its stored stops and angle; the halo, at half opacity, keeps half of each
// stop's stored alpha; the strip fills with a tiling of stripes at its spacing, and each swatch with its own preset.

use std::path::PathBuf;

use typst::layout::{Frame, FrameItem};
use typst::visualize::{Color, Gradient, Paint, Shape};
use typst_layout::PagedDocument;

use crate::typst_compile::{compile_bundle_for_tests, compile_files_to_preview, SourceFile};
use crate::typst_gate_support::{compiled, gate_folder, source_files};
use crate::typst_regions::NodeEntry;

// ####################
// # THE LETTERHEAD
// ####################

const PT_PER_MM: f64 = 72.0 / 25.4;

/// How far a length may sit from the stored one, in points.
const SLACK: f64 = 0.01;

/// The band's stops as stored: color and position.
const BAND_STOPS: [(&str, f64); 3] = [("#1b365d", 0.0), ("#25527f", 0.55), ("#3f8fb5", 1.0)];

const SEAL_STOPS: [(&str, f64); 3] = [("#fbe9a8", 0.0), ("#e5b84c", 0.6), ("#b8862b", 1.0)];

/// The halo's stops with their alpha at half opacity: 0x80 stored, 0x40 drawn.
const HALO_STOPS: [(&str, f64); 3] = [("#ffffff00", 0.0), ("#ffffff40", 0.5), ("#ffffff00", 1.0)];

/// Each tiled item: its id, its tile's side in millimetres, the shapes its tile draws and their color.
const TILINGS: [(&str, f64, usize, &str); 5] = [
  ("strip", 2.5, 3, "#8fa9c7"),
  ("swatch-dots", 4.0, 1, "#1b365d"),
  ("swatch-grid", 4.0, 1, "#1b365d"),
  ("swatch-hatch", 4.0, 1, "#1b365d"),
  ("swatch-checks", 4.0, 2, "#1b365d"),
];

fn folder() -> PathBuf {
  gate_folder("shape-paints")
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

/// Every placed item's labelled box at any depth, by its id.
fn labelled_frames(frame: &Frame, found: &mut Vec<(String, Frame)>) {
  for (_, item) in frame.items() {
    if let FrameItem::Group(group) = item {
      if let Some(id) = group.label.and_then(|label| label.resolve().as_str().strip_prefix("place-").map(str::to_string)) {
        found.push((id, group.frame.clone()));
      }
      labelled_frames(&group.frame, found);
    }
  }
}

/// Every shape a frame draws at any depth.
fn shapes_in(frame: &Frame, shapes: &mut Vec<Shape>) {
  for (_, item) in frame.items() {
    match item {
      FrameItem::Group(group) => shapes_in(&group.frame, shapes),
      FrameItem::Shape(shape, _) => shapes.push(shape.clone()),
      _ => {}
    }
  }
}

/// The fill of the item `wanted` on page one.
fn fill_of(document: &PagedDocument, wanted: &str) -> Paint {
  let mut found = Vec::new();
  labelled_frames(&document.pages()[0].frame, &mut found);
  let (_, frame) = found.iter().find(|(id, _)| id == wanted).unwrap_or_else(|| panic!("{wanted} paints on page one"));
  let mut shapes = Vec::new();
  shapes_in(frame, &mut shapes);
  shapes.iter().find_map(|shape| shape.fill.clone()).unwrap_or_else(|| panic!("{wanted} has a fill"))
}

fn rgba(hex: &str) -> [u8; 4] {
  let digits = hex.trim_start_matches('#');
  let channel = |index: usize| u8::from_str_radix(&digits[index * 2..index * 2 + 2], 16).expect("a hex channel");
  [channel(0), channel(1), channel(2), if digits.len() == 8 { channel(3) } else { 255 }]
}

/// Whether a color is the stored one, each channel within one step: a gradient keeps its stops in its mixing space.
fn is_color(color: &Color, hex: &str) -> bool {
  rgba(&color.to_hex()).iter().zip(rgba(hex)).all(|(got, want)| got.abs_diff(want) <= 1)
}

fn assert_stops(id: &str, gradient: &Gradient, stored: &[(&str, f64)]) {
  let stops = gradient.stops_ref();
  assert_eq!(stops.len(), stored.len(), "{id}: one stop per stored stop: {stops:?}");
  for ((color, offset), (hex, at)) in stops.iter().zip(stored) {
    assert!(is_color(color, hex), "{id}: the stop at {at} is {hex}: {}", color.to_hex());
    assert!((offset.get() - at).abs() < 1e-9, "{id}: the stop of {hex} sits at {at}: {offset:?}");
  }
}

// ####################
// # TESTS
// ####################

#[test]
fn the_export_and_the_preview_compile_with_no_warning() {
  compiled(&folder(), "standalone.typ", &[]);
  let text = std::fs::read_to_string(folder().join("nodes.json")).expect("shape-paints/nodes.json is readable");
  let table: Vec<NodeEntry> = serde_json::from_str(&text).expect("shape-paints/nodes.json parses");
  let result = compile_files_to_preview(&bundle(), table);
  assert!(result.ok, "the preview compiles: {:?}", result.errors);
  assert!(result.warnings.is_empty(), "the preview compiles with no warning: {:?}", result.warnings);
}

#[test]
fn each_gradient_is_of_its_kind_with_its_stored_stops_and_angle() {
  let document = document();
  let Paint::Gradient(band) = fill_of(&document, "band") else { panic!("the band fills with a gradient") };
  let Gradient::Linear(linear) = &band else { panic!("the band's gradient is linear: {band:?}") };
  assert!(linear.angle.to_deg().abs() < 1e-9, "the band runs left to right: {:?}", linear.angle);
  assert_stops("band", &band, &BAND_STOPS);

  let Paint::Gradient(seal) = fill_of(&document, "seal") else { panic!("the seal fills with a gradient") };
  assert!(matches!(seal, Gradient::Radial(_)), "the seal's gradient is radial: {seal:?}");
  assert_stops("seal", &seal, &SEAL_STOPS);

  let Paint::Gradient(halo) = fill_of(&document, "halo") else { panic!("the halo fills with a gradient") };
  let Gradient::Conic(conic) = &halo else { panic!("the halo's gradient is conic: {halo:?}") };
  assert!((conic.angle.to_deg() - 90.0).abs() < 1e-9, "the halo starts at 90 degrees: {:?}", conic.angle);
  assert_stops("halo", &halo, &HALO_STOPS);
}

#[test]
fn the_halo_keeps_half_of_each_stored_alpha() {
  let Paint::Gradient(halo) = fill_of(&document(), "halo") else { panic!("the halo fills with a gradient") };
  let alpha = halo.stops_ref()[1].0.alpha().expect("an RGB color has an alpha");
  assert!((alpha - 64.0 / 255.0).abs() <= 1.0 / 255.0, "the middle stop's alpha is half of 0x80: {alpha}");
}

#[test]
fn the_strip_and_each_swatch_fill_with_their_tiling() {
  let document = document();
  for (id, side, parts, hex) in TILINGS {
    let fill = fill_of(&document, id);
    let Paint::Tiling(tiling) = fill else { panic!("{id} fills with a tiling: {fill:?}") };
    let size = tiling.size();
    assert!((size.x.to_pt() - side * PT_PER_MM).abs() <= SLACK && (size.y.to_pt() - side * PT_PER_MM).abs() <= SLACK, "{id}: the tile is {side} mm square: {size:?}");
    let mut shapes = Vec::new();
    shapes_in(tiling.frame(), &mut shapes);
    assert_eq!(shapes.len(), parts, "{id}: its tile draws {parts} shapes: {shapes:?}");
    for shape in &shapes {
      let Some(Paint::Solid(color)) = &shape.fill else { panic!("{id}: each part is filled with a color: {shape:?}") };
      assert!(is_color(color, hex) && shape.stroke.is_none(), "{id}: each part is {hex} with no stroke: {shape:?}");
    }
  }
}
