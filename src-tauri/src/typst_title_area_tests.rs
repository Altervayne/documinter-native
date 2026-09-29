// The title area pass test, native half. titleAreaGate.test.ts promotes Documint documents whose page header holds a
// logo above the title (left, center, right, too wide for the page), a logo beside it (on the left aligned left,
// center and right, on the right, too wide for its half of the row), and 1, 3 and 8 meta fields on each side of the
// title, and writes each as a standalone .typ. Compiled here the way a user compiles the export, each must compile
// with no warning, print every logo and every glyph of page one inside the text area, place the logo where the
// header places it, keep each side's fields on one row that wraps between whole fields, and draw the rule under
// the title area.

use std::path::PathBuf;

use typst::layout::{Frame, FrameItem, Point, Transform};
use typst::visualize::Geometry;
use typst_layout::PagedDocument;

use crate::typst_compile::{compile_bundle_for_tests, SourceFile};
use crate::typst_gate_support::{compiled, gate_folder, styled_lines, StyledRun};

// ####################
// # PAGE
// ####################

/// A4 portrait with 20 mm margins, in points.
const PAGE_WIDTH: f64 = 595.2756;
const PAGE_HEIGHT: f64 = 841.8898;
const MARGIN: f64 = 56.6929;
const LEFT: f64 = MARGIN;
const RIGHT: f64 = PAGE_WIDTH - MARGIN;
const TOP: f64 = MARGIN;
const BOTTOM: f64 = PAGE_HEIGHT - MARGIN;

/// How far a box may sit past an edge and still count as inside it.
const SLACK: f64 = 0.5;

/// The 300 x 90 px logo under its 64 px cap: 48 x 160 pt.
const LOGO_HEIGHT: f64 = 48.0;
const LOGO_WIDTH: f64 = 160.0;

/// Longest field text the promotion keeps whole at these margins.
const GLUED_LENGTH: usize = 43;

const TITLE: &str = "Quarterly report";

const LONG_VALUES: [&str; 8] = [
  "Finance and accounting",
  "Confidential, internal distribution only",
  "Claire Vasseur-Delacroix",
  "Jean-Baptiste Lefebvre",
  "2026-09-24",
  "Version 3.2.1 release candidate",
  "Approved with remarks",
  "DOC-2026-FIN-00042",
];

fn folder() -> PathBuf {
  gate_folder("title-area")
}

/// The case compiled as the stock command compiles the export: no warning, the PDF written.
fn document(case: &str) -> PagedDocument {
  compiled(&folder(), &format!("{case}.typ"), &[])
}

// ####################
// # BOXES
// ####################

/// A box on the page, in points.
#[derive(Clone, Copy, Debug)]
struct PageBox {
  x0: f64,
  y0: f64,
  x1: f64,
  y1: f64,
}

impl PageBox {
  fn width(&self) -> f64 {
    self.x1 - self.x0
  }

  fn height(&self) -> f64 {
    self.y1 - self.y0
  }
}

/// Every image and every straight line drawn on a frame, in page points.
fn drawn(frame: &Frame, ts: Transform, images: &mut Vec<PageBox>, lines: &mut Vec<PageBox>) {
  for (position, item) in frame.items() {
    let item_ts = ts.pre_concat(Transform::translate(position.x, position.y));
    match item {
      FrameItem::Group(group) => drawn(&group.frame, item_ts.pre_concat(group.transform), images, lines),
      FrameItem::Image(_, size, _) => {
        let (start, end) = (Point::zero().transform(item_ts), size.to_point().transform(item_ts));
        images.push(PageBox { x0: start.x.to_pt(), y0: start.y.to_pt(), x1: end.x.to_pt(), y1: end.y.to_pt() });
      }
      FrameItem::Shape(shape, _) => {
        let Geometry::Line(delta) = &shape.geometry else { continue };
        let (start, end) = (Point::zero().transform(item_ts), delta.transform(item_ts));
        lines.push(PageBox { x0: start.x.to_pt(), y0: start.y.to_pt(), x1: end.x.to_pt(), y1: end.y.to_pt() });
      }
      _ => {}
    }
  }
}

/// Page one's images and straight lines.
fn page_one_boxes(document: &PagedDocument) -> (Vec<PageBox>, Vec<PageBox>) {
  let (mut images, mut lines) = (Vec::new(), Vec::new());
  drawn(&document.pages()[0].frame, Transform::identity(), &mut images, &mut lines);
  (images, lines)
}

/// The one logo of page one.
fn logo(document: &PagedDocument) -> PageBox {
  let (images, _) = page_one_boxes(document);
  assert_eq!(images.len(), 1, "page one prints the logo only: {images:?}");
  images[0]
}

