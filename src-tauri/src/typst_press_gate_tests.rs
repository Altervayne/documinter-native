// The invoice filled from data, run as a developer runs it: its Folder export (written and checked in by the
// Vitest suite pressGate.test.ts) compiled on a stand-in for the stock `typst` command, from its default data and
// from each sample passed with `--input data=`, in English and in French. The checks read each laid-out page as
// lines of text, spaces compared byte for byte. The app's own compile of the same document is held against it,
// and hostile data shows the helpers never fail on a value, only on data that is not JSON at all.

use std::path::{Path, PathBuf};

use typst::foundations::Bytes;
use typst::layout::{Frame, FrameItem, Point};
use typst::syntax::DiagSpanKind;
use typst::text::Font;
use typst_layout::PagedDocument;

use crate::typst_compile::{compile_bundle_for_tests, compile_files_to_preview, register_asset, DiagnosticSeverity, SourceFile};
use crate::typst_disk_world::{stock_fonts_with, DiskWorld};
use crate::typst_export_fonts::EXPORT_FONT_FILES;

// ####################
// # EXPECTATIONS
// ####################

/// One language of the invoice: where its Folder is, and the strings its pages must and must not print.
struct Invoice {
  folder:         &'static str,
  source:         &'static str,
  page:           &'static str,
  of:             &'static str,
  header_row:     &'static str,
  running_header: &'static str,
  group:          &'static str,
  decimal:        &'static str,
  totals:         &'static [&'static str],
  long_strings:   &'static [&'static str],
  /// The strings of `long_strings` that carry the payment date, which a file without it does not print.
  dated_strings:  &'static [&'static str],
  short_strings:  &'static [&'static str],
  short_absent:   &'static [&'static str],
}

const ENGLISH: Invoice = Invoice {
  folder: "en",
  source: "invoice.typ",
  page: "Page",
  of: "of",
  header_row: "# | Description | Qty | Unit price | Amount",
  running_header: "Invoice 2026-0142, continued",
  group: ",",
  decimal: ".",
  totals: &[
    "Subtotal | \u{20AC}16,575.00",
    "VAT 20% | \u{20AC}3,315.00",
    "Total | \u{20AC}19,890.00",
    "Paid on 9 October 2026 | \u{2212}\u{20AC}19,890.00",
    "Balance due | \u{20AC}0.00",
  ],
  long_strings: &[
    "No. 2026-0142", "14 September 2026", "14 October 2026", "PO-DA-2291", "Label design, Morgon C\u{F4}te du Py 2026",
    "Two panels, 120 \u{D7} 80 cm", "4.60", "2,300.00", "1,400.00", "\u{20AC}16,575.00", "VAT 20%", "\u{20AC}3,315.00",
    "\u{20AC}19,890.00", "Paid on 9 October 2026", "\u{2212}\u{20AC}19,890.00", "Balance due", "\u{20AC}0.00", "PAID",
    "Attn. Claire Vasseur", "VAT FR17 482116390",
  ],
  dated_strings: &["Paid on 9 October 2026"],
  short_strings: &[
    "No. 2026-0157", "1 October 2026", "31 October 2026", "Librairie L'Atelier & Fils", "71000 M\u{E2}con, France",
    "40 x 60 cm, *matte* finish, ref #P_12 [v2]", "A5, two sides, $ and \u{20AC} price variants", "2.5", "3.10", "162.50",
    "\u{20AC}1,282.50", "VAT 20%", "\u{20AC}132.50", "VAT 5.5%", "\u{20AC}34.10", "\u{20AC}1,449.10",
  ],
  short_absent: &["Purchase order", "Attn.", "FR17", "Paid", "Balance due", "PAID", "continued"],
};

