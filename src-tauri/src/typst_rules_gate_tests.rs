// The conditional rules run as a developer runs them: the invoice with data variants of its pass-test samples,
// the statement of account and the payment reminder, each compiled on a stand-in for the stock `typst` command
// with `--input data=`, the expected output read from the laid-out pages, looks included (glyph fill and
// weight), and held to the answers of the TypeScript evaluator written beside each variant. The parity probe
// holds the page to the evaluator over hostile values. The files are written by rulesGate.test.ts.

use std::collections::BTreeSet;
use std::path::{Path, PathBuf};

use crate::typst_gate_support::{
  compiled, find_line, folder_copy, gate_folder, line_text, page_lines, page_text, styled_lines, StyledRun,
};

// ####################
// # EXPECTATIONS
// ####################

const RED: &str = "#b3261e";
const GREY: &str = "#6b6b6b";
const BOLD: f32 = 700.0;
const REGULAR: f32 = 400.0;

/// One language of the invoice and the strings its rules print.
struct Invoice {
  folder:          &'static str,
  source:          &'static str,
  due_by:          &'static str,
  due_by_short:    &'static str,
  due_by_empty:    &'static str,
  paid_on:         &'static str,
  subtotal:        &'static str,
  discount_line:   &'static str,
  discount:        &'static str,
  vat_20:          &'static str,
  overdue:         &'static str,
  draft:           &'static str,
  reverse_charge:  &'static str,
  header_row:      &'static str,
}

const ENGLISH: Invoice = Invoice {
  folder: "en",
  source: "invoice.typ",
  due_by: "Payment due by",
  due_by_short: "Payment due by 31 October 2026.",
  due_by_empty: "Payment due by 14 October 2026.",
  paid_on: "Paid on",
  subtotal: "Subtotal | ",
  discount_line: "Discount | \u{2212}\u{20AC}125.50",
  discount: "Discount",
  vat_20: "VAT 20% | ",
  overdue: "OVERDUE",
  draft: "DRAFT",
  reverse_charge: "VAT reverse charge, Article 196 of Directive 2006/112/EC.",
  header_row: "# | Description | Qty | Unit price | Amount",
};

const FRENCH: Invoice = Invoice {
  folder: "fr",
  source: "facture.typ",
  due_by: "\u{C0} r\u{E9}gler avant le",
  due_by_short: "\u{C0} r\u{E9}gler avant le 31 octobre 2026.",
  due_by_empty: "\u{C0} r\u{E9}gler avant le 14 octobre 2026.",
  paid_on: "Pay\u{E9} le",
  subtotal: "Sous-total | ",
  discount_line: "Remise | \u{2212}125,50\u{A0}\u{20AC}",
  discount: "Remise",
  vat_20: "TVA 20\u{202F}% | ",
  overdue: "EN RETARD",
  draft: "BROUILLON",
  reverse_charge: "Autoliquidation, article 196 de la directive 2006/112/CE.",
  header_row: "# | D\u{E9}signation | Qt\u{E9} | Prix unitaire | Montant",
};

const INVOICES: [&Invoice; 2] = [&ENGLISH, &FRENCH];

// ####################
// # HELPERS
// ####################

type Lines = Vec<Vec<Vec<StyledRun>>>;

/// A copy of a gate folder holding the data variants of `variants` (a folder under rules/) at its root, one copy
/// per test (`test` names it) since the tests run at once.
fn folder_with_variants(folder: &str, variants: &str, test: &str) -> PathBuf {
  let root = folder_copy(folder, &format!("rules-{variants}-{test}"));
  for entry in std::fs::read_dir(gate_folder("rules").join(variants)).expect("the variants are readable") {
    let path = entry.expect("a variant").path();
    std::fs::copy(&path, root.join(path.file_name().expect("a file name"))).expect("a variant is copied");
  }
  root
}

fn compile_variant(root: &Path, source: &str, variant: &str) -> Lines {
  styled_lines(&compiled(root, source, &[("data", variant)]))
}