/// Page one's glyph runs as visual lines, a no-break space read as a space.
fn page_one_lines(document: &PagedDocument) -> Vec<Vec<StyledRun>> {
  let mut lines = styled_lines(document).swap_remove(0);
  for run in lines.iter_mut().flatten() {
    run.text = run.text.replace('\u{a0}', " ");
  }
  lines
}

fn line_text(line: &[StyledRun]) -> String {
  line.iter().map(|run| run.text.as_str()).collect()
}

/// The index of the first line of page one holding `text`.
fn line_holding(lines: &[Vec<StyledRun>], text: &str) -> usize {
  lines.iter().position(|line| line_text(line).contains(text)).unwrap_or_else(|| {
    let all: Vec<String> = lines.iter().map(|line| line_text(line)).collect();
    panic!("page one prints {text:?} on one line: {all:#?}")
  })
}

/// The title's glyph run: where it starts, where it ends and its baseline.
fn title(lines: &[Vec<StyledRun>]) -> StyledRun {
  let line = &lines[line_holding(lines, TITLE)];
  let runs: Vec<&StyledRun> = line.iter().filter(|run| TITLE.contains(run.text.trim())).collect();
  StyledRun { x: runs[0].x, end: runs[runs.len() - 1].end, ..runs[0].clone() }
}

fn assert_near(actual: f64, expected: f64, tolerance: f64, what: &str) {
  assert!((actual - expected).abs() <= tolerance, "{what}: {actual} pt, expected {expected} pt within {tolerance}");
}

/// Every image and every glyph of page one sits inside the text area.
fn assert_inside_text_area(case: &str, document: &PagedDocument) {
  let (images, _) = page_one_boxes(document);
  for image in images {
    assert!(
      image.x0 >= LEFT - SLACK && image.x1 <= RIGHT + SLACK && image.y0 >= TOP - SLACK && image.y1 <= BOTTOM + SLACK,
      "{case}: the logo sits inside the text area: {image:?}"
    );
  }
  for run in page_one_lines(document).iter().flatten() {
    assert!(run.x >= LEFT - SLACK && run.end <= RIGHT + SLACK && run.y >= TOP && run.y <= BOTTOM, "{case}: {:?} prints inside the text area: {run:?}", run.text);
  }
}

/// The rule under the title area: a line across the text area between the last line of the area and the first
/// section heading.
fn assert_rule_under(case: &str, document: &PagedDocument, last_area_line: usize) {
  let lines = page_one_lines(document);
  let (_, rules) = page_one_boxes(document);
  let (after, before) = (lines[last_area_line][0].y, lines[line_holding(&lines, "Overview")][0].y);
  let rule = rules.iter().find(|line| line.y0 > after && line.y0 < before).unwrap_or_else(|| panic!("{case}: a rule under the title area: {rules:?}"));
  assert_near(rule.x0, LEFT, SLACK, "the rule starts at the left of the text area");
  assert_near(rule.x1, RIGHT, SLACK, "the rule ends at the right of the text area");
}

// ####################
// # TESTS
// ####################

const CASES: [&str; 12] = [
  "above-left",
  "above-center",
  "above-right",
  "above-wide",
  "beside-left",
  "beside-center",
  "beside-right-align",
  "beside-right",
  "beside-wide",
  "fields-1",
  "fields-3",
  "fields-8",
];

#[test]
fn every_case_compiles_with_no_warning_and_prints_inside_the_text_area() {
  for case in CASES {
    let document = document(case);
    assert_inside_text_area(case, &document);
    let text = std::fs::read_to_string(folder().join(format!("{case}.typ"))).expect("the case is readable");
    compile_bundle_for_tests(&[SourceFile { path: "/main.typ".to_string(), text }]).unwrap_or_else(|errors| panic!("{case}: the app compiles it: {errors:?}"));
  }
}

#[test]
fn a_logo_above_the_title_prints_on_its_own_row_where_the_header_aligns_it() {
  for (case, center) in [("above-left", LEFT + LOGO_WIDTH / 2.0), ("above-center", PAGE_WIDTH / 2.0), ("above-right", RIGHT - LOGO_WIDTH / 2.0)] {
    let document = document(case);
    let logo = logo(&document);
    let lines = page_one_lines(&document);
    let title = title(&lines);
    assert_near(logo.height(), LOGO_HEIGHT, SLACK, &format!("{case}: the logo height"));
    assert_near(logo.width(), LOGO_WIDTH, SLACK, &format!("{case}: the logo width"));
    assert_near((logo.x0 + logo.x1) / 2.0, center, SLACK, &format!("{case}: the logo center"));
    assert!(logo.y1 < title.y - 15.0, "{case}: the logo prints above the title: {logo:?}, title baseline {}", title.y);
    assert_near(title.x, LEFT, 2.0, &format!("{case}: the title starts the text area"));
    assert_rule_under(case, &document, line_holding(&lines, "Bottom 1"));
  }
}

