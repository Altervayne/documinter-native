// The repeating group run as a developer runs it and as the app previews it: the exhibitor guide (a
// Repeat of cards, then a grid row repeated over the papers) and its variants, written by repeatGate.test.ts. Each
// Folder export compiles on a stand-in for the stock `typst` command from its default data and from each sample,
// each Single .typ alone or from `--input data=`, and each preview bundle both there and through the app's own
// compile. In the preview every printed item reaches the page as groups labeled `rep-<id>-<index>`, the index
// being the item's place in its array; no label reaches an exported page, and the labels move no glyph. Then the
// brand sheet (colorsGate.test.ts), whose frames, cells, callouts and table lines take their colors from the data or
// keep their own, and the value probe, whose page the TypeScript value rules answered first. Then the logo sheet
// (imagesGate.test.ts), whose images read their files from the data or are carried in it as data URIs: each form
// prints the image the data gives or its fallback, and a path to a missing file stops the Folder's compile. Last the tree invoice (treeGate.test.ts), one
// table range walking a tree of lines, held line by line to what the TypeScript twin says each sample prints.

use std::collections::{BTreeMap, BTreeSet};
use std::path::PathBuf;

use typst::layout::{Frame, FrameItem};
use typst::visualize::Paint;
use typst_layout::PagedDocument;

use crate::typst_compile::{compile_bundle_for_tests, SourceFile};
use crate::typst_gate_support::{
  assert_prints, compiled, count_lines, find_line, folder_copy, gate_folder, line_text, page_lines, page_text, source_files, stock_compile,
  styled_lines, StyledRun,
};

// ####################
// # EXPECTATIONS
// ####################

const CARDS: &str = "exhibitor-cards";
const PAPERS: &str = "papers-row";
const GUIDE: &str = "exhibitor-guide.typ";
const PAPER_LIST: &str = "paper-list.typ";
const SAMPLES: [&str; 3] = ["spring-fair.json", "long-texts.json", "no-exhibitors.json"];
const EXHIBITORS: [&str; 6] = ["Atelier Pli", "Encres Delorme", "Reliure Ferrand", "Papeterie du Rh\u{F4}ne", "Studio Grain", "Les Cahiers Bleus"];
const PAPER_COUNT: u32 = 8;
const PAPER_CELLS: usize = 4;

/// The golden folders holding a Folder export, with the name of their source.
const FOLDERS: [(&str, &str); 5] = [
  ("repeat-cards", GUIDE),
  ("repeat-grid-row", PAPER_LIST),
  ("repeat-french", "guide-des-exposants.typ"),
  ("repeat-placed", GUIDE),
  ("repeat-placed-behind", GUIDE),
];

// ####################
// # HELPERS
// ####################

fn part(case: &str, part: &str) -> PathBuf {
  gate_folder(case).join(part)
}

/// A sample of the cards' Folder, the same data every case reads.
fn sample(name: &str) -> String {
  std::fs::read_to_string(part("repeat-cards", "folder").join("samples").join(name)).expect("the sample is readable")
}

/// A case's preview bundle, its data replaced by `data` when given.
fn preview_files(case: &str, data: Option<String>) -> Vec<SourceFile> {
  let mut files = source_files(&part(case, "preview"));
  if let Some(text) = data {
    let file = files.iter_mut().find(|file| file.path == "/data.json").expect("the bundle holds its data");
    file.text = text;
  }
  files
}

/// A case's preview bundle compiled by the app.
fn app_preview(case: &str, data: Option<String>) -> PagedDocument {
  compile_bundle_for_tests(&preview_files(case, data)).unwrap_or_else(|errors| panic!("the app compiles the {case} preview: {errors:?}"))
}

/// A case's preview bundle compiled on the stand-in for the stock command, in a copy holding a sample as data.json.
/// `test` keeps the copies of tests running side by side apart.
fn stock_preview(case: &str, sample_name: &str, test: &str) -> PagedDocument {
  let root = folder_copy(&format!("{case}/preview"), &format!("{test}-{}", sample_name.trim_end_matches(".json")));
  std::fs::write(root.join("data.json"), sample(sample_name)).expect("the data is written");
  compiled(&root, "main.typ", &[])
}

/// How many groups each copy of `id` reaches the pages as, by item index.
fn copy_groups(document: &PagedDocument, id: &str) -> BTreeMap<u32, usize> {
  fn walk(frame: &Frame, prefix: &str, found: &mut BTreeMap<u32, usize>) {
    for (_, item) in frame.items() {
      if let FrameItem::Group(group) = item {
        if let Some(label) = group.label {
          let name = label.resolve();
          if let Some(index) = name.as_str().strip_prefix(prefix).and_then(|index| index.parse::<u32>().ok()) {
            *found.entry(index).or_insert(0) += 1;
          }
        }
        walk(&group.frame, prefix, found);
      }
    }
  }
  let prefix = format!("rep-{id}-");
  let mut found = BTreeMap::new();
  for page in document.pages() {
    walk(&page.frame, &prefix, &mut found);
  }
  found
}

/// Every label of every group on the pages that names a copy.
fn copy_labels(document: &PagedDocument) -> Vec<String> {
  fn walk(frame: &Frame, found: &mut Vec<String>) {
    for (_, item) in frame.items() {
      if let FrameItem::Group(group) = item {
        if let Some(label) = group.label {
          let name = label.resolve();
          if name.as_str().starts_with("rep-") {
            found.push(name.as_str().to_string());
          }
        }
        walk(&group.frame, found);
      }
    }
  }
  let mut found = Vec::new();
  for page in document.pages() {
    walk(&page.frame, &mut found);
  }
  found
}

fn once_each(indices: impl IntoIterator<Item = u32>, groups: usize) -> BTreeMap<u32, usize> {
  indices.into_iter().map(|index| (index, groups)).collect()
}

/// Each page's glyph runs as (text, x, y) to the thousandth of a point, page by page.
fn glyph_places(document: &PagedDocument) -> Vec<Vec<(String, i64, i64)>> {
  styled_lines(document)
    .iter()
    .map(|lines| lines.iter().flatten().map(|run| (run.text.clone(), (run.x * 1000.0).round() as i64, (run.y * 1000.0).round() as i64)).collect())
    .collect()
}

fn folder_pages(case: &str, source: &str, sample_name: &str) -> Vec<Vec<String>> {
  page_lines(&compiled(&part(case, "folder"), source, &[("data", &format!("samples/{sample_name}"))]))
}

fn occurrences(pages: &[Vec<String>], wanted: &str) -> usize {
  page_text(pages).matches(wanted).count()
}

// ####################
// # THE PASS TEST
// ####################

#[test]
fn compiles_each_folder_from_its_default_data_and_from_each_sample_with_no_warning() {
  for (case, source) in FOLDERS {
    let root = part(case, "folder");
    let default = page_lines(&compiled(&root, source, &[]));
    let spring = folder_pages(case, source, "spring-fair.json");
    assert_eq!(default, spring, "{case}: the default data is the Spring fair sample, page for page");
    for sample_name in SAMPLES {
      folder_pages(case, source, sample_name);
    }
  }
}

#[test]
fn compiles_each_single_typ_alone_and_the_one_without_its_sample_only_from_an_input() {
  for case in ["repeat-cards", "repeat-stacked", "repeat-filter", "repeat-empty", "repeat-no-array", "repeat-french", "repeat-placed", "repeat-placed-behind", "repeat-grid-no-row-gap"] {
    let root = part(case, "single");
    let source = std::fs::read_dir(&root).expect("the folder is readable").next().expect("one source").expect("an entry").file_name();
    compiled(&root, &source.to_string_lossy(), &[]);
  }
  compiled(&part("repeat-grid-row", "single"), PAPER_LIST, &[]);
  for (case, source) in [("repeat-cards", GUIDE), ("repeat-grid-row", PAPER_LIST)] {
    let root: PathBuf = folder_copy(&format!("{case}/single-input"), "input");
    let (alone, _) = stock_compile(&root, source, &[]);
    assert!(alone.is_err_and(|errors| errors.iter().any(|error| error.contains("No data"))), "{case}: without its sample it asks for data");
    std::fs::write(root.join("data.json"), sample("spring-fair.json")).expect("the data is written");
    let from_input = page_lines(&compiled(&root, source, &[("data", "data.json")]));
    assert_eq!(from_input, page_lines(&compiled(&part(case, "single"), source, &[])), "{case}: from an input it prints what the sample prints");
  }
}