fn texts(lines: &Lines) -> Vec<Vec<String>> {
  lines.iter().map(|page| page.iter().map(|line| line_text(line)).collect()).collect()
}

/// The runs of the first line matching `wanted`.
fn line_runs(lines: &Lines, wanted: impl Fn(&str) -> bool) -> Option<&[StyledRun]> {
  lines.iter().flatten().find(|line| wanted(&line_text(line))).map(Vec::as_slice)
}

/// The expected answers the TypeScript evaluator wrote for a variant: each named rule's [matches, of].
fn evaluator_answer(variants: &str, variant: &str, rule: &str) -> (u64, u64) {
  let text = std::fs::read_to_string(gate_folder("rules").join(variants).join("expected.json")).expect("the answers are readable");
  let answers: serde_json::Value = serde_json::from_str(&text).expect("the answers are JSON");
  let pair = answers[variant][rule].as_array().unwrap_or_else(|| panic!("{variant}: the evaluator answers {rule}"));
  (pair[0].as_u64().expect("a count"), pair[1].as_u64().expect("a count"))
}

fn is_red_bold(run: &StyledRun) -> bool {
  run.fill == RED && run.weight == BOLD
}

// ####################
// # THE INVOICE
// ####################

#[test]
fn prints_the_due_date_line_or_the_payment_never_both() {
  for invoice in INVOICES {
    let root = folder_with_variants(invoice.folder, "invoice", "r1");
    for variant in std::fs::read_dir(gate_folder("rules").join("invoice")).expect("the variants are readable") {
      let name = variant.expect("a variant").file_name().to_string_lossy().to_string();
      if name == "expected.json" {
        continue;
      }
      let text = page_text(&texts(&compile_variant(&root, invoice.source, &name)));
      let (due, paid) = (text.contains(invoice.due_by), text.contains(invoice.paid_on));
      assert!(due != paid, "{} {name}: exactly one of the due-date line and the payment prints:\n{text}", invoice.folder);
      assert_eq!(due, evaluator_answer("invoice", &name, "unpaid").0 == 1, "{} {name}: the evaluator agrees", invoice.folder);
    }
    let short = page_text(&texts(&compile_variant(&root, invoice.source, "short.json")));
    assert!(short.contains(invoice.due_by_short), "{}: the short invoice is due:\n{short}", invoice.folder);
    let emptied = page_text(&texts(&compile_variant(&root, invoice.source, "r1-empty-payment.json")));
    assert!(emptied.contains(invoice.due_by_empty), "{}: an empty payment is no payment:\n{emptied}", invoice.folder);
    let _ = std::fs::remove_dir_all(&root);
  }
}

#[test]
fn turns_a_late_total_red_and_bold_stamps_an_overdue_invoice_and_marks_a_draft() {
  for invoice in INVOICES {
    let root = folder_with_variants(invoice.folder, "invoice", "r2");
    for (variant, late, overdue, draft) in [
      ("r2-overdue.json", true, true, false),
      ("r2-disputed.json", true, false, false),
      ("r2-draft.json", false, false, true),
      ("r2-capital.json", false, false, false),
      ("short.json", false, false, false),
    ] {
      let lines = compile_variant(&root, invoice.source, variant);
      let label = format!("{} {variant}", invoice.folder);
      let total = line_runs(&lines, |line| line.starts_with("Total | ")).unwrap_or_else(|| panic!("{label}: the total prints"));
      assert!(total.iter().all(|run| run.weight == BOLD), "{label}: the total is bold, by its mark or its rule: {total:?}");
      assert_eq!(total.iter().all(|run| run.fill == RED), late, "{label}: the total is red only when late: {total:?}");
      assert_eq!(evaluator_answer("invoice", variant, "late").0 == 1, late, "{label}: the evaluator agrees");
      let pages = texts(&lines);
      assert_eq!(pages.iter().flatten().any(|line| line.contains(invoice.overdue)), overdue, "{label}: the stamp");
      assert_eq!(pages[0].iter().any(|line| line.contains(invoice.draft)), draft, "{label}: the watermark on page 1");
      assert!(pages.iter().skip(1).flatten().all(|line| !line.contains(invoice.draft)), "{label}: the watermark on page 1 only");
    }
    let _ = std::fs::remove_dir_all(&root);
  }
}

