// The text colors from data pass test, native half. textColorsGate.test.ts writes a work sheet whose accent, title,
// text blocks, repeated blocks and table rows read their color from the data, beside the color the app's panels say each
// word prints in. Each form is compiled the way it is used, from each sample, and read back.

use std::collections::BTreeMap;
use typst_layout::PagedDocument;

use crate::typst_compile::compile_bundle_for_tests;
use crate::typst_gate_support::{compiled, gate_folder, line_text, source_files, styled_lines};

const SAMPLES: [&str; 2] = ["colors", "unusable"];

fn expected_colors() -> BTreeMap<String, BTreeMap<String, String>> {
  let text = std::fs::read_to_string(gate_folder("text-colors").join("expected.json")).expect("text-colors/expected.json is readable");
  serde_json::from_str(&text).expect("text-colors/expected.json parses")
}

/// Every word a sheet prints in another color than the one expected.
fn differences(document: &PagedDocument, colors: &BTreeMap<String, String>) -> Vec<String> {
  let lines: Vec<_> = styled_lines(document).into_iter().flatten().collect();
  let mut found = Vec::new();
  for (words, color) in colors {
    let (cell, word) = match words.split_once(' ') {
      Some((cell, word)) => (Some(cell), word),
      None => (None, words.as_str()),
    };
    let line = lines.iter().find(|line| line_text(line).contains(word)).unwrap_or_else(|| panic!("{words} prints"));
    // The last cell of a job's row repeats its line after the word State.
    let run = match cell {
      Some(cell) => line.iter().find(|run| run.text.contains(cell)),
      None => line.iter().find(|run| run.text.contains(word)),
    };
    let run = run.unwrap_or_else(|| panic!("{words} prints in one run"));
    if run.fill != *color {
      found.push(format!("{words} prints in {}, not {color}", run.fill));
    }
  }
  found
}

#[test]
fn every_word_prints_in_the_color_the_panels_name() {
  let root = gate_folder("text-colors");
  let expected = expected_colors();
  for sample in SAMPLES {
    let preview = compile_bundle_for_tests(&source_files(&root.join(format!("preview-{sample}")))).unwrap_or_else(|errors| panic!("the app compiles the preview: {errors:?}"));
    let forms = [
      ("the preview", preview),
      ("the Single .typ", compiled(&root.join("single"), &format!("work-sheet-{sample}.typ"), &[])),
      ("the Folder", compiled(&root.join("folder"), "work-sheet.typ", &[("data", &format!("samples/{sample}.json"))])),
    ];
    for (form, document) in forms {
      let found = differences(&document, &expected[sample]);
      assert!(found.is_empty(), "{form}, {sample}: {found:#?}");
    }
  }
}

#[test]
fn a_color_expected_wrong_is_a_difference() {
  let mut expected = expected_colors().remove("colors").expect("the sample exists");
  expected.insert("LineC".into(), "#000000".into());
  expected.insert("Accented".into(), "#000000".into());
  let document = compiled(&gate_folder("text-colors").join("single"), "work-sheet-colors.typ", &[]);
  assert_eq!(differences(&document, &expected).len(), 2);
}
