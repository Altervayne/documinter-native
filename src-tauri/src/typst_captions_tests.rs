// The captions pass test, native half. captionsGate.test.ts writes tables past two pages with and without a caption,
// a document with a caption in every container, and one document per field of the caption style beside what the style
// resolver says of it. Each is compiled the way a user compiles it and read back: a captioned table breaks where the
// bare one does and repeats its header, numbers run on per kind and skip what prints on every page, a caption is
// centered on what it names, and a click on one lands on its block.

use serde::Deserialize;
use typst::layout::{Frame, FrameItem, Point};
use typst::text::{FontStyle, TextItem};
use typst::visualize::{Geometry, Paint};
use typst_layout::PagedDocument;

use crate::typst_compile::{compile_bundle_for_tests, compile_files_to_preview};
use crate::typst_gate_support::{compiled, gate_folder, line_text, page_lines, page_text, source_files, styled_lines};
use crate::typst_regions::{ClickRegion, NodeEntry};

/// How far a distance on the page may sit from the one expected, in points.
const SLACK: f64 = 0.02;

/// The margins of the places document, in points: 20 mm of an A4 page.
const LEFT: f64 = 56.6929;
const RIGHT: f64 = 595.2756 - 56.6929;

fn document(name: &str) -> PagedDocument {
  compiled(&gate_folder("captions"), &format!("{name}.typ"), &[])
}

// ####################
// # LONG TABLES
// ####################

#[test]
fn a_captioned_table_breaks_where_the_bare_one_does_under_its_repeated_header() {
  for kind in ["plain", "repeat", "tree"] {
    for tracks in ["shared", "fitted"] {
      let name = format!("long-{kind}-{tracks}");
      let bare = page_lines(&document(&format!("{name}-bare")));
      let mut captioned = page_lines(&document(&name));
      assert!(captioned.len() >= 3, "{name} takes {} pages", captioned.len());
      for (page, lines) in captioned.iter().enumerate() {
        assert_eq!(lines[usize::from(page == 0)], "Name | Count", "{name}, page {page}");
      }
      let last = captioned.last_mut().expect("a page");
      let caption = last.iter().position(|line| line == "Table\u{a0}1: Longtable").unwrap_or_else(|| panic!("{name}: {last:?}"));
      assert_eq!(last.get(caption + 1).map(String::as_str), Some("After"), "{name}");
      last.remove(caption);
      assert_eq!(captioned, bare, "{name}");
    }
  }
}

#[test]
fn a_tree_under_a_caption_leaves_no_parent_alone_at_the_end_of_a_page() {
  let depth = |line: &str| line.split(" | ").next().unwrap_or_default().matches('x').count();
  for tracks in ["shared", "fitted"] {
    let pages = page_lines(&document(&format!("long-tree-{tracks}")));
    for pair in pages.windows(2) {
      let (last, next) = (pair[0].last().expect("a line"), &pair[1][1]);
      assert!(depth(next) <= depth(last), "{last} is parted from {next}");
    }
  }
}

// ####################
// # PLACES
// ####################

/// The whole captions of a page, a wrapped one joined, by the numbers they start with.
fn numbers(document: &PagedDocument, word: &str) -> Vec<u32> {
  let mut found: Vec<u32> = page_lines(document)
    .iter()
    .flatten()
    .flat_map(|line| line.split(" | "))
    .filter_map(|cell| cell.strip_prefix(word)?.trim_start().split(':').next()?.parse().ok())
    .collect();
  found.sort_unstable();
  found
}

#[test]
fn numbers_run_on_per_kind_and_skip_what_repeats_on_every_page_or_prints_nothing() {
  let places = document("places");
  assert_eq!(numbers(&places, "Figure"), (1..=16).collect::<Vec<u32>>());
  assert_eq!(numbers(&places, "Table"), (1..=10).collect::<Vec<u32>>());
  let pages = page_lines(&places);
  for lines in &pages {
    for mark in ["Headmark", "Footmark", "Stampedmark"] {
      assert_eq!(lines.iter().flat_map(|line| line.split(" | ")).filter(|cell| *cell == mark).count(), 1, "{mark} alone on each page: {lines:?}");
    }
  }
  let text = page_text(&pages);
  for absent in ["Gonemark", "Emptymark", "Hollowmark"] {
    assert!(!text.contains(absent), "{absent}");
  }
}

#[test]
fn a_caption_of_typst_characters_prints_as_it_is_typed() {
  let lines = page_lines(&document("places")).concat();
  let start = lines.iter().position(|line| line.contains("Oddmark")).expect("the caption prints");
  let whole: String = lines[start..start + 4].join("").split_whitespace().collect();
  assert!(whole.ends_with("Oddmark#pagebreak()*b*_i_$x$[a]\"q\"\\<l>@r//end"), "{whole}");
}