#[test]
fn labels_each_printed_item_once_in_the_preview_by_its_index_in_the_array() {
  let every_exhibitor = once_each(0..6, 1);
  let every_paper = once_each(0..PAPER_COUNT, PAPER_CELLS);
  for (case, cards) in [
    ("repeat-cards", every_exhibitor.clone()),
    ("repeat-stacked", every_exhibitor.clone()),
    ("repeat-french", every_exhibitor.clone()),
    // Hall A only: the labels keep the items' places in the array, 0, 2 and 4.
    ("repeat-filter", once_each([0, 2, 4], 1)),
    ("repeat-empty", BTreeMap::new()),
    ("repeat-no-array", BTreeMap::new()),
    // A badge placed in the template is drawn by the page's foreground, in a box carrying its card's label.
    ("repeat-placed", once_each(0..6, 2)),
    // Behind the text, the badge is held by its card's block: the card's one label covers it.
    ("repeat-placed-behind", once_each(0..6, 1)),
  ] {
    for document in [app_preview(case, None), stock_preview(case, if case == "repeat-empty" { "no-exhibitors.json" } else { "spring-fair.json" }, "labels")] {
      assert_eq!(copy_groups(&document, CARDS), cards, "{case}: one labeled group per printed card");
      assert_eq!(copy_groups(&document, PAPERS), every_paper, "{case}: one labeled block per cell of each printed paper");
    }
  }
  let papers = app_preview("repeat-grid-row", None);
  assert_eq!(copy_groups(&papers, PAPERS), every_paper, "the papers alone: one labeled block per cell of each paper");
  // A card taller than a page still prints whole, as one copy.
  assert_eq!(copy_groups(&app_preview("repeat-cards", Some(sample("long-texts.json"))), CARDS), every_exhibitor);
}

#[test]
fn no_copy_label_reaches_an_exported_page() {
  for (case, source) in FOLDERS {
    for sample_name in SAMPLES {
      let document = compiled(&part(case, "folder"), source, &[("data", &format!("samples/{sample_name}"))]);
      assert_eq!(copy_labels(&document), Vec::<String>::new(), "{case} {sample_name}: the export carries no copy label");
    }
  }
}

#[test]
fn the_preview_lays_out_every_glyph_where_the_export_does() {
  for (case, source) in FOLDERS {
    for sample_name in SAMPLES {
      let preview = stock_preview(case, sample_name, "glyphs");
      let export = compiled(&part(case, "folder"), source, &[("data", &format!("samples/{sample_name}"))]);
      assert_eq!(glyph_places(&preview), glyph_places(&export), "{case} {sample_name}: the labels move no glyph");
    }
  }
}

#[test]
fn prints_every_card_numbered_in_order_with_an_offer_only_where_one_is_made() {
  let pages = folder_pages("repeat-cards", GUIDE, "spring-fair.json");
  let headings: Vec<String> = EXHIBITORS.iter().enumerate().map(|(index, name)| format!("{}. {name}", index + 1)).collect();
  assert_prints(&pages, &headings.iter().map(String::as_str).collect::<Vec<_>>(), "the cards");
  let places: Vec<(usize, usize)> = headings.iter().map(|heading| find_line(&pages, |line| line.contains(heading.as_str())).expect("the card prints")).collect();
  assert!(places.windows(2).all(|pair| pair[0] <= pair[1]), "the cards print in the array's order, two per line: {places:?}");
  assert_eq!(places[0], places[1], "cards 1 and 2 share a line");
  assert_eq!(occurrences(&pages, "Fair offer: "), 2, "only the two offers that are made print:\n{}", page_text(&pages));
  assert_prints(&pages, &["Fair offer: 10% off every pop-up card", "Fair offer: Initials gilded for free", "Stand 21, Hall A"], "the cards");

  let stacked = page_lines(&compiled(&part("repeat-stacked", "single"), GUIDE, &[]));
  for heading in &headings {
    assert_eq!(count_lines(&stacked, heading), 1, "stacked, {heading} prints alone on its line:\n{}", page_text(&stacked));
  }
}

#[test]
fn numbers_only_the_items_the_filter_keeps() {
  let pages = page_lines(&compiled(&part("repeat-filter", "single"), GUIDE, &[]));
  assert_prints(&pages, &["1. Atelier Pli", "2. Reliure Ferrand", "3. Studio Grain"], "hall A");
  for absent in ["Encres Delorme", "Papeterie", "Les Cahiers Bleus", "4. "] {
    assert!(!page_text(&pages).contains(absent), "hall A leaves out {absent:?}:\n{}", page_text(&pages));
  }
}

#[test]
fn prints_no_card_and_takes_no_room_for_no_exhibitor_or_no_array() {
  let spring = folder_pages("repeat-cards", GUIDE, "spring-fair.json");
  let heading_line = |pages: &[Vec<String>]| find_line(pages, |line| line == "Exhibitors").expect("the heading prints");
  for pages in [
    folder_pages("repeat-cards", GUIDE, "no-exhibitors.json"),
    page_lines(&compiled(&part("repeat-empty", "single"), GUIDE, &[])),
    page_lines(&compiled(&part("repeat-no-array", "single"), GUIDE, &[])),
  ] {
    assert!(!page_text(&pages).contains("Stand "), "no card prints:\n{}", page_text(&pages));
    assert_eq!(heading_line(&pages), heading_line(&spring));
    assert_eq!(pages[0].len(), heading_line(&pages).1 + 1, "the heading ends the first page: nothing follows it");
    assert_prints(&pages, &["Featured papers", "Rives BFK"], "the papers");
  }
}

#[test]
fn repeats_the_papers_row_with_its_columns_shared_and_the_price_formatted() {
  let pages = folder_pages("repeat-grid-row", PAPER_LIST, "spring-fair.json");
  for (number, line) in [(1, "1 | Rives BFK | 250 g, 280 g | \u{20AC}4.80"), (8, "8 | Keaykolour | 120 g, 300 g | \u{20AC}2.90")] {
    assert_eq!(count_lines(&pages, line), 1, "paper {number} prints as {line:?}:\n{}", page_text(&pages));
  }
  let runs = styled_lines(&compiled(&part("repeat-grid-row", "folder"), PAPER_LIST, &[]));
  let column = |text: &str| runs.iter().flatten().flatten().find(|run| run.text == text).map(|run| run.x).expect("the text prints");
  assert_eq!(column("Rives BFK"), column("Keaykolour"), "every name starts at the same column");
}

#[test]
fn an_empty_cell_of_an_auto_column_leaves_every_other_column_in_place() {
  let filled = styled_lines(&compiled(&part("repeat-grid-row", "single"), PAPER_LIST, &[]));
  let price_x = |pages: &[Vec<Vec<crate::typst_gate_support::StyledRun>>], text: &str| {
    pages.iter().flatten().flatten().find(|run| run.text == text).map(|run| run.x).unwrap_or_else(|| panic!("{text} prints"))
  };
  for document in [compiled(&part("repeat-auto-cell", "single"), PAPER_LIST, &[]), app_preview("repeat-auto-cell", None)] {
    let pages = page_lines(&document);
    // The `1fr` column keeps its width: neither the legend nor a paper's weights wrap, and nothing overlaps.
    for line in ["No. | Weights in grams per square metre | Price", "1 | 250 g, 280 g | \u{20AC}4.80", "2 | 120 g, 150 g, 300 g | \u{20AC}1.20"] {
      assert_eq!(count_lines(&pages, line), 1, "{line:?} prints on one line:\n{}", page_text(&pages));
    }
    let runs = styled_lines(&document);
    for price in ["\u{20AC}4.80", "\u{20AC}2.90"] {
      assert!((price_x(&runs, price) - price_x(&filled, price)).abs() < 0.001, "{price} stays at the right edge");
    }
  }
}

