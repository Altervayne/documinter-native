// Content alignment inside a placed frame, and a frame fitting its content grown from its pinned side. Compiled from
// sources written the way the emitter writes a page item: a page number aligned right in a wide frame ends exactly
// at the frame's right edge; one in a frame fitting its content, pinned bottom right, keeps its right edge where its
// offset puts it as "Page 9" becomes "Page 10", aligned right or not; and content aligned to the bottom sits at the
// bottom of a frame with a height.

use typst::layout::{Abs, Frame, FrameItem, Point, Transform};
use typst_layout::PagedDocument;

use crate::typst_compile::{compile_bundle_for_tests, SourceFile};

// ####################
// # PAINTED BOXES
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
  fn of(ts: Transform, width: f64, height: f64) -> Self {
    let corners = [(0.0, 0.0), (width, 0.0), (width, height), (0.0, height)].map(|(x, y)| Point::new(Abs::pt(x), Abs::pt(y)).transform(ts));
    let across = corners.map(|point| point.x.to_pt());
    let down = corners.map(|point| point.y.to_pt());
    Bounds {
      left:   across.iter().copied().fold(f64::INFINITY, f64::min),
      top:    down.iter().copied().fold(f64::INFINITY, f64::min),
      right:  across.iter().copied().fold(f64::NEG_INFINITY, f64::max),
      bottom: down.iter().copied().fold(f64::NEG_INFINITY, f64::max),
    }
  }
}

/// What a labeled group draws: its box, and the runs of text in it (their text, advance span and baseline).
#[derive(Debug, Default)]
struct Labeled {
  bounds: Option<Bounds>,
  runs:   Vec<(String, f64, f64, f64)>,
}

fn labeled(document: &PagedDocument, page: usize, name: &str) -> Labeled {
  fn walk(frame: &Frame, ts: Transform, name: &str, inside: bool, found: &mut Labeled) {
    for (position, item) in frame.items() {
      let item_ts = ts.pre_concat(Transform::translate(position.x, position.y));
      match item {
        FrameItem::Group(group) => {
          let group_ts = item_ts.pre_concat(group.transform);
          let is_it = group.label.map(|label| label.resolve().to_string()).as_deref() == Some(name);
          if is_it {
            let size = group.frame.size();
            found.bounds = Some(Bounds::of(group_ts, size.x.to_pt(), size.y.to_pt()));
          }
          walk(&group.frame, group_ts, name, inside || is_it, found);
        }
        FrameItem::Text(text) if inside => {
          let start = Point::zero().transform(item_ts);
          let end = Point::new(text.width(), Abs::zero()).transform(item_ts);
          found.runs.push((text.text.to_string(), start.x.to_pt(), end.x.to_pt(), start.y.to_pt()));
        }
        _ => {}
      }
    }
  }
  let mut found = Labeled::default();
  walk(&document.pages()[page].frame, Transform::identity(), name, false, &mut found);
  assert!(found.bounds.is_some(), "page {page} carries {name}");
  found
}

// ####################
// # SOURCES
// ####################

const PAGE_WIDTH_PT: f64 = 595.2756;
const PAGE_HEIGHT_PT: f64 = 841.8898;
const MM: f64 = 72.0 / 25.4;

// The emitter's page-number expression in the "Page N" style.
const PAGE_NUMBER: &str = "#context { \"Page \" + str(counter(page).get().first()) }";

/// Ten pages whose foreground places `item`, labeled `place-corner`, at the bottom right, 18 mm in and 12 mm up.
fn ten_pages(item: &str) -> PagedDocument {
  let main = [
    format!("#set page(paper: \"a4\", margin: 20mm, foreground: [#place(bottom + right, dx: -18mm, dy: -12mm)[{item} <place-corner>]])"),
    "#set text(font: \"Inter\")".to_string(),
    (1..=10).map(|page| format!("Page body {page}.")).collect::<Vec<_>>().join("\n\n#pagebreak()\n\n"),
  ]
  .join("\n\n");
  compile_bundle_for_tests(&[SourceFile { path: "/main.typ".to_string(), text: main }]).unwrap_or_else(|errors| panic!("the source compiles: {errors:?}"))
}