#[test]
fn prints_the_discount_line_between_the_subtotal_and_the_vat_only_for_a_positive_number() {
  for invoice in INVOICES {
    let root = folder_with_variants(invoice.folder, "invoice", "r3");
    let pages = texts(&compile_variant(&root, invoice.source, "r3-discount.json"));
    let subtotal = find_line(&pages, |line| line.starts_with(invoice.subtotal)).expect("the subtotal prints");
    let discount = find_line(&pages, |line| line == invoice.discount_line).unwrap_or_else(|| panic!("{}: the discount prints:\n{}", invoice.folder, page_text(&pages)));
    let vat = find_line(&pages, |line| line.starts_with(invoice.vat_20)).expect("the VAT prints");
    assert_eq!((discount.0, discount.1), (subtotal.0, subtotal.1 + 1), "{}: right under the subtotal", invoice.folder);
    assert_eq!((vat.0, vat.1), (discount.0, discount.1 + 1), "{}: right above the VAT", invoice.folder);
    for variant in ["r3-zero.json", "r3-negative.json", "r3-string.json", "short.json"] {
      let pages = texts(&compile_variant(&root, invoice.source, variant));
      assert!(!page_text(&pages).contains(invoice.discount), "{} {variant}: no discount line", invoice.folder);
      assert!(pages.iter().flatten().all(|line| !line.trim().is_empty()), "{} {variant}: no empty line where it was", invoice.folder);
    }
    let _ = std::fs::remove_dir_all(&root);
  }
}

/// The numbers of the item rows printed in bold, every run of the row and of its detail line bold, the others
/// every run regular.
fn bold_rows(lines: &Lines, invoice: &Invoice) -> Vec<usize> {
  let mut bold = Vec::new();
  for page in lines {
    for (index, line) in page.iter().enumerate() {
      let text = line_text(line);
      let Some(number) = text.split(" | ").next().and_then(|cell| cell.parse::<usize>().ok()) else { continue };
      if !text.contains(" | ") {
        continue;
      }
      let detail = &page[index + 1];
      let runs: Vec<&StyledRun> = line.iter().chain(detail.iter()).collect();
      if runs.iter().all(|run| run.weight == BOLD) {
        bold.push(number);
      } else {
        assert!(runs.iter().all(|run| run.weight == REGULAR), "{}: row {number} is bold or regular as a whole: {runs:?}", invoice.folder);
      }
    }
  }
  bold
}

#[test]
fn sets_the_lines_of_a_thousand_or_more_in_bold_the_boundary_included_never_the_header() {
  for invoice in INVOICES {
    let root = folder_with_variants(invoice.folder, "invoice", "r4");
    let long = compile_variant(&root, invoice.source, "long.json");
    assert_eq!(bold_rows(&long, invoice), vec![2, 3, 4, 8, 14, 15], "{}: six bold rows in the long invoice", invoice.folder);
    assert_eq!(evaluator_answer("invoice", "long.json", "large-amount"), (6, 18), "the evaluator counts six of eighteen");
    for page in &long {
      let header = page.iter().find(|line| line_text(line) == invoice.header_row).expect("each page carries the header");
      assert!(header.iter().all(|run| run.weight == REGULAR), "{}: the header keeps its own look", invoice.folder);
    }
    assert_eq!(bold_rows(&compile_variant(&root, invoice.source, "r4-boundary.json"), invoice), vec![3], "{}: 1,000 is bold", invoice.folder);
    assert_eq!(bold_rows(&compile_variant(&root, invoice.source, "short.json"), invoice), Vec::<usize>::new());
    let _ = std::fs::remove_dir_all(&root);
  }
}