#[test]
fn the_preview_prints_what_the_export_does() {
  let preview = compile_bundle_for_tests(&source_files(&gate_folder("captions").join("places"))).unwrap_or_else(|errors| panic!("the preview compiles: {errors:?}"));
  assert_eq!(page_lines(&preview), page_lines(&document("places")));
}

fn regions() -> Vec<ClickRegion> {
  let nodes = std::fs::read_to_string(gate_folder("captions").join("nodes.json")).expect("captions/nodes.json is readable");
  let nodes: Vec<NodeEntry> = serde_json::from_str(&nodes).expect("captions/nodes.json parses");
  let result = compile_files_to_preview(&source_files(&gate_folder("captions").join("places")), nodes);
  assert!(result.errors.is_empty(), "the preview compiles: {:?}", result.errors);
  result.click_map
}

/// The caption line holding `mark`: its page, start, end and baseline.
fn caption_line(document: &PagedDocument, mark: &str) -> (usize, f64, f64, f64) {
  for (page, lines) in styled_lines(document).iter().enumerate() {
    for line in lines {
      let Some(at) = line.iter().position(|run| run.text.contains(mark)) else { continue };
      // Its number is a run of its own, touching it; another cell's text is not.
      let first = (0..at).rev().take_while(|index| line[index + 1].x - line[*index].end < 4.0).last().unwrap_or(at);
      return (page, line[first].x, line[at].end, line[at].y);
    }
  }
  panic!("{mark} prints")
}

const PLACES: [&str; 24] = [
  "wide", "left", "right", "tall", "wrapped", "odd", "shared", "fitted", "ended", "celled", "auto", "column", "columned", "card", "counted", "kept", "filled", "raised",
  "followed", "floated", "last", "final", "head", "foot",
];

fn mark_of(id: &str) -> String {
  match id {
    "wrapped" => "Longmark".into(),
    _ => format!("{}{}mark", id[..1].to_uppercase(), &id[1..]),
  }
}

#[test]
fn a_click_on_a_caption_lands_on_its_block() {
  let regions = regions();
  let document = document("places");
  for id in PLACES {
    let (page, start, end, y) = caption_line(&document, &mark_of(id));
    let holds = |region: &&ClickRegion| {
      region.id == id && region.page == page && region.x <= start + 1.0 && region.x + region.width >= end - 1.0 && region.y <= y && region.y + region.height >= y - 1.0
    };
    assert!(regions.iter().any(|region| holds(&region)), "{id}: {:?}", regions.iter().filter(|region| region.id == id).collect::<Vec<_>>());
  }
}

#[test]
fn a_caption_is_centered_on_what_it_names_and_leaves_it_in_place() {
  let regions = regions();
  let document = document("places");
  let region = |id: &str| regions.iter().find(|region| region.id == id).unwrap_or_else(|| panic!("{id} has a box"));
  for id in ["wide", "left", "right", "tall", "shared", "fitted", "ended", "column", "kept", "head"] {
    let (_, start, end, _) = caption_line(&document, &mark_of(id));
    let middle = region(id).x + region(id).width / 2.0;
    assert!((middle - (start + end) / 2.0).abs() < 1.0, "{id}: {middle}, not {}", (start + end) / 2.0);
  }
  for (id, x, width) in [("left", LEFT, 0.25), ("right", LEFT + 0.75 * (RIGHT - LEFT), 0.25), ("wide", LEFT + 0.2 * (RIGHT - LEFT), 0.6), ("shared", LEFT + 0.4 * (RIGHT - LEFT), 0.6)] {
    assert!((region(id).x - x).abs() < 1.0 && (region(id).width - width * (RIGHT - LEFT)).abs() < 1.5, "{id}: {:?}", region(id));
  }
  for id in ["tall", "ended"] {
    assert!((region(id).x + region(id).width - RIGHT).abs() < 1.0, "{id}: {:?}", region(id));
  }
  assert!((region("fitted").x - LEFT).abs() < 1.0 && region("fitted").width < 120.0, "{:?}", region("fitted"));
}

#[test]
fn a_caption_stays_inside_the_frame_its_image_fills() {
  let document = document("places");
  let regions = regions();
  for (id, frame) in [("filled", "both"), ("raised", "high")] {
    let (page, _, _, y) = caption_line(&document, &mark_of(id));
    let frame = regions.iter().find(|region| region.id == frame && region.page == page).expect("the frame has a box");
    let bottom = frame.y + frame.height;
    assert!((frame.height - 113.386).abs() < 1.0, "{id}: {frame:?}");
    assert!(y < bottom - 1.5 && y > bottom - 6.0, "{id} at {y}, its frame ending at {bottom}");
  }
}

