// The raw pass test, native half. rawGate.test.ts writes raw Typst blocks in a document filled from data in every
// form: the preview bundle (the broken block a stub of its last good height in its side file), the PDF's project
// bundle, the Single .typ and the Folder export (each leaving the broken block out as empty space of that height).
// A raw block reads the Press names: its side file imports /press.typ in the project layout, and `eval` takes them
// through `scope:` in the standalone one. In a Repeat's template it reads the current item as `item`: the side file
// defines a function of the item, which the main source calls, so the source stays in its own file and an error in
// it still points there. Every form prints the same lines, and what follows the broken block sits where the page
// stub leaves it.

use std::path::PathBuf;

use crate::typst_compile::{compile_bundle_for_tests, compile_files_to_preview, DiagnosticSeverity, SourceFile, TypstCompileResult, TypstDiagnostic};
use crate::typst_gate_support::{compiled, gate_folder, line_text, page_lines, source_files, styled_lines};
use crate::typst_pages::PageDescriptor;
use crate::typst_regions::NodeEntry;
use typst_layout::PagedDocument;

// ####################
// # FOLDER
// ####################

const ITEM_PATH: &str = "/raw/raw-item.typ";
const DATA_PATH: &str = "/raw/raw-data.typ";
const PRESS_IMPORT: &str = "#import \"/press.typ\": *\n";

/// What every form prints, in order.
const LINES: [&str; 8] = [
  "Before the raw blocks.",
  "Good raw.",
  "Mark 1",
  "Mark 2",
  "Client: Atelier Brune, again Atelier Brune.",
  "Line Paper x 3",
  "Line Ink x 5",
  "After the raw blocks.",
];

fn folder() -> PathBuf {
  gate_folder("raw")
}

fn nodes() -> Vec<NodeEntry> {
  let text = std::fs::read_to_string(folder().join("nodes.json")).expect("raw/nodes.json is readable");
  serde_json::from_str(&text).expect("raw/nodes.json parses")
}

/// The preview bundle, with `path` replaced by `text` when given.
fn preview_files(replaced: Option<(&str, &str)>) -> Vec<SourceFile> {
  let mut files = source_files(&folder().join("preview"));
  if let Some((path, text)) = replaced {
    files.iter_mut().find(|file| file.path == path).expect("the bundle holds the file").text = text.to_string();
  }
  files
}

/// The preview compile of the bundle with the raw side file at `path` written as `text`: the node table as the
/// frontend writes it, the node's row in that file spanning everything after the Press import.
fn preview_with(path: &str, text: &str) -> TypstCompileResult<PageDescriptor> {
  let mut table = nodes();
  let row = table.iter_mut().find(|row| row.file == path).expect("the node table has a row in the side file");
  row.start = PRESS_IMPORT.len();
  row.end = text.len();
  compile_files_to_preview(&preview_files(Some((path, text))), table)
}

fn errors(result: &TypstCompileResult<PageDescriptor>) -> Vec<&TypstDiagnostic> {
  result.diagnostics.iter().filter(|diagnostic| diagnostic.severity == DiagnosticSeverity::Error).collect()
}

/// The printed lines of every page, joined.
fn lines(document: &PagedDocument) -> Vec<String> {
  page_lines(document).concat()
}

/// The top of the line printing `text` on page one.
fn line_top(document: &PagedDocument, text: &str) -> f64 {
  styled_lines(document)[0].iter().find(|line| line_text(line) == text).map(|line| line[0].y).unwrap_or_else(|| panic!("{text:?} prints on page one"))
}

/// The three exported forms, compiled the way stock Typst does: the PDF's project bundle, the Single .typ and the
/// Folder.
fn exports() -> Vec<(&'static str, PagedDocument)> {
  vec![
    ("project bundle", compiled(&folder().join("export"), "main.typ", &[])),
    ("Single .typ", compiled(&folder().join("single"), "raw-blocks.typ", &[])),
    ("Folder", compiled(&folder().join("folder"), "raw-blocks.typ", &[])),
  ]
}

// ####################
// # EVERY FORM
// ####################

