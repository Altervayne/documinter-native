use std::collections::HashMap;
use std::time::Instant;

use super::*;
use crate::typst_compile::{compile_bundle_with_sources_for_tests, compile_files_to_preview, compile_files_to_preview_with_geometry};
use crate::typst_gate_support::{bundle, insert_text, typing_folder, Bundle};
use crate::typst_pages::visual_hash;

/// A bundle compiled through the app's world and walked with a cache of its own: the pages' sizes and the fields.
fn walked(bundle: &Bundle) -> (Vec<(f64, f64)>, Vec<FieldGeometry>) {
  let (document, sources) = compile_bundle_with_sources_for_tests(&bundle.files).unwrap_or_else(|errors| panic!("the bundle compiles: {errors:?}"));
  let hashes: Vec<u128> = document.pages().iter().map(visual_hash).collect();
  let nodes = NodeTable::new(bundle.nodes.clone());
  let leaves = LeafTable::new(bundle.leaf_entries());
  let (fields, walked) = text_geometry(&document, &sources, &nodes, &leaves, &hashes, &mut GeometryCache::default());
  assert_eq!(walked, document.pages().len(), "a fresh cache walks every page");
  let pages = document.pages().iter().map(|page| (page.frame.size().x.to_pt(), page.frame.size().y.to_pt())).collect();
  (pages, fields)
}

// ####################
// # CARET AND CLICK
// ####################
// The two lookups a caret needs, over the fields of one printing of a field (an instance): where an offset's caret
// stands, and which offset a point on a line is nearest to. An offset's caret stands before the first cluster it
// starts, else inside the cluster it splits (in proportion), else after the last cluster it ends, so a boundary at a
// soft line break stands at the start of the next line. A click takes the nearest boundary on its line; on a tie a
// cluster's start wins, then the smaller offset.

/// One printing of a field: its pages' geometry in page order. A field printed again from its start (a running head
/// on every page) is a new printing; a paragraph running on to the next page is the same one.
type Instance<'a> = Vec<&'a FieldGeometry>;

/// A field printed in one copy: its node, its field key, the copy's trail.
type PrintedField = (String, String, Option<Vec<u32>>);

#[derive(Debug, Clone, Copy, PartialEq)]
struct Caret {
  page: usize,
  line: usize,
  x: f64,
}

fn instances(fields: &[FieldGeometry]) -> HashMap<(String, String), Vec<Instance<'_>>> {
  let mut printings: HashMap<PrintedField, Vec<Instance<'_>>> = HashMap::new();
  for field in fields {
    let first = field.lines.iter().flat_map(|line| line.clusters.iter()).map(|cluster| cluster.0).min().unwrap_or(0);
    let list = printings.entry((field.node.clone(), field.field.clone(), field.copy.clone())).or_default();
    let last_end = list.last().and_then(|instance| instance.last()).map(|previous| {
      previous.lines.iter().flat_map(|line| line.clusters.iter()).map(|cluster| cluster.1).max().unwrap_or(0)
    });
    match (list.last_mut(), last_end) {
      (Some(instance), Some(end)) if end > 0 && first >= end => instance.push(field),
      _ => list.push(vec![field]),
    }
  }
  let mut by_field: HashMap<(String, String), Vec<Instance<'_>>> = HashMap::new();
  for ((node, field, _copy), list) in printings {
    by_field.entry((node, field)).or_default().extend(list);
  }
  by_field
}

fn clusters_of<'a>(instance: &'a Instance<'a>) -> impl Iterator<Item = (usize, usize, &'a Cluster)> + 'a {
  instance.iter().enumerate().flat_map(|(page, field)| {
    field.lines.iter().enumerate().flat_map(move |(line, geometry)| geometry.clusters.iter().map(move |cluster| (page, line, cluster)))
  })
}

fn caret_at(instance: &Instance, offset: usize) -> Option<Caret> {
  let caret = |page: usize, line: usize, x: f64| Caret { page, line, x };
  if let Some((page, line, cluster)) = clusters_of(instance).find(|(_, _, cluster)| cluster.0 == offset && cluster.1 > cluster.0) {
    return Some(caret(page, line, cluster.2));
  }
  if let Some((page, line, cluster)) = clusters_of(instance).find(|(_, _, cluster)| cluster.0 < offset && offset < cluster.1) {
    let share = (offset - cluster.0) as f64 / (cluster.1 - cluster.0) as f64;
    return Some(caret(page, line, cluster.2 + cluster.3 * share));
  }
  clusters_of(instance).filter(|(_, _, cluster)| cluster.1 == offset).last().map(|(page, line, cluster)| caret(page, line, cluster.2 + cluster.3))
}

/// The offset nearest a point of a line, `is_boundary` naming the offsets a caret may stand at inside a cluster.
fn offset_at(instance: &Instance, page: usize, line: usize, x: f64, is_boundary: &dyn Fn(usize) -> bool) -> usize {
  let mut best: Option<(f64, bool, usize)> = None;
  let mut consider = |position: f64, offset: usize, is_start: bool| {
    let distance = (position - x).abs();
    let better = match best {
      None => true,
      Some((best_distance, best_start, best_offset)) => {
        if (distance - best_distance).abs() > 1e-9 {
          distance < best_distance
        } else if is_start != best_start {
          is_start
        } else {
          offset < best_offset
        }
      }
    };
    if better {
      best = Some((distance, is_start, offset));
    }
  };
  for cluster in &instance[page].lines[line].clusters {
    consider(cluster.2, cluster.0, cluster.1 > cluster.0);
    consider(cluster.2 + cluster.3, cluster.1, false);
    for inner in cluster.0 + 1..cluster.1 {
      if is_boundary(inner) {
        consider(cluster.2 + cluster.3 * (inner - cluster.0) as f64 / (cluster.1 - cluster.0) as f64, inner, false);
      }
    }
  }
  best.expect("a line holds a cluster").2
}

