// A raw node's source sits in its own file, included inside a block from the main source. An error in it is
// reported in that file and on that node, so the node alone is held out; its quarantine stub is written into the
// same file, so the main source compiles unchanged around it and the node keeps its box at the stub's height.
// What a raw source defines or sets stays inside its block. Typst refuses page breaks and page setup inside a
// container, which the block is: each refusal is pinned here with its message. A page call is refused with no
// place in any file, so it reaches the frontend as an error of the whole document.

use crate::typst_compile::{compile_files_to_preview, DiagnosticSeverity, SourceFile, TypstCompileResult, TypstDiagnostic};
use crate::typst_pages::PageDescriptor;
use crate::typst_regions::NodeEntry;

// ####################
// # HELPERS
// ####################

const MAIN_PATH: &str = "/main.typ";
const RAW_PATH: &str = "/raw/r1.typ";
const INCLUDE: &str = "#block(include \"/raw/r1.typ\")";
const STUB_LABEL: &str = "blk-r1";

/// The main source around the raw node, `before` and `after` written on each side of it.
fn main_source(page: &str, before: &str, after: &str) -> String {
  format!("#set page({page})\n#set text(font: \"Inter\")\n{before}\n\n{INCLUDE}\n\n{after}\n")
}

fn row(id: &str, file: &str, start: usize, end: usize, anchor: Option<&str>) -> NodeEntry {
  NodeEntry {
    id: id.to_string(),
    file: file.to_string(),
    start,
    end,
    anchor: anchor.map(str::to_string),
    atom: false,
    measures_overflow: false,
    repeat: false,
  }
}

/// Compiles `main` with `raw` as the raw node's file, the node table as the frontend writes it: the include in the
/// main source and the whole raw file under the node's id, the raw file anchored when it holds a stub. The
/// paragraphs "Before." and "After." are nodes of their own when the main source holds them.
fn compile(main: &str, raw: &str, anchor: Option<&str>) -> TypstCompileResult<PageDescriptor> {
  let start = main.find(INCLUDE).expect("the main source includes the raw file");
  let mut nodes = vec![row("r1", MAIN_PATH, start, start + INCLUDE.len(), None), row("r1", RAW_PATH, 0, raw.len(), anchor)];
  for (text, id) in [("Before.", "before"), ("After.", "after")] {
    if let Some(at) = main.find(text) {
      nodes.push(row(id, MAIN_PATH, at, at + text.len(), None));
    }
  }
  compile_files_to_preview(&[SourceFile { path: MAIN_PATH.to_string(), text: main.to_string() }, SourceFile { path: RAW_PATH.to_string(), text: raw.to_string() }], nodes)
}

/// The stub the frontend writes into the raw file: an empty block of the node's last good height, labeled.
fn stub(height_pt: f64) -> String {
  format!("#block(width: 100%, height: {height_pt}pt)[] <{STUB_LABEL}>")
}

fn errors(result: &TypstCompileResult<PageDescriptor>) -> Vec<&TypstDiagnostic> {
  result.diagnostics.iter().filter(|diagnostic| diagnostic.severity == DiagnosticSeverity::Error).collect()
}

/// Each box of a node as (page, y, height).
fn boxes(result: &TypstCompileResult<PageDescriptor>, id: &str) -> Vec<(usize, f64, f64)> {
  result.click_map.iter().filter(|region| region.id == id).map(|region| (region.page, region.y, region.height)).collect()
}

/// The node's total height over its boxes, as the frontend sums it for the stub.
fn total_height(result: &TypstCompileResult<PageDescriptor>, id: &str) -> f64 {
  boxes(result, id).iter().map(|(_, _, height)| height).sum()
}

fn assert_same_boxes(left: &[(usize, f64, f64)], right: &[(usize, f64, f64)], what: &str) {
  assert_eq!(left.len(), right.len(), "{what}: {left:?} against {right:?}");
  for (first, second) in left.iter().zip(right) {
    assert_eq!(first.0, second.0, "{what} on the same page: {left:?} against {right:?}");
    assert!((first.1 - second.1).abs() < 0.01 && (first.2 - second.2).abs() < 0.01, "{what} at the same place: {left:?} against {right:?}");
  }
}

