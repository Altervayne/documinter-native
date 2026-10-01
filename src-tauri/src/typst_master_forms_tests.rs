// The page template pass test, native half. masterFormsGate.test.ts writes a three-page letter to a checked-in
// folder: its preview bundle (the master's lists in side files, included by `context` closures), its node table
// and its standalone .typ. Compiled here the way the preview compiles it, the side files must print the pixels of
// the same lists written in place in the page rule; the first-page lists print on page one only and the
// following-pages lists on every page after it; page one's text starts where the master says, measured from the
// paper edge; the stamp anchored before the totals stays on the totals' page, at the same place against them,
// wherever the page ends; and each
// fixed-height address window reports how far its text runs past it, per overflow rule.

use typst::foundations::{Label, Str};
use typst::layout::{Frame, FrameItem, Point, Transform};
use typst_layout::PagedDocument;

use crate::typst_compile::{compile_bundle_for_tests, compile_files_to_preview, SourceFile};
use crate::typst_gate_support::{gate_folder, page_lines, preview_bundle, source_files, styled_lines};
use crate::typst_pages::render_page_png;
use crate::typst_regions::{ClickRegion, NodeEntry};

// ####################
// # FOLDER
// ####################

/// The letter's preview bundle.
fn bundle() -> Vec<SourceFile> {
  source_files(&gate_folder("masters").join("bundle"))
}

fn node_table() -> Vec<NodeEntry> {
  let text = std::fs::read_to_string(gate_folder("masters").join("nodes.json")).expect("the node table is readable");
  serde_json::from_str(&text).expect("the node table parses")
}

fn main_text(files: &[SourceFile]) -> String {
  files.iter().find(|file| file.path == "/main.typ").expect("the bundle has its main file").text.clone()
}

fn with_main(files: &[SourceFile], main: String) -> Vec<SourceFile> {
  files.iter().map(|file| if file.path == "/main.typ" { SourceFile { path: file.path.clone(), text: main.clone() } } else { file.clone() }).collect()
}

/// The bundle with every master list written in place in the page rule, as content, and its side file dropped:
/// the literal form the side files replace. Main already imports what the side files import.
fn written_in_place(files: &[SourceFile]) -> Vec<SourceFile> {
  let mut main = main_text(files);
  for file in files.iter().filter(|file| file.path.starts_with("/master/")) {
    let content: Vec<&str> = file.text.lines().filter(|line| !line.starts_with("#import ")).collect();
    let include = format!("include \"{}\"", file.path);
    assert!(main.contains(&include), "main includes {}", file.path);
    main = main.replace(&include, &format!("[{}]", content.join("\n")));
  }
  with_main(&files.iter().filter(|file| !file.path.starts_with("/master/")).cloned().collect::<Vec<_>>(), main)
}

fn document(files: &[SourceFile]) -> PagedDocument {
  compile_bundle_for_tests(files).unwrap_or_else(|errors| panic!("the letter compiles: {errors:?}"))
}

// ####################
// # PAGES
// ####################

fn label(name: &str) -> Label {
  Label::construct(Str::from(name)).expect("a valid label")
}

/// The page of the first group carrying a label.
fn page_of_label(document: &PagedDocument, name: &str) -> Option<usize> {
  fn holds(frame: &Frame, wanted: Label) -> bool {
    frame.items().any(|(_, item)| matches!(item, FrameItem::Group(group) if group.label == Some(wanted) || holds(&group.frame, wanted)))
  }
  document.pages().iter().position(|page| holds(&page.frame, label(name)))
}

/// The page-space origin of the first group carrying a label on a page.
fn labeled_origin(document: &PagedDocument, page: usize, name: &str) -> (f64, f64) {
  fn find(frame: &Frame, ts: Transform, wanted: Label) -> Option<(f64, f64)> {
    frame.items().find_map(|(position, item)| match item {
      FrameItem::Group(group) => {
        let group_ts = ts.pre_concat(Transform::translate(position.x, position.y)).pre_concat(group.transform);
        if group.label == Some(wanted) {
          let origin = Point::zero().transform(group_ts);
          Some((origin.x.to_pt(), origin.y.to_pt()))
        } else {
          find(&group.frame, group_ts, wanted)
        }
      }
      _ => None,
    })
  }
  find(&document.pages()[page].frame, Transform::identity(), label(name)).unwrap_or_else(|| panic!("page {page} carries {name}"))
}

/// The page and baseline of the first run of glyphs starting with `text`.
fn run_starting(document: &PagedDocument, text: &str) -> (usize, f64) {
  styled_lines(document)
    .into_iter()
    .enumerate()
    .find_map(|(page, lines)| lines.into_iter().flatten().find(|run| run.text.starts_with(text)).map(|run| (page, run.y)))
    .unwrap_or_else(|| panic!("{text:?} prints"))
}