/// The line of a page a point's height falls on: the one holding it, else the nearest.
fn line_at(field: &FieldGeometry, y: f64) -> usize {
  let distance = |line: &GeometryLine| if y < line.top { line.top - y } else if y > line.top + line.height { y - line.top - line.height } else { 0.0 };
  (0..field.lines.len()).min_by(|first, second| distance(&field.lines[*first]).total_cmp(&distance(&field.lines[*second]))).expect("a field has a line")
}

/// The UTF-16 offsets a caret may stand at in a text: every code point boundary.
fn code_point_boundaries(text: &str) -> Vec<usize> {
  let mut boundaries = vec![0];
  let mut offset = 0;
  for character in text.chars() {
    offset += character.len_utf16();
    boundaries.push(offset);
  }
  boundaries
}

#[derive(Debug, Default)]
struct RoundTrip {
  boundaries: usize,
  exact: usize,
  /// A boundary whose caret stands where another boundary's does (a character printing no glyph).
  shared: Vec<String>,
  unplaced: Vec<String>,
  mismatched: Vec<String>,
}

/// Every code point boundary of every field the bundle prints, offset to caret to the caret's center to offset.
fn round_trip(bundle: &Bundle, fields: &[FieldGeometry]) -> RoundTrip {
  let printings = instances(fields);
  let mut result = RoundTrip::default();
  for leaf in &bundle.leaves {
    let text = leaf.model_text.as_deref().expect("a round-tripped bundle carries its model text");
    let boundaries = code_point_boundaries(text);
    let boundary_set: std::collections::HashSet<usize> = boundaries.iter().copied().collect();
    let is_boundary = |offset: usize| boundary_set.contains(&offset);
    let Some(list) = printings.get(&(leaf.node.clone(), leaf.field.clone())) else {
      result.unplaced.push(format!("{} {}: prints nowhere", leaf.node, leaf.field));
      continue;
    };
    for instance in list {
      for &offset in &boundaries {
        result.boundaries += 1;
        let Some(caret) = caret_at(instance, offset) else {
          result.unplaced.push(format!("{} {} at {offset}", leaf.node, leaf.field));
          continue;
        };
        let field = instance[caret.page];
        let geometry = &field.lines[caret.line];
        let line = line_at(field, geometry.top + geometry.height / 2.0);
        let clicked = offset_at(instance, caret.page, line, caret.x, &is_boundary);
        if clicked == offset {
          result.exact += 1;
        } else if caret_at(instance, clicked) == Some(caret) {
          result.shared.push(format!("{} {} at {offset} with {clicked}", leaf.node, leaf.field));
        } else {
          result.mismatched.push(format!("{} {} at {offset} came back as {clicked}", leaf.node, leaf.field));
        }
      }
    }
  }
  result
}

// ####################
// # ROUND TRIP
// ####################

fn assert_round_trips(name: &str) -> RoundTrip {
  let bundle = bundle(name);
  let (_pages, fields) = walked(&bundle);
  let result = round_trip(&bundle, &fields);
  println!(
    "{name}: {} of {} boundaries exact, {} shared, {} unplaced, {} mismatched",
    result.exact,
    result.boundaries,
    result.shared.len(),
    result.unplaced.len(),
    result.mismatched.len(),
  );
  assert!(result.mismatched.is_empty(), "{name}: {:?}", &result.mismatched[..result.mismatched.len().min(20)]);
  assert!(result.unplaced.is_empty(), "{name}: {:?}", &result.unplaced[..result.unplaced.len().min(20)]);
  assert!(result.shared.is_empty(), "{name}: {:?}", &result.shared[..result.shared.len().min(20)]);
  result
}

#[test]
fn round_trips_every_boundary_of_the_letter() {
  assert_round_trips("letter");
  assert_eq!(walked(&bundle("letter")).0.len(), 3, "the letter prints on three pages");
}

#[test]
fn round_trips_every_boundary_of_the_tree() {
  let result = assert_round_trips("tree");
  assert!(result.boundaries > 136 * 2, "every printed line's cells are round-tripped: {result:?}");
}

#[test]
fn round_trips_every_boundary_of_the_twenty_page_memoir() {
  assert_round_trips("memoir-20");
}

#[test]
fn round_trips_every_boundary_of_a_document_its_styles_look_after() {
  assert_round_trips("styled");
  assert_round_trips("styled-own");
  assert_round_trips("styled-captions");
  assert_round_trips("contents");
}

#[test]
fn round_trips_every_boundary_once_edited() {
  for name in ["letter-edited", "tree-edited", "memoir-20-edited", "styled-edited", "styled-own-edited", "styled-captions-edited", "contents-edited"] {
    assert_round_trips(name);
  }
}

// ####################
// # WHAT THE WALK SEES
// ####################

fn fields_of<'a>(fields: &'a [FieldGeometry], node: &str) -> Vec<&'a FieldGeometry> {
  fields.iter().filter(|field| field.node == node).collect()
}

#[test]
fn walks_justified_hyphenated_lines_and_a_quote_source() {
  let (pages, fields) = walked(&bundle("memoir-20"));
  assert_eq!(pages.len(), 20, "the memoir prints on twenty pages");
  let paragraph = fields_of(&fields, "chapter-1-p1");
  let lines: Vec<&GeometryLine> = paragraph.iter().flat_map(|field| field.lines.iter()).collect();
  assert!(lines.len() > 3, "the paragraph wraps: {}", lines.len());
  // A line ending on a hyphen or a comma hangs it a little past the text's edge.
  let right_edges: Vec<f64> = lines.iter().map(|line| line.clusters.iter().map(|cluster| cluster.2 + cluster.3).fold(0.0, f64::max)).collect();
  let mut full_lines = right_edges[..right_edges.len() - 1].to_vec();
  full_lines.sort_by(f64::total_cmp);
  let edge = full_lines[full_lines.len() / 2];
  let justified = full_lines.iter().all(|right| *right > edge - 0.6 && *right < edge + 3.0);
  assert!(justified, "every line but the last reaches the text's edge: {right_edges:?}");
  let hyphens = fields.iter().flat_map(|field| field.lines.iter()).filter(|line| line.clusters.last().is_some_and(|cluster| cluster.0 == cluster.1)).count();
  assert!(hyphens > 0, "some lines end on an inserted hyphen");
  let source = fields.iter().find(|field| field.node == "epigraph-1" && field.field == "attribution");
  assert!(source.is_some_and(|field| !field.lines.is_empty()), "the epigraph's source is walked on its own");
  let heads = fields_of(&fields, "running-head");
  assert_eq!(heads.len(), 20, "the running head prints on every page");
}

