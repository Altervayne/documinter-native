// The node boxes of a repeat's copies. Each copy of a repeat's template reaches the pages as groups labeled
// `rep-<repeat id>-<trail>`; the walk boxes every template node once per copy, keyed by the copy's trail (the item's
// index in its array, taken before any filter), gives the repeat a box per copy beside its one box per page, and
// reports a copy whose ink runs past its frame. The sources here are written as the emitter writes a Repeat (a
// flow of blocks, a grid of one or more copies per line, Typst columns, a repeated grid row), plus the golden
// preview bundles of the exhibitor guide with the node tables the frontend sent for them.

use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::time::Instant;

use typst::layout::{Frame, FrameItem, Point, Transform};
use typst::visualize::Paint;
use typst::syntax::{FileId, Source};
use typst_layout::PagedDocument;

use crate::typst_compile::{compile_bundle_with_sources_for_tests, SourceFile};
use crate::typst_gate_support::{gate_folder, source_files};
use crate::typst_pages::visual_hash;
use crate::typst_lift::{lifted_page, LiftPart};
use crate::typst_regions::{label_signature, node_regions, ClickRegion, NodeEntry, NodeTable, RegionCache};

// ####################
// # SOURCES
// ####################

// Node ids are UUIDs in the app, so the label parse must survive the dashes inside them.
const HEADING: &str = "0b7a1c2e-1111-4a00-8000-000000000010";
const REPEAT: &str = "0b7a1c2e-1111-4a00-8000-000000000001";
const NAME: &str = "0b7a1c2e-1111-4a00-8000-000000000002";
const PRICE: &str = "0b7a1c2e-1111-4a00-8000-000000000003";
const NOTE: &str = "0b7a1c2e-1111-4a00-8000-000000000004";
const AFTER: &str = "0b7a1c2e-1111-4a00-8000-000000000011";
const MAIN: &str = "/main.typ";

#[derive(Clone, Copy, PartialEq)]
enum Form {
  /// One copy per item down the flow.
  Flow,
  /// The copies as the cells of a one-column grid, as a Repeat with one copy per line prints.
  OnePerLine,
  /// Three copies per line.
  Cards,
  /// The grid's one row repeated: three cells per item, each cell's content in a plain block carrying the label.
  GridRow,
  /// The copies flowing down Typst `columns(2)`.
  Columns,
}

struct Spec {
  form: Form,
  /// Extra paragraphs in every copy, to make copies tall.
  filler: usize,
  paper: &'static str,
}

/// A source under construction with the byte range of each node opened in it.
#[derive(Default)]
struct Builder {
  text: String,
  rows: Vec<NodeEntry>,
  open: Vec<(String, usize, bool)>,
}

impl Builder {
  fn push(&mut self, text: &str) -> &mut Self {
    self.text.push_str(text);
    self
  }

  fn open(&mut self, id: &str, repeat: bool) -> &mut Self {
    self.open.push((id.to_string(), self.text.len(), repeat));
    self
  }

  fn close(&mut self) -> &mut Self {
    let (id, start, repeat) = self.open.pop().expect("a node is open");
    self.rows.push(NodeEntry { id, file: MAIN.to_string(), start, end: self.text.len(), anchor: None, atom: false, measures_overflow: false, repeat });
    self
  }
}

/// The data: `count` products, those in `hidden` not shown, the one at `long` with a note longer than a page. Names
/// carry the item's index so a copy shows which item it printed.
fn data_json(count: usize, hidden: &[usize], long: Option<usize>) -> String {
  data_of((0..count).map(|index| (index, !hidden.contains(&index), long == Some(index))))
}

fn data_of(items: impl Iterator<Item = (usize, bool, bool)>) -> String {
  let items: Vec<String> = items
    .map(|(index, shown, long)| {
      let note = if long { "A note long enough to fill more than a page once repeated. ".repeat(260) } else { "Short note.".to_string() };
      format!("{{\"name\": \"Item {index}\", \"price\": \"{}.00\", \"show\": {shown}, \"note\": \"{note}\"}}", 10 + index % 7)
    })
    .collect();
  format!("{{\"products\": [{}]}}", items.join(", "))
}

/// The main source and its node table: a heading, the repeat over the shown products (the index taken before the
/// filter, the printed number after it), a paragraph after it.
fn build(spec: &Spec, price_word: &str) -> (String, Vec<NodeEntry>) {
  let mut builder = Builder::default();
  builder.push(&format!("#set page(paper: \"{}\", margin: 12mm)\n#set text(font: \"Inter\", size: 10pt)\n", spec.paper));
  builder.push("#let data = json(\"/data.json\")\n#let rows(path) = data.at(path, default: ())\n\n");
  builder.open(HEADING, false).push("= Products").close().push("\n\n");
  let head = "for (row-number, (row-index, row)) in rows(\"products\").enumerate().filter(((_, item)) => item.show).enumerate(start: 1)";
  let label = format!("#label(\"rep-{REPEAT}-\" + str(row-index))");
  let filler: String = (0..spec.filler).map(|line| format!("\n\nFiller line {line} of this item, long enough to wrap once or not.")).collect();
  let template = |builder: &mut Builder| {
    builder.open(NAME, false).push("#text(weight: \"bold\")[#row.name]").close().push("\n\n");
    builder.open(PRICE, false).push(&format!("{price_word}: #row.price (printed #row-number)")).push(&filler).close().push("\n\n");
    builder.open(NOTE, false).push("#row.note").close();
  };
  let copy_block = "block(breakable: false, width: 100%, inset: 6pt, stroke: 0.5pt + luma(180))";
  match spec.form {
    Form::Flow => {
      builder.open(REPEAT, true).push(&format!("#{head} {{\n  [#{copy_block}["));
      template(&mut builder);
      builder.push(&format!("]{label}]\n}}")).close();
    }
    Form::OnePerLine | Form::Cards => {
      let columns = if spec.form == Form::OnePerLine { "(1fr,)" } else { "(1fr,) * 3" };
      builder.open(REPEAT, true).push(&format!("#grid(columns: {columns}, gutter: 6pt,\n  ..{head} {{(\n  [#{copy_block}["));
      template(&mut builder);
      builder.push(&format!("]{label}],\n)}})")).close();
    }
    Form::Columns => {
      builder.open(REPEAT, true).push(&format!("#columns(2, gutter: 8pt)[#{head} {{\n  [#{copy_block}["));
      template(&mut builder);
      builder.push(&format!("]{label}]\n}}]")).close();
    }
    Form::GridRow => {
      builder.open(REPEAT, true).push(&format!(
        "#grid(columns: (auto, 1fr, auto), column-gutter: 8pt, row-gutter: 4pt,\n  ..{head} {{\n    let row-copy = label(\"rep-{REPEAT}-\" + str(row-index))\n    (grid.cell[#block[#row-number]#row-copy], grid.cell[#block["
      ));
      builder.open(NAME, false).push("#text(weight: \"bold\")[#row.name]").close();
      builder.push("]#row-copy], grid.cell[#block[");
      builder.open(PRICE, false).push(&format!("{price_word}: #row.price")).close();
      builder.push("]#row-copy])\n  },\n)").close();
    }
  }
  builder.push("\n\n");
  builder.open(AFTER, false).push("Closing paragraph after the repeat.").close().push("\n");
  (builder.text, builder.rows)
}