/// The page's glyph runs in paint order.
fn painted_texts(document: &PagedDocument, page: usize) -> Vec<String> {
  fn walk(frame: &Frame, out: &mut Vec<String>) {
    for (_, item) in frame.items() {
      match item {
        FrameItem::Group(group) => walk(&group.frame, out),
        FrameItem::Text(text) => out.push(text.text.to_string()),
        _ => {}
      }
    }
  }
  let mut texts = Vec::new();
  walk(&document.pages()[page].frame, &mut texts);
  texts
}

/// The sizes of the glyph runs inside the group carrying a label.
fn text_sizes_under(document: &PagedDocument, name: &str) -> Vec<f64> {
  fn sizes(frame: &Frame, out: &mut Vec<f64>) {
    for (_, item) in frame.items() {
      match item {
        FrameItem::Group(group) => sizes(&group.frame, out),
        FrameItem::Text(text) => out.push(text.size.to_pt()),
        _ => {}
      }
    }
  }
  fn find(frame: &Frame, wanted: Label, out: &mut Vec<f64>) {
    for (_, item) in frame.items() {
      if let FrameItem::Group(group) = item {
        if group.label == Some(wanted) {
          sizes(&group.frame, out);
        } else {
          find(&group.frame, wanted, out);
        }
      }
    }
  }
  let mut out = Vec::new();
  for page in document.pages() {
    find(&page.frame, label(name), &mut out);
  }
  out
}

/// The baseline of the topmost line of body text on a page: the first run no page template list printed.
fn first_body_baseline(document: &PagedDocument, page: usize) -> f64 {
  let template = ["header", "COPY", "LOGO", "Page ", " / ", "WATERMARK"];
  styled_lines(document)[page]
    .iter()
    .flatten()
    .filter(|run| !template.iter().any(|mark| run.text.contains(mark)))
    .map(|run| run.y)
    .fold(f64::INFINITY, f64::min)
}

fn region<'map>(click_map: &'map [ClickRegion], id: &str) -> &'map ClickRegion {
  click_map.iter().find(|region| region.id == id).unwrap_or_else(|| panic!("{id} has a box"))
}

// ####################
// # TESTS
// ####################

#[test]
fn side_file_masters_print_the_pixels_of_the_lists_written_in_place() {
  let files = bundle();
  let closures = document(&files);
  let literal = document(&written_in_place(&files));
  assert_eq!(closures.pages().len(), 3, "the letter runs to three pages");
  assert_eq!(literal.pages().len(), closures.pages().len());
  for (index, (closure_page, literal_page)) in closures.pages().iter().zip(literal.pages()).enumerate() {
    let closure_png = render_page_png(closure_page, 2.0).expect("the page renders");
    let literal_png = render_page_png(literal_page, 2.0).expect("the page renders");
    assert!(closure_png == literal_png, "page {} prints the same pixels either way", index + 1);
  }
  let standalone_source = std::fs::read_to_string(gate_folder("masters").join("standalone.typ")).expect("the standalone export is readable");
  let standalone = document(&[SourceFile { path: "/main.typ".to_string(), text: standalone_source }]);
  assert_eq!(page_lines(&standalone), page_lines(&closures), "the standalone export prints the same lines");
}

#[test]
fn prints_the_first_page_lists_on_page_one_and_the_following_lists_on_every_page_after_it() {
  let letter = document(&bundle());
  let lines = page_lines(&letter);
  let count = lines.len();
  let prints = |page: usize, text: &str| lines[page].iter().any(|line| line.contains(text));
  for (page, _) in lines.iter().enumerate() {
    let number = page + 1;
    assert!(prints(page, "Atelier Moreau, running header") && prints(page, "LOGO"), "page {number} prints the every-page lists");
    assert!(prints(page, &format!("Page {number} of {count}")) && prints(page, &format!("{number} / {count}")), "page {number} numbers itself, in the footer and in a page item");
    let first = page == 0;
    assert_eq!(prints(page, "First page header"), first, "page {number}: the first-page header");
    assert_eq!(prints(page, "WATERMARK"), first, "page {number}: the first-page background item");
    assert_eq!(prints(page, "Domaine des Aubiers"), first, "page {number}: the first-page address windows");
    assert_eq!(prints(page, "Following pages header"), !first, "page {number}: the following-pages header");
    assert_eq!(prints(page, "COPY"), !first, "page {number}: the following-pages foreground item");
  }
  let painted = painted_texts(&letter, 0);
  let position = |text: &str| painted.iter().position(|run| run.starts_with(text)).unwrap_or_else(|| panic!("{text:?} is painted"));
  assert!(position("WATERMARK") < position("First line of the flow"), "a background item is painted behind the text");
  assert!(position("1 / 3") > position("First line of the flow"), "a foreground item is painted in front of it");
}

