// The quote pass test, native half. quoteGate.test.ts writes a document of quotes twice: the preview bundle with its
// node table and one atom row per text field of each quote, and the standalone export. Both must compile with no
// warning. In the preview the passage and the source of a quote each get their own boxes, the source below the
// passage and against the inset's end; the passage prints italic with an italic run upright, the source upright,
// smaller and muted after an em dash, with no quotation marks; an empty quote is one line high; a quote in an auto
// grid column keeps to its content's width, one in a placed item keeps its source below its passage, and a slot
// whose source is left empty prints its passage and no dash. In chips/, a quote whose source is a data field that
// resolves to nothing (an empty string, a missing key, alone or in an italic run) prints no source line at all and
// takes the room of a quote without a source.

use std::collections::HashMap;
use std::path::PathBuf;

use typst::layout::{Frame, FrameItem};
use typst::text::FontStyle;
use typst::visualize::Paint;
use typst_layout::PagedDocument;

use crate::typst_compile::{compile_bundle_for_tests, compile_files_to_preview, SourceFile, TypstCompileResult};
use crate::typst_gate_support::{compiled, gate_folder, source_files, styled_lines};
use crate::typst_pages::PageDescriptor;
use crate::typst_regions::NodeEntry;

// ####################
// # PAGE
// ####################

/// A4 portrait with 20 mm margins, in points.
const LEFT: f64 = 56.6929;
const RIGHT: f64 = 595.2756 - 56.6929;

/// The quote's inset on each side: 1.5em of the 11 pt body text.
const INSET: f64 = 16.5;

/// The body text size and the source's, 0.85 of it.
const BODY_SIZE: f64 = 11.0;
const SOURCE_SIZE: f64 = 9.35;

const SOURCE_FILL: &str = "#5b6b73";

/// How far a glyph box may sit from where it is expected, in points.
const SLACK: f64 = 1.0;

fn folder() -> PathBuf {
  gate_folder("quote")
}

fn bundle() -> Vec<SourceFile> {
  source_files(&folder().join("bundle"))
}

fn read_rows(file: &str) -> Vec<NodeEntry> {
  let text = std::fs::read_to_string(folder().join(file)).unwrap_or_else(|error| panic!("quote/{file} is readable: {error}"));
  serde_json::from_str(&text).unwrap_or_else(|error| panic!("quote/{file} parses: {error}"))
}

/// The preview compile with the node table and the quote field rows.
fn preview() -> TypstCompileResult<PageDescriptor> {
  let mut table = read_rows("nodes.json");
  table.extend(read_rows("fields.json"));
  compile_files_to_preview(&bundle(), table)
}

fn document() -> PagedDocument {
  compile_bundle_for_tests(&bundle()).unwrap_or_else(|errors| panic!("the bundle compiles: {errors:?}"))
}

// ####################
// # BOXES
// ####################

/// The box around every region of an id on page one, in points: left, top, right, bottom.
#[derive(Clone, Copy, Debug)]
struct Bounds {
  x0: f64,
  y0: f64,
  x1: f64,
  y1: f64,
}

/// Every id's regions on page one joined into one box each.
fn bounds_by_id(result: &TypstCompileResult<PageDescriptor>) -> HashMap<String, Bounds> {
  let mut bounds: HashMap<String, Bounds> = HashMap::new();
  for region in result.click_map.iter().filter(|region| region.page == 0) {
    assert!(region.width > 0.0 && region.height > 0.0, "{} has a box of non-zero size: {region:?}", region.id);
    let found = Bounds { x0: region.x, y0: region.y, x1: region.x + region.width, y1: region.y + region.height };
    bounds
      .entry(region.id.clone())
      .and_modify(|joined| {
        joined.x0 = joined.x0.min(found.x0);
        joined.y0 = joined.y0.min(found.y0);
        joined.x1 = joined.x1.max(found.x1);
        joined.y1 = joined.y1.max(found.y1);
      })
      .or_insert(found);
  }
  bounds
}

fn field(bounds: &HashMap<String, Bounds>, id: &str) -> Bounds {
  *bounds.get(id).unwrap_or_else(|| panic!("{id} has a box: {:?}", bounds.keys().collect::<Vec<_>>()))
}

