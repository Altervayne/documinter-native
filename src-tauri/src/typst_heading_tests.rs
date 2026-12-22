// The heading pass test, native half. headingGate.test.ts writes a standalone export of Documint headings on the
// last lines of their pages, bare and inside each wrapper a leaf can take, then a heading in a grid cell, in a
// Repeat and before a table and an image. A bare heading is sticky through Typst's own heading style; a wrapper is
// a block of its own and keeps the heading with its text only when it is sticky itself.

use std::path::Path;

use crate::typst_gate_support::{compiled, find_line, folder_copy, gate_folder, page_lines};

/// How many cases take the first pages, one heading each.
const CASES: usize = 6;

/// The first of them whose heading is inside a wrapper.
const FIRST_WRAPPED: usize = 4;

fn pages_in(folder: &Path, file: &str) -> Vec<Vec<String>> {
  page_lines(&compiled(folder, file, &[]))
}

/// The page of the first line reading `wanted`, letter case aside: a level-3 heading prints in capitals.
fn page_of(pages: &[Vec<String>], wanted: &str) -> usize {
  find_line(pages, |line| line.to_lowercase().ends_with(&wanted.to_lowercase()))
    .unwrap_or_else(|| panic!("{wanted:?} prints: {pages:#?}"))
    .0
}

#[test]
fn a_heading_on_the_last_line_moves_to_the_next_page_with_its_text() {
  let pages = pages_in(&gate_folder("headings"), "standalone.typ");
  for case in 1..=CASES {
    let top = page_of(&pages, &format!("Top {case}"));
    assert_eq!(page_of(&pages, &format!("Head {case}")), top + 1, "heading {case} leaves the foot of its page");
    assert_eq!(page_of(&pages, &format!("Body {case}")), top + 1, "heading {case} keeps its text");
  }
}

#[test]
fn only_a_sticky_wrapper_keeps_its_heading_with_the_text() {
  let folder = folder_copy("headings", "loose");
  let source = std::fs::read_to_string(folder.join("standalone.typ")).expect("headings/standalone.typ is readable");
  std::fs::write(folder.join("loose.typ"), source.replace("sticky: true, ", "")).expect("the copy is written");
  let pages = pages_in(&folder, "loose.typ");
  for case in FIRST_WRAPPED..=CASES {
    let top = page_of(&pages, &format!("Top {case}"));
    assert_eq!(page_of(&pages, &format!("Head {case}")), top, "heading {case} is left alone without it");
    assert_eq!(page_of(&pages, &format!("Body {case}")), top + 1);
  }
}

#[test]
fn a_sticky_heading_lays_out_in_a_cell_a_repeat_and_before_a_table_or_an_image() {
  let pages = pages_in(&gate_folder("headings"), "standalone.typ");
  assert_eq!(page_of(&pages, "Cell body"), page_of(&pages, "Cell head"));
  assert_eq!(page_of(&pages, "Item body"), page_of(&pages, "Item head"));
  assert_eq!(page_of(&pages, "Table cell"), page_of(&pages, "Table head"));
  assert_eq!(page_of(&pages, "Image body"), page_of(&pages, "Image head"));
}