#[test]
fn prints_the_french_guide_in_french() {
  let pages = folder_pages("repeat-french", "guide-des-exposants.typ", "spring-fair.json");
  assert_prints(
    &pages,
    &["Guide des exposants", "1. Atelier Pli", "Stand 21, hall A", "Offre du salon\u{A0}: Initials gilded for free", "Papiers \u{E0} l\u{2019}honneur", "4,80\u{A0}\u{20AC}"],
    "the French guide",
  );
}

#[test]
fn the_long_card_prints_whole_on_a_page_of_its_own() {
  let pages = folder_pages("repeat-cards", GUIDE, "long-texts.json");
  let (page, _) = find_line(&pages, |line| line.contains("3. Reliure Ferrand")).expect("the long card prints");
  let (first, _) = find_line(&pages, |line| line.contains("1. Atelier Pli")).expect("the first card prints");
  assert!(page > first, "the long card moves whole to a fresh page:\n{}", page_text(&pages));
}

// A mark behind the text in the papers' `auto` number cell is held by its row's cell at its content's width: the
// columns keep their widths and every row its place, glyph for glyph, as without the mark.
#[test]
fn a_mark_behind_the_text_in_an_auto_cell_moves_no_row() {
  for sample_name in SAMPLES {
    let marked = compiled(&part("repeat-grid-behind", "folder"), PAPER_LIST, &[("data", &format!("samples/{sample_name}"))]);
    let plain = compiled(&part("repeat-grid-row", "folder"), PAPER_LIST, &[("data", &format!("samples/{sample_name}"))]);
    assert_eq!(glyph_places(&marked), glyph_places(&plain), "{sample_name}: the mark moves no glyph");
  }
  assert_eq!(glyph_places(&app_preview("repeat-grid-behind", None)), glyph_places(&app_preview("repeat-grid-row", None)), "the preview: the mark moves no glyph");
}

// ####################
// # COLORS FROM DATA
// ####################

const BRAND_SHEET: &str = "brand-sheet.typ";
/// The callout's Warning preset in the plain look: its rule, its background.
const CALLOUT_PRESET: (&str, &str) = ("#d97706", "#fffbeb");
const COLOR_SAMPLES: [&str; 2] = ["brands.json", "no-colors.json"];

/// The paints a frame draws, as Typst writes a color's hex: every solid fill, and every solid stroke with its
/// thickness in hundredths of a point.
#[derive(Default)]
struct Paints {
  fills:   BTreeSet<String>,
  strokes: BTreeSet<(String, i64)>,
}

impl Paints {
  fn add(&mut self, frame: &Frame) {
    for (_, item) in frame.items() {
      match item {
        FrameItem::Group(group) => self.add(&group.frame),
        FrameItem::Shape(shape, _) => {
          if let Some(Paint::Solid(color)) = &shape.fill {
            self.fills.insert(color.to_hex().to_string());
          }
          if let Some(stroke) = &shape.stroke {
            if let Paint::Solid(color) = &stroke.paint {
              self.stroke_of(color.to_hex().to_string(), stroke.thickness.to_pt());
            }
          }
        }
        _ => {}
      }
    }
  }

  fn stroke_of(&mut self, hex: String, thickness: f64) {
    self.strokes.insert((hex, (thickness * 100.0).round() as i64));
  }

  fn strokes_in(&self, hex: &str) -> Vec<i64> {
    self.strokes.iter().filter(|(paint, _)| paint == hex).map(|(_, width)| *width).collect()
  }
}

/// Every page's paints, together.
fn document_paints(document: &PagedDocument) -> Paints {
  let mut paints = Paints::default();
  for page in document.pages() {
    paints.add(&page.frame);
  }
  paints
}

/// The paints of each card of the brand sheet's preview, by the item's index.
fn card_paints(document: &PagedDocument) -> BTreeMap<u32, Paints> {
  fn walk(frame: &Frame, found: &mut BTreeMap<u32, Paints>) {
    for (_, item) in frame.items() {
      if let FrameItem::Group(group) = item {
        let index = group.label.and_then(|label| label.resolve().as_str().strip_prefix("rep-brand-cards-").and_then(|index| index.parse::<u32>().ok()));
        match index {
          Some(index) => found.entry(index).or_default().add(&group.frame),
          None => walk(&group.frame, found),
        }
      }
    }
  }
  let mut found = BTreeMap::new();
  for page in document.pages() {
    walk(&page.frame, &mut found);
  }
  found
}

fn color_folder(sample_name: &str) -> PagedDocument {
  compiled(&part("colors", "folder"), BRAND_SHEET, &[("data", &format!("samples/{sample_name}"))])
}

#[test]
fn compiles_the_brand_sheet_from_each_sample_and_alone_with_no_warning() {
  let root = part("colors", "folder");
  let default = page_lines(&compiled(&root, BRAND_SHEET, &[]));
  assert_eq!(default, page_lines(&color_folder("brands.json")), "the default data is the Brands sample");
  for sample_name in COLOR_SAMPLES {
    color_folder(sample_name);
  }
  assert_eq!(page_lines(&compiled(&part("colors", "single"), BRAND_SHEET, &[])), default, "the Single .typ prints the Brands sample alone");
  let preview = compile_bundle_for_tests(&source_files(&part("colors", "preview"))).unwrap_or_else(|errors| panic!("the app compiles the preview: {errors:?}"));
  assert_eq!(glyph_places(&preview), glyph_places(&color_folder("brands.json")), "the preview lays out every glyph where the export does");
}

// Each card's swatch takes the item's tint and brand in every form Typst reads (8 digits with opacity, 3 digits with
// no `#`, 4 digits, spaces around, an opaque 8 digits written back as 6), its own fill and border where the item
// gives none (the word "red", no tint); the outline draws the brand at 1 pt, and nothing for "red"; the callout's
// rule (drawn filled: its block has rounded corners) takes the brand over a 12% tint of it, its preset for "red".
#[test]
fn draws_each_card_in_the_colors_of_its_item_and_its_own_where_the_item_gives_none() {
  let preview = compile_bundle_for_tests(&source_files(&part("colors", "preview"))).unwrap_or_else(|errors| panic!("the app compiles the preview: {errors:?}"));
  let cards = card_paints(&preview);
  assert_eq!(cards.keys().copied().collect::<Vec<_>>(), vec![0, 1, 2, 3, 4], "five cards");
  let expected: [(&str, &str); 5] = [("#2f6b4f1f", "#2f6b4f"), ("#aabbcc", "#1a5fb4"), ("#eeeeee", ""), ("#ffcc00aa", "#e66100"), ("#ffffff", "#613583")];
  for (index, (fill, brand)) in expected.iter().enumerate() {
    let card = &cards[&(index as u32)];
    assert!(card.fills.contains(*fill), "card {index}: the swatch's fill {fill}: {:?}", card.fills);
    if brand.is_empty() {
      assert_eq!(card.strokes, BTreeSet::from([("#000000".to_string(), 200)]), "card {index}: the swatch keeps its own 2 pt black border, the outline draws none");
      assert!(card.fills.contains(CALLOUT_PRESET.0) && card.fills.contains(CALLOUT_PRESET.1), "card {index}: the callout keeps its preset: {:?}", card.fills);
    } else {
      assert_eq!(card.strokes_in(brand), vec![100, 200], "card {index}: the outline at 1 pt, the swatch at its 2 pt, in {brand}");
      assert!(card.strokes_in("#000000").is_empty(), "card {index}: no fallback border");
      assert!(card.fills.contains(*brand) && !card.fills.contains(CALLOUT_PRESET.0), "card {index}: the callout's rule in {brand}, not its preset: {:?}", card.fills);
    }
  }
}