fn one_page(body: &str) -> PagedDocument {
  let main = format!("#set page(paper: \"a4\", margin: 20mm)\n\n#set text(font: \"Inter\")\n\n{body}");
  compile_bundle_for_tests(&[SourceFile { path: "/main.typ".to_string(), text: main }]).unwrap_or_else(|errors| panic!("the source compiles: {errors:?}"))
}

fn assert_near(actual: f64, expected: f64, what: &str) {
  assert!((actual - expected).abs() <= 0.1, "{what}: {actual} is not within 0.1 pt of {expected}");
}

// ####################
// # TESTS
// ####################

#[test]
fn ends_a_page_number_aligned_right_at_its_wide_frame_right_edge() {
  let document = ten_pages(&format!("#box[#box(width: 60mm)[#align(right)[{PAGE_NUMBER}]]]"));
  for page in [0, 8, 9] {
    let corner = labeled(&document, page, "place-corner");
    let frame = corner.bounds.expect("the corner has a box");
    assert_near(frame.right, PAGE_WIDTH_PT - 18.0 * MM, "the frame's right edge sits 18 mm in from the paper's");
    assert_near(frame.right - frame.left, 60.0 * MM, "the frame keeps its width");
    let end = corner.runs.iter().map(|run| run.2).fold(f64::NEG_INFINITY, f64::max);
    assert_near(end, frame.right, "the page number ends at the frame's right edge");
  }
}

#[test]
fn keeps_the_right_edge_of_a_page_number_fitting_its_content_pinned_right_as_it_grows() {
  for item in [format!("#box[{PAGE_NUMBER}]"), format!("#box[#align(right)[{PAGE_NUMBER}]]")] {
    let document = ten_pages(&item);
    let nine = labeled(&document, 8, "place-corner");
    let ten = labeled(&document, 9, "place-corner");
    let (nine_box, ten_box) = (nine.bounds.expect("page 9 has a box"), ten.bounds.expect("page 10 has a box"));
    assert!(ten_box.right - ten_box.left > nine_box.right - nine_box.left + 1.0, "{item}: the frame widens with its text");
    assert!(ten_box.right - ten_box.left < 60.0, "{item}: the frame is as wide as its text, not its room");
    assert_near(nine_box.right, PAGE_WIDTH_PT - 18.0 * MM, &format!("{item}: page 9's right edge"));
    assert_near(ten_box.right, nine_box.right, &format!("{item}: page 10's right edge stays"));
    assert_near(ten_box.bottom, PAGE_HEIGHT_PT - 12.0 * MM, &format!("{item}: the bottom edge stays"));
    let end = |found: &Labeled| found.runs.iter().map(|run| run.2).fold(f64::NEG_INFINITY, f64::max);
    assert_near(end(&ten), end(&nine), &format!("{item}: the text ends at the same place"));
  }
}

#[test]
fn sets_content_aligned_to_the_bottom_right_at_the_bottom_of_a_frame_with_a_height() {
  let document = one_page("#place(top + left, dx: 30mm, dy: 40mm)[#box[#box(width: 60mm, height: 30mm, inset: 2mm)[#align(right + bottom)[Signed]]] <place-sign>]");
  let sign = labeled(&document, 0, "place-sign");
  let frame = sign.bounds.expect("the frame has a box");
  assert_near(frame.bottom - frame.top, 30.0 * MM, "the frame keeps its height");
  let (_, _, end, baseline) = sign.runs[0].clone();
  assert_near(end, frame.right - 2.0 * MM, "the text ends at the padding's right edge");
  // A line's bottom edge is its baseline by default, so the baseline sits on the edge.
  assert_near(baseline, frame.bottom - 2.0 * MM, "the line sits on the padding's bottom edge");
}
