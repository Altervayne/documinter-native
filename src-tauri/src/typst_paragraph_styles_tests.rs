// The paragraph styles pass test, native half. paragraphStylesGate.test.ts writes a document whose paragraphs print in
// custom styles, bare and inside every layout a block puts around them, beside what the style resolver says of each
// line: face, size, weight, slant, color, and the space between it and its neighbours. Each export is compiled the way
// a user compiles it and read back. The previews hold the same paragraphs empty and with one letter: nothing may move
// when it is typed.

use std::collections::HashMap;

use serde::Deserialize;
use typst::layout::{Frame, FrameItem, Point};
use typst::text::{FontStyle, TextItem};
use typst::visualize::Paint;
use typst_layout::PagedDocument;

use crate::typst_compile::compile_bundle_for_tests;
use crate::typst_gate_support::{compiled, gate_folder, line_text, source_files, styled_lines};

/// How far a distance on the page may sit from the resolver's, in points.
const SLACK: f64 = 0.02;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ExpectedLine {
  text: String,
  family: String,
  size_pt: f64,
  weight: f64,
  italic: bool,
  color: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ExpectedGap {
  from: String,
  to: String,
  space_pt: f64,
}

#[derive(Debug, Deserialize)]
struct ExpectedPage {
  name: String,
  lines: Vec<ExpectedLine>,
  gaps: Vec<ExpectedGap>,
}

/// Every run of the page by its text, with its baseline.
fn runs_of(document: &PagedDocument) -> HashMap<String, (f64, TextItem)> {
  fn walk(frame: &Frame, origin: Point, runs: &mut HashMap<String, (f64, TextItem)>) {
    for (position, item) in frame.items() {
      let at = origin + *position;
      match item {
        FrameItem::Group(group) => walk(&group.frame, at, runs),
        FrameItem::Text(text) => {
          runs.insert(text.text.to_string(), (at.y.to_pt(), text.clone()));
        }
        _ => {}
      }
    }
  }
  assert_eq!(document.pages().len(), 1, "the case prints on one page");
  let mut runs = HashMap::new();
  walk(&document.pages()[0].frame, Point::zero(), &mut runs);
  runs
}

fn differences(page: &ExpectedPage, document: &PagedDocument) -> Vec<String> {
  let runs = runs_of(document);
  let run = |text: &str| runs.get(text).unwrap_or_else(|| panic!("{} prints {text:?}", page.name));
  let mut found = Vec::new();
  for wanted in &page.lines {
    let (_, text) = run(&wanted.text);
    let info = text.font.font().info();
    let weight = text.font.variations().0.iter().find(|(axis, _)| axis.to_bytes() == *b"wght").map_or_else(|| f64::from(info.variant.weight.to_number()), |(_, value)| f64::from(value.0));
    let Paint::Solid(color) = &text.fill else { panic!("{:?} has a plain color", wanted.text) };
    let printed = (info.family.as_str(), weight, info.variant.style != FontStyle::Normal, color.to_hex().to_string());
    if printed != (wanted.family.as_str(), wanted.weight, wanted.italic, wanted.color.clone()) || (text.size.to_pt() - wanted.size_pt).abs() > 0.002 {
      found.push(format!("{}: prints {printed:?} at {} pt, not {wanted:?}", page.name, text.size.to_pt()));
    }
  }
  for wanted in &page.gaps {
    let ((from, _), (to, text)) = (run(&wanted.from), run(&wanted.to));
    let space = to - from - text.font.metrics().cap_height.at(text.size).to_pt();
    if (space - wanted.space_pt).abs() > SLACK {
      found.push(format!("{}: {space:.3} pt from {:?} to {:?}, not {}", page.name, wanted.from, wanted.to, wanted.space_pt));
    }
  }
  found
}

fn expected_pages() -> Vec<ExpectedPage> {
  let text = std::fs::read_to_string(gate_folder("paragraph-styles").join("expected.json")).expect("paragraph-styles/expected.json is readable");
  serde_json::from_str(&text).expect("paragraph-styles/expected.json parses")
}

#[test]
fn every_styled_paragraph_prints_what_the_resolver_says() {
  let mut found = Vec::new();
  for page in expected_pages() {
    found.extend(differences(&page, &compiled(&gate_folder("paragraph-styles"), &format!("{}.typ", page.name), &[])));
  }
  assert!(found.is_empty(), "{} differences:\n{}", found.len(), found.join("\n"));
}

#[test]
fn a_value_expected_wrong_is_a_difference() {
  let mut page = expected_pages().remove(0);
  let document = compiled(&gate_folder("paragraph-styles"), &format!("{}.typ", page.name), &[]);
  page.lines[1].size_pt += 0.1;
  page.lines[2].color = "#000000".into();
  page.gaps[0].space_pt += 0.1;
  assert_eq!(differences(&page, &document).len(), 3);
}

/// The baselines of the Body paragraphs of a preview, by text.
fn body_baselines(form: &str) -> Vec<(String, f64)> {
  let files = source_files(&gate_folder("paragraph-styles").join(form));
  let document = compile_bundle_for_tests(&files).unwrap_or_else(|errors| panic!("{form} compiles: {errors:?}"));
  styled_lines(&document).iter().flatten().map(|line| (line_text(line), line[0].y)).filter(|(text, _)| text.starts_with("After")).collect()
}

#[test]
fn nothing_moves_when_the_first_letter_of_a_styled_paragraph_is_typed() {
  for page in expected_pages() {
    let (empty, typed) = (body_baselines(&format!("{}-empty", page.name)), body_baselines(&format!("{}-typed", page.name)));
    assert_eq!(empty.len(), page.gaps.len() / 2, "{}", page.name);
    assert_eq!(empty.len(), typed.len(), "{}", page.name);
    for ((text, before), (_, after)) in empty.iter().zip(&typed) {
      assert!((before - after).abs() <= SLACK, "{}: {text} moves from {before:.3} to {after:.3}", page.name);
    }
  }
}