// Every color is missing or unreadable in the No colors sample: each property prints its own (the swatch's fill and
// border, the callout's preset, the cells' fills, each line its own color) and none of the Brands colors shows.
#[test]
fn prints_every_property_in_its_own_color_when_the_data_gives_none() {
  let brands = document_paints(&color_folder("brands.json"));
  let none = document_paints(&color_folder("no-colors.json"));
  for fill in ["#ffd8a8", "#a0c4ff", "#1c71d8", "#c01c28", "#26a269", "#2f6b4f1f", "#aabbcc"] {
    assert!(brands.fills.contains(fill), "Brands fills with {fill}: {:?}", brands.fills);
    assert!(!none.fills.contains(fill), "No colors never fills with {fill}");
  }
  for fill in ["#eeeeee", "#f4f4f4", "#fafafa"] {
    assert!(none.fills.contains(fill), "No colors keeps the fill {fill} of its own: {:?}", none.fills);
  }
  // The paper table's lines per paper, in its color, and the accent table's every line in the sheet's accent.
  for (paint, width) in [("#ffd8a8", 50), ("#a0c4ff", 50), ("#1c71d8", 50), ("#1c71d8", 100)] {
    assert!(brands.strokes.contains(&(paint.to_string(), width)), "Brands draws a line {paint} at {width}: {:?}", brands.strokes);
  }
  assert!(none.strokes.iter().all(|(paint, _)| !["#ffd8a8", "#a0c4ff", "#1c71d8", "#2f6b4f", "#1a5fb4"].contains(&paint.as_str())), "No colors draws in no data color: {:?}", none.strokes);
}

// ####################
// # THE VALUE PROBE
// ####################

// The probe prints, for each hostile value, the color `color-at` reads (as `to-hex()` writes it) and whether
// `image-path-at` takes it as a path; dataValues.ts gave the same answers, written as expected.txt.
#[test]
fn reads_every_hostile_value_as_the_typescript_rules_do() {
  let expected = std::fs::read_to_string(gate_folder("data-values").join("expected.txt")).expect("the answers are readable");
  let expected: Vec<&str> = expected.lines().collect();
  let printed: Vec<String> = page_lines(&compiled(&gate_folder("data-values"), "probe.typ", &[])).into_iter().flatten().collect();
  assert_eq!(printed.len(), expected.len(), "one line per value: {printed:?}");
  for (line, answer) in printed.iter().zip(&expected) {
    assert_eq!(line, answer, "the page and dataValues.ts agree");
  }
}

// ####################
// # IMAGES FROM DATA
// ####################

const LOGO_SHEET: &str = "logo-sheet.typ";

/// The pixel sizes of the logo sheet's images, each telling which file printed: the PNG logo, the SVG logo, the
/// poster, and the gray image every bound image falls back to.
const LOGO_PNG: (i64, i64) = (4, 2);
const LOGO_SVG: (i64, i64) = (10, 5);
const POSTER: (i64, i64) = (2, 4);
const FALLBACK: (i64, i64) = (3, 3);

/// What Spring fair prints: the poster; the two held logos, then the fallback for each of the ten values that name
/// no file (null, empty, a step out, a device name, a drive, a URL, a backslash, absent, a number, a trailing
/// space); the photos' poster and PNG logo, the fallback for a number and a device name.
fn spring_images() -> BTreeMap<(i64, i64), usize> {
  BTreeMap::from([(LOGO_PNG, 2), (LOGO_SVG, 1), (POSTER, 2), (FALLBACK, 12)])
}

/// How many times each image size is drawn, on every page.
fn image_sizes(document: &PagedDocument) -> BTreeMap<(i64, i64), usize> {
  fn walk(frame: &Frame, found: &mut BTreeMap<(i64, i64), usize>) {
    for (_, item) in frame.items() {
      match item {
        FrameItem::Group(group) => walk(&group.frame, found),
        FrameItem::Image(image, _, _) => *found.entry((image.width().round() as i64, image.height().round() as i64)).or_default() += 1,
        _ => {}
      }
    }
  }
  let mut found = BTreeMap::new();
  for page in document.pages() {
    walk(&page.frame, &mut found);
  }
  found
}

/// The logo sheet's preview compiled by the app, its data replaced by a sample of the Folder when given: the
/// rasters it names are registered first from the Folder's files (assets.json), as the asset table sends them.
fn logo_sheet_preview(sample_name: Option<&str>) -> PagedDocument {
  let root = gate_folder("images");
  let assets: BTreeMap<String, String> = serde_json::from_str(&std::fs::read_to_string(root.join("assets.json")).expect("the asset list is readable")).expect("the asset list reads");
  for (path, file) in &assets {
    crate::typst_compile::register_asset(path, std::fs::read(root.join(file)).expect("an asset file is readable")).expect("the asset registers");
  }
  let mut files = source_files(&part("images", "preview"));
  if let Some(name) = sample_name {
    let file = files.iter_mut().find(|file| file.path == "/data.json").expect("the bundle holds its data");
    file.text = std::fs::read_to_string(part("images", "folder").join("samples").join(name)).expect("the sample is readable");
  }
  compile_bundle_for_tests(&files).unwrap_or_else(|errors| panic!("the app compiles the logo sheet's preview: {errors:?}"))
}

fn logo_folder(sample_name: &str) -> PagedDocument {
  compiled(&part("images", "folder"), LOGO_SHEET, &[("data", &format!("samples/{sample_name}"))])
}

// The Folder compiles from its default data and from each sample whose paths name files it holds. A well-formed path
// to a file it does not hold stops the compile with "file not found" (the documented limit: Typst cannot test
// whether a file exists), the error landing on the call of the node reading it.
#[test]
fn compiles_the_logo_sheet_from_each_sample_and_stops_on_a_missing_file() {
  let root = part("images", "folder");
  assert_eq!(page_lines(&compiled(&root, LOGO_SHEET, &[])), page_lines(&logo_folder("spring-fair.json")), "the default data is Spring fair");
  logo_folder("no-images.json");
  let (output, _) = stock_compile(&root, LOGO_SHEET, &[("data", "samples/missing-logo.json")]);
  let errors = output.expect_err("a path to a missing file stops the compile");
  assert!(errors.iter().any(|error| error.contains("file not found")), "the compile names the missing file: {errors:?}");
}

// Every form prints the same images from Spring fair: the Folder reading the files beside it, the Single .typ alone
// from the images it embeds, the Single .typ without its sample from the folder's files, and the preview from the
// compiler's store. Each value that names no file prints the gray fallback; the poster, with none of its own, prints
// nothing where the data names none.
#[test]
fn prints_each_image_the_data_names_and_the_fallback_for_every_other_value() {
  assert_eq!(image_sizes(&logo_folder("spring-fair.json")), spring_images(), "the Folder");
  assert_eq!(image_sizes(&compiled(&part("images", "single"), LOGO_SHEET, &[])), spring_images(), "the Single .typ alone");
  let root = folder_copy("images/folder", "single-input");
  std::fs::copy(part("images", "single-input").join(LOGO_SHEET), root.join("input.typ")).expect("the source is copied");
  assert_eq!(image_sizes(&compiled(&root, "input.typ", &[("data", "samples/spring-fair.json")])), spring_images(), "the Single .typ without its sample");
  std::fs::copy(part("images", "single").join(LOGO_SHEET), root.join("embedded.typ")).expect("the source is copied");
  assert_eq!(image_sizes(&compiled(&root, "embedded.typ", &[("data", "samples/spring-fair.json")])), spring_images(), "the Single .typ given data reads the folder");
  assert_eq!(image_sizes(&logo_sheet_preview(None)), spring_images(), "the preview");
  assert_eq!(image_sizes(&logo_folder("no-images.json")), BTreeMap::from([(FALLBACK, 2)]), "No images: each logo frame its fallback, the poster nothing");
}