#[test]
fn walks_each_tree_line_in_its_own_copy() {
  let (_pages, fields) = walked(&bundle("tree"));
  let labels: Vec<&FieldGeometry> = fields.iter().filter(|field| field.field == "cell:0:1").collect();
  let trails: std::collections::HashSet<&Vec<u32>> = labels.iter().filter_map(|field| field.copy.as_ref()).collect();
  assert_eq!(trails.len(), 136, "each printed line's label cell carries its own trail");
  for field in &labels {
    let clusters: Vec<&Cluster> = field.lines.iter().flat_map(|line| line.clusters.iter()).collect();
    assert_eq!(clusters.len(), 1, "a chip is one cluster: {field:?}");
    assert_eq!((clusters[0].0, clusters[0].1), (0, 1), "standing for its one unit");
  }
}

#[test]
fn walks_the_title_and_every_cell_of_a_table_of_plain_text() {
  let (pages, fields) = walked(&bundle("cells"));
  assert_eq!(pages.len(), 1, "the quote prints on one page");
  for (node, key) in [
    ("title", "body"),
    ("quote-lines", "header:0:0"),
    ("quote-lines", "header:0:1"),
    ("quote-lines", "cell:0:0"),
    ("quote-lines", "cell:0:1"),
    ("quote-lines", "cell:1:0"),
    ("quote-lines", "cell:1:1"),
    ("closing", "body"),
  ] {
    let printed = fields.iter().find(|field| field.node == node && field.field == key);
    assert!(printed.is_some_and(|field| !field.lines.is_empty() && field.lines.iter().all(|line| !line.clusters.is_empty())), "{node} {key} is walked");
  }
  let field = |key: &str| fields.iter().find(|field| field.node == "quote-lines" && field.field == key).expect("a cell is walked");
  assert_eq!(field("cell:0:0").lines.len(), 2, "a line break in a cell is a second line of it");
  let tops = |first: &str, second: &str| (field(first).lines[0].top - field(second).lines[0].top).abs();
  assert!(tops("header:0:0", "header:0:1") < 0.6, "the header cells of a row share their top");
  assert!(tops("cell:0:0", "cell:0:1") < 0.6, "the cells of a row share their top");
  let left = |key: &str| field(key).lines[0].clusters[0].2;
  assert!(left("header:0:1") > left("header:0:0") + 50.0 && (left("cell:0:1") - left("header:0:1")).abs() < 0.6, "a column keeps its left edge");
}

#[test]
fn round_trips_every_boundary_of_a_title_and_a_table_of_plain_text() {
  assert_round_trips("cells");
}

#[test]
fn walks_a_cell_again_once_a_character_is_typed_in_it() {
  let mut edited = bundle("cells");
  insert_text(&mut edited, "quote-lines", 4, "xx");
  let (_pages, fields) = walked(&edited);
  let header = fields.iter().find(|field| field.node == "quote-lines" && field.field == "header:0:0").expect("the header cell is walked");
  let width = |line: &GeometryLine| line.clusters.iter().map(|cluster| cluster.3).sum::<f64>();
  let before = walked(&bundle("cells")).1;
  let plain = before.iter().find(|field| field.node == "quote-lines" && field.field == "header:0:0").expect("the header cell is walked");
  assert!(width(&header.lines[0]) > width(&plain.lines[0]) + 1.0, "the typed characters print in the cell");
  assert!(round_trip(&edited, &fields).mismatched.is_empty());
}

// ####################
// # BANDS, GRID CELLS, PAGE ITEMS
// ####################

#[test]
fn walks_header_footer_grid_cell_and_page_item_text() {
  let (pages, fields) = walked(&bundle("bands"));
  assert_eq!(pages.len(), 2, "the document prints on two pages");
  let printed_on = |node: &str| -> Vec<usize> { fields.iter().filter(|field| field.node == node && field.field == "body").map(|field| field.page).collect() };
  for node in ["running-head", "footer-text", "stamp-text"] {
    assert_eq!(printed_on(node), vec![0, 1], "{node} prints on every page");
  }
  for node in ["cell-text", "note-text", "closing", "title"] {
    assert_eq!(printed_on(node), vec![0], "{node} prints once, on the first page");
  }
  assert_eq!(printed_on("second"), vec![1]);
  for node in ["running-head", "footer-text", "stamp-text", "cell-text", "note-text"] {
    let printed = fields.iter().filter(|field| field.node == node && field.field == "body");
    for field in printed {
      assert!(!field.lines.is_empty() && field.lines.iter().all(|line| !line.clusters.is_empty()), "{node} is walked on page {}", field.page);
    }
  }
  let left = |node: &str| first_line(&fields, node, "body").clusters[0].2;
  assert!(left("footer-text") < 60.0 && left("cell-text") < 60.0, "a cell's text starts at its column");
  assert!(left("stamp-text") > left("running-head") - 100.0 && left("note-text") > 0.0);
}

