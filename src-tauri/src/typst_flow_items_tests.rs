// Flow placed items drawn on the page's layers. A flow item of the main flow leaves a marker at its anchor, and
// every page rule draws the items of its page: those in front of the text at the end of its foreground, those
// behind it at the end of its background. Compiled from the page template letter and the master switch document
// masterFormsGate.test.ts writes, and from small sources built on the helpers the letter's template module ships:
// an item in front paints over every run of text it covers and one behind under it; a right, centered or grid-cell
// item sits exactly where the in-flow form as wide as its container puts it, and moves no line of text; and a
// switch to another master still draws them.

use std::collections::HashMap;

use typst::layout::{Abs, Frame, FrameItem, Point, Transform};
use typst_layout::PagedDocument;

use crate::typst_compile::{compile_bundle_for_tests, compile_files_to_preview, SourceFile};
use crate::typst_gate_support::{gate_folder, source_files};
use crate::typst_regions::NodeEntry;

// ####################
// # PAINT ORDER
// ####################

/// An axis-aligned box in page points.
#[derive(Clone, Copy, Debug)]
struct Bounds {
  left:   f64,
  top:    f64,
  right:  f64,
  bottom: f64,
}

impl Bounds {
  fn of(ts: Transform, width: f64, top: f64, bottom: f64) -> Self {
    let corners = [(0.0, top), (width, top), (width, bottom), (0.0, bottom)]
      .map(|(x, y)| Point::new(Abs::pt(x), Abs::pt(y)).transform(ts));
    let across = corners.map(|point| point.x.to_pt());
    let down = corners.map(|point| point.y.to_pt());
    Bounds {
      left:   across.iter().copied().fold(f64::INFINITY, f64::min),
      top:    down.iter().copied().fold(f64::INFINITY, f64::min),
      right:  across.iter().copied().fold(f64::NEG_INFINITY, f64::max),
      bottom: down.iter().copied().fold(f64::NEG_INFINITY, f64::max),
    }
  }

  /// Whether the two boxes share more than a hairline.
  fn crosses(self, other: Bounds) -> bool {
    self.left + 0.5 < other.right && other.left + 0.5 < self.right && self.top + 0.5 < other.bottom && other.top + 0.5 < self.bottom
  }
}

/// A run of glyphs: its place in the page's paint order, its text and its box.
struct Run {
  index:  usize,
  text:   String,
  bounds: Bounds,
}

/// A group carrying a label: the paint indices of what it holds, from `start` up to `end`, and its box.
#[derive(Clone, Copy, Debug)]
struct Labeled {
  start:  usize,
  end:    usize,
  bounds: Bounds,
}

/// A page's leaves in paint order, and every labeled group by label.
struct Painted {
  runs:    Vec<Run>,
  labeled: HashMap<String, Vec<Labeled>>,
  /// Every leaf under a labeled group, per label: its kind and page-space transform.
  leaves:  HashMap<String, Vec<(char, [f64; 6])>>,
}

impl Painted {
  fn of(frame: &Frame) -> Self {
    let mut painted = Painted { runs: Vec::new(), labeled: HashMap::new(), leaves: HashMap::new() };
    let mut index = 0;
    painted.walk(frame, Transform::identity(), &mut index, &mut Vec::new());
    painted
  }

  fn walk(&mut self, frame: &Frame, ts: Transform, index: &mut usize, open: &mut Vec<String>) {
    for (position, item) in frame.items() {
      let item_ts = ts.pre_concat(Transform::translate(position.x, position.y));
      let leaf = match item {
        FrameItem::Group(group) => {
          let group_ts = item_ts.pre_concat(group.transform);
          let label = group.label.map(|label| label.resolve().to_string());
          let start = *index;
          if let Some(name) = &label {
            open.push(name.clone());
          }
          self.walk(&group.frame, group_ts, index, open);
          if let Some(name) = label {
            open.pop();
            let size = group.frame.size();
            let bounds = Bounds::of(group_ts, size.x.to_pt(), 0.0, size.y.to_pt());
            self.labeled.entry(name).or_default().push(Labeled { start, end: *index, bounds });
          }
          continue;
        }
        FrameItem::Text(text) => {
          let metrics = text.font.metrics();
          let bounds = Bounds::of(item_ts, text.width().to_pt(), -metrics.ascender.at(text.size).to_pt(), -metrics.descender.at(text.size).to_pt());
          self.runs.push(Run { index: *index, text: text.text.to_string(), bounds });
          't'
        }
        FrameItem::Shape(..) => 's',
        FrameItem::Image(..) => 'i',
        _ => 'o',
      };
      for name in open.iter() {
        let matrix = [item_ts.sx.get(), item_ts.ky.get(), item_ts.kx.get(), item_ts.sy.get(), item_ts.tx.to_pt(), item_ts.ty.to_pt()];
        self.leaves.entry(name.clone()).or_default().push((leaf, matrix));
      }
      *index += 1;
    }
  }