#[test]
fn hides_a_vat_line_of_zero_and_keeps_one_whose_amount_is_missing() {
  let root = folder_with_variants(ENGLISH.folder, "invoice", "r5");
  for variant in ["r5-zero.json", "r5-zero-float.json"] {
    let pages = texts(&compile_variant(&root, ENGLISH.source, variant));
    let text = page_text(&pages);
    assert!(text.contains("VAT 20% | \u{20AC}132.50") && text.contains("VAT 5.5% | \u{20AC}34.10"), "{variant}: the other rates print:\n{text}");
    assert!(pages.iter().flatten().all(|line| !line.starts_with("VAT 0%")), "{variant}: no zero line:\n{text}");
    assert_eq!(evaluator_answer("invoice", variant, "zero-vat"), (2, 3));
  }
  let missing = texts(&compile_variant(&root, ENGLISH.source, "r5-missing.json"));
  assert!(missing.iter().flatten().any(|line| line == "VAT 0%"), "a missing amount is not zero:\n{}", page_text(&missing));
  let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn prints_the_reverse_charge_mention_only_for_an_eu_client_outside_france_with_a_vat_number() {
  for invoice in INVOICES {
    let root = folder_with_variants(invoice.folder, "invoice", "r6");
    for (variant, printed) in [
      ("long.json", false), ("r6-be.json", true), ("r6-fr.json", false), ("r6-ch.json", false),
      ("r6-consumer.json", false), ("r6-no-eu.json", false), ("r6-string-eu.json", false),
    ] {
      let text = page_text(&texts(&compile_variant(&root, invoice.source, variant)));
      assert_eq!(text.contains(invoice.reverse_charge), printed, "{} {variant}:\n{text}", invoice.folder);
      assert_eq!(evaluator_answer("invoice", variant, "reverse-charge").0 == 1, printed, "{variant}: the evaluator agrees");
    }
    let _ = std::fs::remove_dir_all(&root);
  }
  let schema: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(gate_folder("en").join("data.schema.json")).expect("the schema")).expect("JSON");
  let client = &schema["properties"]["client"];
  assert_eq!(client["properties"]["countryCode"]["type"], serde_json::json!(["string", "null"]));
  assert_eq!(client["properties"]["isEU"]["type"], serde_json::json!(["boolean", "null"]));
  let required: Vec<&str> = client["required"].as_array().expect("a required list").iter().filter_map(|key| key.as_str()).collect();
  assert!(!required.contains(&"countryCode") && !required.contains(&"isEU"), "both are optional: {required:?}");
}