const FRENCH: Invoice = Invoice {
  folder: "fr",
  source: "facture.typ",
  page: "Page",
  of: "sur",
  header_row: "# | D\u{E9}signation | Qt\u{E9} | Prix unitaire | Montant",
  running_header: "Facture 2026-0142, suite",
  group: "\u{202F}",
  decimal: ",",
  totals: &[
    "Sous-total | 16\u{202F}575,00\u{A0}\u{20AC}",
    "TVA 20\u{202F}% | 3\u{202F}315,00\u{A0}\u{20AC}",
    "Total | 19\u{202F}890,00\u{A0}\u{20AC}",
    "Pay\u{E9} le 9 octobre 2026 | \u{2212}19\u{202F}890,00\u{A0}\u{20AC}",
    "Reste \u{E0} payer | 0,00\u{A0}\u{20AC}",
  ],
  long_strings: &[
    "N\u{B0} 2026-0142", "14 septembre 2026", "14 octobre 2026", "4,60", "2\u{202F}300,00", "1\u{202F}400,00",
    "16\u{202F}575,00\u{A0}\u{20AC}", "TVA 20\u{202F}%", "3\u{202F}315,00\u{A0}\u{20AC}", "19\u{202F}890,00\u{A0}\u{20AC}",
    "Pay\u{E9} le 9 octobre 2026", "\u{2212}19\u{202F}890,00\u{A0}\u{20AC}", "Reste \u{E0} payer", "0,00\u{A0}\u{20AC}",
    "PAY\u{C9}", "PO-DA-2291", "Claire Vasseur", "TVA FR17 482116390",
  ],
  dated_strings: &["Pay\u{E9} le 9 octobre 2026"],
  short_strings: &[
    "N\u{B0} 2026-0157", "1er octobre 2026", "31 octobre 2026", "Librairie L'Atelier & Fils", "71000 M\u{E2}con, France",
    "40 x 60 cm, *matte* finish, ref #P_12 [v2]", "2,5", "3,10", "162,50", "1\u{202F}282,50\u{A0}\u{20AC}",
    "TVA 20\u{202F}%", "132,50\u{A0}\u{20AC}", "TVA 5,5\u{202F}%", "34,10\u{A0}\u{20AC}", "1\u{202F}449,10\u{A0}\u{20AC}",
  ],
  short_absent: &["Bon de commande", "attention de", "FR17", "Pay\u{E9}", "Reste \u{E0} payer", "PAY\u{C9}", "suite"],
};

const INVOICES: [&Invoice; 2] = [&ENGLISH, &FRENCH];

// ####################
// # HELPERS
// ####################

fn gate_folder(name: &str) -> PathBuf {
  Path::new(env!("CARGO_MANIFEST_DIR")).join("tests").join("press-gate").join(name)
}

/// The fonts the stock CLI embeds plus the fonts the Folder ships (what `--font-path fonts` adds).
fn shipped_fonts() -> Vec<Font> {
  let mut fonts = stock_fonts_with(None);
  for (_, bytes) in EXPORT_FONT_FILES {
    fonts.extend(Font::iter(Bytes::new(bytes.to_vec())));
  }
  fonts
}

/// A stock compile of the Folder at `root`: the document, or the error messages; and the warnings either way.
fn stock_compile(root: &Path, source: &str, inputs: &[(&str, &str)]) -> (Result<PagedDocument, Vec<String>>, Vec<String>) {
  let world = DiskWorld::new(root, source, inputs, shipped_fonts());
  let warned = typst::compile::<PagedDocument>(&world);
  let warnings = warned.warnings.iter().map(|warning| warning.message.to_string()).collect();
  let output = warned.output.map_err(|errors| errors.iter().map(|error| error.message.to_string()).collect());
  (output, warnings)
}

/// A stock compile that must succeed with no warning, its PDF written: the document.
fn compiled(root: &Path, source: &str, inputs: &[(&str, &str)]) -> PagedDocument {
  let (output, warnings) = stock_compile(root, source, inputs);
  let document = output.unwrap_or_else(|errors| panic!("{source} {inputs:?} compiles: {errors:?}"));
  assert!(warnings.is_empty(), "{source} {inputs:?} compiles with no warning: {warnings:?}");
  typst_pdf::pdf(&document, &typst_pdf::PdfOptions::default()).unwrap_or_else(|errors| panic!("the PDF is written: {errors:?}"));
  document
}

struct TextRun {
  y:    f64,
  x:    f64,
  end:  f64,
  text: String,
}