fn files(main: String, data: String) -> Vec<SourceFile> {
  vec![SourceFile { path: MAIN.to_string(), text: main }, SourceFile { path: "/data.json".to_string(), text: data }]
}

fn compiled(files: &[SourceFile]) -> (PagedDocument, HashMap<FileId, Source>) {
  compile_bundle_with_sources_for_tests(files).unwrap_or_else(|errors| panic!("the bundle compiles: {errors:?}"))
}

/// Every box of a compiled bundle, walked through a fresh cache.
fn regions_of(document: &PagedDocument, sources: &HashMap<FileId, Source>, nodes: Vec<NodeEntry>) -> Vec<ClickRegion> {
  let hashes: Vec<u128> = document.pages().iter().map(visual_hash).collect();
  node_regions(document, sources, &NodeTable::new(nodes), &hashes, &mut RegionCache::default()).0
}

// ####################
// # COPIES ON THE PAGES
// ####################

#[derive(Clone, Copy, Debug)]
struct Rect {
  x0: f64,
  y0: f64,
  x1: f64,
  y1: f64,
}

impl Rect {
  fn of_region(region: &ClickRegion) -> Self {
    Self { x0: region.x, y0: region.y, x1: region.x + region.width, y1: region.y + region.height }
  }

  fn union(self, other: Self) -> Self {
    Self { x0: self.x0.min(other.x0), y0: self.y0.min(other.y0), x1: self.x1.max(other.x1), y1: self.y1.max(other.y1) }
  }

  fn contains(&self, x: f64, y: f64) -> bool {
    self.x0 - 0.01 <= x && x <= self.x1 + 0.01 && self.y0 - 0.01 <= y && y <= self.y1 + 0.01
  }

  fn same_as(&self, other: &Self) -> bool {
    [(self.x0, other.x0), (self.y0, other.y0), (self.x1, other.x1), (self.y1, other.y1)].iter().all(|(first, second)| (first - second).abs() < 0.01)
  }
}

/// The copy groups of a repeat on each page: the trail its label names, and the group's rect on the page.
fn copy_groups(document: &PagedDocument, repeat: &str) -> Vec<Vec<(Vec<u32>, Rect)>> {
  fn walk(frame: &Frame, ts: Transform, prefix: &str, found: &mut Vec<(Vec<u32>, Rect)>) {
    for (position, item) in frame.items() {
      if let FrameItem::Group(group) = item {
        let group_ts = ts.pre_concat(Transform::translate(position.x, position.y)).pre_concat(group.transform);
        if let Some(label) = group.label {
          let name = label.resolve();
          if let Some(trail) = name.as_str().strip_prefix(prefix) {
            let trail = trail.split('.').map(|index| index.parse().expect("a trail index")).collect();
            let size = group.frame.size();
            let corners = [Point::zero(), Point::new(size.x, size.y)].map(|corner| corner.transform(group_ts));
            found.push((trail, Rect { x0: corners[0].x.to_pt(), y0: corners[0].y.to_pt(), x1: corners[1].x.to_pt(), y1: corners[1].y.to_pt() }));
          }
        }
        walk(&group.frame, group_ts, prefix, found);
      }
    }
  }
  let prefix = format!("rep-{repeat}-");
  document
    .pages()
    .iter()
    .map(|page| {
      let mut found = Vec::new();
      walk(&page.frame, Transform::identity(), &prefix, &mut found);
      found
    })
    .collect()
}

/// Checks the boxes of a repeat's template nodes against its copy groups: on every page, each template node has
/// one box per copy printed there and no box without a copy, each box's center lies in its own copy and in no
/// other; the repeat has one box per page holding copies and, per copy, a box equal to the bounds of the copy's
/// groups; a node outside the repeat is never keyed. Returns the trails printed over the whole document.
fn assert_boxed_per_copy(document: &PagedDocument, regions: &[ClickRegion], template: &[&str], repeat: &str, outside: &[&str], case: &str) -> BTreeSet<Vec<u32>> {
  let groups = copy_groups(document, repeat);
  let mut printed = BTreeSet::new();
  for (page, found) in groups.iter().enumerate() {
    let mut own: BTreeMap<Vec<u32>, Rect> = BTreeMap::new();
    for (trail, rect) in found {
      own.entry(trail.clone()).and_modify(|existing| *existing = existing.union(*rect)).or_insert(*rect);
    }
    printed.extend(own.keys().cloned());
    for node in template {
      let boxes: Vec<&ClickRegion> = regions.iter().filter(|region| region.id == *node && region.page == page).collect();
      assert!(boxes.iter().all(|region| region.copy.is_some()), "{case}: {node} has no box without a copy on page {page}");
      let keyed: Vec<Vec<u32>> = boxes.iter().filter_map(|region| region.copy.clone()).collect();
      assert_eq!(keyed.iter().cloned().collect::<BTreeSet<_>>(), own.keys().cloned().collect(), "{case}: {node} has a box for each copy on page {page}");
      assert_eq!(keyed.len(), own.len(), "{case}: {node} has one box per copy on page {page}");
      for region in boxes {
        let (center_x, center_y) = (region.x + region.width / 2.0, region.y + region.height / 2.0);
        let trail = region.copy.as_ref().expect("a keyed box");
        assert!(own[trail].contains(center_x, center_y), "{case}: {node} copy {trail:?} lies in its copy on page {page}: {region:?}");
        let in_other = found.iter().any(|(other, rect)| other != trail && rect.contains(center_x, center_y));
        assert!(!in_other, "{case}: {node} copy {trail:?} lies in no other copy on page {page}");
      }
    }
    let repeat_boxes: Vec<&ClickRegion> = regions.iter().filter(|region| region.id == repeat && region.page == page).collect();
    let unkeyed = repeat_boxes.iter().filter(|region| region.copy.is_none()).count();
    assert_eq!(unkeyed, usize::from(!own.is_empty()), "{case}: the repeat has one box on page {page} when it prints a copy there");
    for (trail, rect) in &own {
      let copy_box = repeat_boxes.iter().find(|region| region.copy.as_ref() == Some(trail)).unwrap_or_else(|| panic!("{case}: the repeat has a box for copy {trail:?}"));
      assert!(Rect::of_region(copy_box).same_as(rect), "{case}: the repeat's box of copy {trail:?} is the copy's bounds: {copy_box:?} {rect:?}");
    }
    assert_eq!(repeat_boxes.len(), unkeyed + own.len(), "{case}: the repeat's boxes on page {page}");
  }
  for node in outside {
    assert!(regions.iter().filter(|region| region.id == *node).all(|region| region.copy.is_none()), "{case}: {node} is outside the repeat");
  }
  printed
}