const PAGE: &str = "width: 300pt, height: 400pt, margin: 20pt";

// ####################
// # ISOLATION
// ####################

#[test]
fn reports_a_parse_error_in_the_raw_file_and_compiles_the_same_main_source_around_its_stub() {
  let main = main_source(PAGE, "Before.", "After.");
  let broken = compile(&main, "Some text.\n#rect(width: 1cm", None);
  assert!(!broken.ok, "an unclosed delimiter fails the compile");
  let error = errors(&broken)[0];
  assert_eq!(error.message, "unclosed delimiter");
  assert_eq!((error.file.as_deref(), error.node.as_deref(), error.line), (Some(RAW_PATH), Some("r1"), Some(2)), "it stays in the raw file: {error:?}");
  assert!(errors(&broken).iter().all(|error| error.node.as_deref() == Some("r1")), "every error sits on the raw node: {:?}", broken.diagnostics);

  let stubbed = compile(&main, &stub(42.0), Some(STUB_LABEL));
  assert!(stubbed.ok, "the main source compiles around the stub: {:?}", stubbed.errors);
  let raw = boxes(&stubbed, "r1");
  assert_eq!(raw.len(), 1, "the stub has one box: {raw:?}");
  assert!((raw[0].2 - 42.0).abs() < 0.01, "the box has the stub's height: {raw:?}");
}

#[test]
fn keeps_the_page_where_the_good_render_left_it_once_the_node_is_a_stub() {
  let main = main_source(PAGE, "Before.", "After.");
  let good = compile(&main, "#rect(width: 2cm, height: 1.3cm, fill: gray, stroke: none)", None);
  assert!(good.ok, "the good source compiles: {:?}", good.errors);
  let stubbed = compile(&main, &stub(total_height(&good, "r1")), Some(STUB_LABEL));
  assert!(stubbed.ok, "the stub compiles: {:?}", stubbed.errors);
  assert_same_boxes(&boxes(&stubbed, "r1"), &boxes(&good, "r1"), "the stub's box");
  assert_same_boxes(&boxes(&stubbed, "after"), &boxes(&good, "after"), "the paragraph after it");
}

// A node's box is the union of its ink, and ink can run past the block it is laid out in: a stroke straddles a
// shape's edge, and a last line's descenders hang below its baseline, where the block ends. A stub of the box's
// height is that much taller than the block was, so what follows moves down by the overhang, never by a line.
#[test]
fn moves_what_follows_a_stub_by_the_ink_overhang_of_the_good_render() {
  let main = main_source(PAGE, "Before.", "After.");
  let good = compile(&main, "#rect(width: 2cm, height: 1.3cm)\nA caption, say.", None);
  assert!(good.ok, "the good source compiles: {:?}", good.errors);
  let stubbed = compile(&main, &stub(total_height(&good, "r1")), Some(STUB_LABEL));
  assert!(stubbed.ok, "the stub compiles: {:?}", stubbed.errors);
  assert!((total_height(&stubbed, "r1") - total_height(&good, "r1")).abs() < 0.01, "the stub keeps the box height");
  let (after, good_after) = (boxes(&stubbed, "after")[0], boxes(&good, "after")[0]);
  let moved = after.1 - good_after.1;
  assert!(moved > 0.0 && moved < good_after.2, "what follows moves down by less than a line: {moved}");
}

#[test]
fn splits_a_stub_across_pages_where_the_good_render_split() {
  let main = main_source(PAGE, "Before.", "After.");
  let good = compile(&main, &format!("#set par(justify: false)\n{}", "A line of raw text that runs on.\n\n".repeat(30)), None);
  assert!(good.ok, "the good source compiles: {:?}", good.errors);
  let pieces = boxes(&good, "r1");
  assert!(pieces.len() >= 2, "the good render splits across pages: {pieces:?}");
  let stubbed = compile(&main, &stub(total_height(&good, "r1")), Some(STUB_LABEL));
  assert!(stubbed.ok, "the stub compiles: {:?}", stubbed.errors);
  assert_eq!(stubbed.pages.len(), good.pages.len(), "the stub keeps the page count");
  // The stub fills the rest of the first page, which the text left short of a line, so the paragraph after it
  // can move up by that room, never by a line.
  let (after, good_after) = (boxes(&stubbed, "after")[0], boxes(&good, "after")[0]);
  assert_eq!(after.0, good_after.0, "the paragraph after it stays on its page: {after:?} against {good_after:?}");
  assert!((after.1 - good_after.1).abs() < good_after.2, "and within a line of its place: {after:?} against {good_after:?}");
}

