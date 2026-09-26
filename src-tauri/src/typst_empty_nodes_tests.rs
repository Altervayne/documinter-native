// The empty-node pass test, native half: no node ever compiles to a zero-size box. emptyNodesGate.test.ts writes
// three documents to a checked-in folder: every catalog kind as a card inserts it, every kind with its content
// cleared (with the title, every heading level, and grid cells, columns and placed items holding nothing), and the
// cleared document's twin with one line of text in each text leaf. Each is compiled here the way the preview
// compiles it, and every node the folder names must get a box of non-zero width and height from the app's own
// region walk. The cleared document must print nothing but its marker paragraphs, in the preview, the PDF and the
// standalone .typ export alike, with no outline entry for its empty headings and no step of the heading
// numbering, and its markers must sit exactly where the filled twin's sit: an empty leaf takes the space one
// line of its style takes.

use std::collections::HashMap;
use std::path::{Path, PathBuf};

use serde::Deserialize;
use typst_layout::PagedDocument;

use crate::typst_compile::{compile_bundle_for_tests, compile_files_to_pdf, compile_files_to_preview, SourceFile};
use crate::typst_gate_support::{find_line, gate_folder, page_lines, styled_lines};
use crate::typst_regions::NodeEntry;

// ####################
// # FOLDERS
// ####################

/// One node the folder expects a box for, and the kind it reads as.
#[derive(Deserialize)]
struct ExpectedBox {
  id: String,
  kind: String,
}

fn folder(name: &str) -> PathBuf {
  gate_folder("empty-nodes").join(name)
}

/// The preview bundle of a folder: every file under `bundle/`, at its virtual path.
fn bundle(name: &str) -> Vec<SourceFile> {
  fn collect(root: &Path, directory: &Path, files: &mut Vec<SourceFile>) {
    for entry in std::fs::read_dir(directory).expect("the bundle folder is readable") {
      let path = entry.expect("a bundle entry").path();
      if path.is_dir() {
        collect(root, &path, files);
        continue;
      }
      let relative = path.strip_prefix(root).expect("a file of the bundle").to_string_lossy().replace('\\', "/");
      files.push(SourceFile { path: format!("/{relative}"), text: std::fs::read_to_string(&path).expect("a bundle file is readable") });
    }
  }
  let root = folder(name).join("bundle");
  let mut files = Vec::new();
  collect(&root, &root, &mut files);
  files
}

fn read_json<Value: for<'de> Deserialize<'de>>(name: &str, file: &str) -> Value {
  let text = std::fs::read_to_string(folder(name).join(file)).unwrap_or_else(|error| panic!("{name}/{file} is readable: {error}"));
  serde_json::from_str(&text).unwrap_or_else(|error| panic!("{name}/{file} parses: {error}"))
}

fn with_main(files: &[SourceFile], main: String) -> Vec<SourceFile> {
  files.iter().map(|file| if file.path == "/main.typ" { SourceFile { path: file.path.clone(), text: main.clone() } } else { file.clone() }).collect()
}

fn main_text(files: &[SourceFile]) -> String {
  files.iter().find(|file| file.path == "/main.typ").expect("the bundle has its main file").text.clone()
}

fn document(files: &[SourceFile]) -> PagedDocument {
  compile_bundle_for_tests(files).unwrap_or_else(|errors| panic!("the bundle compiles: {errors:?}"))
}

// ####################
// # PAGES
// ####################

/// Every glyph run of the document, its page and its baseline.
fn runs(document: &PagedDocument) -> Vec<(usize, f64, String)> {
  styled_lines(document)
    .into_iter()
    .enumerate()
    .flat_map(|(page, lines)| lines.into_iter().flatten().map(move |run| (page, run.y, run.text)))
    .collect()
}

/// Where each marker paragraph ("Mark 1", "Mark 2"...) sits: its page and baseline.
fn markers(document: &PagedDocument) -> HashMap<String, (usize, f64)> {
  runs(document).into_iter().filter(|(_, _, text)| text.starts_with("Mark ")).map(|(page, y, text)| (text, (page, y))).collect()
}