#[test]
fn a_logo_too_wide_for_the_page_narrows_to_the_text_area() {
  let logo = logo(&document("above-wide"));
  assert!(logo.width() <= RIGHT - LEFT + SLACK && logo.width() > (RIGHT - LEFT) * 0.95, "the wide logo fills the text area width: {logo:?}");
  assert_near(logo.width() / logo.height(), 16.0, 0.01, "the wide logo keeps its aspect");
}

#[test]
fn a_logo_beside_the_title_sits_on_the_title_row_in_the_header_order() {
  for case in ["beside-left", "beside-center", "beside-right-align", "beside-right", "beside-wide"] {
    let document = document(case);
    let logo = logo(&document);
    let lines = page_one_lines(&document);
    let title = title(&lines);
    assert!(title.y > logo.y0 && title.y < logo.y1 + 1.0, "{case}: the title baseline crosses the logo: {logo:?}, baseline {}", title.y);
    match case {
      "beside-left" => {
        assert_near(logo.x0, LEFT, SLACK, "the logo starts the row");
        assert!(title.x > logo.x1 + 5.0, "the title follows the logo: {logo:?}, {title:?}");
      }
      "beside-center" => {
        assert!(title.x > logo.x1 + 5.0, "the title follows the logo: {logo:?}, {title:?}");
        assert_near(logo.x0 - LEFT, RIGHT - title.end, 3.0, "the pair is centered");
      }
      "beside-right-align" => {
        assert!(title.x > logo.x1 + 5.0, "the title follows the logo: {logo:?}, {title:?}");
        assert_near(title.end, RIGHT, 3.0, "the pair ends the row");
      }
      _ => {
        assert_near(title.x, LEFT, 2.0, "the title starts the row");
        assert_near(logo.x1, RIGHT, SLACK, "the logo ends the row");
        assert!(logo.width() <= (RIGHT - LEFT) / 2.0 + SLACK, "{case}: the logo keeps to its half of the row: {logo:?}");
      }
    }
    assert_rule_under(case, &document, line_holding(&lines, "Bottom 1"));
  }
}

#[test]
fn a_few_fields_print_on_one_row_on_each_side_of_the_title() {
  for (case, count) in [("fields-1", 1), ("fields-3", 3)] {
    let document = document(case);
    let lines = page_one_lines(&document);
    for side in ["Top", "Bottom"] {
      let row = line_holding(&lines, &format!("{side} 1: Value 1"));
      for index in 1..=count {
        assert_eq!(line_holding(&lines, &format!("{side} {index}: Value {index}")), row, "{case}: {side} field {index} prints on the row of the first");
      }
      assert_near(lines[row][0].x, LEFT, 1.0, &format!("{case}: the {side} row starts the text area"));
    }
    let (above, title_line, below) = (line_holding(&lines, "Top 1"), line_holding(&lines, TITLE), line_holding(&lines, "Bottom 1"));
    assert!(above < title_line && title_line < below, "{case}: the fields above, the title, the fields below");
    assert_rule_under(case, &document, below);
  }
}

#[test]
fn many_long_fields_wrap_between_whole_fields_inside_the_text_area() {
  let document = document("fields-8");
  let lines = page_one_lines(&document);
  for side in ["Top", "Bottom"] {
    let mut rows = Vec::new();
    for (index, value) in LONG_VALUES.iter().enumerate() {
      let field = format!("{side} {}: {value}", index + 1);
      if field.len() <= GLUED_LENGTH {
        rows.push(line_holding(&lines, &field));
      }
    }
    let first = *rows.iter().min().expect("a field");
    let last = *rows.iter().max().expect("a field");
    assert!(last > first, "the {side} fields wrap onto more than one row");
    for (row, line) in lines.iter().enumerate().take(last + 1).skip(first) {
      assert_near(line[0].x, LEFT, 1.0, &format!("{side} row {row} starts the text area"));
    }
  }
  assert!(line_holding(&lines, "Top 8") < line_holding(&lines, TITLE) && line_holding(&lines, TITLE) < line_holding(&lines, "Bottom 1"));
  assert_inside_text_area("fields-8", &document);
}