/// The page each copy's groups are on, every group of a copy on one page.
fn page_of_each_copy(document: &PagedDocument, repeat: &str) -> BTreeMap<Vec<u32>, usize> {
  let mut pages: BTreeMap<Vec<u32>, BTreeSet<usize>> = BTreeMap::new();
  for (page, found) in copy_groups(document, repeat).iter().enumerate() {
    for (trail, _) in found {
      pages.entry(trail.clone()).or_default().insert(page);
    }
  }
  pages
    .into_iter()
    .map(|(trail, pages)| {
      assert_eq!(pages.len(), 1, "copy {trail:?} is on one page: {pages:?}");
      (trail, pages.into_iter().next().expect("a page"))
    })
    .collect()
}

fn trails(indices: impl IntoIterator<Item = u32>) -> BTreeSet<Vec<u32>> {
  indices.into_iter().map(|index| vec![index]).collect()
}

// ####################
// # THE FORMS
// ####################

const HIDDEN: [usize; 3] = [0, 5, 6];

fn run_form(form: Form, count: usize, case: &str) -> (PagedDocument, Vec<ClickRegion>) {
  let (main, nodes) = build(&Spec { form, filler: 1, paper: "a5" }, "Price");
  let (document, sources) = compiled(&files(main, data_json(count, &HIDDEN, None)));
  let regions = regions_of(&document, &sources, nodes);
  let template: &[&str] = if form == Form::GridRow { &[NAME, PRICE] } else { &[NAME, PRICE, NOTE] };
  let printed = assert_boxed_per_copy(&document, &regions, template, REPEAT, &[HEADING, AFTER], case);
  let expected = trails((0..count as u32).filter(|index| !HIDDEN.contains(&(*index as usize))));
  assert_eq!(printed, expected, "{case}: the copies are keyed by the items' places in the array, the filtered ones absent");
  assert!(document.pages().len() > 1, "{case}: the copies run over several pages");
  (document, regions)
}

#[test]
fn boxes_each_copy_of_a_flow_of_copies() {
  run_form(Form::Flow, 40, "flow");
}

#[test]
fn boxes_each_copy_of_one_copy_per_line() {
  run_form(Form::OnePerLine, 40, "one per line");
}

#[test]
fn boxes_each_copy_of_cards_three_per_line() {
  let (document, _) = run_form(Form::Cards, 40, "cards");
  let groups = copy_groups(&document, REPEAT);
  let first_line: Vec<f64> = groups[0].iter().take(3).map(|(_, rect)| rect.y0).collect();
  assert!(first_line.windows(2).all(|pair| (pair[0] - pair[1]).abs() < 0.01), "three cards share a line: {first_line:?}");
}

#[test]
fn boxes_each_copy_of_a_repeated_grid_row_from_its_labeled_cells() {
  let (document, regions) = run_form(Form::GridRow, 60, "grid row");
  let groups = copy_groups(&document, REPEAT);
  let mut cells_per_copy: BTreeMap<Vec<u32>, usize> = BTreeMap::new();
  for (trail, _) in groups.iter().flatten() {
    *cells_per_copy.entry(trail.clone()).or_insert(0) += 1;
  }
  assert!(cells_per_copy.values().all(|&cells| cells == 3), "three labeled cells per item: {cells_per_copy:?}");
  // The row's name and price boxes share the row's line.
  for region in regions.iter().filter(|region| region.id == NAME) {
    let price = regions.iter().find(|other| other.id == PRICE && other.page == region.page && other.copy == region.copy).expect("the row's price");
    assert!((price.y - region.y).abs() < 2.0, "name and price of copy {:?} on one line", region.copy);
  }
}

#[test]
fn boxes_each_copy_of_copies_in_typst_columns() {
  let (_, regions) = run_form(Form::Columns, 40, "columns");
  let on_first_page: Vec<&ClickRegion> = regions.iter().filter(|region| region.id == NAME && region.page == 0).collect();
  let left = on_first_page.iter().map(|region| region.x).fold(f64::INFINITY, f64::min);
  assert!(on_first_page.iter().any(|region| region.x > left + 100.0), "copies fill the second column too");
}

// The block around the copies holds nothing but the one template node's content, which makes it no box of that
// node: the node is boxed in its copies alone.
#[test]
fn a_template_of_one_node_is_boxed_in_its_copies_alone() {
  let mut builder = Builder::default();
  builder.push("#set page(paper: \"a5\", margin: 12mm)\n#set text(font: \"Inter\", size: 10pt)\n#let rows(path) = json(\"/data.json\").at(path)\n\n");
  builder.open(REPEAT, true).push("#block(width: 100%, above: 1em)[#grid(columns: (1fr,) * 2, gutter: 4mm,\n  ..for (row-number, (row-index, row)) in rows(\"products\").enumerate().enumerate(start: 1) {(\n    [#block(breakable: false, width: 100%)[");
  builder.open(NAME, false).push("#row.name").close();
  builder.push(&format!("]#label(\"rep-{REPEAT}-\" + str(row-index))],\n  )}},\n)]")).close();
  let (document, sources) = compiled(&files(builder.text.clone(), data_json(6, &[], None)));
  let regions = regions_of(&document, &sources, builder.rows);
  let printed = assert_boxed_per_copy(&document, &regions, &[NAME], REPEAT, &[], "one node");
  assert_eq!(printed, trails(0..6));
}

