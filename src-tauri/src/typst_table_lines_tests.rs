// The table lines pass test, native half. tableLinesGate.test.ts writes the English invoice (the long sample, its
// items table over two pages under a repeated header) with the items table on each Lines choice: the preview bundle,
// its node table and the main source the PDF compiles. The PDF form must print exactly the lines the choice names
// (Rows: the header rule and a rule under every item, nothing above the header; each page part closed by the table's
// outer lines; custom lines of a repeated range per item, its edges once), the preview's probes must print nothing,
// pixel for pixel, and the preview must still give the click map every column and row edge of the table.

use std::path::PathBuf;

use typst::layout::{Frame, FrameItem, Point, Transform};
use typst::visualize::{Geometry, Paint};
use typst_layout::PagedDocument;

use crate::typst_compile::{compile_bundle_for_tests, compile_files_to_preview, SourceFile};
use crate::typst_gate_support::{gate_folder, source_files};
use crate::typst_regions::{ClickRegion, NodeEntry};

// ####################
// # FOLDERS
// ####################

const CHOICES: [&str; 5] = ["all", "rows", "header", "none", "custom"];

/// The rule: the text color #374151 mixed 20% into the white page.
const RULE: &str = "#d7d9dc";
const TEXT: &str = "#374151";
const ACCENT: &str = "#2dcea8";

/// Two lines closer than this many pt are one line.
const SAME_PT: f64 = 0.01;

fn folder(choice: &str) -> PathBuf {
  gate_folder("lines").join(choice)
}

fn preview_files(choice: &str) -> Vec<SourceFile> {
  source_files(&folder(choice).join("preview"))
}

/// The PDF form: the preview bundle with the main source the PDF compiles.
fn pdf_files(choice: &str) -> Vec<SourceFile> {
  let main = std::fs::read_to_string(folder(choice).join("pdf-main.typ")).expect("the PDF main source is readable");
  preview_files(choice).into_iter().map(|file| if file.path == "/main.typ" { SourceFile { path: file.path, text: main.clone() } } else { file }).collect()
}

fn document(files: &[SourceFile]) -> PagedDocument {
  compile_bundle_for_tests(files).unwrap_or_else(|errors| panic!("the invoice compiles: {errors:?}"))
}

/// The items table's box on each page, as the preview's click map gives it.
fn items_regions(choice: &str) -> Vec<ClickRegion> {
  let text = std::fs::read_to_string(folder(choice).join("nodes.json")).expect("the node table is readable");
  let table: Vec<NodeEntry> = serde_json::from_str(&text).expect("the node table parses");
  let result = compile_files_to_preview(&preview_files(choice), table);
  assert!(result.ok, "{choice}: the preview compiles: {:?}", result.errors);
  let mut regions: Vec<ClickRegion> = result.click_map.into_iter().filter(|region| region.id == "items").collect();
  regions.sort_by_key(|region| region.page);
  assert_eq!(regions.len(), 2, "{choice}: the items table runs over two pages");
  regions
}

// ####################
// # LINES
// ####################

/// One straight line a page draws, in page points: `at` is its y (horizontal) or its x (vertical), `from` and `to`
/// its extent along it.
#[derive(Debug, Clone)]
struct DrawnLine {
  horizontal: bool,
  at: f64,
  from: f64,
  to: f64,
  thickness: f64,
  paint: String,
}

fn drawn_lines(frame: &Frame, ts: Transform, out: &mut Vec<DrawnLine>) {
  for (position, item) in frame.items() {
    let item_ts = ts.pre_concat(Transform::translate(position.x, position.y));
    match item {
      FrameItem::Group(group) => drawn_lines(&group.frame, item_ts.pre_concat(group.transform), out),
      FrameItem::Shape(shape, _) => {
        let (Geometry::Line(delta), Some(stroke)) = (&shape.geometry, &shape.stroke) else { continue };
        let (start, end) = (Point::zero().transform(item_ts), delta.transform(item_ts));
        let (start, end) = ((start.x.to_pt(), start.y.to_pt()), (end.x.to_pt(), end.y.to_pt()));
        let horizontal = (start.1 - end.1).abs() < SAME_PT;
        let paint = match &stroke.paint {
          Paint::Solid(color) => color.to_hex().to_string(),
          _ => String::new(),
        };
        let (at, from, to) = if horizontal { (start.1, start.0.min(end.0), start.0.max(end.0)) } else { (start.0, start.1.min(end.1), start.1.max(end.1)) };
        out.push(DrawnLine { horizontal, at, from, to, thickness: stroke.thickness.to_pt(), paint });
      }
      _ => {}
    }
  }
}