#[test]
fn gives_an_empty_band_line_cell_and_page_item_line_a_caret() {
  let (_pages, fields) = walked(&bundle("bands"));
  for node in ["first-head", "cell-blank", "note-blank"] {
    blank_line(&fields, node, "body");
  }
  let printed: Vec<usize> = fields.iter().filter(|field| field.node == "footer-blank").map(|field| field.page).collect();
  assert_eq!(printed, vec![0, 1], "an empty footer cell prints its marker on every page");
  for field in fields.iter().filter(|field| field.node == "footer-blank") {
    assert_eq!(field.lines.len(), 1);
    assert_eq!(field.lines[0].clusters.len(), 1);
    assert_eq!((field.lines[0].clusters[0].0, field.lines[0].clusters[0].1), (0, 0));
  }
  let (filled, empty) = (first_line(&fields, "cell-text", "body"), blank_line(&fields, "cell-blank", "body"));
  assert!((filled.top - empty.top).abs() < 0.6, "the two cells of a row share their top");
  assert!(empty.clusters[0].2 > filled.clusters[0].2 + 50.0, "the empty cell starts at its own column");
  let (text, blank) = (first_line(&fields, "note-text", "body"), blank_line(&fields, "note-blank", "body"));
  assert!(blank.top > text.baseline, "the empty line of a page item sits below the text above it");
}

#[test]
fn round_trips_every_boundary_of_band_cell_and_page_item_text() {
  assert_round_trips("bands");
}

// ####################
// # EMPTY FIELDS
// ####################

/// The one line an empty field prints, holding its one zero-width cluster at offset 0.
fn blank_line<'a>(fields: &'a [FieldGeometry], node: &str, key: &str) -> &'a GeometryLine {
  let printed: Vec<&FieldGeometry> = fields.iter().filter(|field| field.node == node && field.field == key).collect();
  assert_eq!(printed.len(), 1, "{node} {key} prints once");
  assert_eq!(printed[0].lines.len(), 1, "{node} {key} has one line");
  let line = &printed[0].lines[0];
  assert_eq!(line.clusters.len(), 1, "{node} {key} has one cluster: {line:?}");
  let cluster = line.clusters[0];
  assert_eq!((cluster.0, cluster.1, cluster.3), (0, 0, 0.0), "{node} {key}: a zero-width cluster at offset 0");
  assert!(line.height > 5.0 && line.baseline > line.top && line.baseline < line.top + line.height, "{node} {key}: a line of the font's height: {line:?}");
  line
}

fn first_line<'a>(fields: &'a [FieldGeometry], node: &str, key: &str) -> &'a GeometryLine {
  &fields.iter().find(|field| field.node == node && field.field == key).unwrap_or_else(|| panic!("{node} {key} is walked")).lines[0]
}

#[test]
fn gives_every_empty_field_one_zero_width_line_where_its_text_would_start() {
  let (_pages, fields) = walked(&bundle("blanks"));
  for (node, key) in [
    ("title", "body"),
    ("heading", "body"),
    ("empty", "body"),
    ("slot", "body"),
    ("callout", "body"),
    ("quote", "body"),
    ("list", "item:1"),
    ("checks", "item:1"),
    ("table", "header:0:1"),
    ("table", "cell:0:1"),
    ("table", "cell:1:0"),
    ("table", "cell:1:1"),
  ] {
    blank_line(&fields, node, key);
  }
  let x = |line: &GeometryLine| line.clusters[0].2;
  let near = |first: f64, second: f64| (first - second).abs() < 0.6;
  let (before, empty, after) = (first_line(&fields, "after-heading", "body"), blank_line(&fields, "empty", "body"), first_line(&fields, "after-empty", "body"));
  assert!(before.baseline < empty.top && empty.baseline < after.top, "the empty paragraph's line sits between its neighbours");
  assert!(near(x(empty), x(after)) && (empty.height - after.height).abs() < 0.6, "at the left edge, as tall as a line of body text");
  assert!(blank_line(&fields, "heading", "body").baseline < before.top, "the empty heading's line sits above the text after it");
  assert!(blank_line(&fields, "title", "body").height > after.height + 2.0, "the title's line takes the title's size");
  let column = |row: &str| x(first_line(&fields, "table", row));
  assert!(near(column("cell:1:0"), column("cell:0:0")) && near(column("cell:1:0"), column("header:0:0")), "an empty cell starts at its column's left edge");
  assert!(near(column("cell:0:1"), column("cell:2:1")) && near(column("header:0:1"), column("cell:2:1")), "in the second column too");
  let top = |row: &str| first_line(&fields, "table", row).top;
  assert!(near(top("cell:0:1"), top("cell:0:0")) && near(top("header:0:1"), top("header:0:0")), "an empty cell shares its row's top");
  assert!(top("cell:1:0") > top("cell:0:0") + 5.0 && top("cell:1:0") < top("cell:2:0") - 5.0, "an empty row lies between its neighbours");
  let (first, blank, third) = (first_line(&fields, "list", "item:0"), blank_line(&fields, "list", "item:1"), first_line(&fields, "list", "item:2"));
  assert!(near(x(blank), x(first)) && first.baseline < blank.top && blank.baseline < third.top, "an empty item starts where its siblings' text does");
  let (done, check) = (first_line(&fields, "checks", "item:0"), blank_line(&fields, "checks", "item:1"));
  assert!(near(x(check), x(done)) && check.top > done.baseline, "an empty checklist item starts after its box, like the one above");
}

#[test]
fn the_markers_of_empty_fields_print_nothing_and_move_nothing() {
  let marked = bundle("blanks");
  let unmarked = bundle("blanks-unmarked");
  let (marked_document, _) = compile_bundle_with_sources_for_tests(&marked.files).expect("the marked bundle compiles");
  let (unmarked_document, _) = compile_bundle_with_sources_for_tests(&unmarked.files).expect("the unmarked bundle compiles");
  assert_eq!(marked_document.pages().len(), unmarked_document.pages().len(), "the same pages");
  let options = typst_render::RenderOptions { pixel_per_pt: typst::utils::Scalar::new(2.0), render_bleed: false };
  for (index, (with, without)) in marked_document.pages().iter().zip(unmarked_document.pages()).enumerate() {
    let (with, without) = (typst_render::render(with, &options), typst_render::render(without, &options));
    assert!(with.data() == without.data(), "page {} prints the same pixels with the markers", index + 1);
  }
  let (_pages, fields) = walked(&unmarked);
  assert!(!fields.iter().any(|field| field.node == "empty" || field.field == "cell:1:1"), "without the markers an empty field prints no line");
}