#[test]
fn a_copy_that_does_not_fit_moves_whole_to_the_next_page() {
  let (main, nodes) = build(&Spec { form: Form::Flow, filler: 3, paper: "a5" }, "Price");
  let (document, sources) = compiled(&files(main, data_json(24, &[], None)));
  let regions = regions_of(&document, &sources, nodes);
  let pages = page_of_each_copy(&document, REPEAT);
  assert!(pages.values().any(|&page| page > 0), "the copies run past the first page");
  for region in regions.iter().filter(|region| [NAME, PRICE, NOTE].contains(&region.id.as_str())) {
    let trail = region.copy.as_ref().expect("a template box carries its copy");
    assert_eq!(region.page, pages[trail], "{} of copy {trail:?} is on its copy's page", region.id);
  }
  let boxes_per_copy = |node: &str| regions.iter().filter(|region| region.id == node).count();
  assert_eq!((boxes_per_copy(NAME), boxes_per_copy(NOTE)), (24, 24), "one box per copy over the document, never split");
}

// ####################
// # THE CACHE
// ####################

/// Item 0 is filtered out. Removing it from the data moves every printed item down one place in the array and
/// changes no pixel: a cache keyed by the visual hash alone would serve the old trails.
#[test]
fn a_trail_change_with_no_visual_change_walks_the_page_again() {
  let (main, nodes) = build(&Spec { form: Form::Flow, filler: 0, paper: "a5" }, "Price");
  let table = NodeTable::new(nodes);
  let mut cache = RegionCache::default();

  let (document, sources) = compiled(&files(main.clone(), data_json(20, &[0], None)));
  let hashes_before: Vec<u128> = document.pages().iter().map(visual_hash).collect();
  let signatures_before: Vec<u64> = document.pages().iter().map(|page| label_signature(&page.frame)).collect();
  let (before, _) = node_regions(&document, &sources, &table, &hashes_before, &mut cache);

  let after_data = data_of((1..20).map(|index| (index, true, false)));
  let (document, sources) = compiled(&files(main, after_data));
  let hashes_after: Vec<u128> = document.pages().iter().map(visual_hash).collect();
  let signatures_after: Vec<u64> = document.pages().iter().map(|page| label_signature(&page.frame)).collect();
  assert_eq!(hashes_before, hashes_after, "the visual hashes do not change");
  assert_ne!(signatures_before, signatures_after, "the label signatures do");

  let first_on_page = |regions: &[ClickRegion]| -> Vec<Vec<u32>> {
    regions.iter().filter(|region| region.id == NAME && region.page == 0).filter_map(|region| region.copy.clone()).take(4).collect()
  };
  // What a cache keyed by the visual hash alone would hand back: the boxes of the walk before.
  assert_eq!(first_on_page(&before), vec![vec![1], vec![2], vec![3], vec![4]], "before: items 1 to 4 lead the first page");
  let (after, walked) = node_regions(&document, &sources, &table, &hashes_after, &mut cache);
  assert_eq!(walked, document.pages().len(), "every page whose labels changed is walked again");
  assert_eq!(first_on_page(&after), vec![vec![0], vec![1], vec![2], vec![3]], "after: the same items, now at places 0 to 3");

  let (again, walked) = node_regions(&document, &sources, &table, &hashes_after, &mut cache);
  assert_eq!((walked, again), (0, after), "an unchanged page with unchanged labels is served from the cache");
}

// ####################
// # TALLER THAN A PAGE
// ####################

#[test]
fn reports_the_overflow_of_a_copy_taller_than_its_page_on_that_copy_only() {
  let (main, nodes) = build(&Spec { form: Form::Flow, filler: 0, paper: "a5" }, "Price");
  let (document, sources) = compiled(&files(main, data_json(4, &[], Some(2))));
  let regions = regions_of(&document, &sources, nodes);
  let overflowing: Vec<(Vec<u32>, f64)> = regions
    .iter()
    .filter(|region| region.id == REPEAT)
    .filter_map(|region| Some((region.copy.clone()?, region.overflow?.overflow_pt)))
    .collect();
  assert_eq!(overflowing.iter().map(|(trail, _)| trail.clone()).collect::<Vec<_>>(), vec![vec![2]], "only the long copy runs past: {overflowing:?}");
  assert!(overflowing[0].1 > 100.0, "the long copy runs far past the page: {overflowing:?}");
  assert!(regions.iter().filter(|region| region.id == REPEAT && region.copy.is_none()).all(|region| region.overflow.is_none()), "the repeat's page box reports none");
}

// ####################
// # THE EXHIBITOR GUIDE
// ####################

fn golden_nodes(case: &str) -> Vec<NodeEntry> {
  let text = std::fs::read_to_string(gate_folder(case).join("nodes.json")).expect("the node table is readable");
  serde_json::from_str(&text).expect("the node table parses")
}

fn golden_preview(case: &str, sample: Option<&str>) -> (PagedDocument, HashMap<FileId, Source>) {
  let mut files = source_files(&gate_folder(case).join("preview"));
  if let Some(sample) = sample {
    let text = std::fs::read_to_string(gate_folder("repeat-cards").join("folder").join("samples").join(sample)).expect("the sample is readable");
    files.iter_mut().find(|file| file.path == "/data.json").expect("the bundle holds its data").text = text;
  }
  compiled(&files)
}

const CARDS_ID: &str = "exhibitor-cards";
const CARD_NODES: [&str; 4] = ["card-name", "card-stand", "card-description", "card-offer"];
const PAPER_NODES: [&str; 5] = ["paper-number-text", "paper-name-text", "paper-maker-text", "paper-weights-text", "paper-price-text"];