fn assert_same_markers(expected: &HashMap<String, (usize, f64)>, actual: &HashMap<String, (usize, f64)>, what: &str) {
  assert_eq!(expected.len(), actual.len(), "{what}: the same markers print");
  for (marker, (page, y)) in expected {
    let (actual_page, actual_y) = actual.get(marker).unwrap_or_else(|| panic!("{what}: {marker} prints"));
    assert_eq!(page, actual_page, "{what}: {marker} is on the same page");
    assert!((y - actual_y).abs() < 0.01, "{what}: {marker} sits at {actual_y} pt, not {y} pt");
  }
}

// ####################
// # TESTS
// ####################

/// Compiles a folder's bundle as the preview does and holds every expected node to a box of non-zero size.
fn assert_every_node_has_a_box(name: &str) {
  let files = bundle(name);
  let table: Vec<NodeEntry> = read_json(name, "nodes.json");
  let expected: Vec<ExpectedBox> = read_json(name, "expected.json");
  let result = compile_files_to_preview(&files, table);
  assert!(result.ok, "{name} compiles: {:?}", result.errors);
  assert!(result.warnings.is_empty(), "{name} compiles with no warning: {:?}", result.warnings);
  for node in &expected {
    let boxes: Vec<_> = result.click_map.iter().filter(|region| region.id == node.id).collect();
    assert!(!boxes.is_empty(), "{name}: the {} {} has a box", node.kind, node.id);
    for region in boxes {
      assert!(region.width > 0.0 && region.height > 0.0, "{name}: the {} {} has a box of non-zero size: {region:?}", node.kind, node.id);
    }
  }
}

#[test]
fn every_inserted_catalog_kind_has_a_box() {
  assert_every_node_has_a_box("inserted");
}

#[test]
fn every_cleared_kind_and_every_empty_container_has_a_box() {
  assert_every_node_has_a_box("cleared");
}

#[test]
fn an_empty_node_prints_nothing_in_the_preview_the_pdf_and_the_standalone_export() {
  let files = bundle("cleared");
  let preview = document(&files);
  let printed: Vec<String> = runs(&preview).into_iter().map(|(_, _, text)| text).filter(|text| !text.starts_with("Mark ")).collect();
  assert!(printed.is_empty(), "only the markers print: {printed:?}");

  let standalone_source = std::fs::read_to_string(folder("cleared").join("standalone.typ")).expect("the standalone export is readable");
  let standalone = document(&[SourceFile { path: "/main.typ".to_string(), text: standalone_source }]);
  let printed: Vec<String> = runs(&standalone).into_iter().map(|(_, _, text)| text).filter(|text| !text.starts_with("Mark ")).collect();
  assert!(printed.is_empty(), "only the markers print from the standalone export: {printed:?}");
  assert_same_markers(&markers(&preview), &markers(&standalone), "the standalone export");

  let pdf = compile_files_to_pdf(&files).expect("the PDF is written");
  assert!(!pdf.windows(b"/Outlines".len()).any(|window| window == b"/Outlines"), "empty headings leave the PDF with no outline");
}

#[test]
fn an_empty_heading_is_kept_out_of_the_outline_and_the_numbering() {
  let files = bundle("cleared");
  let numbered = with_main(&files, format!("{}\n= Next\n", main_text(&files)));
  let lines = page_lines(&document(&numbered));
  let (page, index) = find_line(&lines, |line| line.contains("Next")).expect("the heading after the empty ones prints");
  assert_eq!(lines[page][index], "1. Next", "the empty headings never step the numbering");
  let pdf = compile_files_to_pdf(&numbered).expect("the PDF is written");
  assert!(pdf.windows(b"/Outlines".len()).any(|window| window == b"/Outlines"), "a real heading gives the PDF its outline");
}

#[test]
fn an_empty_leaf_takes_the_space_one_line_of_its_style_takes() {
  let cleared = markers(&document(&bundle("cleared")));
  let filled = markers(&document(&bundle("filled")));
  assert_eq!(cleared.len(), 26, "every marker of the cleared document prints");
  assert_same_markers(&filled, &cleared, "the cleared document against its filled twin");
}