#[test]
fn walks_a_chip_as_one_unit_inside_running_text() {
  let bundle = bundle("letter");
  let (_pages, fields) = walked(&bundle);
  let text = bundle.leaves.iter().find(|leaf| leaf.node == "p1").and_then(|leaf| leaf.model_text.clone()).expect("p1 has a model text");
  let chip = text.encode_utf16().position(|unit| unit == 0xFFFC).expect("p1 holds a chip");
  let clusters: Vec<Cluster> = fields_of(&fields, "p1").iter().flat_map(|field| field.lines.iter()).flat_map(|line| line.clusters.iter().copied()).collect();
  let printed: Vec<&Cluster> = clusters.iter().filter(|cluster| cluster.0 == chip).collect();
  assert_eq!(printed.len(), 1, "the chip's printed value is one cluster: {printed:?}");
  assert_eq!(printed[0].1, chip + 1);
  assert!(printed[0].3 > 20.0, "and as wide as its value: {printed:?}");
}

/// One field of `markup` typed as text and `#field(..)` calls, each call one unit, walked on a page 200pt wide.
fn walked_values(setup: &str, markup: &str) -> Vec<FieldGeometry> {
  let main = format!("{setup}{markup}");
  let mut segments = Vec::new();
  let (mut byte, mut units) = (setup.len(), 0);
  for piece in markup.split_inclusive(')').flat_map(|part| part.split_once('#').map_or(vec![part.to_string()], |(text, call)| vec![text.to_string(), format!("#{call}")])) {
    if piece.is_empty() {
      continue;
    }
    let (length, kind) = if piece.starts_with('#') { (1, "atom") } else { (utf16_length(&piece), "text") };
    segments.push((byte, byte + piece.len(), units, units + length, kind.to_string()));
    byte += piece.len();
    units += length;
  }
  let files = vec![crate::typst_compile::SourceFile { path: "/main.typ".into(), text: main }];
  let (document, sources) = compile_bundle_with_sources_for_tests(&files).unwrap_or_else(|errors| panic!("compiles: {errors:?}"));
  let hashes: Vec<u128> = document.pages().iter().map(visual_hash).collect();
  let leaves = LeafTable::new(vec![LeafEntry { node: "p".into(), field: "body".into(), file: "/main.typ".into(), segments }]);
  text_geometry(&document, &sources, &NodeTable::new(Vec::new()), &leaves, &hashes, &mut GeometryCache::default()).0
}

#[test]
fn a_line_starting_inside_a_wrapped_value_says_so() {
  let setup = "#set page(width: 200pt, height: 200pt, margin: 10pt)\n#set text(size: 12pt)\n#let field(path) = (name: \"Claire Vasseur\", street: \"12 chemin des Aubiers\", postcode: \"69430\", country: \"France\").at(path)\n";
  let fields = walked_values(setup, "Attn. #field(\"name\"), #field(\"street\") #field(\"postcode\"), #field(\"country\")");
  let lines = &fields[0].lines;
  assert_eq!(lines.len(), 2, "{lines:?}");
  let value = 9;
  assert_eq!(lines[0].clusters.iter().filter(|cluster| cluster.1 > cluster.0).map(|cluster| cluster.0).max(), Some(value), "the value starts on the first line: {lines:?}");
  assert_eq!(lines[1].clusters.first().map(|cluster| (cluster.0, cluster.1)), Some((value, value + 1)), "and ends on the second");
  assert_eq!(lines.iter().map(|line| line.continues).collect::<Vec<_>>(), [false, true]);
}

#[test]
fn a_line_starting_with_a_whole_value_does_not_continue_one() {
  let setup = "#set page(width: 200pt, height: 200pt, margin: 10pt)\n#set text(size: 12pt)\n#let field(path) = (street: \"Aubiers\").at(path)\n";
  let fields = walked_values(setup, "The street this letter goes to is #field(\"street\")");
  let lines = &fields[0].lines;
  assert_eq!(lines.len(), 2, "{lines:?}");
  assert!(lines.iter().all(|line| !line.continues), "{lines:?}");
}

// ####################
// # UNPRINTED SPACES
// ####################
// Typst prints no glyph for the spaces ending a line or a paragraph. Each gets a cluster as wide as a space of the
// line's last glyph, so the caret after it stands after it.

/// Appends spaces to the end of a leaf's last text segment, moving every byte range and segment after it.
fn append_spaces(bundle: &mut Bundle, node: &str, count: usize) {
  let leaf_index = bundle.leaves.iter().position(|leaf| leaf.node == node).expect("the leaf exists");
  let leaf = &bundle.leaves[leaf_index];
  let file_path = leaf.file.clone();
  let target = leaf.segments.iter().rposition(|segment| segment.4 == "text").expect("the leaf holds text");
  let (byte, model_end) = (leaf.segments[target].1, leaf.segments[target].3);
  let file = bundle.files.iter().position(|file| file.path == file_path).expect("the leaf's file is in the bundle");
  bundle.files[file].text.insert_str(byte, &" ".repeat(count));
  for entry in bundle.nodes.iter_mut().filter(|entry| entry.file == file_path) {
    if entry.start > byte {
      entry.start += count;
    }
    if entry.end >= byte {
      entry.end += count;
    }
  }
  for (index, leaf) in bundle.leaves.iter_mut().enumerate().filter(|(_, leaf)| leaf.file == file_path) {
    for (position, segment) in leaf.segments.iter_mut().enumerate() {
      let is_target = index == leaf_index && position == target;
      if is_target {
        segment.1 += count;
        segment.3 += count;
        continue;
      }
      if segment.0 >= byte {
        segment.0 += count;
        segment.1 += count;
      }
      if index == leaf_index && position > target && segment.2 >= model_end {
        segment.2 += count;
        segment.3 += count;
      }
    }
    if index == leaf_index {
      if let Some(model) = leaf.model_text.as_mut() {
        model.push_str(&" ".repeat(count));
      }
    }
  }
}