#[test]
fn boxes_each_card_and_each_paper_of_the_exhibitor_guide() {
  let (document, sources) = golden_preview("repeat-cards", None);
  let regions = regions_of(&document, &sources, golden_nodes("repeat-cards"));
  // Only two exhibitors make an offer, so the offer is boxed in those two copies alone.
  let cards = assert_boxed_per_copy(&document, &regions, &CARD_NODES[..3], "exhibitor-cards", &["title", "intro", "exhibitors-heading", "papers-heading"], "cards");
  assert_eq!(cards, trails(0..6), "six cards, keyed 0 to 5");
  let offers = regions.iter().filter(|region| region.id == "card-offer").count();
  assert_eq!(offers, 2, "an offer box in each copy printing an offer");
  let papers = assert_boxed_per_copy(&document, &regions, &PAPER_NODES, "papers-row", &["papers-heading"], "papers");
  assert_eq!(papers, trails(0..8), "eight papers, keyed 0 to 7");
}

#[test]
fn the_repeated_grid_row_alone_boxes_each_paper() {
  let (document, sources) = golden_preview("repeat-grid-row", None);
  let regions = regions_of(&document, &sources, golden_nodes("repeat-grid-row"));
  let papers = assert_boxed_per_copy(&document, &regions, &PAPER_NODES, "papers-row", &[], "papers alone");
  assert_eq!(papers, trails(0..8));
}

#[test]
fn flags_the_long_card_of_the_long_texts_sample_only() {
  let (document, sources) = golden_preview("repeat-cards", Some("long-texts.json"));
  let regions = regions_of(&document, &sources, golden_nodes("repeat-cards"));
  let overflowing: Vec<Vec<u32>> =
    regions.iter().filter(|region| region.id == "exhibitor-cards" && region.overflow.is_some()).filter_map(|region| region.copy.clone()).collect();
  assert_eq!(overflowing, vec![vec![2]], "Reliure Ferrand's card alone runs past its page");
}

#[test]
fn a_document_with_no_repeat_keeps_one_box_per_node_and_page() {
  let (document, sources) = golden_preview("repeat-cards", None);
  let unflagged: Vec<NodeEntry> = golden_nodes("repeat-cards").into_iter().map(|node| NodeEntry { repeat: false, ..node }).collect();
  let plain = regions_of(&document, &sources, unflagged);
  assert!(plain.iter().all(|region| region.copy.is_none()), "no box carries a copy");
  let mut seen = BTreeSet::new();
  assert!(plain.iter().all(|region| seen.insert((region.id.clone(), region.page))), "one box per node and page");

  // The nodes outside the repeats are boxed exactly as without the flag.
  let keyed = regions_of(&document, &sources, golden_nodes("repeat-cards"));
  for node in ["title", "intro", "exhibitors-heading", "papers-break", "papers-heading"] {
    let of = |regions: &[ClickRegion]| regions.iter().filter(|region| region.id == node).cloned().collect::<Vec<_>>();
    assert_eq!(of(&keyed), of(&plain), "{node} is boxed as before");
  }
}

#[test]
fn reads_a_copy_label_only_for_a_repeat_of_the_table() {
  let source = format!(
    "#set page(width: 200pt, height: 200pt)\n#block[One]#label(\"rep-{REPEAT}-0\")\n#block[Two]#label(\"rep-{REPEAT}-x\")\n#block[Three]#label(\"rep-{HEADING}-1\")"
  );
  let node = |fragment: &str, id: &str, repeat: bool| {
    let start = source.find(fragment).expect("the fragment is in the source");
    NodeEntry { id: id.to_string(), file: MAIN.to_string(), start, end: start + fragment.len(), anchor: None, atom: false, measures_overflow: false, repeat }
  };
  let nodes = vec![node(&source[source.find("#block[One]").expect("a block")..], REPEAT, true), node("One", PRICE, false), node("Two", NOTE, false), node("Three", HEADING, false)];
  let (document, sources) = compiled(&[SourceFile { path: MAIN.to_string(), text: source.clone() }]);
  let regions = regions_of(&document, &sources, nodes);
  let copy_of = |id: &str| regions.iter().find(|region| region.id == id).and_then(|region| region.copy.clone());
  assert_eq!(copy_of(PRICE), Some(vec![0]), "a copy of the repeat");
  assert_eq!(copy_of(NOTE), None, "a trail that is not a number names no copy");
  assert_eq!(copy_of(HEADING), None, "a node that is not a repeat names no copy");
}

// ####################
// # A PLACED ITEM IN THE TEMPLATE
// ####################

const BADGE: &str = "card-badge";

/// The guide with the badge in its card's template: in front of the text, drawn by the page's foreground in a box
/// carrying its card's label; behind it, held by the card's own block.
const PLACED_CASES: [&str; 2] = ["repeat-placed", "repeat-placed-behind"];

/// The page groups labeled `name`, each with the trail of the innermost copy label around it (none outside every
/// copy) and its rect on the page.
fn groups_in_copies(document: &PagedDocument, repeat: &str, name: &str) -> Vec<Vec<(Option<Vec<u32>>, Rect)>> {
  fn walk(frame: &Frame, ts: Transform, prefix: &str, name: &str, copy: Option<Vec<u32>>, found: &mut Vec<(Option<Vec<u32>>, Rect)>) {
    for (position, item) in frame.items() {
      if let FrameItem::Group(group) = item {
        let group_ts = ts.pre_concat(Transform::translate(position.x, position.y)).pre_concat(group.transform);
        let label = group.label.map(|label| label.resolve().as_str().to_string());
        let inner = label.as_deref().and_then(|label| label.strip_prefix(prefix)).map(|trail| trail.split('.').map(|index| index.parse().expect("a trail index")).collect()).or_else(|| copy.clone());
        if label.as_deref() == Some(name) {
          let size = group.frame.size();
          let corners = [Point::zero(), Point::new(size.x, size.y)].map(|corner| corner.transform(group_ts));
          found.push((copy.clone(), Rect { x0: corners[0].x.to_pt(), y0: corners[0].y.to_pt(), x1: corners[1].x.to_pt(), y1: corners[1].y.to_pt() }));
        }
        walk(&group.frame, group_ts, prefix, name, inner, found);
      }
    }
  }
  let prefix = format!("rep-{repeat}-");
  document
    .pages()
    .iter()
    .map(|page| {
      let mut found = Vec::new();
      walk(&page.frame, Transform::identity(), &prefix, name, None, &mut found);
      found
    })
    .collect()
}