// ####################
// # FIELDS
// ####################

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ExpectedPage {
  name: String,
  captions: [String; 2],
  family: String,
  size_pt: f64,
  weight: f64,
  italic: bool,
  color: String,
  above_pt: f64,
  below_pt: f64,
}

fn expected_pages() -> Vec<ExpectedPage> {
  let text = std::fs::read_to_string(gate_folder("captions").join("expected.json")).expect("captions/expected.json is readable");
  serde_json::from_str(&text).expect("captions/expected.json parses")
}

/// The runs of a page with their baselines, and the bottoms of its picture and of its table's last line.
#[derive(Default)]
struct Page {
  runs: Vec<(f64, TextItem)>,
  picture: f64,
  table: f64,
}

impl Page {
  fn walk(&mut self, frame: &Frame, origin: Point) {
    for (position, item) in frame.items() {
      let at = origin + *position;
      match item {
        FrameItem::Group(group) => self.walk(&group.frame, at),
        FrameItem::Text(text) => self.runs.push((at.y.to_pt(), text.clone())),
        FrameItem::Image(_, size, _) => self.picture = self.picture.max((at.y + size.y).to_pt()),
        FrameItem::Shape(shape, _) if matches!(shape.geometry, Geometry::Line(_)) => self.table = self.table.max(at.y.to_pt()),
        _ => {}
      }
    }
  }

  fn line(&self, text: &str) -> &(f64, TextItem) {
    self.runs.iter().find(|(_, run)| run.text == text).unwrap_or_else(|| panic!("{text:?} prints: {:?}", self.runs.iter().map(|(_, run)| &run.text).collect::<Vec<_>>()))
  }
}

fn cap_height(text: &TextItem) -> f64 {
  text.font.metrics().cap_height.at(text.size).to_pt()
}

fn differences(page: &ExpectedPage, document: &PagedDocument) -> Vec<String> {
  let mut found = Vec::new();
  let lines: Vec<String> = styled_lines(document).iter().flatten().map(|line| line_text(line)).collect();
  let mut read = Page::default();
  read.walk(&document.pages()[0].frame, Point::zero());
  for (caption, mark, top, after) in [(&page.captions[0], "Picturemark", read.picture, "Second"), (&page.captions[1], "Tablemark", read.table, "Third")] {
    if !lines.contains(caption) {
      found.push(format!("{}: {caption:?} is not one of {lines:?}", page.name));
    }
    let baseline = read.runs.iter().find(|(_, run)| run.text.ends_with(mark)).expect("the caption prints").0;
    // The number wears the look of the text.
    for (_, text) in read.runs.iter().filter(|(y, _)| (y - baseline).abs() < SLACK) {
      let info = text.font.font().info();
      let weight = text.font.variations().0.iter().find(|(axis, _)| axis.to_bytes() == *b"wght").map_or_else(|| f64::from(info.variant.weight.to_number()), |(_, value)| f64::from(value.0));
      let Paint::Solid(color) = &text.fill else { panic!("{caption:?} has a plain color") };
      let printed = (info.family.as_str(), weight, info.variant.style != FontStyle::Normal, color.to_hex().to_string());
      if printed != (page.family.as_str(), page.weight, page.italic, page.color.clone()) || (text.size.to_pt() - page.size_pt).abs() > 0.002 {
        found.push(format!("{}: prints {printed:?} at {} pt", page.name, text.size.to_pt()));
      }
      // A table ends half a line under the line it is read from.
      let above = baseline - cap_height(text) - top;
      if (above - page.above_pt).abs() > SLACK + 0.25 {
        found.push(format!("{}: {above:.3} pt above {mark}, not {}", page.name, page.above_pt));
      }
    }
    let (y, text) = read.line(after);
    let below = y - cap_height(text) - baseline;
    if (below - page.below_pt).abs() > SLACK {
      found.push(format!("{}: {below:.3} pt below {mark}, not {}", page.name, page.below_pt));
    }
  }
  found
}

#[test]
fn every_field_of_the_caption_style_prints_what_the_resolver_says() {
  let found: Vec<String> = expected_pages().iter().flat_map(|page| differences(page, &document(&page.name))).collect();
  assert!(found.is_empty(), "{} differences:\n{}", found.len(), found.join("\n"));
}

#[test]
fn a_value_expected_wrong_is_a_difference() {
  let mut page = expected_pages().remove(0);
  let document = document(&page.name);
  page.size_pt += 0.1;
  page.below_pt += 0.1;
  assert!(differences(&page, &document).len() >= 4);
}