#[test]
fn hides_a_line_whose_rule_lost_its_field_even_when_the_data_holds_it() {
  let root = folder_copy("rules/flagged", "flagged");
  std::fs::copy(gate_folder("rules").join("invoice").join("r3-discount.json"), root.join("r3-discount.json")).expect("a variant is copied");
  for inputs in [&[][..], &[("data", "r3-discount.json")][..]] {
    let pages = page_lines(&compiled(&root, "invoice.typ", inputs));
    let text = page_text(&pages);
    assert!(!text.contains("Discount"), "{inputs:?}: a Show when on a deleted field reads it as missing and hides the line:\n{text}");
  }
  let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn prints_nothing_for_a_date_that_does_not_exist() {
  let root = folder_copy(ENGLISH.folder, "impossible-date");
  let text = std::fs::read_to_string(root.join("samples").join("short.json")).expect("the sample is readable");
  let mut sample: serde_json::Value = serde_json::from_str(&text).expect("JSON");
  sample["invoice"]["dueDate"] = serde_json::json!("2026-02-30");
  std::fs::write(root.join("impossible.json"), serde_json::to_string_pretty(&sample).expect("JSON")).expect("the data is written");
  let pages = page_lines(&compiled(&root, ENGLISH.source, &[("data", "impossible.json")]));
  let _ = std::fs::remove_dir_all(&root);
  let text = page_text(&pages);
  assert!(!text.contains("30 February 2026"), "no impossible date prints:\n{text}");
  assert!(pages.iter().flatten().any(|line| line.ends_with("Due date")), "the due date row prints empty:\n{text}");
  assert!(text.contains("Payment due by ."), "the due-date line prints without its date:\n{text}");
}

// ####################
// # THE STATEMENT
// ####################

#[test]
fn greys_a_disputed_row_and_reddens_a_due_date_before_the_statement_date_the_cell_over_the_row() {
  let root = folder_with_variants("statement", "statement", "r7");
  let lines = compile_variant(&root, "statement.typ", "statement.json");
  let row = |number: &str| line_runs(&lines, |line| line.starts_with(number)).unwrap_or_else(|| panic!("row {number} prints"));
  let date_run = |number: &str, date: &str| -> StyledRun {
    row(number).iter().find(|run| run.text == date).unwrap_or_else(|| panic!("{number} prints {date}: {:?}", row(number))).clone()
  };
  for (number, date, overdue) in [
    ("2026-0118", "19 September 2026", true),
    ("2026-0142", "14 October 2026", true),
    ("2026-0150", "15 October 2026", false),
    ("2026-0157", "31 October 2026", false),
  ] {
    let run = date_run(number, date);
    assert_eq!(is_red_bold(&run), overdue, "{number}: {run:?}");
    if !overdue {
      assert!(run.fill != RED && run.weight == REGULAR, "{number}: regular: {run:?}");
    }
    assert!(row(number).iter().filter(|run| run.text != date).all(|run| run.fill != GREY && run.weight == REGULAR), "{number}: the rest regular");
  }
  let disputed = row("2026-0131");
  let date = date_run("2026-0131", "2 October 2026");
  assert!(is_red_bold(&date), "the cell's red beats the row's grey: {date:?}");
  assert!(disputed.iter().filter(|run| run.text != "2 October 2026").all(|run| run.fill == GREY), "the rest of the row is grey: {disputed:?}");
  let broken = line_runs(&lines, |line| line.starts_with("2026-0161")).expect("the row with a broken date prints");
  assert_eq!(line_text(broken), "2026-0161 | \u{20AC}300.00", "a date that is not one prints nothing");
  assert!(broken.iter().all(|run| run.fill != RED));
  let red_dates = lines.iter().flatten().flatten().filter(|run| run.fill == RED).count();
  assert_eq!(evaluator_answer("statement", "statement.json", "overdue"), (red_dates as u64, 6), "three red due dates, as the evaluator counts");
  let undated = compile_variant(&root, "statement.typ", "r7-no-date.json");
  assert!(undated.iter().flatten().flatten().all(|run| run.fill != RED), "no statement date, no overdue");
  let _ = std::fs::remove_dir_all(&root);
}

// ####################
// # THE REMINDER
// ####################

#[test]
fn escalates_by_level_and_amount_and_carries_rules_on_ranges_of_text() {
  let root = folder_with_variants("reminder", "reminder", "r8");
  for (variant, amount, escalated, warning, final_notice) in [
    ("r8-level1.json", "\u{20AC}19,890.00", false, false, false),
    ("r8-level2-high.json", "\u{20AC}19,890.00", true, true, false),
    ("r8-level2-low.json", "\u{20AC}800.00", true, false, false),
    ("r8-level3-low.json", "\u{20AC}800.00", true, true, true),
    ("r8-level-missing.json", "\u{20AC}19,890.00", false, false, false),
    ("r8-level-string.json", "\u{20AC}800.00", false, false, false),
  ] {
    let lines = compile_variant(&root, "reminder.typ", variant);
    let sentence = line_runs(&lines, |line| line.starts_with("The amount of ")).expect("the amount prints");
    assert_eq!(line_text(sentence), format!("The amount of {amount} on invoice 2026-0142 remains unpaid."), "{variant}");
    let value = sentence.iter().find(|run| run.text.contains(amount.trim_start_matches('\u{20AC}'))).expect("the amount run");
    assert_eq!(is_red_bold(value), escalated, "{variant}: the amount chip {value:?}");
    assert!(sentence.iter().filter(|run| !run.text.contains(amount.trim_start_matches('\u{20AC}'))).all(|run| run.weight == REGULAR && run.fill != RED), "{variant}: the rest regular");
    assert_eq!(evaluator_answer("reminder", variant, "escalated").0 == 1, escalated, "{variant}: the evaluator agrees on the chip");
    let warned = line_runs(&lines, |line| line.starts_with("Without payment within "));
    assert_eq!(warned.is_some(), warning, "{variant}: the warning");
    assert_eq!(evaluator_answer("reminder", variant, "collection-warning").0 == 1, warning, "{variant}: the evaluator agrees on the warning");
    if let Some(warned) = warned {
      let delay = warned.iter().find(|run| run.text.contains("8 days")).expect("the delay run");
      assert_eq!(delay.weight == BOLD, final_notice, "{variant}: the delay range {delay:?}");
    }
  }
  let unnumbered = texts(&compile_variant(&root, "reminder.typ", "r8-no-invoice-number.json"));
  assert!(unnumbered.iter().flatten().any(|line| line == "The amount of \u{20AC}19,890.00 remains unpaid."), "the range of text leaves the sentence:\n{}", page_text(&unnumbered));
  let _ = std::fs::remove_dir_all(&root);
}

// ####################
// # THE PARITY PROBE
// ####################

/// The markers printed on the pages: every word C or F followed by digits.
fn printed_markers(pages: &[Vec<String>]) -> BTreeSet<String> {
  page_text(pages)
    .split(|character: char| !character.is_ascii_alphanumeric())
    .filter(|word| word.len() > 1 && (word.starts_with('C') || word.starts_with('F')) && word[1..].chars().all(|character| character.is_ascii_digit()))
    .map(str::to_string)
    .collect()
}

/// The body lines of the table whose header is `header`: "number | value", up to the next line that is not one.
fn table_rows(pages: &[Vec<String>], header: &str) -> Vec<String> {
  let lines: Vec<&String> = pages.iter().flatten().collect();
  let start = lines.iter().position(|line| line.as_str() == header).unwrap_or_else(|| panic!("the table {header:?} prints"));
  lines[start + 1..]
    .iter()
    .take_while(|line| line.split(" | ").next().is_some_and(|cell| cell.parse::<usize>().is_ok()))
    .map(|line| line.to_string())
    .collect()
}

#[test]
fn prints_exactly_what_the_typescript_evaluator_answers_over_hostile_values() {
  let text = std::fs::read_to_string(gate_folder("rules").join("parity").join("expected.json")).expect("the answers are readable");
  let expected: serde_json::Value = serde_json::from_str(&text).expect("JSON");
  let document = compiled(&gate_folder("parity"), "parity.typ", &[]);
  let pages = page_lines(&document);
  let wanted: BTreeSet<String> = expected["markers"].as_array().expect("markers").iter().map(|marker| marker.as_str().expect("a marker").to_string()).collect();
  let printed = printed_markers(&pages);
  let missing: Vec<&String> = wanted.difference(&printed).collect();
  let extra: Vec<&String> = printed.difference(&wanted).collect();
  assert!(missing.is_empty() && extra.is_empty(), "the page and the evaluator agree: missing {missing:?}, extra {extra:?}");

  let items: Vec<String> = expected["items"].as_array().expect("items").iter().map(|item| item.as_str().expect("an item").to_string()).collect();
  assert_eq!(table_rows(&pages, "No. | Item"), items, "the picked items, numbered contiguously");
  let styled = styled_lines(&document);
  let first = line_runs(&styled, |line| line == items[0]).expect("the first item prints");
  assert!(first.iter().all(|run| run.weight == BOLD), "a rule on the row number reads the printed number: {first:?}");
  for (header, key) in [("Level no. | Level", "levels"), ("Tag no. | Tag", "tags")] {
    let rows = table_rows(&pages, header);
    assert_eq!(rows.len() as u64, expected[key].as_u64().expect("a count"), "{key}: {rows:?}");
    for (index, row) in rows.iter().enumerate() {
      assert!(row.starts_with(&format!("{} | ", index + 1)), "{key}: numbered from 1 with no gap: {rows:?}");
    }
  }
  let text = page_text(&pages);
  assert!(text.contains("Before else after."), "a hidden chip before the word else:\n{text}");
  assert!(text.contains("Before overdue else after."), "a shown chip before the word else");
}