fn assert_near(actual: f64, expected: f64, what: &str) {
  assert!((actual - expected).abs() <= SLACK, "{what}: {actual} pt, expected {expected} pt");
}

// ####################
// # GLYPHS
// ####################

/// One laid-out run of glyphs with its looks.
#[derive(Debug)]
struct Glyphs {
  text: String,
  style: FontStyle,
  size: f64,
  fill: String,
}

fn glyphs(frame: &Frame, found: &mut Vec<Glyphs>) {
  for (_, item) in frame.items() {
    match item {
      FrameItem::Group(group) => glyphs(&group.frame, found),
      FrameItem::Text(text) => found.push(Glyphs {
        text: text.text.to_string(),
        style: text.font.info().variant.style,
        size: text.size.to_pt(),
        fill: match &text.fill {
          Paint::Solid(color) => color.to_hex().to_string(),
          _ => String::new(),
        },
      }),
      _ => {}
    }
  }
}

fn page_one_glyphs(document: &PagedDocument) -> Vec<Glyphs> {
  let mut found = Vec::new();
  glyphs(&document.pages()[0].frame, &mut found);
  found
}

fn run_holding<'runs>(runs: &'runs [Glyphs], text: &str) -> &'runs Glyphs {
  runs.iter().find(|run| run.text.contains(text)).unwrap_or_else(|| panic!("a run holds {text:?}: {runs:#?}"))
}

/// Each marker paragraph's baseline on page one.
fn marker_baselines(document: &PagedDocument) -> HashMap<String, f64> {
  styled_lines(document)
    .swap_remove(0)
    .into_iter()
    .flatten()
    .filter(|run| run.text.starts_with("Mark "))
    .map(|run| (run.text, run.y))
    .collect()
}

// ####################
// # TESTS
// ####################

#[test]
fn the_export_and_the_preview_compile_with_no_warning() {
  compiled(&folder(), "standalone.typ", &[]);
  let result = preview();
  assert!(result.ok, "the preview compiles: {:?}", result.errors);
  assert!(result.warnings.is_empty(), "the preview compiles with no warning: {:?}", result.warnings);
}

#[test]
fn the_passage_and_the_source_each_get_their_own_boxes() {
  let bounds = bounds_by_id(&preview());
  for quote in ["quote-typical", "quote-hostile", "quote-cell", "quote-placed"] {
    let (passage, source) = (field(&bounds, &format!("{quote}/body")), field(&bounds, &format!("{quote}/attribution")));
    assert!(source.y0 >= passage.y1 - SLACK, "{quote}: the source prints below the passage: {passage:?}, {source:?}");
    let node = field(&bounds, quote);
    assert!(node.y0 <= passage.y0 + SLACK && node.y1 >= source.y1 - SLACK, "{quote}: the quote's box holds both fields: {node:?}");
  }
  let (passage, source) = (field(&bounds, "quote-typical/body"), field(&bounds, "quote-typical/attribution"));
  assert_near(passage.x0, LEFT + INSET, "the passage starts after the inset");
  assert_near(source.x1, RIGHT - INSET, "the source ends at the inset's end");
  assert!(!bounds.contains_key("quote-slot/attribution"), "a slot with its source left empty has no source to box");
  field(&bounds, "quote-slot/body");
}

