// The SVG decor pass test, native half. svgDecorGate.test.ts writes a letterhead whose template places an imported SVG
// drawing behind the text, in a frame of the drawing's shape: the preview bundle naming the drawing by its file in the
// compiler's store, the Single .typ embedding its text, and the Folder holding it under assets/. Each form must compile
// with no warning, draw the drawing as an SVG image (vector, never a raster), fill the frame exactly with it, and paint
// it before the text.

use std::collections::BTreeMap;
use std::path::PathBuf;

use typst::layout::{Frame, FrameItem, Size};
use typst::visualize::{Image, ImageKind};
use typst_layout::PagedDocument;

use crate::typst_compile::{compile_bundle_for_tests, compile_files_to_preview, register_asset, SourceFile};
use crate::typst_gate_support::{compiled, gate_folder, source_files};
use crate::typst_regions::NodeEntry;

// ####################
// # THE LETTERHEAD
// ####################

const PT_PER_MM: f64 = 72.0 / 25.4;

/// How far a length may sit from the frame's, in points.
const SLACK: f64 = 0.01;

/// The emblem's frame on the template, in millimetres.
const FRAME_WIDTH_MM: f64 = 144.0;
const FRAME_HEIGHT_MM: f64 = 81.0;

fn folder() -> PathBuf {
  gate_folder("svg-decor")
}

fn bundle() -> Vec<SourceFile> {
  source_files(&folder().join("bundle"))
}

/// The drawing the preview names, by its path in the compiler's store, and the bytes of the Folder's file holding it.
fn drawing() -> (String, Vec<u8>) {
  let listed = std::fs::read_to_string(folder().join("assets.json")).expect("svg-decor/assets.json is readable");
  let assets: BTreeMap<String, String> = serde_json::from_str(&listed).expect("svg-decor/assets.json parses");
  let (path, file) = assets.into_iter().next().expect("assets.json names the drawing");
  (path, std::fs::read(folder().join(file)).expect("the drawing's file is readable"))
}

/// Registers the drawing as the asset table sends it.
fn register_drawing() {
  let (path, bytes) = drawing();
  register_asset(&path, bytes).expect("the drawing registers");
}

/// The preview as the app compiles it, the Single .typ and the Folder, each with its name.
fn every_form() -> Vec<(&'static str, PagedDocument)> {
  register_drawing();
  let preview = compile_bundle_for_tests(&bundle()).unwrap_or_else(|errors| panic!("the bundle compiles: {errors:?}"));
  vec![
    ("preview", preview),
    ("single", compiled(&folder(), "standalone.typ", &[])),
    ("folder", compiled(&folder().join("folder"), "doc.typ", &[])),
  ]
}

// ####################
// # WALK
// ####################

/// What page one paints, in paint order: each image with its size, and each run of text.
enum Painted {
  Image(Image, Size),
  Text,
}

fn painted_in(frame: &Frame, painted: &mut Vec<Painted>) {
  for (_, item) in frame.items() {
    match item {
      FrameItem::Group(group) => painted_in(&group.frame, painted),
      FrameItem::Image(image, size, _) => painted.push(Painted::Image(image.clone(), *size)),
      FrameItem::Text(_) => painted.push(Painted::Text),
      _ => {}
    }
  }
}

fn painted_on_page_one(document: &PagedDocument) -> Vec<Painted> {
  let mut painted = Vec::new();
  painted_in(&document.pages()[0].frame, &mut painted);
  painted
}

/// The one image page one paints, with its size.
fn the_image(form: &str, document: &PagedDocument) -> (Image, Size) {
  let images: Vec<(Image, Size)> = painted_on_page_one(document)
    .into_iter()
    .filter_map(|painted| match painted {
      Painted::Image(image, size) => Some((image, size)),
      Painted::Text => None,
    })
    .collect();
  assert_eq!(images.len(), 1, "{form}: page one paints one image");
  images.into_iter().next().expect("one image")
}

// ####################
// # TESTS
// ####################

#[test]
fn the_preview_the_single_file_and_the_folder_compile_with_no_warning() {
  compiled(&folder(), "standalone.typ", &[]);
  compiled(&folder().join("folder"), "doc.typ", &[]);
  register_drawing();
  let text = std::fs::read_to_string(folder().join("nodes.json")).expect("svg-decor/nodes.json is readable");
  let table: Vec<NodeEntry> = serde_json::from_str(&text).expect("svg-decor/nodes.json parses");
  let result = compile_files_to_preview(&bundle(), table);
  assert!(result.ok, "the preview compiles: {:?}", result.errors);
  assert!(result.warnings.is_empty(), "the preview compiles with no warning: {:?}", result.warnings);
}

#[test]
fn the_drawing_stays_a_vector_image_of_its_own_text_in_every_form() {
  let (_, drawing) = drawing();
  for (form, document) in every_form() {
    let (image, _) = the_image(form, &document);
    let ImageKind::Svg(svg) = image.kind() else { panic!("{form}: the drawing is an SVG image, not a raster") };
    assert!(svg.data().as_slice() == drawing.as_slice(), "{form}: the image is the drawing's own text, not a wrapper around it");
  }
}

#[test]
fn the_drawing_fills_its_frame_exactly() {
  for (form, document) in every_form() {
    let (_, size) = the_image(form, &document);
    let width = size.x.to_pt();
    let height = size.y.to_pt();
    assert!((width - FRAME_WIDTH_MM * PT_PER_MM).abs() <= SLACK, "{form}: the drawing is {FRAME_WIDTH_MM} mm wide: {width} pt");
    assert!((height - FRAME_HEIGHT_MM * PT_PER_MM).abs() <= SLACK, "{form}: the drawing is {FRAME_HEIGHT_MM} mm tall: {height} pt");
  }
}

#[test]
fn the_drawing_paints_behind_the_text() {
  for (form, document) in every_form() {
    let painted = painted_on_page_one(&document);
    let image = painted.iter().position(|item| matches!(item, Painted::Image(..))).expect("an image paints");
    let text = painted.iter().position(|item| matches!(item, Painted::Text)).expect("text paints");
    assert!(image < text, "{form}: the drawing paints before the text");
  }
}