// The badge is keyed to its card by the copy label around it: in front, the box carrying the label drawn by the
// page's foreground, outside the card's block; behind, the card's own block.
#[test]
fn each_copy_of_a_placed_item_reaches_the_page_under_its_own_copy_label() {
  for case in PLACED_CASES {
    let (document, _) = golden_preview(case, None);
    let badges = groups_in_copies(&document, CARDS_ID, &format!("place-{BADGE}"));
    let copies = copy_groups(&document, CARDS_ID);
    let mut seen = BTreeSet::new();
    for (page, found) in badges.iter().enumerate() {
      for (copy, rect) in found {
        let trail = copy.clone().expect("every badge is drawn under a copy label");
        assert!(seen.insert(trail.clone()), "{case}: badge of copy {trail:?} drawn once");
        // The copy's own block: the widest group of the copy, the badge's box being the other one in front.
        let card = copies[page].iter().filter(|(other, _)| *other == trail).map(|(_, rect)| *rect).max_by(|first, second| (first.x1 - first.x0).total_cmp(&(second.x1 - second.x0))).expect("the card is on the badge's page");
        let (center_x, center_y) = ((rect.x0 + rect.x1) / 2.0, (rect.y0 + rect.y1) / 2.0);
        assert!(card.contains(center_x, center_y), "{case}: badge of copy {trail:?} sits in its own card on page {page}: {rect:?} {card:?}");
        let in_other = copies[page].iter().any(|(other, other_rect)| *other != trail && other_rect.contains(center_x, center_y));
        assert!(!in_other, "{case}: badge of copy {trail:?} sits in no other card");
      }
    }
    assert_eq!(seen, trails(0..6), "{case}: one badge per card");
  }
}

#[test]
fn boxes_a_placed_item_of_the_template_once_per_copy_and_never_unkeyed() {
  for case in PLACED_CASES {
    let (document, sources) = golden_preview(case, None);
    let regions = regions_of(&document, &sources, golden_nodes(case));
    let cards = assert_boxed_per_copy(&document, &regions, &[BADGE, "card-badge-text", CARD_NODES[0], CARD_NODES[1], CARD_NODES[2]], CARDS_ID, &["title", "intro"], case);
    assert_eq!(cards, trails(0..6));
    let badges: Vec<&ClickRegion> = regions.iter().filter(|region| region.id == BADGE).collect();
    assert_eq!(badges.iter().filter(|region| region.copy.is_none()).count(), 0, "{case}: no badge box without its copy");
    assert_eq!(badges.iter().filter_map(|region| region.copy.clone()).collect::<BTreeSet<_>>(), trails(0..6), "{case}: one badge box per card");
    // The frame keeps its fixed size in every copy, its border's outer half included.
    let (width, height) = (20.0 * PT_PER_MM + 0.75, 7.0 * PT_PER_MM + 0.75);
    for badge in badges {
      assert!((badge.width - width).abs() < 0.5 && (badge.height - height).abs() < 0.5, "{case}: the badge's frame: {badge:?}");
    }
  }
}

/// The featured card's background as Typst writes a color's hex.
const FEATURED: &str = "#f6f1e4";

/// Per copy, by trail: where the featured background and the badge come among everything the copy draws, depth
/// first, which is paint order.
type PaintOrder = BTreeMap<Vec<u32>, (Option<usize>, Option<usize>)>;

fn paint_order_in_copies(document: &PagedDocument) -> PaintOrder {
  fn walk(frame: &Frame, badge: &str, count: &mut usize, fill: &mut Option<usize>, found: &mut Option<usize>) {
    for (_, item) in frame.items() {
      *count += 1;
      match item {
        FrameItem::Shape(shape, _) => {
          if let Some(Paint::Solid(color)) = &shape.fill {
            if fill.is_none() && color.to_hex().as_str() == FEATURED {
              *fill = Some(*count);
            }
          }
        }
        FrameItem::Group(group) => {
          if found.is_none() && group.label.is_some_and(|label| label.resolve().as_str() == badge) {
            *found = Some(*count);
          }
          walk(&group.frame, badge, count, fill, found);
        }
        _ => {}
      }
    }
  }
  fn copies(frame: &Frame, prefix: &str, badge: &str, out: &mut PaintOrder) {
    for (_, item) in frame.items() {
      if let FrameItem::Group(group) = item {
        let trail = group.label.and_then(|label| label.resolve().as_str().strip_prefix(prefix).map(|trail| trail.split('.').map(|index| index.parse().expect("a trail index")).collect::<Vec<u32>>()));
        match trail {
          Some(trail) => {
            let (mut count, mut fill, mut found) = (0, None, None);
            walk(&group.frame, badge, &mut count, &mut fill, &mut found);
            let entry = out.entry(trail).or_insert((None, None));
            *entry = (entry.0.or(fill), entry.1.or(found));
          }
          None => copies(&group.frame, prefix, badge, out),
        }
      }
    }
  }
  let (prefix, badge) = (format!("rep-{CARDS_ID}-"), format!("place-{BADGE}"));
  let mut out = BTreeMap::new();
  for page in document.pages() {
    copies(&page.frame, &prefix, &badge, &mut out);
  }
  out
}

// The Overseer's reading of "Behind text" inside a template: behind the copy's text, above its background. A badge
// behind the text is held by its card's block, so a featured card paints its background first and the badge over it.
// In front, the card's block holds no badge (its page's foreground draws it over everything).
#[test]
fn a_placed_item_behind_the_text_paints_above_its_copy_background() {
  let (behind, _) = golden_preview("repeat-placed-behind", None);
  let order = paint_order_in_copies(&behind);
  assert_eq!(order.keys().cloned().collect::<BTreeSet<_>>(), trails(0..6), "six cards");
  for (trail, (fill, badge)) in &order {
    let badge = badge.unwrap_or_else(|| panic!("card {trail:?} draws its badge inside its own block"));
    let featured = trail == &vec![0] || trail == &vec![3];
    match fill {
      Some(fill) => assert!(featured && *fill < badge, "card {trail:?}: the background ({fill}) is painted before the badge ({badge})"),
      None => assert!(!featured, "card {trail:?} is featured and paints its background"),
    }
  }
  let (front, _) = golden_preview("repeat-placed", None);
  let fronts = paint_order_in_copies(&front);
  let blocks = fronts.iter().filter(|(_, (fill, _))| fill.is_some()).count();
  assert_eq!(blocks, 2, "in front, the featured cards paint their background");
}

const PT_PER_MM: f64 = 72.0 / 25.4;