/// The visible lines inside the table's box on its page, horizontal ones top down, then vertical ones left to right.
fn table_lines(document: &PagedDocument, region: &ClickRegion) -> (Vec<DrawnLine>, Vec<DrawnLine>) {
  let mut lines = Vec::new();
  drawn_lines(&document.pages()[region.page].frame, Transform::identity(), &mut lines);
  let inside = |line: &DrawnLine| {
    let (x0, x1, y0, y1) = if line.horizontal { (line.from, line.to, line.at, line.at) } else { (line.at, line.at, line.from, line.to) };
    x0 >= region.x - 0.5 && x1 <= region.x + region.width + 0.5 && y0 >= region.y - 0.5 && y1 <= region.y + region.height + 0.5
  };
  let visible = |line: &DrawnLine| !(line.paint.len() == 9 && line.paint.ends_with("00"));
  let (mut horizontal, mut vertical): (Vec<DrawnLine>, Vec<DrawnLine>) = lines.into_iter().filter(|line| inside(line) && visible(line)).partition(|line| line.horizontal);
  horizontal.sort_by(|first, second| first.at.total_cmp(&second.at));
  vertical.sort_by(|first, second| first.at.total_cmp(&second.at));
  (horizontal, vertical)
}

/// The distinct positions of some lines, ascending.
fn distinct(lines: &[DrawnLine]) -> Vec<f64> {
  let mut positions: Vec<f64> = lines.iter().map(|line| line.at).collect();
  positions.sort_by(f64::total_cmp);
  positions.dedup_by(|later, earlier| (*later - *earlier).abs() < SAME_PT);
  positions
}

fn assert_style(line: &DrawnLine, thickness: f64, paint: &str, what: &str) {
  assert!((line.thickness - thickness).abs() < SAME_PT && line.paint == paint, "{what}: {thickness} pt {paint}, drawn {line:?}");
}

/// The items one part of the table prints: its row edges under Custom (probes on every edge) less the header's two.
fn items_on(regions: &[ClickRegion]) -> Vec<usize> {
  regions.iter().map(|region| region.row_lines.as_ref().map_or(0, Vec::len).saturating_sub(2)).collect()
}

// ####################
// # TESTS
// ####################

#[test]
fn rows_prints_the_header_rule_and_a_rule_under_every_item_and_nothing_above_the_header() {
  let items = items_on(&items_regions("custom"));
  let regions = items_regions("rows");
  let pdf = document(&pdf_files("rows"));
  for (region, items) in regions.iter().zip(items) {
    let (horizontal, vertical) = table_lines(&pdf, region);
    assert!(vertical.is_empty(), "page {}: Rows draws no column line: {vertical:?}", region.page + 1);
    let rows = distinct(&horizontal);
    assert_eq!(rows.len(), 1 + items, "page {}: the header rule and one rule under each of its {items} items: {rows:?}", region.page + 1);
    let header = horizontal.iter().find(|line| (line.at - rows[0]).abs() < SAME_PT).expect("the first line");
    assert_style(header, 1.0, TEXT, "the header rule, first from the top");
    assert!(rows[0] - region.y > 10.0, "page {}: the header prints above its rule, with no line over it", region.page + 1);
    for line in horizontal.iter().filter(|line| line.at > rows[0] + SAME_PT) {
      assert_style(line, 0.5, RULE, "a rule under an item");
    }
    let bottom = region.y + region.height;
    // The probes' 1 pt side strokes reach half a point past the last rule.
    assert!((rows[rows.len() - 1] - bottom).abs() <= 0.6, "page {}: the part is closed by the last item's rule at {bottom}: {rows:?}", region.page + 1);
  }
}

#[test]
fn all_lines_prints_every_cell_edge_and_the_header_rule() {
  let regions = items_regions("all");
  let pdf = document(&pdf_files("all"));
  for region in &regions {
    let (horizontal, vertical) = table_lines(&pdf, region);
    assert_eq!(distinct(&vertical).len(), 6, "page {}: a line on every column boundary: {vertical:?}", region.page + 1);
    for line in &vertical {
      assert_style(line, 0.5, RULE, "a column line");
    }
    let rows = distinct(&horizontal);
    let at = |y: f64| horizontal.iter().filter(move |line| (line.at - y).abs() < SAME_PT);
    assert!(at(rows[0]).all(|line| (line.thickness - 0.5).abs() < SAME_PT), "page {}: the top edge is a rule", region.page + 1);
    assert!(at(rows[1]).all(|line| (line.thickness - 1.0).abs() < SAME_PT && line.paint == TEXT), "page {}: the header rule wins under the header", region.page + 1);
  }
}

