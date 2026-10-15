// The repeating group run as a developer runs it and as the app previews it: the exhibitor guide (a
// Repeat of cards, then a grid row repeated over the papers) and its variants, written by repeatGate.test.ts. Each
// Folder export compiles on a stand-in for the stock `typst` command from its default data and from each sample,
// each Single .typ alone or from `--input data=`, and each preview bundle both there and through the app's own
// compile. In the preview every printed item reaches the page as groups labeled `rep-<id>-<index>`, the index
// being the item's place in its array; no label reaches an exported page, and the labels move no glyph.

use std::collections::BTreeMap;
use std::path::PathBuf;

use typst::layout::{Frame, FrameItem};
use typst_layout::PagedDocument;

use crate::typst_compile::{compile_bundle_for_tests, SourceFile};
use crate::typst_gate_support::{
  assert_prints, compiled, count_lines, find_line, folder_copy, gate_folder, page_lines, page_text, source_files, stock_compile, styled_lines,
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
const FOLDERS: [(&str, &str); 4] =
  [("repeat-cards", GUIDE), ("repeat-grid-row", PAPER_LIST), ("repeat-french", "guide-des-exposants.typ"), ("repeat-placed", GUIDE)];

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
  for case in ["repeat-cards", "repeat-stacked", "repeat-filter", "repeat-empty", "repeat-no-array", "repeat-french", "repeat-placed"] {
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