#[test]
fn gives_each_space_ending_a_paragraph_a_space_wide_cluster() {
  let mut bundle = bundle("letter");
  append_spaces(&mut bundle, "salutation", 2);
  let (_pages, fields) = walked(&bundle);
  let lines: Vec<&GeometryLine> = fields_of(&fields, "salutation").iter().flat_map(|field| field.lines.iter()).collect();
  assert_eq!(lines.len(), 1, "the salutation prints on one line");
  let clusters = &lines[0].clusters;
  let ink_end = clusters.iter().find(|cluster| cluster.1 == 17).map(|cluster| cluster.2 + cluster.3).expect("the comma ends at 17");
  let space = clusters.iter().find(|cluster| cluster.0 == 7).expect("the space between the words prints").3;
  let trailing: Vec<&Cluster> = clusters.iter().filter(|cluster| cluster.0 >= 17).collect();
  assert_eq!(trailing.iter().map(|cluster| (cluster.0, cluster.1)).collect::<Vec<_>>(), vec![(17, 18), (18, 19)], "{clusters:?}");
  assert!((trailing[0].2 - ink_end).abs() < 1e-9, "the first starts at the comma's end");
  assert!(space > 1.0 && (trailing[0].3 - space).abs() < 0.01 && (trailing[1].3 - space).abs() < 0.01, "a space wide each: {trailing:?} against {space}");
  assert!((trailing[1].2 - trailing[0].2 - space).abs() < 0.01, "the second after the first");
  assert!(round_trip(&bundle, &fields).mismatched.is_empty());
}

#[test]
fn gives_the_space_ending_a_wrapped_line_a_cluster_on_that_line() {
  let bundle = bundle("letter");
  let (_pages, fields) = walked(&bundle);
  let model_text = bundle.leaves.iter().find(|leaf| leaf.node == "annexe-p1").and_then(|leaf| leaf.model_text.clone()).expect("a model text");
  let text: Vec<u16> = model_text.encode_utf16().collect();
  let lines: Vec<&GeometryLine> = fields_of(&fields, "annexe-p1").iter().flat_map(|field| field.lines.iter()).collect();
  let measure = lines.iter().flat_map(|line| line.clusters.iter()).map(|cluster| cluster.2 + cluster.3).fold(0.0, f64::max);
  let mut wrapped_at_space = 0;
  for pair in lines.windows(2) {
    let ink = pair[0].clusters.iter().rev().find(|cluster| cluster.1 > cluster.0 && text[cluster.0] != u16::from(b' ')).expect("a line holds ink");
    if text.get(ink.1) != Some(&u16::from(b' ')) {
      continue;
    }
    wrapped_at_space += 1;
    let space = pair[0].clusters.iter().find(|cluster| cluster.0 == ink.1).expect("the space has a cluster on the line it ends");
    assert_eq!(space.1, ink.1 + 1);
    assert!((space.2 - (ink.2 + ink.3)).abs() < 1e-9 && space.3 >= 0.0 && space.2 + space.3 <= measure + 1e-9, "{space:?} after {ink:?}");
    assert_eq!(pair[1].clusters.first().map(|cluster| cluster.0), Some(ink.1 + 1), "the next line starts after the space");
  }
  assert!(wrapped_at_space > 0, "the paragraph wraps at a space");
}

#[test]
fn widens_a_kept_space_and_the_unprinted_one_after_it_up_to_the_measure() {
  let table = LeafTable::new(vec![LeafEntry { node: "p".into(), field: "body".into(), file: "/main.typ".into(), segments: vec![(0, 6, 0, 6, "text".into())] }]);
  let leaf = &table.leaves[0];
  let printed: std::collections::HashSet<usize> = [0, 1, 2, 4, 5].into_iter().collect();
  let line = |clusters: Vec<Cluster>| GeometryLine {
    top: 0.0,
    baseline: 8.0,
    height: 10.0,
    clusters,
    continues: false,
    runs: None,
    tail: LineTail { right: 20.0, space: 2.5, edge: 100.0, ..LineTail::default() },
  };
  let clusters = vec![Cluster(0, 1, 10.0, 5.0), Cluster(1, 2, 15.0, 5.0), Cluster(2, 3, 20.0, 0.0)];
  let mut free = line(clusters.clone());
  widen_trailing_spaces(&mut free, leaf, "ab  cd", &printed, None);
  assert_eq!(free.clusters[2..], [Cluster(2, 3, 20.0, 2.5), Cluster(3, 4, 22.5, 2.5)]);
  let mut set = line(clusters);
  widen_trailing_spaces(&mut set, leaf, "ab  cd", &printed, Some(21.0));
  assert_eq!(set.clusters[2..], [Cluster(2, 3, 20.0, 1.0), Cluster(3, 4, 21.0, 0.0)], "the caret stops at the measure");
}

// ####################
// # A TYPED WEB ADDRESS
// ####################
// The emitter escapes the first slash of `//` (a comment opener), which also keeps Typst from reading a typed URL as
// an automatic link: the letter's annexe prints its portfolio address as plain text, and the same line with the
// escape taken out prints a link.

fn link_targets(document: &typst_layout::PagedDocument) -> Vec<String> {
  fn walk(frame: &Frame, found: &mut Vec<String>) {
    for (_, item) in frame.items() {
      match item {
        FrameItem::Group(group) => walk(&group.frame, found),
        FrameItem::Link(destination, _) => found.push(format!("{destination:?}")),
        _ => {}
      }
    }
  }
  let mut found = Vec::new();
  for page in document.pages() {
    walk(&page.frame, &mut found);
  }
  found
}