#[test]
fn header_only_prints_the_header_rule_alone_on_every_part() {
  let regions = items_regions("header");
  let pdf = document(&pdf_files("header"));
  for region in &regions {
    let (horizontal, vertical) = table_lines(&pdf, region);
    assert!(vertical.is_empty(), "page {}: no column line", region.page + 1);
    assert_eq!(distinct(&horizontal).len(), 1, "page {}: the header rule under each repeated header: {horizontal:?}", region.page + 1);
    assert_style(&horizontal[0], 1.0, TEXT, "the header rule");
  }
}

#[test]
fn none_prints_no_line() {
  let regions = items_regions("none");
  let pdf = document(&pdf_files("none"));
  for region in &regions {
    let (horizontal, vertical) = table_lines(&pdf, region);
    assert!(horizontal.is_empty() && vertical.is_empty(), "page {}: {horizontal:?} {vertical:?}", region.page + 1);
  }
}

#[test]
fn custom_lines_of_a_repeated_range_print_per_item_its_edges_once_each_part_closed_by_the_outer_lines() {
  let regions = items_regions("custom");
  let items = items_on(&regions);
  assert_eq!(items.iter().sum::<usize>(), 18, "the long sample prints its 18 items: {items:?}");
  let pdf = document(&pdf_files("custom"));
  for (region, items) in regions.iter().zip(items) {
    let page = region.page + 1;
    let (horizontal, vertical) = table_lines(&pdf, region);
    let rows = distinct(&horizontal);
    assert_eq!(rows.len(), 2 + items, "page {page}: the top edge, the header rule, {} separators and the bottom edge: {rows:?}", items.saturating_sub(1));
    let at = |y: f64| horizontal.iter().filter(move |line| (line.at - y).abs() < SAME_PT).collect::<Vec<_>>();
    for line in at(rows[0]) {
      assert_style(line, 2.0, ACCENT, "the table's top edge, above the header on every part");
    }
    for line in at(rows[1]) {
      assert_style(line, 1.0, TEXT, "the header rule");
    }
    for line in at(rows[rows.len() - 1]) {
      assert_style(line, 2.0, ACCENT, "the table's bottom edge, closing every part");
    }
    for y in &rows[2..rows.len() - 1] {
      for line in at(*y) {
        assert_style(line, 0.5, RULE, "a line between two items");
      }
    }
    let columns = region.column_lines.clone().expect("the probes give the column lines");
    assert_eq!(distinct(&vertical), vec![columns[1]], "page {page}: one vertical line, left of the description");
    let top = vertical.iter().map(|line| line.from).fold(f64::INFINITY, f64::min);
    let bottom = vertical.iter().map(|line| line.to).fold(f64::NEG_INFINITY, f64::max);
    assert!((top - rows[0]).abs() < 1.5 && (bottom - rows[rows.len() - 1]).abs() < 1.5, "page {page}: down the header and every item: {top}..{bottom} against {rows:?}");
  }
}

#[test]
fn the_probes_print_nothing_and_give_the_click_map_every_edge_of_the_table() {
  for choice in CHOICES {
    let preview = document(&preview_files(choice));
    let pdf = document(&pdf_files(choice));
    assert_eq!(preview.pages().len(), pdf.pages().len(), "{choice}: the same pages");
    for (index, (probed, clean)) in preview.pages().iter().zip(pdf.pages()).enumerate() {
      let options = typst_render::RenderOptions { pixel_per_pt: typst::utils::Scalar::new(1.0), render_bleed: false };
      let (probed, clean) = (typst_render::render(probed, &options), typst_render::render(clean, &options));
      assert!(probed.data() == clean.data(), "{choice}: page {} prints the same pixels with the probes", index + 1);
    }
    for region in items_regions(choice) {
      let columns = region.column_lines.as_ref().map_or(0, Vec::len);
      assert_eq!(columns, 6, "{choice}: page {}: every column boundary resolves: {region:?}", region.page + 1);
      assert!(region.row_lines.as_ref().is_some_and(|rows| rows.len() >= 2), "{choice}: page {}: the row edges: {region:?}", region.page + 1);
    }
  }
}
