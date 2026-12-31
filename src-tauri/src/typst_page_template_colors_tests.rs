// The colors a page template names, native half. pageTemplateColorsGate.test.ts writes one project per case, whose
// header sits in a file of its own and prints in the accent, in the line colors of a table, or in neither.

use crate::typst_compile::compile_bundle_for_tests;
use crate::typst_gate_support::{gate_folder, line_text, source_files, styled_lines};

/// Every case that fails to compile, with its first message.
#[test]
fn a_header_compiles_with_every_color_it_can_name() {
  let mut failed = Vec::new();
  let mut cases = 0;
  for entry in std::fs::read_dir(gate_folder("page-template-colors")).expect("the folder is readable") {
    let path = entry.expect("a folder entry").path();
    cases += 1;
    if let Err(errors) = compile_bundle_for_tests(&source_files(&path)) {
      failed.push(format!("{}: {}", path.file_name().unwrap_or_default().to_string_lossy(), errors[0]));
    }
  }
  failed.sort();
  assert_eq!(cases, 16);
  assert!(failed.is_empty(), "{}", failed.join("\n"));
}

#[test]
fn a_header_prints_in_the_accent() {
  for case in ["block", "words", "list-words", "in-a-grid", "in-a-frame", "data-fallback", "title-style", "title-style-in-frame"] {
    let document = compile_bundle_for_tests(&source_files(&gate_folder("page-template-colors").join(case))).unwrap_or_else(|errors| panic!("{case} compiles: {errors:?}"));
    let lines = styled_lines(&document);
    let header = lines.iter().flatten().find(|line| line_text(line).contains("Header")).unwrap_or_else(|| panic!("{case} prints its header"));
    let run = header.iter().find(|run| run.text.contains("Header")).expect("the header's run");
    assert_eq!(run.fill, "#8a1c5b", "{case}");
  }
}
