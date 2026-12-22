use std::collections::BTreeMap;

use serde::Deserialize;
use typst::foundations::Bytes;
use typst::layout::{Abs, Frame, FrameItem};
use typst::text::{Font, FontStyle, FontVariant, FontVariations};

use super::*;

// The figures the frontend converts and offers with (src/lib/typst/styles/fontFaces.ts).
const FACES: &str = include_str!("../../src/lib/typst/styles/fontFaces.json");

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Face {
  family: String,
  weights: Vec<String>,
  has_italic: bool,
  cap_height: f64,
  single_line: f64,
}

fn faces() -> BTreeMap<String, Face> {
  serde_json::from_str(FACES).expect("the face table parses")
}

fn weight_value(name: &str) -> u16 {
  match name {
    "regular" => 400,
    "medium" => 500,
    "semibold" => 600,
    "bold" => 700,
    other => panic!("no weight is named {other}"),
  }
}

/// Every font the compiler bundles for one face of the table.
fn files_of(key: &str) -> Vec<Font> {
  let files: &[&[u8]] = match key {
    "serif" => &SERIF_FONTS,
    "sans" => &[INTER_FONT, INTER_ITALIC_FONT],
    "mono" => &[MONO_FONT],
    other => panic!("no face is named {other}"),
  };
  files.iter().flat_map(|data| Font::iter(Bytes::new(data.to_vec()))).collect()
}

/// The data of the font each run of a source was printed with, in reading order.
fn printed_fonts(source: &str) -> Vec<Vec<u8>> {
  fn walk(frame: &Frame, out: &mut Vec<Vec<u8>>) {
    for (_, item) in frame.items() {
      match item {
        FrameItem::Group(group) => walk(&group.frame, out),
        FrameItem::Text(text) => out.push(text.font.data().to_vec()),
        _ => {}
      }
    }
  }
  let document = compile_bundle_for_tests(&main_only(source)).unwrap_or_else(|errors| panic!("{source} compiles: {errors:?}"));
  let mut fonts = Vec::new();
  for page in document.pages() {
    walk(&page.frame, &mut fonts);
  }
  fonts
}

fn printed_font(family: &str, weight: u16, style: &str) -> Vec<u8> {
  let fonts = printed_fonts(&format!("#text(font: \"{family}\", weight: {weight}, style: \"{style}\")[Face]"));
  assert_eq!(fonts.len(), 1, "one run for {family} {weight} {style}");
  fonts.into_iter().next().expect("a run")
}

#[test]
fn the_serif_files_are_the_ones_the_stock_compiler_embeds() {
  let embedded: Vec<&[u8]> = typst_assets::fonts().collect();
  for (index, file) in SERIF_FONTS.iter().enumerate() {
    assert!(embedded.contains(file), "serif file {index} differs from typst-assets");
  }
}

#[test]
fn the_face_table_matches_the_font_files() {
  for (key, face) in faces() {
    let files = files_of(&key);
    // Each face's first file is its upright regular, the one its figures are read from. An italic or a heavier file
    // may draw its capitals a little lower or higher, but shares the single line.
    for (index, font) in files.iter().enumerate() {
      assert_eq!(font.info().family, face.family);
      let instance = font.clone().instantiate(FontVariant::default(), Abs::pt(11.0), &FontVariations::default());
      let cap_height = instance.metrics().cap_height.get();
      let horizontal = instance.ttf().tables().hhea;
      let single_line = f64::from(i32::from(horizontal.ascender) - i32::from(horizontal.descender)) / f64::from(instance.ttf().units_per_em());
      println!("{key} {:?}: cap height {cap_height:.4}, single line {single_line:.4}", font.info().variant);
      if index == 0 {
        assert!((cap_height - face.cap_height).abs() <= 0.0005, "{key} cap height is {cap_height}");
      }
      assert!((single_line - face.single_line).abs() <= 0.0005, "{key} single line is {single_line}");
    }
    let has_italic = files.iter().any(|font| font.info().variant.style == FontStyle::Italic);
    assert_eq!(has_italic, face.has_italic, "{key} italic");
    for name in &face.weights {
      let weight = weight_value(name);
      let has_weight = files.iter().any(|font| match font.clone().instantiate(FontVariant::default(), Abs::pt(11.0), &FontVariations::default()).ttf().variation_axes().into_iter().find(|axis| axis.tag.to_bytes() == *b"wght") {
        Some(axis) => axis.min_value <= f32::from(weight) && f32::from(weight) <= axis.max_value,
        None => font.info().variant.weight.to_number() == weight,
      });
      assert!(has_weight, "{key} has no {name}");
    }
  }
}

#[test]
fn each_serif_weight_and_slant_prints_from_its_own_file() {
  let cases = [(400, "normal", 0), (400, "italic", 1), (600, "normal", 2), (600, "italic", 3), (700, "normal", 4), (700, "italic", 5)];
  for (weight, style, index) in cases {
    assert_eq!(printed_font("Libertinus Serif", weight, style), SERIF_FONTS[index], "{weight} {style}");
  }
  // A weight the face lacks prints the lighter of the two as close, as the face table's nearest weight says.
  assert_eq!(printed_font("Libertinus Serif", 500, "normal"), SERIF_FONTS[0]);
  assert_eq!(printed_font("Libertinus Serif", 500, "italic"), SERIF_FONTS[1]);
}