#[test]
fn prints_a_typed_web_address_as_text_and_no_link() {
  let bundle = bundle("letter");
  let main = &bundle.files[0].text;
  assert!(main.contains(r"Portfolio : https:\//helene-martin.fr/projets"), "the emitter escapes the address's first slash");
  let (document, _) = compile_bundle_with_sources_for_tests(&bundle.files).expect("the letter compiles");
  assert!(link_targets(&document).iter().all(|target| !target.contains("helene-martin")), "the typed address is no link: {:?}", link_targets(&document));
  let mut unescaped = bundle.files.clone();
  unescaped[0].text = main.replace(r"https:\//", "https://");
  let (document, _) = compile_bundle_with_sources_for_tests(&unescaped).expect("the unescaped letter compiles");
  assert!(link_targets(&document).iter().any(|target| target.contains("helene-martin.fr/projets")), "unescaped, Typst links it");
}

// ####################
// # COST AND SAFETY
// ####################

#[test]
fn adds_nothing_to_the_compile_and_leaves_its_output_as_it_was() {
  let bundle = bundle("letter");
  let without = compile_files_to_preview(&bundle.files, bundle.nodes.clone());
  let with = compile_files_to_preview_with_geometry(&bundle.files, bundle.nodes.clone(), bundle.leaf_entries());
  assert!(without.ok && with.ok, "{:?} {:?}", without.errors, with.errors);
  assert!(without.text_geometry.is_empty() && without.timings.geometry_ms.is_none(), "no leaf table walks nothing");
  assert!(!with.text_geometry.is_empty() && with.timings.geometry_ms.is_some());
  let hashes = |result: &crate::typst_compile::TypstCompileResult<crate::typst_pages::PageDescriptor>| {
    serde_json::to_value(&result.pages).expect("the pages serialize")
  };
  assert_eq!(hashes(&without), hashes(&with), "the pages are the same");
  assert_eq!(without.click_map, with.click_map, "the node boxes are the same");
  let serialized = serde_json::to_value(&without).expect("the result serializes");
  assert!(serialized.get("textGeometry").is_none() && serialized["timings"].get("geometryMs").is_none(), "nor is the result's shape changed");
}

#[test]
fn walks_a_page_again_when_a_leaf_it_holds_changed_elsewhere() {
  let mut bundle = bundle("memoir-20");
  let (document, sources) = compile_bundle_with_sources_for_tests(&bundle.files).expect("the memoir compiles");
  let hashes: Vec<u128> = document.pages().iter().map(visual_hash).collect();
  let mut cache = GeometryCache::default();
  text_geometry(&document, &sources, &NodeTable::new(bundle.nodes.clone()), &LeafTable::new(bundle.leaf_entries()), &hashes, &mut cache);
  insert_text(&mut bundle, "chapter-1-p4", 20, "x");
  let (document, sources) = compile_bundle_with_sources_for_tests(&bundle.files).expect("the edited memoir compiles");
  let hashes: Vec<u128> = document.pages().iter().map(visual_hash).collect();
  let (nodes, leaves) = (NodeTable::new(bundle.nodes.clone()), LeafTable::new(bundle.leaf_entries()));
  let (cached, walked) = text_geometry(&document, &sources, &nodes, &leaves, &hashes, &mut cache);
  let (fresh, _) = text_geometry(&document, &sources, &nodes, &leaves, &hashes, &mut GeometryCache::default());
  assert!(walked < document.pages().len(), "pages of later chapters are kept: {walked}");
  assert_eq!(cached, fresh, "what is kept is what a fresh walk finds");
  assert!(round_trip(&bundle, &cached).mismatched.is_empty());
}

/// The pages whose look an edit changes, which the page images then fetch again: in view at once, the rest at idle.
fn changed_pages(before: &Bundle, after: &Bundle) -> (usize, usize) {
  let hashes = |bundle: &Bundle| -> Vec<u128> {
    let (document, _) = compile_bundle_with_sources_for_tests(&bundle.files).expect("the bundle compiles");
    document.pages().iter().map(visual_hash).collect()
  };
  let (old, new) = (hashes(before), hashes(after));
  let changed = new.iter().enumerate().filter(|(index, hash)| old.get(*index) != Some(*hash)).count();
  (changed, new.len())
}