// A drag lifts the item off its page: every copy drawn on that page comes off together and the base keeps none.
#[test]
fn lifts_every_copy_of_a_placed_item_on_its_page_together() {
  for case in PLACED_CASES {
    let (document, _) = golden_preview(case, None);
    let label = typst::foundations::Label::construct(format!("place-{BADGE}").into()).expect("a label");
    let badges = groups_in_copies(&document, CARDS_ID, &format!("place-{BADGE}"));
    for (page, found) in badges.iter().enumerate().filter(|(_, found)| !found.is_empty()) {
      let layer = lifted_page(&document.pages()[page], label, LiftPart::Layer, 2.0).expect("the page carries the badge");
      assert_eq!(layer.frame.items().count(), found.len(), "{case} page {page}: the layer holds every badge of the page");
      let base = lifted_page(&document.pages()[page], label, LiftPart::Base, 2.0).expect("the page carries the badge");
      assert!(!draws_badge(&base.frame), "{case} page {page}: the base keeps no badge");
    }
  }
}

// The mark behind the text in a repeated row's `auto` cell is boxed once per paper, in its own row, never unkeyed.
#[test]
fn boxes_a_mark_behind_the_text_in_a_repeated_row_once_per_item() {
  let (document, sources) = golden_preview("repeat-grid-behind", None);
  let regions = regions_of(&document, &sources, golden_nodes("repeat-grid-behind"));
  let papers = assert_boxed_per_copy(&document, &regions, &["paper-mark", "paper-number-text", "paper-name-text"], "papers-row", &["title"], "mark");
  assert_eq!(papers, trails(0..8), "eight papers, keyed 0 to 7");
}

/// A golden preview with one piece of its main source replaced by another of as many bytes, so the node table's
/// ranges still hold, read from `sample` when given.
fn edited_preview(case: &str, sample: Option<&str>, from: &str, to: &str) -> (PagedDocument, HashMap<FileId, Source>) {
  let mut files = source_files(&gate_folder(case).join("preview"));
  if let Some(sample) = sample {
    let text = std::fs::read_to_string(gate_folder("repeat-cards").join("folder").join("samples").join(sample)).expect("the sample is readable");
    files.iter_mut().find(|file| file.path == "/data.json").expect("the bundle holds its data").text = text;
  }
  let main = files.iter_mut().find(|file| file.path == MAIN).expect("the bundle holds its main source");
  assert_eq!((main.text.matches(from).count(), from.len()), (1, to.len()), "{case}: the piece is written once, as long as its replacement");
  main.text = main.text.replace(from, to);
  compiled(&files)
}

/// The badge printing the exhibitor's description instead of the hall: its text runs past its own frame in every
/// copy, and every card still fits its page.
fn overflowing_badge_preview(case: &str) -> (PagedDocument, HashMap<FileId, Source>) {
  edited_preview(case, None, "[Hall #field(\"hall\", from: row)]", "[#field(\"description\",from:row)]")
}

/// The Repeat's copies flagged as running past their page, and the copies of the badge reporting its own overflow.
fn overflows_of(regions: &[ClickRegion]) -> (Vec<Vec<u32>>, Vec<Vec<u32>>) {
  let of = |id: &str| regions.iter().filter(|region| region.id == id && region.overflow.is_some()).filter_map(|region| region.copy.clone()).collect();
  (of(CARDS_ID), of(BADGE))
}

// A template's item's text running past its own frame is the item's overflow, reported on the item in each copy, and
// flags no copy as taller than a page: in front (the box carrying the copy label is the item's alone) and behind the
// text (the item's lines, inside the copy's block, are not the copy's).
#[test]
fn an_item_overflowing_its_own_frame_flags_no_copy_as_too_tall() {
  for case in PLACED_CASES {
    let (document, sources) = overflowing_badge_preview(case);
    let regions = regions_of(&document, &sources, golden_nodes(case));
    let (copies, badges) = overflows_of(&regions);
    assert_eq!(copies, Vec::<Vec<u32>>::new(), "{case}: no card runs past its page");
    assert_eq!(badges.into_iter().collect::<BTreeSet<_>>(), trails(0..6), "{case}: the badge runs past its frame in every card");

    let (fitting, fitting_sources) = golden_preview(case, None);
    let (copies, badges) = overflows_of(&regions_of(&fitting, &fitting_sources, golden_nodes(case)));
    assert!(copies.is_empty() && badges.is_empty(), "{case}: the golden badge fits its frame and every card its page");
  }
}

// An item hanging below its card (4.5 cm down, past the card's lower edge) flags no card: in front it is drawn by the
// page's layer, behind the text its lines lie inside the card's block but are the item's, not the card's.
#[test]
fn an_item_hanging_below_its_copy_flags_no_copy_as_too_tall() {
  for case in PLACED_CASES {
    let (document, sources) = edited_preview(case, None, "dy: 0.5mm", "dy: 4.5cm");
    let regions = regions_of(&document, &sources, golden_nodes(case));
    let (copies, badges) = overflows_of(&regions);
    assert_eq!(copies, Vec::<Vec<u32>>::new(), "{case}: no card runs past its page");
    assert!(badges.is_empty(), "{case}: the badge fits its frame");
    let below = regions.iter().filter(|region| region.id == BADGE).count();
    assert_eq!(below, 6, "{case}: the badge is still boxed in every card");
  }
}

// A card genuinely taller than a page that holds the badge is still flagged, alone, in front and behind the text; and
// a badge that also hangs below it changes nothing.
#[test]
fn a_copy_taller_than_its_page_holding_an_item_is_still_flagged_alone() {
  for case in PLACED_CASES {
    for dy in ["dy: 0.5mm", "dy: 4.5cm"] {
      let (document, sources) = edited_preview(case, Some("long-texts.json"), "dy: 0.5mm", dy);
      let regions = regions_of(&document, &sources, golden_nodes(case));
      let (copies, badges) = overflows_of(&regions);
      assert_eq!(copies, vec![vec![2]], "{case} {dy}: Reliure Ferrand's card alone runs past its page");
      assert!(badges.is_empty(), "{case} {dy}: the badge fits its frame");
    }
  }
}

/// Whether a frame draws the badge anywhere in it.
fn draws_badge(frame: &Frame) -> bool {
  frame.items().any(|(_, item)| match item {
    FrameItem::Group(group) => group.label.is_some_and(|label| label.resolve().as_str() == format!("place-{BADGE}")) || draws_badge(&group.frame),
    _ => false,
  })
}

