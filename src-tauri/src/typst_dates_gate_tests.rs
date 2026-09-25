// The date formats as a developer compiles them: the single .typ of each language written by
// dateFormatsGate.test.ts, compiled on a stand-in for the stock `typst` command from its embedded sample, each
// line read back from the laid-out page. The same lines are what the app's chrome shows for those values.

use crate::typst_gate_support::{compiled, gate_folder, page_lines};

/// Each language's source and the lines it prints: the long date, two short dates, the ISO date.
const LANGUAGES: [(&str, [&str; 4]); 2] = [
  ("en.typ", ["Long: 1 October 2026", "Short: 1 Feb 2026", "Short: 24 Dec 2026", "ISO: 2026-08-14"]),
  ("fr.typ", ["Long: 1er octobre 2026", "Short: 1er f\u{e9}vr. 2026", "Short: 24 d\u{e9}c. 2026", "ISO: 2026-08-14"]),
];

#[test]
fn prints_each_date_format_in_the_language_of_the_document() {
  let root = gate_folder("dates");
  for (source, expected) in LANGUAGES {
    let pages = page_lines(&compiled(&root, source, &[]));
    let lines: Vec<&str> = pages.iter().flatten().map(String::as_str).filter(|line| line.contains(": ")).collect();
    assert_eq!(lines, expected, "{source} prints each date in its format");
  }
}