  /// The one group carrying a label.
  fn item(&self, name: &str) -> Labeled {
    let found = self.labeled.get(name).unwrap_or_else(|| panic!("the page carries {name}"));
    assert_eq!(found.len(), 1, "{name} is drawn once on its page");
    found[0]
  }

  /// The runs of text an item's box covers, its own text left out.
  fn covered(&self, name: &str) -> Vec<&Run> {
    let item = self.item(name);
    self.runs.iter().filter(|run| (run.index < item.start || run.index >= item.end) && run.bounds.crosses(item.bounds)).collect()
  }

  /// The runs outside every item: the text of the flow and of the page template.
  fn text_outside(&self, items: &[&str]) -> Vec<(String, f64, f64)> {
    let spans: Vec<Labeled> = items.iter().filter_map(|name| self.labeled.get(*name)).flatten().copied().collect();
    self.runs
      .iter()
      .filter(|run| !spans.iter().any(|span| run.index >= span.start && run.index < span.end))
      .map(|run| (run.text.clone(), run.bounds.left, run.bounds.top))
      .collect()
  }
}

/// The page carrying a label.
fn page_of(document: &PagedDocument, name: &str) -> usize {
  document
    .pages()
    .iter()
    .position(|page| Painted::of(&page.frame).labeled.contains_key(name))
    .unwrap_or_else(|| panic!("a page carries {name}"))
}

// ####################
// # SOURCES
// ####################

fn letter() -> Vec<SourceFile> {
  source_files(&gate_folder("masters").join("bundle"))
}

fn main_text(files: &[SourceFile]) -> String {
  files.iter().find(|file| file.path == "/main.typ").expect("the bundle has its main file").text.clone()
}

fn with_main(files: &[SourceFile], main: String) -> Vec<SourceFile> {
  files.iter().map(|file| if file.path == "/main.typ" { SourceFile { path: file.path.clone(), text: main.clone() } } else { file.clone() }).collect()
}

fn document(files: &[SourceFile]) -> PagedDocument {
  compile_bundle_for_tests(files).unwrap_or_else(|errors| panic!("the source compiles: {errors:?}"))
}

/// The letter with its stamp moved behind the text.
fn letter_with_stamp_behind() -> Vec<SourceFile> {
  let files = letter();
  let marker = "#flow-item-marker(right, dx: 20mm, dy: 4mm)[";
  let main = main_text(&files);
  assert!(main.contains(marker), "the stamp leaves its marker before the totals");
  with_main(&files, main.replacen(marker, "#flow-item-marker(right, dx: 20mm, dy: 4mm, layer: \"behind\")[", 1))
}

/// How a test source writes a flow item.
#[derive(Clone, Copy, PartialEq)]
enum Form {
  /// A marker the page's foreground draws the item from.
  Marker,
  /// In the flow at its anchor, in a sticky block as wide as its container.
  InFlow,
  /// Not at all.
  Absent,
}

/// A flow item on `side` with `body` as its outer box, labeled `name`, written in `form`.
fn flow_item(form: Form, side: &str, offsets: &str, name: &str, body: &str) -> String {
  match form {
    Form::Marker => format!("#flow-item-marker({side}, {offsets})[#box[{body}] <{name}>]"),
    Form::InFlow => format!("#block(sticky: true, below: 0pt, width: 100%)[#place({side}, {offsets})[#box[{body}] <{name}>]]"),
    Form::Absent => String::new(),
  }
}