#[test]
fn keeps_what_a_raw_source_defines_and_sets_inside_its_block() {
  let main = main_source(
    PAGE,
    "#let probe = \"outer\"\nBefore.",
    "#assert.eq(probe, \"outer\")\n#context assert.eq(text.fill, luma(0%))\n#context assert.eq(text.size, 11pt)\nAfter.",
  );
  let raw = "#let probe = \"inner\"\n#set text(fill: red, size: 20pt)\n#show \"After\": \"Changed\"\n#assert.eq(probe, \"inner\")\n#context assert.eq(text.fill, red)\nInside.";
  let result = compile(&main, raw, None);
  assert!(result.ok, "the raw source applies inside and nothing leaks after it: {:?}", result.errors);
}

#[test]
fn leaves_a_name_a_raw_source_defines_unknown_after_it() {
  let main = main_source(PAGE, "Before.", "#leaked\nAfter.");
  let result = compile(&main, "#let leaked = [Leaked]\nInside.", None);
  assert!(!result.ok, "a name a raw source defines is unknown after it");
  let error = errors(&result)[0];
  assert_eq!(error.message, "unknown variable: leaked");
  assert_eq!((error.file.as_deref(), error.node.as_deref()), (Some(MAIN_PATH), None), "the error sits in the main source: {error:?}");
}

// ####################
// # PAGE EFFECTS
// ####################

#[test]
fn refuses_a_page_break_inside_a_raw_block_in_its_own_file() {
  let main = main_source(PAGE, "Before.", "After.");
  for raw in ["One.\n#pagebreak()\nTwo.", "#pagebreak(weak: true)"] {
    let result = compile(&main, raw, None);
    assert!(!result.ok, "{raw:?} is refused");
    let error = errors(&result)[0];
    assert_eq!(error.message, "pagebreaks are not allowed inside of containers", "{raw:?}");
    assert_eq!((error.file.as_deref(), error.node.as_deref()), (Some(RAW_PATH), Some("r1")), "{raw:?} is placed on the node: {error:?}");
  }
}

#[test]
fn refuses_a_page_set_rule_inside_a_raw_block_in_its_own_file() {
  let main = main_source(PAGE, "Before.", "After.");
  for raw in ["#set page(width: 100pt)\nText.", "#set page(numbering: \"1\")"] {
    let result = compile(&main, raw, None);
    assert!(!result.ok, "{raw:?} is refused");
    let error = errors(&result)[0];
    assert_eq!(error.message, "page configuration is not allowed inside of containers", "{raw:?}");
    assert_eq!((error.file.as_deref(), error.node.as_deref()), (Some(RAW_PATH), Some("r1")), "{raw:?} is placed on the node: {error:?}");
  }
}

#[test]
fn refuses_a_page_call_inside_a_raw_block_with_no_place() {
  let main = main_source(PAGE, "Before.", "After.");
  let result = compile(&main, "#page[Inside.]", None);
  assert!(!result.ok, "a page call is refused");
  let error = errors(&result)[0];
  assert_eq!(error.message, "pagebreaks are not allowed inside of containers");
  assert_eq!((error.file.as_deref(), error.node.as_deref()), (None, None), "the refusal points nowhere: {error:?}");
}

#[test]
fn accepts_a_column_break_inside_a_raw_block() {
  let main = main_source(PAGE, "Before.", "After.");
  let result = compile(&main, "One.\n#colbreak()\nTwo.", None);
  assert!(result.ok, "a column break compiles inside the block: {:?}", result.errors);
}