// The preview is lenient: a path no sample image holds prints the fallback for that copy alone, and every other
// copy prints its own.
#[test]
fn the_preview_prints_the_fallback_for_a_path_no_sample_image_holds() {
  assert_eq!(image_sizes(&logo_sheet_preview(Some("missing-logo.json"))), BTreeMap::from([(LOGO_PNG, 1), (FALLBACK, 1)]));
  assert_eq!(image_sizes(&logo_sheet_preview(Some("no-images.json"))), BTreeMap::from([(FALLBACK, 2)]));
}

/// The pixel sizes of the Inline images sample's data URIs, each drawn through an SVG pointing at it, sized by the
/// image it holds: PNG, JPEG, GIF, WebP and SVG.
const PNG_URI: (i64, i64) = (5, 2);
const JPEG_URI: (i64, i64) = (6, 3);
const GIF_URI: (i64, i64) = (7, 2);
const WEBP_URI: (i64, i64) = (8, 3);
const SVG_URI: (i64, i64) = (9, 2);

/// What Inline images prints: the poster from its SVG data URI; a logo for each raster type, then the fallback for
/// each of the seven data URIs it does not draw (jpg, bmp, a type in upper case, text, no base64 marker, an empty
/// payload, a trailing space); the photos' PNG data URI, the poster's path and the SVG data URI.
fn inline_images() -> BTreeMap<(i64, i64), usize> {
  BTreeMap::from([(PNG_URI, 2), (JPEG_URI, 1), (GIF_URI, 1), (WEBP_URI, 1), (SVG_URI, 2), (POSTER, 1), (FALLBACK, 7)])
}

// A data URI is drawn the same in every form: the Folder, the Single .typ given the data (with or without its own
// sample) and the preview. It never reads as a file, so none stops the compile.
#[test]
fn prints_each_image_a_data_uri_carries_in_every_form() {
  assert_eq!(image_sizes(&logo_folder("inline-images.json")), inline_images(), "the Folder");
  let root = folder_copy("images/folder", "single-inline");
  std::fs::copy(part("images", "single-input").join(LOGO_SHEET), root.join("input.typ")).expect("the source is copied");
  assert_eq!(image_sizes(&compiled(&root, "input.typ", &[("data", "samples/inline-images.json")])), inline_images(), "the Single .typ without its sample");
  std::fs::copy(part("images", "single").join(LOGO_SHEET), root.join("embedded.typ")).expect("the source is copied");
  assert_eq!(image_sizes(&compiled(&root, "embedded.typ", &[("data", "samples/inline-images.json")])), inline_images(), "the Single .typ given data");
  assert_eq!(image_sizes(&logo_sheet_preview(Some("inline-images.json"))), inline_images(), "the preview");
}

#[test]
fn the_logo_sheet_preview_lays_out_every_glyph_where_the_export_does() {
  assert_eq!(glyph_places(&logo_sheet_preview(None)), glyph_places(&logo_folder("spring-fair.json")));
}

// ####################
// # TREES
// ####################

// The tree invoice of scene 15 and its variants (treeGate.test.ts): one table range walking a tree of lines. Each
// folder's twin.json holds what the TypeScript twin (ruleEvaluation.ts) says each sample prints; the pages read back
// from the stock compile and the app's preview must say the same, line for line, trail for trail. A tree printing
// open rows prints them again at the top of the pages their sub-lines continue on: those repeats are the same lines
// again (their outline and label, no value), never new ones.

const TREE_CASES: [&str; 12] = [
  "tree-invoice",
  "tree-hidden-and-filtered",
  "tree-filter-and-rule",
  "tree-empty-null",
  "tree-deep",
  "tree-fr",
  "tree-sweep-keep",
  "tree-sweep-plain",
  "tree-sweep-open",
  "tree-sweep-open-only",
  "tree-no-strokes",
  "tree-numbering",
];

/// The levels whose open rows repeat: depth 0 to 2 (treeBinding.ts TREE_OPEN_DEPTH_CAP).
const OPEN_DEPTH_CAP: usize = 3;

/// One printed line as the twin gives it: its copy label's trail, its outline, its label.
type TwinRow = (String, String, String);

/// What the twin says about one case.
struct Twin {
  table:    String,
  header:   String,
  source:   String,
  active:   String,
  columns:  usize,
  /// The Typst pattern a built-in numbering writes the outline in; none for rules per level.
  pattern:  Option<String>,
  /// The page-break keeps: a parent kept with its first sub-line, and the open rows printed again.
  keep:     bool,
  open:     bool,
  /// Per sample file: the printed lines, and the labels that never print.
  samples:  Vec<(String, Vec<TwinRow>, Vec<String>)>,
  outlines: Vec<(Vec<u64>, String)>,
  /// For rules per level: the Typst source printing each of `outlines` between bars, one line each.
  probe:    Option<String>,
}

fn twin(case: &str) -> Twin {
  let text = std::fs::read_to_string(gate_folder(case).join("twin.json")).expect("the twin is readable");
  let value: serde_json::Value = serde_json::from_str(&text).expect("the twin is JSON");
  let text_of = |value: &serde_json::Value| value.as_str().expect("a string").to_string();
  let samples = value["samples"]
    .as_object()
    .expect("the samples")
    .iter()
    .map(|(name, sample)| {
      let rows = sample["rows"].as_array().expect("the rows").iter().map(|row| (text_of(&row[0]), text_of(&row[1]), text_of(&row[2]))).collect();
      let absent = sample["absent"].as_array().expect("the absent labels").iter().map(text_of).collect();
      (name.clone(), rows, absent)
    })
    .collect();
  let outlines = value["outlines"]
    .as_array()
    .expect("the outlines")
    .iter()
    .map(|probe| (probe[0].as_array().expect("the numbers").iter().map(|number| number.as_u64().expect("a number")).collect(), text_of(&probe[1])))
    .collect();
  Twin {
    table: text_of(&value["table"]),
    header: text_of(&value["header"]),
    source: text_of(&value["source"]),
    active: text_of(&value["active"]),
    columns: value["columns"].as_u64().expect("the column count") as usize,
    pattern: value["pattern"].as_str().map(str::to_string),
    keep: value["keeps"]["withFirstChild"].as_bool().unwrap_or(true),
    open: value["keeps"]["repeatOpen"].as_bool().unwrap_or(false),
    samples,
    outlines,
    probe: value["probe"].as_str().map(str::to_string),
  }
}

fn tree_folder(case: &str, twin: &Twin, sample_name: &str) -> PagedDocument {
  compiled(&part(case, "folder"), &twin.source, &[("data", &format!("samples/{sample_name}"))])
}

/// A case's preview through the app's compile, a sample of its own Folder as the data.
fn tree_preview(case: &str, sample_name: &str) -> PagedDocument {
  let data = std::fs::read_to_string(part(case, "folder").join("samples").join(sample_name)).expect("the sample is readable");
  app_preview(case, Some(data))
}

/// Whether a page line is the printed line: its outline, its label when it has one, then its other cells. A level
/// numbered with no number prints no outline, so its line starts with the label.
fn starts_row(line: &str, outline: &str, label: &str) -> bool {
  let start = repeat_text(outline, label);
  line == start || line.starts_with(&format!("{start} | "))
}

/// The text a line's repeat prints: its outline and its label, without its values.
fn repeat_text(outline: &str, label: &str) -> String {
  if label.is_empty() || outline.is_empty() {
    format!("{outline}{label}")
  } else {
    format!("{outline} | {label}")
  }
}

/// The lines whose open rows print again above `rows[position]` when it opens a page: its ancestors (the lines whose
/// trail its own starts with) at a depth below the cap, outermost first.
fn open_ancestors(rows: &[TwinRow], position: usize) -> Vec<usize> {
  let trail: Vec<&str> = rows[position].0.split('.').collect();
  (0..position)
    .filter(|&other| {
      let outer: Vec<&str> = rows[other].0.split('.').collect();
      outer.len() < trail.len() && outer.len() <= OPEN_DEPTH_CAP && trail[..outer.len()] == outer[..]
    })
    .collect()
}