#[test]
fn starts_page_one_text_where_the_master_says_measured_from_the_paper_edge() {
  let files = bundle();
  let main = main_text(&files);
  let start = "#v(51mm - 29mm)\n";
  assert!(main.contains(start), "the flow opens with page one's content start");
  let letter = document(&files);
  let at_the_margin = document(&with_main(&files, main.replacen(start, "", 1)));
  let at_51 = document(&with_main(&files, main.replacen(start, "", 1).replacen("top: 29mm", "top: 51mm", 1)));

  let (page, baseline) = run_starting(&letter, "First line of the flow");
  let (_, expected) = run_starting(&at_51, "First line of the flow");
  assert_eq!(page, 0);
  assert!((baseline - expected).abs() < 0.01, "page one's first line sits at {baseline} pt, as under a 51 mm margin ({expected} pt)");
  let (_, margin_baseline) = run_starting(&at_the_margin, "First line of the flow");
  let following = first_body_baseline(&letter, 1);
  assert!((following - margin_baseline).abs() < 0.01, "page two's first line keeps the 29 mm margin: {following} pt against {margin_baseline} pt");
}

#[test]
fn keeps_a_flow_item_on_its_anchor_page_wherever_the_page_ends() {
  let files = bundle();
  let main = main_text(&files);
  let item = main.find("#flow-item-marker(right,").expect("the stamp leaves its marker before the totals, on their side");
  let mut pages = std::collections::BTreeSet::new();
  let mut offsets: Vec<(f64, f64)> = Vec::new();
  for step in 0..=40 {
    let pushed = format!("{}#v({}pt)\n\n{}", &main[..item], step * 20, &main[item..]);
    let letter = document(&with_main(&files, pushed));
    let (totals_page, totals_baseline) = run_starting(&letter, "Subtotal");
    assert_eq!(page_of_label(&letter, "place-stamp"), Some(totals_page), "pushed {} pt: the stamp prints on the totals' page", step * 20);
    let origin = labeled_origin(&letter, totals_page, "place-stamp");
    offsets.push((origin.0, origin.1 - totals_baseline));
    pages.insert(totals_page);
  }
  assert!(pages.len() >= 2, "the sweep moves the totals across a page end: {pages:?}");
  let (first_x, first_y) = offsets[0];
  let drift = offsets.iter().map(|(x, y)| (x - first_x).abs().max((y - first_y).abs())).fold(0.0, f64::max);
  assert!(drift < 0.0001, "the stamp keeps its place against the totals wherever the page ends: {drift} pt at most");
}

#[test]
fn reports_how_far_a_fixed_height_frame_overflows_by_its_rule() {
  let result = compile_files_to_preview(&bundle(), node_table());
  assert!(result.ok, "the letter compiles: {:?}", result.errors);
  let map = &result.click_map;

  let clipped = region(map, "window-clip").overflow.expect("a clipped window whose text runs past it reports it");
  assert_eq!(clipped.hidden_lines, 1, "of four lines in a 12 mm window, the fourth is hidden: {clipped:?}");
  let warned = region(map, "window-warn").overflow.expect("a window that warns reports its overflow");
  assert!(warned.overflow_pt > 10.0 && warned.hidden_lines == 1, "{warned:?}");
  assert!(region(map, "window-shrink").overflow.is_none(), "a shrunk window whose text fits reports nothing");
  let floor = region(map, "window-floor").overflow.expect("a window at its smallest size and still too long reports it");
  assert!(floor.hidden_lines >= 1, "{floor:?}");
  assert!(region(map, "window-fits").overflow.is_none(), "a window whose text fits reports nothing");
  assert!(region(map, "stamp").overflow.is_none() && region(map, "stamp").frame.is_some(), "the turned stamp fits its frame");
  assert!(region(map, "logo").overflow.is_none(), "a frame without a height is never measured");

  let letter = document(&bundle());
  let shrunk = text_sizes_under(&letter, "place-window-shrink");
  assert!(shrunk.iter().all(|size| *size < 11.0 && *size >= 8.0), "the shrunk window's text is smaller, never below 8 pt: {shrunk:?}");
  let at_floor = text_sizes_under(&letter, "place-window-floor");
  assert!(at_floor.iter().all(|size| (size - 8.0).abs() < 0.01), "the overlong window's text stops at 8 pt: {at_floor:?}");

  let upright = serde_json::to_value(region(map, "intro")).expect("a region serializes");
  let keys: Vec<&String> = upright.as_object().expect("an object").keys().collect();
  assert_eq!(keys, ["baseline", "height", "id", "page", "width", "x", "y"], "an upright line of text carries its baseline and no other extra");
}

// ####################
// # COST
// ####################