/// Each page's text as visual lines, top to bottom: the text runs on one baseline joined left to right, touching
/// runs as one string, runs apart (table cells) with " | " between them.
fn page_lines(document: &PagedDocument) -> Vec<Vec<String>> {
  fn walk(frame: &Frame, origin: Point, out: &mut Vec<TextRun>) {
    for (position, item) in frame.items() {
      let at = origin + *position;
      match item {
        FrameItem::Group(group) => walk(&group.frame, at, out),
        FrameItem::Text(text) => out.push(TextRun {
          y:    at.y.to_pt(),
          x:    at.x.to_pt(),
          end:  at.x.to_pt() + text.width().to_pt(),
          text: text.text.to_string(),
        }),
        _ => {}
      }
    }
  }
  document
    .pages()
    .iter()
    .map(|page| {
      let mut runs = Vec::new();
      walk(&page.frame, Point::zero(), &mut runs);
      runs.sort_by(|first, second| first.y.total_cmp(&second.y));
      let mut baselines: Vec<Vec<TextRun>> = Vec::new();
      for run in runs {
        match baselines.last_mut() {
          Some(line) if (run.y - line[0].y).abs() <= 1.0 => line.push(run),
          _ => baselines.push(vec![run]),
        }
      }
      baselines
        .into_iter()
        .map(|mut line| {
          line.sort_by(|first, second| first.x.total_cmp(&second.x));
          let mut text = String::new();
          let mut end = f64::NEG_INFINITY;
          for run in line {
            if !text.is_empty() && run.x - end >= 1.0 {
              text.push_str(" | ");
            }
            text.push_str(&run.text);
            end = run.end;
          }
          text
        })
        .collect()
    })
    .collect()
}

fn page_text(pages: &[Vec<String>]) -> String {
  pages.iter().map(|lines| lines.join("\n")).collect::<Vec<_>>().join("\n\n")
}

/// Where a line sits: its page and its index on the page, the first match.
fn find_line(pages: &[Vec<String>], wanted: impl Fn(&str) -> bool) -> Option<(usize, usize)> {
  pages.iter().enumerate().find_map(|(page, lines)| lines.iter().position(|line| wanted(line)).map(|index| (page, index)))
}

fn count_lines(pages: &[Vec<String>], wanted: &str) -> usize {
  pages.iter().flatten().filter(|line| line.as_str() == wanted).count()
}

/// A number the way the invoice prints an amount: two decimals, grouped by thousands. An oracle written apart
/// from the Typst helpers it checks.
fn amount(value: f64, invoice: &Invoice) -> String {
  let cents = (value * 100.0).round() as i64;
  let whole = (cents / 100).to_string();
  let mut grouped = String::new();
  for (index, digit) in whole.chars().enumerate() {
    if index > 0 && (whole.len() - index) % 3 == 0 {
      grouped.push_str(invoice.group);
    }
    grouped.push(digit);
  }
  format!("{grouped}{}{:02}", invoice.decimal, cents % 100)
}

/// The items of a sample: description, detail, quantity, unit price and amount as printed.
fn sample_rows(sample: &serde_json::Value, invoice: &Invoice) -> Vec<(String, String, String, String, String)> {
  sample["items"]
    .as_array()
    .expect("the sample holds items")
    .iter()
    .map(|item| {
      let quantity = item["quantity"].as_f64().expect("a quantity");
      let quantity = if quantity.fract() == 0.0 { format!("{quantity}") } else { format!("{quantity}").replace('.', invoice.decimal) };
      (
        item["description"].as_str().expect("a description").to_string(),
        item["detail"].as_str().expect("a detail").to_string(),
        quantity,
        amount(item["unitPrice"].as_f64().expect("a unit price"), invoice),
        amount(item["amount"].as_f64().expect("an amount"), invoice),
      )
    })
    .collect()
}

fn read_sample(invoice: &Invoice, name: &str) -> serde_json::Value {
  let text = std::fs::read_to_string(gate_folder(invoice.folder).join("samples").join(name)).expect("the sample is readable");
  serde_json::from_str(&text).expect("the sample is JSON")
}

/// A copy of the Folder in a fresh directory, to add data files inside its root.
fn folder_copy(invoice: &Invoice, name: &str) -> PathBuf {
  fn copy(from: &Path, to: &Path) {
    std::fs::create_dir_all(to).expect("the copy folder is created");
    for entry in std::fs::read_dir(from).expect("the folder is readable") {
      let path = entry.expect("a folder entry").path();
      let target = to.join(path.file_name().expect("a file name"));
      if path.is_dir() {
        copy(&path, &target);
      } else {
        std::fs::copy(&path, &target).expect("a file is copied");
      }
    }
  }
  let root = std::env::temp_dir().join(format!("press-gate-{}-{name}-{}", invoice.folder, std::process::id()));
  let _ = std::fs::remove_dir_all(&root);
  copy(&gate_folder(invoice.folder), &root);
  root
}