#[test]
fn counts_the_pages_a_running_head_edit_and_a_split_change() {
  let original = bundle("memoir-100");
  let mut headed = original.clone();
  insert_text(&mut headed, "running-head", 0, "Les ");
  let (changed, pages) = changed_pages(&original, &headed);
  assert_eq!((changed, pages), (100, 100), "a running head edit changes every page");
  let original = bundle("memoir-20");
  let mut split = original.clone();
  insert_text(&mut split, "chapter-1-p1", 40, "

");
  let (changed, pages) = changed_pages(&original, &split);
  println!("a paragraph split at the top of page 1 of 20 changes {changed} of {pages} pages");
  assert!(changed >= 1 && pages >= 20);
}

fn percentiles(mut values: Vec<f64>) -> (f64, f64) {
  values.sort_by(f64::total_cmp);
  let at = |rank: f64| values[((rank * values.len() as f64).ceil() as usize).clamp(1, values.len()) - 1];
  (at(0.5), at(0.95))
}

/// The walk's cost per keystroke through the preview command: 60 one-letter inserts in a paragraph of the first
/// chapter, and 30 in the running head (every page changes), the first 10 of each dropped:
/// `cargo test --release --lib -- --ignored --nocapture measures_the_eager_walk`.
#[test]
#[ignore]
fn measures_the_eager_walk() {
  for name in ["memoir-20", "memoir-100"] {
    let original = bundle(name);
    let pages = compile_files_to_preview(&original.files, original.nodes.clone()).pages.len();
    for (target, keystrokes) in [("chapter-1-p3", 60), ("running-head", 30)] {
      let mut bundle = original.clone();
      let (mut compile, mut regions, mut geometry, mut serialize, mut bytes) = (Vec::new(), Vec::new(), Vec::new(), Vec::new(), 0);
      compile_files_to_preview_with_geometry(&bundle.files, bundle.nodes.clone(), bundle.leaf_entries());
      for keystroke in 0..keystrokes {
        insert_text(&mut bundle, target, 12 + keystroke, "a");
        let result = compile_files_to_preview_with_geometry(&bundle.files, bundle.nodes.clone(), bundle.leaf_entries());
        assert!(result.ok, "{:?}", result.errors);
        if keystroke >= 10 {
          compile.push(result.timings.compile_ms);
          regions.push(result.timings.regions_ms);
          geometry.push(result.timings.geometry_ms.expect("a leaf table was sent"));
          let started = Instant::now();
          bytes = serde_json::to_string(&result.text_geometry).expect("the geometry serializes").len();
          serialize.push(started.elapsed().as_secs_f64() * 1000.0);
        }
      }
      let (compile, regions, geometry, serialize) = (percentiles(compile), percentiles(regions), percentiles(geometry), percentiles(serialize));
      println!(
        "{name} ({pages} pages), typing in {target}: compile p50 {:.2} p95 {:.2} | regions p50 {:.2} p95 {:.2} | geometry p50 {:.2} p95 {:.2} ms | geometry JSON {} KB, serialized p95 {:.2} ms",
        compile.0, compile.1, regions.0, regions.1, geometry.0, geometry.1, bytes / 1024, serialize.1,
      );
    }
    let (document, sources) = compile_bundle_with_sources_for_tests(&original.files).expect("the memoir compiles");
    let hashes: Vec<u128> = document.pages().iter().map(visual_hash).collect();
    let (nodes, leaves) = (NodeTable::new(original.nodes.clone()), LeafTable::new(original.leaf_entries()));
    let cold: Vec<f64> = (0..10)
      .map(|_| {
        let started = Instant::now();
        text_geometry(&document, &sources, &nodes, &leaves, &hashes, &mut GeometryCache::default());
        started.elapsed().as_secs_f64() * 1000.0
      })
      .collect();
    let (cold_median, cold_p95) = percentiles(cold);
    println!("{name}: every page walked (a cold cache) p50 {cold_median:.2} p95 {cold_p95:.2} ms");
  }
}

// ####################
// # CAPTURED GEOMETRY
// ####################
// What the walk gives the fixtures, rounded to a hundredth of a point, for the frontend's caret lookups to be held to
// (caretGeometry.test.ts): the letter, the tree, the styled chapters and the blanks whole, the memoir's first chapter (its first four pages). Written
// with UPDATE_PRESS_GATE=1, held to the walk otherwise.

const CAPTURED: [(&str, usize); 11] =
  [("styled", usize::MAX), ("styled-own", usize::MAX), ("styled-captions", usize::MAX), ("contents", usize::MAX), ("letter", usize::MAX), ("letter-edited", usize::MAX), ("tree", usize::MAX), ("tree-edited", usize::MAX), ("memoir-20", 4), ("memoir-20-edited", 4), ("blanks", usize::MAX)];

fn rounded(value: f64) -> serde_json::Value {
  serde_json::json!((value * 100.0).round() / 100.0)
}

fn captured(name: &str, page_limit: usize) -> serde_json::Value {
  let (pages, fields) = walked(&bundle(name));
  let pages: Vec<serde_json::Value> =
    pages.iter().take(page_limit).map(|(width, height)| serde_json::json!({ "widthPt": rounded(*width), "heightPt": rounded(*height) })).collect();
  let fields: Vec<serde_json::Value> = fields
    .iter()
    .filter(|field| field.page < page_limit)
    .map(|field| {
      let lines: Vec<serde_json::Value> = field
        .lines
        .iter()
        .map(|line| {
          let clusters: Vec<serde_json::Value> =
            line.clusters.iter().map(|cluster| serde_json::json!([cluster.0, cluster.1, rounded(cluster.2), rounded(cluster.3)])).collect();
          serde_json::json!({ "top": rounded(line.top), "baseline": rounded(line.baseline), "height": rounded(line.height), "clusters": clusters })
        })
        .collect();
      let mut value = serde_json::json!({ "page": field.page, "node": field.node, "field": field.field, "lines": lines });
      if let Some(copy) = &field.copy {
        value["copy"] = serde_json::json!(copy);
      }
      value
    })
    .collect();
  serde_json::json!({ "pages": pages, "fields": fields })
}

fn assert_close(expected: &serde_json::Value, actual: &serde_json::Value, path: &str) {
  use serde_json::Value;
  match (expected, actual) {
    (Value::Number(left), Value::Number(right)) => {
      let (left, right) = (left.as_f64().expect("a number"), right.as_f64().expect("a number"));
      assert!((left - right).abs() < 0.02, "{path}: {left} against {right}");
    }
    (Value::Array(left), Value::Array(right)) => {
      assert_eq!(left.len(), right.len(), "{path}: the same number of entries");
      for (index, (left, right)) in left.iter().zip(right).enumerate() {
        assert_close(left, right, &format!("{path}[{index}]"));
      }
    }
    (Value::Object(left), Value::Object(right)) => {
      assert_eq!(left.keys().collect::<Vec<_>>(), right.keys().collect::<Vec<_>>(), "{path}: the same keys");
      for (key, value) in left {
        assert_close(value, &right[key], &format!("{path}.{key}"));
      }
    }
    _ => assert_eq!(expected, actual, "{path}"),
  }
}

#[test]
fn the_walk_matches_the_checked_in_geometry_the_caret_is_held_to() {
  let folder = typing_folder().join("captured");
  for (name, page_limit) in CAPTURED {
    let value = captured(name, page_limit);
    let path = folder.join(format!("{name}.json"));
    if std::env::var_os("UPDATE_PRESS_GATE").is_some() {
      std::fs::create_dir_all(&folder).expect("the captured folder is created");
      std::fs::write(&path, format!("{}\n", serde_json::to_string(&value).expect("the geometry serializes"))).expect("the geometry is written");
    }
    let golden: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(&path).expect("the captured geometry is readable")).expect("it parses");
    assert_close(&golden, &value, name);
  }
}