#[test]
fn compiles_the_preview_with_the_broken_block_a_stub_of_its_last_good_height() {
  let result = compile_files_to_preview(&preview_files(None), nodes());
  assert!(result.ok, "the preview compiles: {:?}", result.errors);
  let stub: Vec<f64> = result.click_map.iter().filter(|region| region.id == "raw-broken").map(|region| region.height).collect();
  assert_eq!(stub.len(), 1, "the stub has one box: {stub:?}");
  assert!((stub[0] - 40.0).abs() < 0.01, "the stub keeps the last good height: {stub:?}");
  let document = compile_bundle_for_tests(&preview_files(None)).expect("the preview bundle compiles");
  assert_eq!(lines(&document), LINES, "the preview prints the data and each item");
}

#[test]
fn prints_the_data_and_each_item_in_every_exported_form() {
  for (form, document) in exports() {
    assert_eq!(lines(&document), LINES, "the {form} prints the data and each item");
  }
}

#[test]
fn leaves_the_broken_block_out_as_the_height_of_its_page_stub_in_every_form() {
  let preview = compile_bundle_for_tests(&preview_files(None)).expect("the preview bundle compiles");
  let (mark, after) = (line_top(&preview, "Mark 2"), line_top(&preview, "After the raw blocks."));
  assert!(mark - line_top(&preview, "Mark 1") > 40.0, "the stub holds its room: {mark}");
  for (form, document) in exports() {
    assert!((line_top(&document, "Mark 2") - mark).abs() < 0.01, "the {form} leaves the stub's room before Mark 2");
    assert!((line_top(&document, "After the raw blocks.") - after).abs() < 0.01, "the {form} lays out the rest as the page does");
  }
}

// ####################
// # ERRORS
// ####################

#[test]
fn reports_an_error_of_a_raw_block_in_a_template_in_its_side_file_on_its_line() {
  let text = format!("{PRESS_IMPORT}#let raw-body(item) = [Line #item.name\n#item.missing\n]");
  let result = preview_with(ITEM_PATH, &text);
  assert!(!result.ok, "a missing key fails the compile");
  let error = errors(&result)[0];
  assert!(error.message.contains("does not contain key \"missing\""), "{error:?}");
  assert_eq!((error.file.as_deref(), error.node.as_deref(), error.line), (Some(ITEM_PATH), Some("raw-item"), Some(3)), "it stays in the side file: {error:?}");
}

#[test]
fn keeps_an_unclosed_delimiter_of_a_raw_block_in_a_template_on_its_node() {
  let text = format!("{PRESS_IMPORT}#let raw-body(item) = [Line #text(red)[#item.name\n]");
  let result = preview_with(ITEM_PATH, &text);
  assert!(!result.ok, "an unclosed delimiter fails the compile");
  assert!(!errors(&result).is_empty() && errors(&result).iter().all(|error| error.file.as_deref() == Some(ITEM_PATH) && error.node.as_deref() == Some("raw-item")), "every error sits on the raw node: {:?}", result.diagnostics);
}

#[test]
fn refuses_a_page_break_inside_a_raw_block_in_a_template_in_its_own_file() {
  let text = format!("{PRESS_IMPORT}#let raw-body(item) = [One.\n#pagebreak()\n]");
  let result = preview_with(ITEM_PATH, &text);
  assert!(!result.ok, "a page break is refused");
  let error = errors(&result)[0];
  assert_eq!(error.message, "pagebreaks are not allowed inside of containers");
  assert_eq!((error.file.as_deref(), error.node.as_deref()), (Some(ITEM_PATH), Some("raw-item")), "it is placed on the node: {error:?}");
}

#[test]
fn reports_an_item_outside_a_template_and_an_unwritten_helper_as_ordinary_raw_errors() {
  for (source, message) in [("#item.name", "unknown variable: item"), ("#format-money(3)", "unknown variable: format-money")] {
    let result = preview_with(DATA_PATH, &format!("{PRESS_IMPORT}{source}"));
    assert!(!result.ok, "{source:?} fails");
    let error = errors(&result)[0];
    assert_eq!(error.message, message, "{source:?}");
    assert_eq!((error.file.as_deref(), error.node.as_deref()), (Some(DATA_PATH), Some("raw-data")), "{source:?} is placed on the node: {error:?}");
  }
}