// ####################
// # TIMING
// ####################

fn median(mut values: Vec<f64>) -> f64 {
  values.sort_by(f64::total_cmp);
  values[values.len() / 2]
}

fn elapsed_ms(started: Instant) -> f64 {
  started.elapsed().as_secs_f64() * 1000.0
}

// Prints the walk's cost at 300 copies, the per-copy walk against the same document read without the repeat flag:
// `cargo test --release --lib -- --ignored --nocapture times_the_walk_of_three_hundred_copies`.
#[test]
#[ignore]
fn times_the_walk_of_three_hundred_copies() {
  const COUNT: usize = 300;
  const RUNS: usize = 11;
  for (name, form) in [("flow", Form::Flow), ("one per line", Form::OnePerLine), ("cards 3 per line", Form::Cards), ("grid row, 3 labels per item", Form::GridRow)] {
    let (main, nodes) = build(&Spec { form, filler: 1, paper: "a4" }, "Price");
    let (document, sources) = compiled(&files(main, data_json(COUNT, &[], None)));
    let hashes: Vec<u128> = document.pages().iter().map(visual_hash).collect();
    let flagged = NodeTable::new(nodes.clone());
    let unflagged = NodeTable::new(nodes.into_iter().map(|node| NodeEntry { repeat: false, ..node }).collect());
    let (mut per_copy, mut plain, mut signatures, mut cached) = (Vec::new(), Vec::new(), Vec::new(), Vec::new());
    let (mut per_copy_count, mut plain_count) = (0, 0);
    for _ in 0..RUNS {
      let started = Instant::now();
      per_copy_count = node_regions(&document, &sources, &flagged, &hashes, &mut RegionCache::default()).0.len();
      per_copy.push(elapsed_ms(started));
      let started = Instant::now();
      plain_count = node_regions(&document, &sources, &unflagged, &hashes, &mut RegionCache::default()).0.len();
      plain.push(elapsed_ms(started));
      let started = Instant::now();
      let signature = document.pages().iter().map(|page| label_signature(&page.frame)).fold(0, |all, one| all ^ one);
      signatures.push(elapsed_ms(started));
      std::hint::black_box(signature);
      let mut cache = RegionCache::default();
      node_regions(&document, &sources, &flagged, &hashes, &mut cache);
      let started = Instant::now();
      node_regions(&document, &sources, &flagged, &hashes, &mut cache);
      cached.push(elapsed_ms(started));
    }
    println!(
      "{name}: {} pages; walk per copy {:.2} ms ({per_copy_count} boxes), without the flag {:.2} ms ({plain_count} boxes); label signature of all pages {:.3} ms; all pages cached {:.3} ms",
      document.pages().len(),
      median(per_copy),
      median(plain),
      median(signatures),
      median(cached),
    );
  }
}

/// The exhibitor guide's preview bundle with `count` exhibitors, the sample's six cycled with their names numbered,
/// and `edited`'s description changed (a data edit).
fn exhibitor_files(count: usize, edited: Option<usize>) -> Vec<SourceFile> {
  let mut files = source_files(&gate_folder("repeat-cards").join("preview"));
  let data = files.iter_mut().find(|file| file.path == "/data.json").expect("the bundle holds its data");
  let mut root: serde_json::Value = serde_json::from_str(&data.text).expect("the sample parses");
  let sample = root["exhibitors"].as_array().expect("the sample lists exhibitors").clone();
  let exhibitors: Vec<serde_json::Value> = (0..count)
    .map(|index| {
      let mut item = sample[index % sample.len()].clone();
      item["name"] = serde_json::Value::String(format!("{} {}", item["name"].as_str().unwrap_or("Exhibitor"), index + 1));
      if Some(index) == edited {
        item["description"] = serde_json::Value::String("Edited once, to time a warm compile.".to_string());
      }
      item
    })
    .collect();
  root["exhibitors"] = serde_json::Value::Array(exhibitors);
  data.text = root.to_string();
  files
}

// Prints the RG5 perf trace on the exhibitor guide at 300 and 500 cards: the first compile, a warm compile after one
// card's data changed, the region walk, and the region buttons per page (every region is one button over the page):
// `cargo test --release --lib -- --ignored --nocapture traces_the_exhibitor_guide_at_three_and_five_hundred_cards`.
#[test]
#[ignore]
fn traces_the_exhibitor_guide_at_three_and_five_hundred_cards() {
  const RUNS: usize = 7;
  for count in [300, 500] {
    let started = Instant::now();
    let (document, sources) = compiled(&exhibitor_files(count, None));
    let first = elapsed_ms(started);
    let mut warm = Vec::new();
    for run in 0..RUNS {
      let started = Instant::now();
      std::hint::black_box(compiled(&exhibitor_files(count, Some(run))));
      warm.push(elapsed_ms(started));
    }
    let nodes = golden_nodes("repeat-cards");
    let hashes: Vec<u128> = document.pages().iter().map(visual_hash).collect();
    let table = NodeTable::new(nodes);
    let mut walks = Vec::new();
    let mut regions = Vec::new();
    for _ in 0..RUNS {
      let started = Instant::now();
      regions = node_regions(&document, &sources, &table, &hashes, &mut RegionCache::default()).0;
      walks.push(elapsed_ms(started));
    }
    let pages = document.pages().len();
    let per_page: Vec<usize> = (0..pages).map(|page| regions.iter().filter(|region| region.page == page).count()).collect();
    let copies_per_page: Vec<usize> = (0..pages)
      .map(|page| regions.iter().filter(|region| region.page == page && region.id == "exhibitor-cards" && region.copy.is_some()).count())
      .collect();
    let cards: BTreeSet<Vec<u32>> = regions.iter().filter(|region| region.id == "exhibitor-cards").filter_map(|region| region.copy.clone()).collect();
    assert_eq!(cards.len(), count, "every card boxed as a copy");
    println!(
      "{count} cards: {pages} pages; first compile {first:.0} ms, warm compile after a data edit {:.0} ms; walk {:.2} ms ({} boxes); buttons per page median {} max {}; cards per page max {}",
      median(warm),
      median(walks),
      regions.len(),
      median(per_page.iter().map(|count| *count as f64).collect()),
      per_page.iter().max().copied().unwrap_or(0),
      copies_per_page.iter().max().copied().unwrap_or(0),
    );
  }
}