/// Holds the tree's lines on the pages to the twin's: the first right after the header, each next one on the line
/// after it, or right after the header the next page repeats, below the open rows repeated there.
fn assert_rows(pages: &[Vec<String>], twin: &Twin, rows: &[TwinRow], context: &str) {
  let header = find_line(pages, |line| line == twin.header).unwrap_or_else(|| panic!("{context}: the header prints:\n{}", page_text(pages)));
  let (mut page, mut index) = header;
  for (position, (_, outline, label)) in rows.iter().enumerate() {
    index += 1;
    if index < pages[page].len() && starts_row(&pages[page][index], outline, label) {
      continue;
    }
    page += 1;
    let repeated = pages.get(page).and_then(|lines| lines.iter().position(|line| *line == twin.header));
    index = repeated.unwrap_or_else(|| panic!("{context}: {outline} {label:?} follows the line before it:\n{}", page_text(pages))) + 1;
    if twin.open {
      for ancestor in open_ancestors(rows, position) {
        let (_, outer, outer_label) = &rows[ancestor];
        assert_eq!(
          pages[page].get(index),
          Some(&repeat_text(outer, outer_label)),
          "{context}: the open row {outer} repeats above {outline} on page {}:\n{}",
          page + 1,
          page_text(pages)
        );
        index += 1;
      }
    }
    assert!(
      pages[page].get(index).is_some_and(|line| starts_row(line, outline, label)),
      "{context}: {outline} {label:?} opens page {}:\n{}",
      page + 1,
      page_text(pages)
    );
  }
  if rows.is_empty() {
    assert_eq!(pages[header.0].get(header.1 + 1), None, "{context}: no line follows the header:\n{}", page_text(pages));
  }
}

/// The trails of a table's copy labels in the order they are first met, and how many groups each labels.
fn tree_trails(document: &PagedDocument, table: &str) -> (Vec<String>, BTreeMap<String, usize>) {
  let prefix = format!("rep-{table}-");
  let mut order = Vec::new();
  let mut counts = BTreeMap::new();
  for label in copy_labels(document) {
    if let Some(trail) = label.strip_prefix(&prefix) {
      if !counts.contains_key(trail) {
        order.push(trail.to_string());
      }
      *counts.entry(trail.to_string()).or_insert(0) += 1;
    }
  }
  (order, counts)
}

#[test]
fn compiles_each_tree_folder_from_its_default_data_from_each_sample_and_alone() {
  for case in TREE_CASES {
    let twin = twin(case);
    let default = page_lines(&compiled(&part(case, "folder"), &twin.source, &[]));
    assert_eq!(default, page_lines(&tree_folder(case, &twin, &twin.active)), "{case}: the default data is the active sample");
    for (sample_name, _, _) in &twin.samples {
      tree_folder(case, &twin, sample_name);
    }
    assert_eq!(page_lines(&compiled(&part(case, "single"), &twin.source, &[])), default, "{case}: the Single .typ prints the active sample");
  }
}

// Risk N4: the emitted walk and the TypeScript flatten are twins. Every line the twin prints prints, in its order,
// with its outline; every label it leaves out stays out; the preview labels each line by the twin's trail.
#[test]
fn prints_every_tree_line_the_typescript_twin_prints_in_its_order_with_its_outline() {
  for case in TREE_CASES {
    let twin = twin(case);
    for (sample_name, rows, absent) in &twin.samples {
      let context = format!("{case} {sample_name}");
      let pages = page_lines(&tree_folder(case, &twin, sample_name));
      assert_rows(&pages, &twin, rows, &context);
      for label in absent {
        assert!(!page_text(&pages).contains(label.as_str()), "{context}: {label:?} does not print:\n{}", page_text(&pages));
      }
      let preview = tree_preview(case, sample_name);
      assert_rows(&page_lines(&preview), &twin, rows, &format!("{context} (preview)"));
      let (order, counts) = tree_trails(&preview, &twin.table);
      let trails: Vec<String> = rows.iter().map(|(trail, _, _)| trail.clone()).collect();
      assert_eq!(order, trails, "{context}: the preview labels each line by the twin's trail, in order");
      // An open row repeated on a later page prints every cell again, labeled by the same trail.
      let per_cell = |groups: usize| if twin.open { groups > 0 && groups.is_multiple_of(twin.columns) } else { groups == twin.columns };
      assert!(counts.values().all(|&groups| per_cell(groups)), "{context}: one labeled block per cell and print: {counts:?}");
    }
  }
}

#[test]
fn no_copy_label_reaches_an_exported_tree_page_and_the_labels_move_no_glyph() {
  for case in TREE_CASES {
    let twin = twin(case);
    for (sample_name, _, _) in &twin.samples {
      let export = tree_folder(case, &twin, sample_name);
      assert_eq!(copy_labels(&export), Vec::<String>::new(), "{case} {sample_name}: the export carries no copy label");
      let root = folder_copy(&format!("{case}/preview"), &format!("tree-glyphs-{}", sample_name.trim_end_matches(".json")));
      std::fs::copy(part(case, "folder").join("samples").join(sample_name), root.join("data.json")).expect("the data is copied");
      let preview = compiled(&root, "main.typ", &[]);
      assert_eq!(glyph_places(&preview), glyph_places(&export), "{case} {sample_name}: the preview lays out every glyph where the export does");
    }
  }
}

#[test]
fn typst_writes_every_outline_the_way_the_twin_does() {
  for case in ["tree-invoice", "tree-fr", "tree-numbering"] {
    let twin = twin(case);
    // Rules per level print through the twin's own probe, each outline between bars (an outline may be empty).
    let (source, expected): (String, Vec<String>) = match (&twin.probe, &twin.pattern) {
      (Some(probe), _) => (probe.clone(), twin.outlines.iter().map(|(_, text)| format!("|{text}|")).collect()),
      (None, Some(pattern)) => {
        let probes: Vec<String> = twin
          .outlines
          .iter()
          .map(|(numbers, _)| format!("#block(numbering({pattern:?}, {}))", numbers.iter().map(u64::to_string).collect::<Vec<_>>().join(", ")))
          .collect();
        (format!("#set page(width: 12cm, height: auto)\n{}\n", probes.join("\n")), twin.outlines.iter().map(|(_, text)| text.clone()).collect())
      }
      (None, None) => panic!("{case}: the twin names a pattern or carries a probe"),
    };
    let document = compile_bundle_for_tests(&[SourceFile { path: "/main.typ".to_string(), text: source }]).expect("the probes compile");
    let printed: Vec<String> = page_lines(&document).concat();
    assert_eq!(printed, expected, "{case}: Typst's numbering and the twin's outline agree");
  }
}

// Typst stops a `while` loop after 10000 turns; the walk takes its lines in batches, so a tree may print more.
#[test]
fn walks_a_tree_of_more_lines_than_a_while_loop_turns() {
  let lines: Vec<serde_json::Value> = (0..3000)
    .map(|index| serde_json::json!({ "label": format!("Line {index}"), "sub_lines": [{ "label": "a" }, { "label": "b", "sub_lines": [{ "label": "c" }] }] }))
    .collect();
  let mut files = preview_files("tree-deep", Some(serde_json::json!({ "lines": lines }).to_string()));
  let main = files.iter_mut().find(|file| file.path == "/main.typ").expect("the bundle holds its main source");
  main.text = [
    "#import \"/press.typ\": *",
    "#let walked = tree-rows(rows(\"lines\"), key: \"sub_lines\", open-depth: 3, keep: true, keep-last: true)",
    "#walked.len() #walked.last().number.map(str).join(\".\") #walked.map(entry => entry.chain).sum() #walked.filter(entry => entry.open).len()",
  ]
  .join("\n");
  let document = compile_bundle_for_tests(&files).unwrap_or_else(|errors| panic!("the walk compiles: {errors:?}"));
  // Every line is a run of its own (each top-level line and its sub-line b are open rows), plus the row after the tree.
  assert_eq!(page_lines(&document).concat(), vec!["12000 3000.2.1 12001 6000".to_string()]);
}