fn assert_prints(pages: &[Vec<String>], strings: &[&str], label: &str) {
  let text = page_text(pages);
  for wanted in strings {
    assert!(text.contains(wanted), "{label} prints {wanted:?}:\n{text}");
  }
}

// ####################
// # THE PASS TEST
// ####################

#[test]
fn compiles_from_the_default_data_and_from_each_sample_with_no_warning() {
  for invoice in INVOICES {
    let root = gate_folder(invoice.folder);
    let default = page_lines(&compiled(&root, invoice.source, &[]));
    let long = page_lines(&compiled(&root, invoice.source, &[("data", "samples/long.json")]));
    let short = page_lines(&compiled(&root, invoice.source, &[("data", "samples/short.json")]));
    assert_eq!(default, long, "{}: the default data is the long sample, page for page", invoice.folder);
    assert_eq!(long.len(), 2, "{}: the long invoice runs to two pages", invoice.folder);
    assert_eq!(short.len(), 1, "{}: the short invoice fits one page", invoice.folder);
  }
}

#[test]
fn repeats_every_item_in_order_whole_on_its_page_under_a_header_on_each_page() {
  for invoice in INVOICES {
    let pages = page_lines(&compiled(&gate_folder(invoice.folder), invoice.source, &[("data", "samples/long.json")]));
    let rows = sample_rows(&read_sample(invoice, "long.json"), invoice);
    assert_eq!(rows.len(), 18);
    let mut previous = None;
    for (index, (description, detail, quantity, unit_price, total)) in rows.iter().enumerate() {
      let number = index + 1;
      let line = format!("{number} | {description} | {quantity} | {unit_price} | {total}");
      assert_eq!(count_lines(&pages, &line), 1, "{}: row {number} prints once as {line:?}:\n{}", invoice.folder, page_text(&pages));
      let place = find_line(&pages, |candidate| candidate == line).expect("the row is printed");
      assert_eq!(pages[place.0].get(place.1 + 1), Some(detail), "{}: row {number}'s detail line follows it on its page", invoice.folder);
      if let Some(before) = previous {
        assert!(place > before, "{}: row {number} comes after the row before it", invoice.folder);
      }
      previous = Some(place);
    }
    for (page, lines) in pages.iter().enumerate() {
      let headers: Vec<usize> = lines.iter().enumerate().filter(|(_, line)| line.as_str() == invoice.header_row).map(|(index, _)| index).collect();
      assert_eq!(headers.len(), 1, "{}: page {} carries the items header once", invoice.folder, page + 1);
      let first_row = lines.iter().position(|line| line.split(" | ").next().is_some_and(|cell| cell.parse::<usize>().is_ok()) && line.contains(" | "));
      assert!(first_row.is_some_and(|row| row > headers[0]), "{}: page {} prints an item right under its header", invoice.folder, page + 1);
    }
  }
}

#[test]
fn prints_the_running_header_after_the_first_page_and_the_page_count_on_every_page() {
  for invoice in INVOICES {
    let root = gate_folder(invoice.folder);
    let long = page_lines(&compiled(&root, invoice.source, &[("data", "samples/long.json")]));
    assert_ne!(long[0][0], invoice.running_header, "{}: page 1 has no running header", invoice.folder);
    assert_eq!(count_lines(&long[..1], invoice.running_header), 0);
    assert_eq!(long[1][0], invoice.running_header, "{}: page 2 opens with the running header", invoice.folder);
    let short = page_lines(&compiled(&root, invoice.source, &[("data", "samples/short.json")]));
    for (pages, count) in [(&long, 2), (&short, 1)] {
      for (index, lines) in pages.iter().enumerate() {
        assert_eq!(lines.last().map(String::as_str), Some(format!("{} {} {} {count}", invoice.page, index + 1, invoice.of).as_str()), "{}: page {} ends with its number", invoice.folder, index + 1);
      }
    }
    assert!(!page_text(&short).contains(invoice.running_header), "{}: the short invoice has no running header", invoice.folder);
  }
}