#[test]
fn the_passage_is_italic_with_an_italic_run_upright_and_the_source_upright_smaller_and_muted() {
  let runs = page_one_glyphs(&document());
  assert_eq!(run_holding(&runs, "We kept").style, FontStyle::Italic, "the passage prints italic");
  assert_eq!(run_holding(&runs, "most of January").style, FontStyle::Normal, "an italic run in the passage prints upright");
  assert_eq!(run_holding(&runs, "The work was").style, FontStyle::Italic, "the passage's second line prints italic");
  let source = run_holding(&runs, "Member,");
  assert_eq!(source.style, FontStyle::Normal, "the source prints upright");
  assert!((source.size - SOURCE_SIZE).abs() < 0.01, "the source prints at 0.85em: {source:?}");
  assert_eq!(source.fill, SOURCE_FILL, "the source prints muted");
  assert_eq!(run_holding(&runs, "Doulon").style, FontStyle::Italic, "an italic run in the source prints italic");
  assert!((run_holding(&runs, "We kept").size - BODY_SIZE).abs() < 0.01, "the passage prints at the body size");
  let dash = run_holding(&runs, "\u{2014}");
  assert!((dash.size - SOURCE_SIZE).abs() < 0.01 && dash.fill == SOURCE_FILL, "the dash prints with the source: {dash:?}");
  let quoted: Vec<&Glyphs> = runs.iter().filter(|run| !run.text.contains("panic") && run.text.contains(['\u{201c}', '\u{201d}', '"'])).collect();
  assert!(quoted.is_empty(), "no quotation marks print around a passage: {quoted:?}");
}

#[test]
fn an_empty_quote_is_one_line_high() {
  let baselines = marker_baselines(&document());
  let (first, second, third) = (baselines["Mark 1"], baselines["Mark 2"], baselines["Mark 3"]);
  assert!(((second - first) - (third - second)).abs() < 0.01, "the empty quote takes the room of a one-line quote: {first}, {second}, {third}");
  let empty = field(&bounds_by_id(&preview()), "quote-empty");
  assert!(empty.y0 > first && empty.y1 < second, "the empty quote's box sits between its markers: {empty:?}, {first}, {second}");
}

#[test]
fn a_quote_in_an_auto_grid_column_keeps_to_its_content_width() {
  let bounds = bounds_by_id(&preview());
  let (cell, beside) = (field(&bounds, "quote-cell"), field(&bounds, "beside"));
  assert!(beside.x0 >= cell.x1 - SLACK && beside.x0 < (LEFT + RIGHT) / 2.0, "the text beside starts right after the quote: {cell:?}, {beside:?}");
  assert!((field(&bounds, "quote-cell/body").y0 - beside.y0).abs() < SLACK * 4.0, "the cells share their first line");
}

#[test]
fn a_slot_with_its_source_left_empty_prints_its_passage_and_no_dash() {
  let document = document();
  assert_eq!(run_holding(&page_one_glyphs(&document), "testimonial").style, FontStyle::Italic, "the slot's passage prints as a quote");
  let slot = field(&bounds_by_id(&preview()), "quote-slot");
  let dashes: Vec<_> = styled_lines(&document)
    .swap_remove(0)
    .into_iter()
    .flatten()
    .filter(|run| run.text.contains('\u{2014}') && run.end > slot.x0 && run.x < slot.x1 && run.y > slot.y0 && run.y < slot.y1 + SLACK * 10.0)
    .collect();
  assert!(dashes.is_empty(), "no dash prints in or under the slot: {slot:?}, {dashes:?}");
}

#[test]
fn a_source_whose_chips_resolve_to_nothing_prints_no_source_line() {
  let document = compiled(&folder(), "chips/standalone.typ", &[]);
  let lines: Vec<String> = styled_lines(&document).swap_remove(0).iter().map(|line| line.iter().map(|run| run.text.as_str()).collect()).collect();
  let sources: Vec<&String> = lines.iter().filter(|line| line.contains('\u{2014}')).collect();
  assert_eq!(sources.len(), 2, "only the value and the text before a missing key print a source line: {lines:#?}");
  assert!(sources[0].contains("Ada Lopez") && sources[1].contains("For"), "the sources print after their dash: {sources:?}");
  let baselines = marker_baselines(&document);
  let gap = |from: &str, to: &str| baselines[to] - baselines[from];
  for (from, to) in [("Mark 2", "Mark 3"), ("Mark 3", "Mark 4")] {
    assert!((gap(from, to) - gap("Mark 4", "Mark 5")).abs() < 0.01, "a source resolving to nothing takes no room: {baselines:?}");
  }
  assert!(gap("Mark 1", "Mark 2") > gap("Mark 4", "Mark 5") + SOURCE_SIZE, "a source that prints takes its line: {baselines:?}");
}