/// A page of anchors on each side, in a grid cell aligned to the middle and in two columns, with the letter's
/// template module for the helpers.
fn sided_page(form: Form) -> Vec<SourceFile> {
  let item = |side: &str, offsets: &str, name: &str, body: &str| flow_item(form, side, offsets, name, body);
  let frame = "#box(width: 50pt, height: 20pt, fill: rgb(\"#ff0000\"))";
  let cell_frame = "#box(width: 120pt, height: 40pt, stroke: 0.5pt)[Short line]";
  let main = [
    "#import \"/template.typ\": *".to_string(),
    "#set page(paper: \"a4\", margin: 20mm, background: flow-items(\"behind\"), foreground: flow-items(\"front\"))".to_string(),
    "#set text(font: \"Inter\")".to_string(),
    "Opening paragraph before every item, long enough to wrap onto a second line of the text area on this page.".to_string(),
    item("right", "dx: 0pt, dy: 0pt", "place-right", frame),
    "#align(right)[Right anchor]".to_string(),
    item("center", "dx: 0pt, dy: 0pt", "place-center", frame),
    "#align(center)[Centered anchor]".to_string(),
    item("left", "dx: 30pt, dy: -6pt", "place-left", "#rotate(15deg, reflow: false)[#box(width: 60pt, height: 16pt, fill: rgb(\"#00ff00\"))[Turned]]"),
    "Left anchor, a paragraph that runs under the turned item and on past it to a second line.".to_string(),
    format!("#grid(columns: (1fr, 1fr), align: horizon, [{}\n\n#align(right)[Cell anchor]], [A second cell\\ with three\\ lines])", item("right", "dx: 0pt, dy: 0pt", "place-cell", cell_frame)),
    format!("#columns(2)[{}\n\nFirst column anchor.#colbreak()Second column.]", item("right", "dx: -4pt, dy: 2pt", "place-column", frame)),
    "Closing paragraph.".to_string(),
  ]
  .join("\n\n");
  let template = letter().into_iter().find(|file| file.path == "/template.typ").expect("the letter ships its template module");
  vec![SourceFile { path: "/main.typ".to_string(), text: main }, template]
}

// ####################
// # TESTS
// ####################

#[test]
fn paints_a_flow_item_in_front_over_every_run_of_text_it_covers() {
  let letter = document(&letter());
  let page = page_of(&letter, "place-stamp");
  let painted = Painted::of(&letter.pages()[page].frame);
  let stamp = painted.item("place-stamp");
  let covered = painted.covered("place-stamp");
  assert!(!covered.is_empty(), "the stamp covers text on its page");
  let over: Vec<&str> = covered.iter().filter(|run| run.index > stamp.start).map(|run| run.text.as_str()).collect();
  assert!(over.is_empty(), "no run of text paints over the stamp: {over:?}");
  let logo = painted.item("place-logo");
  assert!(logo.end <= stamp.start, "the stamp paints after the page template's items");
}

#[test]
fn paints_a_flow_item_behind_under_every_run_of_text_it_covers() {
  let letter = document(&letter_with_stamp_behind());
  let page = page_of(&letter, "place-stamp");
  let painted = Painted::of(&letter.pages()[page].frame);
  let stamp = painted.item("place-stamp");
  let covered = painted.covered("place-stamp");
  assert!(!covered.is_empty(), "the stamp covers text on its page");
  let under: Vec<&str> = covered.iter().filter(|run| run.index < stamp.end).map(|run| run.text.as_str()).collect();
  assert!(under.is_empty(), "every run of text it covers paints over the stamp: {under:?}");
}

#[test]
fn places_a_right_item_from_its_container_right_edge() {
  let letter = document(&letter());
  let page = page_of(&letter, "place-stamp");
  let painted = Painted::of(&letter.pages()[page].frame);
  // The 44 mm stamp, 20 mm right of a text area ending 20 mm from the paper's right edge: at the paper's edge.
  let left = painted.item("place-stamp").bounds.left;
  assert!((left - 470.55).abs() < 0.01, "the stamp's box starts at 470.55 pt: {left}");
}