#[test]
fn prints_the_totals_whole_after_the_last_item() {
  for invoice in INVOICES {
    let pages = page_lines(&compiled(&gate_folder(invoice.folder), invoice.source, &[("data", "samples/long.json")]));
    let last_item = find_line(&pages, |line| line.starts_with("18 | ")).expect("row 18 is printed");
    let places: Vec<(usize, usize)> = invoice.totals.iter().map(|line| {
      find_line(&pages, |candidate| candidate == *line).unwrap_or_else(|| panic!("{}: the totals print {line:?}:\n{}", invoice.folder, page_text(&pages)))
    }).collect();
    assert!(places.iter().all(|place| place.0 == places[0].0), "{}: the totals table is whole on one page", invoice.folder);
    assert!(places.windows(2).all(|pair| pair[1].1 == pair[0].1 + 1), "{}: the totals lines follow each other", invoice.folder);
    assert!(places[0] > last_item, "{}: the totals come after row 18", invoice.folder);
  }
}

#[test]
fn prints_every_value_byte_for_byte_and_nothing_for_what_the_short_invoice_lacks() {
  for invoice in INVOICES {
    let root = gate_folder(invoice.folder);
    let long = page_lines(&compiled(&root, invoice.source, &[("data", "samples/long.json")]));
    assert_prints(&long, invoice.long_strings, &format!("{} long", invoice.folder));
    let short = page_lines(&compiled(&root, invoice.source, &[("data", "samples/short.json")]));
    assert_prints(&short, invoice.short_strings, &format!("{} short", invoice.folder));
    let text = page_text(&short);
    for absent in invoice.short_absent {
      assert!(!text.contains(absent), "{} short prints no {absent:?}:\n{text}", invoice.folder);
    }
    assert!(short[0].iter().all(|line| !line.trim().is_empty()), "{}: no empty line where a hidden line was", invoice.folder);
  }
}

#[test]
fn prints_nothing_for_a_missing_value_and_still_compiles() {
  for invoice in INVOICES {
    let root = folder_copy(invoice, "undated");
    let mut sample = read_sample(invoice, "long.json");
    sample["payment"].as_object_mut().expect("a payment").remove("date");
    std::fs::write(root.join("undated.json"), serde_json::to_string_pretty(&sample).expect("JSON")).expect("the data is written");
    let pages = page_lines(&compiled(&root, invoice.source, &[("data", "undated.json")]));
    let _ = std::fs::remove_dir_all(&root);
    assert_eq!(pages.len(), 2, "{}: still two pages", invoice.folder);
    let kept: Vec<&str> = invoice.long_strings.iter().copied().filter(|wanted| !invoice.dated_strings.contains(wanted)).collect();
    assert_prints(&pages, &kept, &format!("{} undated", invoice.folder));
    let date = if invoice.folder == "en" { "9 October 2026" } else { "9 octobre 2026" };
    assert!(!page_text(&pages).contains(date), "{}: the removed date prints nowhere", invoice.folder);
  }
}