#[test]
fn indents_each_level_one_step_up_to_level_six() {
  let twin = twin("tree-deep");
  let runs = styled_lines(&tree_folder("tree-deep", &twin, "deep-scope.json"));
  let start = |text: &str| runs.iter().flatten().flatten().find(|run| run.text == text).map(|run| run.x).unwrap_or_else(|| panic!("{text} prints"));
  let step = 5.0 * 72.0 / 25.4;
  for (outer, inner) in [("Display stand", "Frame"), ("Frame", "Timber"), ("Oak battens", "Finishing"), ("Finishing", "Sanding")] {
    assert!((start(inner) - start(outer) - step).abs() < 0.01, "{inner} is one step in from {outer}");
  }
  // Level 6 (Sanding, Oiling) is the cap: levels 7 and 8 print at its indent.
  for deeper in ["First coat", "Second coat", "Dilution test"] {
    assert!((start(deeper) - start("Sanding")).abs() < 0.01, "{deeper} prints at level 6's indent");
  }
}

#[test]
fn prints_the_top_level_in_bold_and_a_flat_table_with_its_level_and_outline() {
  let invoice = twin("tree-invoice");
  let runs = styled_lines(&tree_folder("tree-invoice", &invoice, "march-invoice.json"));
  let weight = |text: &str| runs.iter().flatten().flatten().find(|run| run.text == text).map(|run| run.weight).unwrap_or_else(|| panic!("{text} prints"));
  assert!(weight("Slipcases") > weight("Assembly"), "the top level prints in bold, the levels below it not");

  let rules = twin("tree-hidden-and-filtered");
  let document = tree_folder("tree-hidden-and-filtered", &rules, "full-order.json");
  let pages = page_lines(&document);
  for line in ["1 | 1 | 1 | Guest books, bound", "2 | 1 | 2 | Slipcases", "6 | 1 | 6 | Delivery"] {
    assert_eq!(count_lines(&pages, line), 1, "the flat table prints {line:?}:\n{}", page_text(&pages));
  }
  let fills: Vec<String> = styled_lines(&document).iter().flatten().flatten().filter(|run| run.text == "2.1").map(|run| run.fill.clone()).collect();
  assert_eq!(fills, vec!["#b3261e".to_string()], "the outline 2.1 prints in red, by a rule on the outline");

  // Under rules per level the rule on the outline still tests the decimal path: 2 and 2.1 print in red as Art. 2 and 2-A.
  let numbered = twin("tree-numbering");
  let runs = styled_lines(&tree_folder("tree-numbering", &numbered, "march-invoice.json"));
  let fill = |text: &str| runs.iter().flatten().flatten().find(|run| run.text == text).map(|run| run.fill.clone()).unwrap_or_else(|| panic!("{text} prints"));
  for outline in ["Art. 2", "2-A"] {
    assert_eq!(fill(outline), "#b3261e", "the line {outline} prints in red, by the rule on its path");
  }
  for outline in ["Art. 1", "1-A", "2-B"] {
    assert_ne!(fill(outline), "#b3261e", "the line {outline} keeps its ink");
  }
}

// ####################
// # PAGE-BREAK KEEPS
// ####################

// TR4: the sweep's tree (64 lines on 6 levels, two chains to the full depth, lines left out at every level, top-level
// leaves after subtrees, a total row after the tree) compiled with the page height stepped over 40 values, each
// height its own pages in one compile. Every page is read back: no line lost or printed twice in full, no line with
// sub-lines ending a page with its first sub-line on the next, the total row never opening a page, nothing below the
// page body, and the rows repeated at the top of a continued page exactly the open ancestors (depth < 3) of the first
// line printed there, in lighter ink and without their values.

/// The sweep folders, each with the keeps its twin names.
const SWEEP_CASES: [&str; 4] = ["tree-sweep-keep", "tree-sweep-plain", "tree-sweep-open", "tree-sweep-open-only"];

/// The page heights stepped over, in points: the smallest still holds the header, three repeated open rows and a
/// kept run of six lines with the total row.
const SWEEP_HEIGHTS: std::ops::Range<u32> = 30..70;
const SWEEP_STEP: u32 = 10;

/// The sweep master's margins, all round (invoiceTreeDocument.ts SWEEP_MARGIN_MM).
const SWEEP_MARGIN: f64 = 10.0 * 72.0 / 25.4;

const SWEEP_TOTAL: &str = "Total due";

/// One line of a page of the sweep: a tree line printed in full, its repeat (outline and label only), the total row.
#[derive(Clone, Debug, PartialEq)]
enum SweepLine {
  Full(String, String),
  Repeat(String, String),
  Total,
}

/// What a sweep variant did over all its heights.
#[derive(Debug, Default)]
struct SweepStats {
  layouts:         usize,
  breaks:          usize,
  lost_or_doubled: usize,
  orphans:         usize,
  total_alone:     usize,
  repeated_rows:   usize,
  wrong_repeats:   usize,
  below_body:      usize,
}

/// The case's Folder source with its page given each height in turn, each height opening its pages with a marker
/// line; the open-row keys carry the height, so each copy of the table tells its own first prints.
/// `copy` names the test's own folder copy, so tests running in parallel never write one another's sweep.
fn sweep_source(case: &str, copy: &str, twin: &Twin, heights: impl Iterator<Item = (f64, f64)>) -> PathBuf {
  let root = folder_copy(&format!("{case}/folder"), copy);
  let source = std::fs::read_to_string(root.join(&twin.source)).expect("the source is readable");
  let (head, rest) = source.split_once("#set page(").expect("the source sets its page");
  let (page, body) = rest.split_once('\n').expect("the page line ends");
  let key = format!("\"tree-open-{}-\"", twin.table);
  let mut sweep = head.to_string();
  for (width, height) in heights {
    let sized = page.replace("paper: \"a5\"", &format!("width: {width}pt, height: {height}pt"));
    let keyed = body.replace(&key, &format!("\"tree-open-{}-h{height}-\"", twin.table));
    sweep.push_str(&format!("#set page({sized}\n#text(size: 6pt)[SWEEP {height}]\n{keyed}\n"));
  }
  std::fs::write(root.join("sweep.typ"), sweep).expect("the sweep is written");
  root
}

/// A page's lines of the tree table after its header.
fn sweep_lines(lines: &[String], twin: &Twin) -> Vec<SweepLine> {
  let start = lines.iter().position(|line| *line == twin.header).map_or(lines.len(), |index| index + 1);
  lines[start..]
    .iter()
    .filter_map(|line| {
      if line == SWEEP_TOTAL {
        return Some(SweepLine::Total);
      }
      let fields: Vec<&str> = line.split(" | ").collect();
      match fields.as_slice() {
        [outline, label] => Some(SweepLine::Repeat((*outline).to_string(), (*label).to_string())),
        [outline, label, _] => Some(SweepLine::Full((*outline).to_string(), (*label).to_string())),
        _ => None,
      }
    })
    .collect()
}