#[test]
fn draws_each_item_where_the_container_wide_in_flow_form_puts_it_moving_no_text() {
  let marker = document(&sided_page(Form::Marker));
  let in_flow = document(&sided_page(Form::InFlow));
  let absent = document(&sided_page(Form::Absent));
  let items = ["place-right", "place-center", "place-left", "place-cell", "place-column"];
  assert_eq!(marker.pages().len(), 1);
  assert_eq!(in_flow.pages().len(), 1);
  let marker_page = Painted::of(&marker.pages()[0].frame);
  let in_flow_page = Painted::of(&in_flow.pages()[0].frame);
  let absent_page = Painted::of(&absent.pages()[0].frame);
  for name in items {
    let drawn = &marker_page.leaves[name];
    let expected = &in_flow_page.leaves[name];
    assert_eq!(drawn.len(), expected.len(), "{name} draws the same leaves");
    for ((kind, matrix), (expected_kind, expected_matrix)) in drawn.iter().zip(expected) {
      assert_eq!(kind, expected_kind, "{name}");
      let drift = matrix.iter().zip(expected_matrix).map(|(ours, theirs)| (ours - theirs).abs()).fold(0.0, f64::max);
      assert!(drift < 0.0001, "{name}: every leaf sits where the in-flow form puts it, {drift} off");
    }
  }
  // A4 is 595.28 pt wide; a 20 mm margin leaves a 481.89 pt text area from 56.69 pt.
  let left_of = |name: &str| marker_page.item(name).bounds.left;
  assert!((left_of("place-right") - (538.58 - 50.0)).abs() < 0.01, "a right item ends at the text area's right edge: {}", left_of("place-right"));
  assert!((left_of("place-center") - (56.69 + 240.945 - 25.0)).abs() < 0.01, "a centered item is centered on it: {}", left_of("place-center"));
  assert!((left_of("place-cell") - (56.69 + 240.945 - 120.0)).abs() < 0.01, "a right item in the first of two cells ends at the cell's edge: {}", left_of("place-cell"));
  assert_eq!(marker_page.text_outside(&items), absent_page.text_outside(&[]), "the markers move no line of text");
}

#[test]
fn draws_the_flow_items_on_a_page_after_a_switch_to_another_master() {
  let folder = gate_folder("master-switch");
  let files = source_files(&folder.join("bundle"));
  let nodes: Vec<NodeEntry> = serde_json::from_str(&std::fs::read_to_string(folder.join("nodes.json")).expect("the node table is readable")).expect("the node table parses");
  let switched = document(&files);
  assert_eq!(switched.pages().len(), 2, "the document runs to its landscape page");
  let page = &switched.pages()[1];
  assert!(page.frame.size().x > page.frame.size().y, "the second page is the landscape master's");
  assert_eq!((page_of(&switched, "place-late"), page_of(&switched, "place-under")), (1, 1), "both items print on the landscape page");

  let painted = Painted::of(&page.frame);
  let late = painted.item("place-late");
  let under = painted.item("place-under");
  let over_late: Vec<&str> = painted.covered("place-late").iter().filter(|run| run.index > late.start).map(|run| run.text.as_str()).collect();
  let under_text: Vec<&str> = painted.covered("place-under").iter().filter(|run| run.index < under.end).map(|run| run.text.as_str()).collect();
  assert!(!painted.covered("place-late").is_empty() && over_late.is_empty(), "the item in front paints over the text it covers: {over_late:?}");
  assert!(!painted.covered("place-under").is_empty() && under_text.is_empty(), "the item behind paints under it: {under_text:?}");
  let badge = painted.item("place-badge");
  assert!(badge.end <= late.start, "the item in front paints after the master's own items");

  let result = compile_files_to_preview(&files, nodes);
  assert!(result.ok && result.warnings.is_empty(), "compiles with no warning: {:?} {:?}", result.errors, result.warnings);
  for id in ["late", "under"] {
    let region = result.click_map.iter().find(|region| region.id == id).unwrap_or_else(|| panic!("{id} has a box"));
    assert_eq!(region.page, 1, "{id} is boxed on the landscape page");
  }
}

#[test]
fn compiles_the_letter_with_no_warning_and_boxes_the_stamp_by_its_label() {
  let nodes: Vec<NodeEntry> = serde_json::from_str(&std::fs::read_to_string(gate_folder("masters").join("nodes.json")).expect("the node table is readable")).expect("the node table parses");
  let result = compile_files_to_preview(&letter(), nodes);
  assert!(result.ok && result.warnings.is_empty(), "compiles with no warning: {:?} {:?}", result.errors, result.warnings);
  let letter = document(&letter());
  let page = page_of(&letter, "place-stamp");
  let stamp = Painted::of(&letter.pages()[page].frame).item("place-stamp").bounds;
  let region = result.click_map.iter().find(|region| region.id == "stamp").expect("the stamp has a box");
  assert_eq!(region.page, page);
  let frame = region.frame.as_ref().expect("the stamp's box carries its frame");
  let (center_x, center_y) = ((stamp.left + stamp.right) / 2.0, (stamp.top + stamp.bottom) / 2.0);
  assert!((frame.center_x - center_x).abs() < 0.01 && (frame.center_y - center_y).abs() < 0.01, "the frame is the stamp's outer box: {frame:?} {stamp:?}");
}