#[test]
fn compiles_the_single_typ_alone_from_its_embedded_sample_and_from_an_input() {
  for invoice in INVOICES {
    let folder = gate_folder(invoice.folder);
    let long = page_lines(&compiled(&folder, invoice.source, &[("data", "samples/long.json")]));
    let short = page_lines(&compiled(&folder, invoice.source, &[("data", "samples/short.json")]));
    let root = std::env::temp_dir().join(format!("press-gate-single-{}-{}", invoice.folder, std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    std::fs::create_dir_all(&root).expect("the folder is created");
    let single = gate_folder(&format!("{}-single", invoice.folder)).join(invoice.source);
    std::fs::copy(single, root.join(invoice.source)).expect("the Single .typ is copied");
    std::fs::copy(folder.join("samples").join("short.json"), root.join("short.json")).expect("a sample is copied");
    let alone = page_lines(&compiled(&root, invoice.source, &[]));
    let with_input = page_lines(&compiled(&root, invoice.source, &[("data", "short.json")]));
    let _ = std::fs::remove_dir_all(&root);
    assert_eq!(alone, long, "{}: alone, the Single .typ prints its embedded sample", invoice.folder);
    assert_eq!(with_input, short, "{}: --input data= replaces it", invoice.folder);
  }
}

#[test]
fn prints_a_missing_font_warning_only_without_the_shipped_fonts() {
  let root = gate_folder(ENGLISH.folder);
  let world = DiskWorld::new(&root, ENGLISH.source, &[], stock_fonts_with(None));
  let warned = typst::compile::<PagedDocument>(&world);
  assert!(warned.output.is_ok(), "stock Typst alone still compiles the invoice");
  assert!(warned.warnings.iter().any(|warning| warning.message.to_lowercase().contains("unknown font family")), "and says the text face is missing");
}

// ####################
// # THE APP'S COMPILE
// ####################

/// The app's compile of the invoice's preview bundle with a sample as its data: the pages as lines.
fn app_pages(invoice: &Invoice, sample: &str) -> Vec<Vec<String>> {
  let preview = gate_folder(&format!("{}-preview", invoice.folder));
  let read = |name: &str| std::fs::read_to_string(preview.join(name)).expect("a preview file is readable");
  let logo = read("logo-path.txt");
  let logo_bytes = std::fs::read(gate_folder(invoice.folder).join(logo.trim_start_matches('/'))).expect("the logo is readable");
  register_asset(&logo, logo_bytes).expect("the logo registers");
  let data = std::fs::read_to_string(gate_folder(invoice.folder).join("samples").join(sample)).expect("the sample is readable");
  let files = [
    SourceFile { path: "/main.typ".to_string(), text: read("main.typ") },
    SourceFile { path: "/press.typ".to_string(), text: read("press.typ") },
    SourceFile { path: "/data.json".to_string(), text: data },
  ];
  page_lines(&compile_bundle_for_tests(&files).unwrap_or_else(|errors| panic!("the app compiles the invoice: {errors:?}")))
}

#[test]
fn the_app_prints_the_same_pages_as_stock_typst_for_each_sample() {
  for invoice in INVOICES {
    for sample in ["long.json", "short.json"] {
      let data = format!("samples/{sample}");
      let stock = page_lines(&compiled(&gate_folder(invoice.folder), invoice.source, &[("data", data.as_str())]));
      assert_eq!(app_pages(invoice, sample), stock, "{} {sample}: the app's pages are the stock pages, line for line", invoice.folder);
    }
  }
}

#[test]
fn places_a_data_file_that_is_not_json_in_the_data_file_on_no_node() {
  let preview = gate_folder("en-preview");
  let read = |name: &str| std::fs::read_to_string(preview.join(name)).expect("a preview file is readable");
  let files = [
    SourceFile { path: "/main.typ".to_string(), text: read("main.typ") },
    SourceFile { path: "/press.typ".to_string(), text: read("press.typ") },
    SourceFile { path: "/data.json".to_string(), text: "{\"invoice\": {\"number\": 1,}}".to_string() },
  ];
  let result = compile_files_to_preview(&files, Vec::new());
  assert!(!result.ok, "data that is not JSON fails the compile");
  let errors: Vec<_> = result.diagnostics.iter().filter(|diagnostic| diagnostic.severity == DiagnosticSeverity::Error).collect();
  assert!(!errors.is_empty());
  assert!(errors.iter().all(|error| error.file.as_deref() == Some("/data.json") && error.line == Some(1) && error.node.is_none()), "{errors:?}");
}

// ####################
// # HOSTILE DATA
// ####################

/// Data a developer might send by mistake, every value of the wrong shape somewhere. Each must compile.
const HOSTILE_DATA: &[(&str, &str)] = &[
  ("empty", "{}"),
  ("nulls", r#"{"invoice": null, "client": {"name": null, "attention": null}, "items": [null, {"description": null, "quantity": null, "unitPrice": null, "amount": null}], "subtotal": null, "taxes": null, "total": null, "payment": null}"#),
  ("wrong-types", r#"{"invoice": "2026", "client": [1, 2], "items": {"description": "x"}, "subtotal": "abc", "taxes": [{"rate": "20%", "amount": true}, 7, "x"], "total": {"value": 1}, "payment": {"date": 20261009, "amount": "12,50", "balanceDue": [1]}}"#),
  ("dates", r#"{"invoice": {"number": 7, "issueDate": "24/09/2026", "dueDate": "2026-13-45"}, "payment": {"date": "2026-02-30T10:00:00Z", "amount": -0.004, "balanceDue": -1234.5}}"#),
  ("numbers", r#"{"items": [{"description": "n", "quantity": 1e308, "unitPrice": -1e20, "amount": 123456789012345678901234567890}, {"quantity": 0.1, "unitPrice": 0.30000000000000004, "amount": 1e-7}, {"quantity": "1999.50", "unitPrice": "-0", "amount": "99999999999999999999.5"}], "subtotal": 1.7976931348623157e308, "total": -0.0, "taxes": [{"rate": 5.55555555555555555, "amount": "1e5"}]}"#),
  ("markup", r##"{"invoice": {"number": "#pagebreak() $x$ <label> @ref"}, "client": {"name": "*bold* _em_ `raw` [a] ]] // no comment", "street": "\\ \" #let x = 1", "city": "= Heading\n- item\n+ enum", "country": ")]};"}, "items": [{"description": "#{panic(\"no\")}", "detail": "/* open", "quantity": 1, "unitPrice": 1, "amount": 1}]}"##),
  ("array-root", "[1, 2, 3]"),
  ("string-root", "\"just text\""),
  ("null-root", "null"),
  ("number-root", "42"),
];

#[test]
fn never_fails_on_a_value_of_the_wrong_shape() {
  let root = folder_copy(&ENGLISH, "hostile");
  let long_text = "lorem ipsum ".repeat(1500);
  let huge = format!(r#"{{"client": {{"name": "{long_text}"}}, "invoice": {{"number": "{}"}}, "items": [{{"description": "{long_text}", "detail": "{}"}}]}}"#, "9".repeat(5000), "w".repeat(3000));
  let mut cases: Vec<(String, String)> = HOSTILE_DATA.iter().map(|(name, text)| (name.to_string(), text.to_string())).collect();
  cases.push(("huge".to_string(), huge));
  for (name, text) in &cases {
    let file = format!("{name}.json");
    std::fs::write(root.join(&file), text).expect("the data is written");
    let (output, warnings) = stock_compile(&root, ENGLISH.source, &[("data", file.as_str())]);
    let document = output.unwrap_or_else(|errors| panic!("{name}: hostile data never fails the compile: {errors:?}"));
    assert!(warnings.is_empty(), "{name}: no warning: {warnings:?}");
    typst_pdf::pdf(&document, &typst_pdf::PdfOptions::default()).unwrap_or_else(|errors| panic!("{name}: the PDF is written: {errors:?}"));
    if *name == "markup" {
      let text = page_text(&page_lines(&document));
      for literal in ["#pagebreak() $x$ <label> @ref", "*bold* _em_ `raw` [a] ]] // no comment", "#{panic(\"no\")}", "/* open", ")]};"] {
        assert!(text.contains(literal), "markup in data prints literally: {literal:?}:\n{text}");
      }
    }
  }
  let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn fails_only_on_data_that_is_not_json_and_names_the_data_file() {
  let root = folder_copy(&ENGLISH, "unreadable");
  let cases: [(&str, &[u8]); 3] = [
    ("broken", b"{\"invoice\": {\"number\": \"1\",}}"),
    ("bom", b"\xEF\xBB\xBF{}"),
    ("missing", b""),
  ];
  for (name, bytes) in cases {
    let file = format!("{name}.json");
    if name != "missing" {
      std::fs::write(root.join(&file), bytes).expect("the data is written");
    }
    let world = DiskWorld::new(&root, ENGLISH.source, &[("data", file.as_str())], shipped_fonts());
    let warned = typst::compile::<PagedDocument>(&world);
    let errors = warned.output.expect_err("data that is not JSON fails the compile");
    let located: Vec<String> = errors.iter().map(|error| {
      let place = match error.span.get() {
        DiagSpanKind::Number { id, .. } | DiagSpanKind::Range { id, .. } => id.vpath().get_with_slash().to_string(),
        DiagSpanKind::Detached => String::new(),
      };
      format!("{place}: {}", error.message)
    }).collect();
    let expected_file = if name == "missing" { format!("/{}", ENGLISH.source) } else { format!("/{file}") };
    assert!(located.iter().all(|line| line.starts_with(&expected_file)), "{name}: the error points at {expected_file}: {located:?}");
  }
  let _ = std::fs::remove_dir_all(&root);
}