/// Reads one sweep compile back, page by page and height by height, against the twin's lines.
fn sweep_stats(document: &PagedDocument, twin: &Twin, rows: &[TwinRow]) -> SweepStats {
  let order: Vec<(String, String)> = rows.iter().map(|(_, outline, label)| (outline.clone(), label.clone())).collect();
  let position = |outline: &str, label: &str| order.iter().position(|(other, other_label)| other == outline && other_label == label);
  let has_children = |at: usize| {
    let trail = format!("{}.", rows[at].0);
    rows.iter().any(|(other, _, _)| other.starts_with(&trail))
  };
  let pages = page_lines(document);
  let runs = styled_lines(document);
  let mut stats = SweepStats::default();
  let mut instances: Vec<Vec<usize>> = Vec::new();
  for (index, lines) in pages.iter().enumerate() {
    if lines.first().is_some_and(|line| line.starts_with("SWEEP ")) {
      instances.push(Vec::new());
    }
    instances.last_mut().expect("the first page opens a height").push(index);
    let bottom = document.pages()[index].frame.height().to_pt() - SWEEP_MARGIN;
    stats.below_body += runs[index].iter().flatten().filter(|run| run.y > bottom + 0.01).count();
  }
  stats.layouts = instances.len();
  for instance in &instances {
    let mut firsts = Vec::new();
    for (page_index, &page) in instance.iter().enumerate() {
      let body = sweep_lines(&pages[page], twin);
      let leading: Vec<(String, String)> = body
        .iter()
        .map_while(|line| match line {
          SweepLine::Repeat(outline, label) => Some((outline.clone(), label.clone())),
          _ => None,
        })
        .collect();
      let repeats = body.iter().filter(|line| matches!(line, SweepLine::Repeat(..))).count();
      stats.repeated_rows += repeats;
      if repeats != leading.len() {
        stats.wrong_repeats += 1;
      }
      let first = body.iter().find(|line| !matches!(line, SweepLine::Repeat(..)));
      if page_index == 0 {
        stats.wrong_repeats += usize::from(!leading.is_empty());
      } else {
        stats.breaks += 1;
        let wanted: Vec<(String, String)> = match first {
          Some(SweepLine::Full(outline, label)) if twin.open => position(outline, label)
            .map(|at| open_ancestors(rows, at).into_iter().map(|ancestor| order[ancestor].clone()).collect())
            .unwrap_or_default(),
          _ => Vec::new(),
        };
        stats.wrong_repeats += usize::from(leading != wanted);
        stats.total_alone += usize::from(first == Some(&SweepLine::Total));
      }
      let full: Vec<(String, String)> = body
        .iter()
        .filter_map(|line| match line {
          SweepLine::Full(outline, label) => Some((outline.clone(), label.clone())),
          _ => None,
        })
        .collect();
      if page_index + 1 < instance.len() {
        if let Some((outline, label)) = full.last() {
          stats.orphans += usize::from(position(outline, label).is_some_and(has_children));
        }
      }
      firsts.extend(full);
    }
    stats.lost_or_doubled += usize::from(firsts != order);
  }
  stats
}

#[test]
fn keeps_each_parent_with_its_first_sub_line_and_repeats_the_open_rows_at_every_height() {
  for case in SWEEP_CASES {
    let twin = twin(case);
    let (_, rows, _) = &twin.samples[0];
    let heights = SWEEP_HEIGHTS.map(|step| (148.0 * 72.0 / 25.4, f64::from(step * SWEEP_STEP)));
    let root = sweep_source(case, "sweep", &twin, heights);
    let started = std::time::Instant::now();
    let document = compiled(&root, "sweep.typ", &[("data", &format!("samples/{}", twin.samples[0].0))]);
    let elapsed = started.elapsed();
    let stats = sweep_stats(&document, &twin, rows);
    println!("{case}: {stats:?}, {} pages in {elapsed:?}", document.pages().len());
    assert_eq!(stats.layouts, SWEEP_HEIGHTS.len(), "{case}: every height lays out");
    assert!(stats.breaks >= SWEEP_HEIGHTS.len(), "{case}: every height breaks the table at least once: {stats:?}");
    assert_eq!(stats.lost_or_doubled, 0, "{case}: every line prints once in full, in order: {stats:?}");
    assert_eq!(stats.below_body, 0, "{case}: nothing lays out below the page body: {stats:?}");
    assert_eq!(stats.wrong_repeats, 0, "{case}: the repeated rows are the open ancestors of the line after them: {stats:?}");
    if twin.keep {
      assert_eq!(stats.orphans, 0, "{case}: no line with sub-lines ends a page: {stats:?}");
      assert_eq!(stats.total_alone, 0, "{case}: the total row never opens a page: {stats:?}");
    }
    if !twin.keep && !twin.open {
      // The old breaks: the same tree without the keeps leaves parents at the foot of a page.
      assert!(stats.orphans > 0, "{case}: without the keeps a parent ends a page: {stats:?}");
    }
    assert_eq!(stats.repeated_rows > 0, twin.open, "{case}: open rows repeat only when the tree asks: {stats:?}");
  }
}

#[test]
fn repeats_an_open_row_in_lighter_ink_without_its_values() {
  let twin = twin("tree-sweep-open");
  let root = sweep_source("tree-sweep-open", "sweep-ink", &twin, [(148.0 * 72.0 / 25.4, 300.0)].into_iter());
  let document = compiled(&root, "sweep.typ", &[("data", &format!("samples/{}", twin.samples[0].0))]);
  let lines: Vec<Vec<Vec<StyledRun>>> = styled_lines(&document);
  let mut repeats = 0;
  for (page, page_runs) in lines.iter().enumerate().skip(1) {
    for line in page_runs {
      let text = line_text(line);
      let fields: Vec<&str> = text.split(" | ").collect();
      if fields.len() != 2 || !fields[1].starts_with('L') {
        continue;
      }
      let label = line.iter().find(|run| run.text == fields[1]).expect("a repeat prints its label");
      let first = lines[..page].iter().flatten().flatten().find(|run| run.text == label.text).expect("the line printed in full before");
      assert_ne!(label.fill, first.fill, "page {}: {} repeats in lighter ink", page + 1, label.text);
      repeats += 1;
    }
  }
  assert!(repeats > 0, "the open rows repeat at 300 pt");
}

/// Whether a cell is a label of the chain: D and its depth.
fn is_chain_label(text: &str) -> bool {
  text.len() > 1 && text.starts_with('D') && text[1..].chars().all(|character| character.is_ascii_digit())
}

// The deepest tree Typst reads (127 JSON levels hold 62 levels of lines): kept in runs of six, the top three levels
// repeated, every line prints once in full, in order.
#[test]
fn prints_every_line_of_a_62_deep_chain_once_in_order() {
  let mut chain = serde_json::json!({ "label": "D61", "qty": 1, "total": 12.5, "sub_lines": [] });
  for depth in (0..61).rev() {
    chain = serde_json::json!({ "label": format!("D{depth}"), "qty": 1, "total": 12.5, "sub_lines": [chain] });
  }
  for case in ["tree-sweep-keep", "tree-sweep-open"] {
    let twin = twin(case);
    // A short page breaks the chain many times; it is tall enough for the three open rows repeated above a kept run of six,
  // each of two lines, since an outline of more than 32 parts wraps in its column.
    let root = sweep_source(case, "sweep-chain", &twin, [(1400.0, 480.0)].into_iter());
    std::fs::write(root.join("chain.json"), serde_json::json!({ "lines": [chain] }).to_string()).expect("the chain is written");
    let document = compiled(&root, "sweep.typ", &[("data", "chain.json")]);
    let pages = page_lines(&document);
    let mut full = Vec::new();
    let mut repeated = Vec::new();
    for line in pages.iter().flatten() {
      let fields: Vec<&str> = line.split(" | ").collect();
      match fields.as_slice() {
        [_, label, _] if is_chain_label(label) => full.push((*label).to_string()),
        [_, label] if is_chain_label(label) => repeated.push((*label).to_string()),
        _ => {}
      }
    }
    let expected: Vec<String> = (0..62).map(|depth| format!("D{depth}")).collect();
    assert_eq!(full, expected, "{case}: every line of the chain prints once in full, in order:\n{}", page_text(&pages));
    assert!(pages.len() > 4, "{case}: the chain runs over many pages");
    if twin.open {
      assert!(!repeated.is_empty() && repeated.iter().all(|label| ["D0", "D1", "D2"].contains(&label.as_str())), "{case}: only the top three levels repeat: {repeated:?}");
    } else {
      assert!(repeated.is_empty(), "{case}: nothing repeats: {repeated:?}");
    }
    let bottom = |index: usize| document.pages()[index].frame.height().to_pt() - SWEEP_MARGIN;
    let below = styled_lines(&document).iter().enumerate().map(|(index, page)| page.iter().flatten().filter(|run| run.y > bottom(index) + 0.01).count()).sum::<usize>();
    assert_eq!(below, 0, "{case}: nothing lays out below the page body");
  }
}