/// A 49-page report built from the letter: its flow repeated after itself.
fn report(files: &[SourceFile]) -> Vec<SourceFile> {
  let main = main_text(files);
  let start = main.find("First line of the flow.").expect("the flow is in main");
  let flow = main[start..].to_string();
  with_main(files, format!("{main}{}", format!("\n{flow}").repeat(20)))
}

/// The invoice's preview bundle with a logo on its every-page background, the item a master move drags.
fn invoice_with_logo() -> Vec<SourceFile> {
  let data = std::fs::read_to_string(gate_folder("en").join("samples").join("long.json")).expect("the sample is readable");
  let mut files = preview_bundle("en", data);
  let first = "if here().page() == 1 { include \"/master/invoice-master/first/background.typ\" }";
  let main = main_text(&files);
  let background = format!("background: context {{ {first}; flow-items(\"behind\") }}");
  assert!(main.contains(&background), "the invoice's background holds its first-page list, then the flow items behind the text");
  let every = format!("background: context {{ include \"/master/invoice-master/every/background.typ\"; {first}; flow-items(\"behind\") }}");
  files = with_main(&files, main.replacen(&background, &every, 1));
  files.push(SourceFile { path: "/master/invoice-master/every/background.typ".to_string(), text: logo_item(18) });
  files
}

fn logo_item(dx: usize) -> String {
  format!("#place(top + left, dx: {dx}mm, dy: 8mm)[#box[#box(width: 30mm)[LOGO]] <place-logo>]")
}

/// The median and the range of the app's compile time over a run of edits, each step one edit of `edit`.
fn compile_times(files: &[SourceFile], edit: &dyn Fn(&[SourceFile], usize) -> Vec<SourceFile>, literal: bool) -> (f64, f64, f64, usize) {
  let form = |files: Vec<SourceFile>| if literal { written_in_place(&files) } else { files };
  let warm = compile_files_to_preview(&form(edit(files, 0)), Vec::new());
  assert!(warm.ok, "{:?}", warm.errors);
  let mut times: Vec<f64> = (1..=16)
    .map(|step| {
      let result = compile_files_to_preview(&form(edit(files, step)), Vec::new());
      assert!(result.ok, "{:?}", result.errors);
      result.timings.compile_ms
    })
    .collect();
  times.sort_by(f64::total_cmp);
  (times[times.len() / 2], times[0], times[times.len() - 1], warm.pages.len())
}

fn edit_file(files: &[SourceFile], path: &str, change: impl Fn(&str) -> String) -> Vec<SourceFile> {
  files.iter().map(|file| if file.path == path { SourceFile { path: file.path.clone(), text: change(&file.text) } } else { file.clone() }).collect()
}

#[test]
#[ignore = "a measurement, run with --release --ignored --nocapture"]
fn measures_a_master_edit_in_side_files_against_the_literal_form() {
  let letter = report(&bundle());
  let invoice = invoice_with_logo();
  type Edit = Box<dyn Fn(&[SourceFile], usize) -> Vec<SourceFile>>;
  let cases: Vec<(&str, &Vec<SourceFile>, Edit)> = vec![
    ("report, master logo move", &letter, Box::new(|files, step| edit_file(files, "/master/letter/every/background.typ", |text| text.replace("dx: 18mm", &format!("dx: {}mm", 18 + step))))),
    ("report, header edit", &letter, Box::new(|files, step| edit_file(files, "/master/letter/every/header.typ", |text| format!("{text} {step}")))),
    ("report, body word edit", &letter, Box::new(|files, step| edit_file(files, "/main.typ", |text| text.replacen("First line of the flow.", &format!("First line of the flow {step}."), 1)))),
    ("invoice, master logo move", &invoice, Box::new(|files, step| edit_file(files, "/master/invoice-master/every/background.typ", |_| logo_item(18 + step)))),
    ("invoice, running header edit", &invoice, Box::new(|files, step| edit_file(files, "/master/invoice-master/following/header.typ", |text| text.replace("continued", &format!("continued {step}"))))),
  ];
  for (name, files, edit) in &cases {
    let (literal, literal_min, literal_max, pages) = compile_times(files, edit.as_ref(), true);
    let (closure, closure_min, closure_max, _) = compile_times(files, edit.as_ref(), false);
    println!("{name} ({pages} pages): literal median {literal:.1} ms ({literal_min:.1}-{literal_max:.1}), side files median {closure:.1} ms ({closure_min:.1}-{closure_max:.1})");
  }
}

#[test]
fn the_report_the_cost_is_measured_on_is_forty_nine_pages_and_the_invoice_takes_its_logo() {
  let pages = document(&report(&bundle())).pages().len();
  assert!((45..=55).contains(&pages), "the report runs to about 49 pages: {pages}");
  let invoice = document(&invoice_with_logo());
  assert!(page_lines(&invoice).iter().all(|lines| lines.iter().any(|line| line.contains("LOGO"))), "the logo prints on every page");
}
