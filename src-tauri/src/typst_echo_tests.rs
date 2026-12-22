use std::collections::HashMap;

use super::*;
use crate::typst_compile::{compile_bundle_with_sources_for_tests, SourceFile, SERIF_FONTS};
use crate::typst_gate_support::{bundle, insert_text, Bundle, BundleLeaf};
use crate::typst_regions::{NodeEntry, NodeTable};
use crate::typst_text_geometry::{FieldGeometry, GeometryLine, GeometryWalker, LeafTable};

/// CSS pixels per point at 100% zoom.
const PX_PER_PT: f64 = 96.0 / 72.0;

/// Every field of a bundle's compile, walked with runs or without, through a walker of its own.
fn walked(bundle: &Bundle, with_runs: bool) -> Vec<FieldGeometry> {
  let (document, sources) = compile_bundle_with_sources_for_tests(&bundle.files).unwrap_or_else(|errors| panic!("the bundle compiles: {errors:?}"));
  let (nodes, leaves) = (NodeTable::new(bundle.nodes.clone()), LeafTable::new(bundle.leaf_entries()));
  let mut walker = GeometryWalker::with_runs(&sources, &nodes, &leaves, with_runs);
  let mut fields = Vec::new();
  for (index, page) in document.pages().iter().enumerate() {
    fields.extend(walker.page(&page.frame).fields.into_iter().map(|field| FieldGeometry { page: index, ..field }));
  }
  fields
}

#[test]
fn lines_carry_runs_only_when_asked_and_every_cluster_lies_in_one() {
  let bundle = bundle("letter");
  let without = walked(&bundle, false);
  assert!(without.iter().flat_map(|field| &field.lines).all(|line| line.runs.is_none()), "no runs unless asked");
  assert!(serde_json::to_string(&without).expect("the geometry serializes").find("runs").is_none(), "nor a key for them");
  let with = walked(&bundle, true);
  assert_eq!(without.len(), with.len());
  for (plain, ran) in without.iter().zip(&with) {
    for (plain_line, line) in plain.lines.iter().zip(&ran.lines) {
      assert_eq!(plain_line.clusters, line.clusters, "the clusters are the same");
      let runs = line.runs.as_ref().expect("runs when asked");
      assert!(!runs.is_empty());
      for cluster in &line.clusters {
        let inside = runs.iter().filter(|run| cluster.2 >= run.x - 1e-6 && cluster.2 + cluster.3 <= run.x + run.width + 1e-6).count();
        assert!(inside >= 1, "{}: the cluster at {} lies in a run", ran.node, cluster.2);
      }
      for run in runs {
        let font = font_instance(run.font).expect("the run's font is registered");
        assert!(run.size > 0.0 && run.fill.as_deref().is_some_and(|fill| fill.starts_with('#')), "{run:?}");
        assert!(advance_em(&font, "e").is_some_and(|advance| advance > 0.0));
      }
    }
  }
  let fonts = typst_echo_fonts();
  assert!(fonts.iter().any(|font| font.family == "Inter" && font.variations.iter().any(|(tag, _)| tag == "wght")), "{fonts:?}");
  assert!(typst_echo_font_file(0).is_ok() && typst_echo_font_file(u32::MAX).is_err());
}

#[test]
fn a_serif_bold_italic_line_carries_the_serif_file_that_prints_it() {
  let text = "Serif line";
  let main = format!("#set text(font: \"Libertinus Serif\", weight: \"bold\", style: \"italic\")\n{text}");
  let start = main.len() - text.len();
  let serif = Bundle {
    nodes: vec![NodeEntry { id: "line".to_string(), file: "/main.typ".to_string(), start, end: main.len(), anchor: None, atom: false, measures_overflow: false, repeat: false }],
    leaves: vec![BundleLeaf {
      node: "line".to_string(),
      field: "text".to_string(),
      file: "/main.typ".to_string(),
      segments: vec![(start, main.len(), 0, text.len(), "text".to_string())],
      model_text: None,
    }],
    files: vec![SourceFile { path: "/main.typ".to_string(), text: main }],
  };
  let fields = walked(&serif, true);
  let run = &fields.first().and_then(|field| field.lines.first()).and_then(|line| line.runs.as_ref()).expect("the line has runs")[0];
  let font = font_instance(run.font).expect("the run's font is registered");
  assert_eq!(font.data().as_slice(), SERIF_FONTS[5], "the bold italic file prints the line");
  assert!(advance_em(&font, "e").is_some_and(|advance| advance > 0.0));
  let listed = typst_echo_fonts().into_iter().find(|listed| listed.id == run.font).expect("the webview is told of it");
  assert!(listed.family == "Libertinus Serif" && listed.variations.is_empty(), "{listed:?}");
  assert!(typst_echo_font_file(listed.file).is_ok());
}

#[test]
fn a_line_printed_in_capitals_covers_every_letter_typed() {
  let text = "R\u{e9}seau A1 stra\u{df}e";
  let main = format!("#show heading: it => text(tracking: 0.08em, upper(it.body))\n= {text}");
  let start = main.len() - text.len();
  let units = text.encode_utf16().count();
  let bundle = Bundle {
    nodes: vec![NodeEntry { id: "line".to_string(), file: "/main.typ".to_string(), start, end: main.len(), anchor: None, atom: false, measures_overflow: false, repeat: false }],
    leaves: vec![BundleLeaf {
      node: "line".to_string(),
      field: "text".to_string(),
      file: "/main.typ".to_string(),
      segments: vec![(start, main.len(), 0, units, "text".to_string())],
      model_text: None,
    }],
    files: vec![SourceFile { path: "/main.typ".to_string(), text: main }],
  };
  let fields = walked(&bundle, true);
  let clusters = &fields[0].lines[0].clusters;
  let ranges: Vec<(usize, usize)> = clusters.iter().map(|cluster| (cluster.0, cluster.1)).collect();
  assert_eq!(ranges, (0..units).map(|unit| (unit, unit + 1)).collect::<Vec<_>>());
}

// ####################
// # MEASUREMENT
// ####################
// The echo's prediction against the true compile. Before a key, the echo knows the shown geometry: the caret's line,
// its run's font and size. It keeps every glyph before the caret, moves every glyph after it on the same line right
// by the inserted text's advance, and leaves every other line alone. After the key the compile says where each glyph
// really went. Two advances are tried: the font's own advances (what the webview gets from the native side, no
// kerning) and an exact local shaper (the true shift of the glyph after the caret), which leaves only what no line
// echo can know: justification and a rewrap.

/// Where in a field a case types: the middle of a line, the end of a line (before the field's last character on its
/// last line), or before or after the first occurrence of a text.
#[derive(Clone, Copy)]
enum Place {
  LineMiddle(usize),
  LineEnd(usize),
  LastLineEnd,
  Before(&'static str),
  After(&'static str),
}

struct Case {
  bundle: &'static str,
  node: &'static str,
  place: Place,
  insert: &'static str,
  /// The kind of field, as the case's label names it.
  kind: &'static str,
}

/// The model text of a leaf's text segments, with each segment's model start, from its source.
fn text_segments(bundle: &Bundle, node: &str) -> Vec<(usize, String)> {
  let leaf = bundle.leaves.iter().find(|leaf| leaf.node == node).expect("the leaf exists");
  let file = bundle.files.iter().find(|file| file.path == leaf.file).expect("the leaf's file");
  leaf.segments.iter().filter(|segment| segment.4 == "text").map(|segment| (segment.2, file.text[segment.0..segment.1].to_string())).collect()
}

fn utf16(text: &str) -> usize {
  text.encode_utf16().count()
}

fn offset_of(bundle: &Bundle, node: &str, needle: &str, after: bool) -> Option<usize> {
  text_segments(bundle, node).into_iter().find_map(|(start, text)| {
    let found = text.find(needle)?;
    Some(start + utf16(&text[..found]) + if after { utf16(needle) } else { 0 })
  })
}

/// The lines of a field's first printing in reading order: page, line.
fn lines_of<'a>(bundle: &Bundle, fields: &'a [FieldGeometry], node: &str) -> Vec<(usize, &'a GeometryLine)> {
  let key = bundle.leaves.iter().find(|leaf| leaf.node == node).map(|leaf| leaf.field.clone()).unwrap_or_default();
  fields.iter().filter(move |field| field.node == node && field.field == key && field.copy.is_none()).take_while({
    let mut last_page = None;
    move |field| {
      let continues = last_page.is_none_or(|page| field.page == page + 1 || field.page == page);
      last_page = Some(field.page);
      continues
    }
  })
  .flat_map(|field| field.lines.iter().map(move |line| (field.page, line)))
  .collect()
}

fn text_clusters(line: &GeometryLine) -> Vec<&crate::typst_text_geometry::Cluster> {
  line.clusters.iter().filter(|cluster| cluster.1 > cluster.0).collect()
}

/// The character at a model offset of a leaf's text, when a text segment holds it.
fn character_at(bundle: &Bundle, node: &str, offset: usize) -> Option<char> {
  text_segments(bundle, node).into_iter().find_map(|(start, text)| {
    let mut units = start;
    for character in text.chars() {
      if units == offset {
        return Some(character);
      }
      units += character.len_utf16();
    }
    None
  })
}

/// The clusters of a line that print a character other than a space.
fn ink_clusters<'a>(bundle: &Bundle, node: &str, line: &'a GeometryLine) -> Vec<&'a crate::typst_text_geometry::Cluster> {
  text_clusters(line).into_iter().filter(|cluster| character_at(bundle, node, cluster.0).is_none_or(|character| !character.is_whitespace())).collect()
}

/// The offset a case types at, and whether its caret stands at the end of the cluster before it.
fn place_offset(bundle: &Bundle, lines: &[(usize, &GeometryLine)], place: Place, node: &str) -> Option<(usize, bool)> {
  match place {
    Place::LineMiddle(index) => {
      let clusters = text_clusters(lines.get(index)?.1);
      Some((clusters.get(clusters.len() / 2)?.0, false))
    }
    Place::LineEnd(index) => {
      let clusters = ink_clusters(bundle, node, lines.get(index)?.1);
      let last = clusters.last()?;
      Some(if index + 1 == lines.len() { (last.0, false) } else { (last.1, true) })
    }
    Place::LastLineEnd => place_offset(bundle, lines, Place::LineEnd(lines.len().checked_sub(1)?), node),
    Place::Before(needle) => offset_of(bundle, node, needle, false).map(|offset| (offset, false)),
    Place::After(needle) => offset_of(bundle, node, needle, true).map(|offset| (offset, true)),
  }
}

/// Whether `insert_text` can type at an offset: a text segment holds it, its end excluded.
fn is_typable(bundle: &Bundle, node: &str, offset: usize) -> bool {
  let leaf = bundle.leaves.iter().find(|leaf| leaf.node == node).expect("the leaf exists");
  leaf.segments.iter().any(|segment| segment.4 == "text" && segment.2 <= offset && offset < segment.3)
}

/// A cluster of a field printed in one copy: its node, field key, copy trail and first model unit.
type PrintedCluster = (String, String, Option<Vec<u32>>, usize);

/// One measured case.
#[derive(Default)]
struct Sample {
  label: String,
  classes: Vec<&'static str>,
  /// The font advance of the inserted text against the true one, in pt.
  advance_error: f64,
  /// With the font's advances: the largest error over the caret's line, and over the field's other lines, in pt.
  line_error: f64,
  other_error: f64,
  /// With an exact local shaper: the largest error over the caret's line.
  shaped_error: f64,
  /// The largest move of a glyph before the caret, in pt: justification.
  before_moved: f64,
  /// The inserted glyph's x against the caret's, in pt.
  glyph_error: f64,
  moved_lines: usize,
  /// The largest move of a glyph of any other field on the caret's page, in pt, and how many changed line.
  page_error: f64,
  page_moved: usize,
  /// The room left on the caret's line before the widest line of the field, and the advance typed, in pt.
  slack: f64,
  advance: f64,
}

fn measure(case: &Case) -> Option<Sample> {
  let before_bundle = bundle(case.bundle);
  let before = walked(&before_bundle, true);
  let before_lines = lines_of(&before_bundle, &before, case.node);
  let (offset, prefers_end) = place_offset(&before_bundle, &before_lines, case.place, case.node)?;
  if !is_typable(&before_bundle, case.node, offset) {
    return None;
  }
  // The caret's line and x: before the cluster starting at the offset, else after the one ending there.
  let starting = || before_lines.iter().enumerate().find_map(|(index, (_, line))| {
    text_clusters(line).iter().find(|cluster| cluster.0 == offset).map(|cluster| (index, cluster.2))
  });
  let ending = || before_lines.iter().enumerate().find_map(|(index, (_, line))| {
    text_clusters(line).iter().find(|cluster| cluster.1 == offset).map(|cluster| (index, cluster.2 + cluster.3))
  });
  let (caret_line, caret_x) = if prefers_end { ending().or_else(starting)? } else { starting().or_else(ending)? };
  let (caret_page, line) = before_lines[caret_line];
  let runs = line.runs.as_ref()?;
  let run = runs.iter().find(|run| caret_x > run.x + 1e-6 && caret_x <= run.x + run.width + 1e-6).or_else(|| runs.iter().find(|run| caret_x >= run.x - 1e-6))?;
  let font = font_instance(run.font)?;
  let advance = advance_em(&font, case.insert)? * run.size;

  let mut after_bundle = before_bundle.clone();
  insert_text(&mut after_bundle, case.node, offset, case.insert);
  let after = walked(&after_bundle, true);
  let after_lines = lines_of(&after_bundle, &after, case.node);
  let inserted = utf16(case.insert);
  // Where each text cluster of the field went: by its start, on its page.
  let mut placed: HashMap<(usize, usize), (f64, f64, f64)> = HashMap::new();
  for (page, line) in &after_lines {
    for cluster in text_clusters(line) {
      placed.entry((*page, cluster.0)).or_insert((cluster.2, line.baseline, cluster.3));
    }
  }
  let mut sample = Sample { label: String::new(), ..Default::default() };
  let edges: Vec<(f64, f64)> = before_lines
    .iter()
    .map(|(_, line)| {
      let ink = ink_clusters(&before_bundle, case.node, line);
      (ink.first().map_or(0.0, |cluster| cluster.2), ink.last().map_or(0.0, |cluster| cluster.2 + cluster.3))
    })
    .collect();
  let widest = edges.iter().map(|edge| edge.1).fold(0.0, f64::max);
  let is_last_line = caret_line + 1 == before_lines.len();
  // A line set to the measure ends where another line ends, or within a hanging hyphen of the widest.
  let right = edges[caret_line].1;
  let is_justified = !is_last_line
    && (widest - right < 3.0 || edges.iter().enumerate().any(|(index, edge)| index != caret_line && index + 1 < edges.len() && (edge.1 - right).abs() < 0.5));
  sample.slack = widest - right;
  sample.advance = advance;
  let tail = ink_clusters(&before_bundle, case.node, line).into_iter().filter(|cluster| cluster.0 >= offset).count();
  sample.classes.push(if is_justified { "justified" } else if is_last_line { "last line" } else { "ragged" });
  sample.classes.push(if tail == 0 { "end of line" } else { "mid-line" });
  if after_lines.len() != before_lines.len() {
    sample.classes.push("rewrap");
  }
  let true_shift = text_clusters(line).iter().find(|cluster| cluster.0 >= offset).and_then(|cluster| placed.get(&(caret_page, cluster.0 + inserted))).map(|(x, _, _)| x)
    .zip(text_clusters(line).iter().find(|cluster| cluster.0 >= offset).map(|cluster| cluster.2))
    .map(|(true_x, old_x)| true_x - old_x);
  for (index, (page, old_line)) in before_lines.iter().enumerate() {
    for cluster in text_clusters(old_line) {
      let moves = index == caret_line && cluster.0 >= offset;
      let new_start = if cluster.0 >= offset { cluster.0 + inserted } else { cluster.0 };
      let Some(&(true_x, baseline, _)) = placed.get(&(*page, new_start)) else {
        sample.moved_lines += 1;
        continue;
      };
      if (baseline - old_line.baseline).abs() > 0.5 {
        sample.moved_lines += 1;
        continue;
      }
      let predicted = if moves { cluster.2 + advance } else { cluster.2 };
      let error = (true_x - predicted).abs();
      if index == caret_line {
        sample.line_error = sample.line_error.max(error);
        let shaped = if moves { cluster.2 + true_shift.unwrap_or(advance) } else { cluster.2 };
        sample.shaped_error = sample.shaped_error.max((true_x - shaped).abs());
        if cluster.0 < offset {
          sample.before_moved = sample.before_moved.max((true_x - cluster.2).abs());
        }
      } else {
        sample.other_error = sample.other_error.max(error);
      }
    }
  }
  let key = before_bundle.leaves.iter().find(|leaf| leaf.node == case.node).map(|leaf| leaf.field.clone()).unwrap_or_default();
  let is_other = |field: &&FieldGeometry| field.page == caret_page && !(field.node == case.node && field.field == key);
  let mut others: HashMap<PrintedCluster, (f64, f64)> = HashMap::new();
  for field in after.iter().filter(is_other) {
    for line in &field.lines {
      for cluster in text_clusters(line) {
        others.entry((field.node.clone(), field.field.clone(), field.copy.clone(), cluster.0)).or_insert((cluster.2, line.baseline));
      }
    }
  }
  for field in before.iter().filter(is_other) {
    for line in &field.lines {
      for cluster in text_clusters(line) {
        match others.get(&(field.node.clone(), field.field.clone(), field.copy.clone(), cluster.0)) {
          Some((x, baseline)) if (baseline - line.baseline).abs() <= 0.5 => sample.page_error = sample.page_error.max((x - cluster.2).abs()),
          _ => sample.page_moved += 1,
        }
      }
    }
  }
  if sample.moved_lines > 0 && !sample.classes.contains(&"rewrap") {
    sample.classes.push("rewrap");
  }
  if let Some(&(true_x, _, true_advance)) = placed.get(&(caret_page, offset)) {
    sample.glyph_error = (true_x - caret_x).abs();
    let true_glyphs_advance = if inserted == 1 { true_advance } else { true_shift.unwrap_or(true_advance) };
    sample.advance_error = (true_glyphs_advance - advance).abs();
    if inserted == 1 && (true_advance - advance).abs() > 0.01 {
      sample.classes.push("kerning or ligature");
    }
  }
  if !case.insert.is_ascii() {
    sample.classes.push("accent");
  }
  // How the line is set, from where its first and last glyphs went: a start-set line keeps its first glyph.
  let ink = ink_clusters(&before_bundle, case.node, line);
  let moved = |cluster: &&crate::typst_text_geometry::Cluster| {
    let start = if cluster.0 >= offset { cluster.0 + inserted } else { cluster.0 };
    placed.get(&(caret_page, start)).map(|(x, _, _)| x - cluster.2)
  };
  let first_moved = ink.first().filter(|cluster| cluster.0 < offset).and_then(moved).unwrap_or(0.0);
  let last_moved = ink.last().and_then(moved).unwrap_or(0.0);
  sample.classes.push(if first_moved.abs() < 0.01 { "start-set" } else if last_moved.abs() < 0.01 { "end-set" } else if (first_moved - last_moved).abs() < 0.01 { "centered" } else { "set otherwise" });
  let place = match case.place {
    Place::LineMiddle(index) => format!("line {index} middle"),
    Place::LineEnd(index) => format!("line {index} end"),
    Place::LastLineEnd => "last line end".to_string(),
    Place::Before(needle) => format!("before {needle:?}"),
    Place::After(needle) => format!("after {needle:?}"),
  };
  sample.label = format!("{} {} ({}), {place}, +{:?}", case.bundle, case.node, case.kind, case.insert);
  Some(sample)
}

fn cases() -> Vec<Case> {
  let mut cases = Vec::new();
  let mut add = |bundle, node, kind, place, insert| cases.push(Case { bundle, node, place, insert, kind });
  for line in 0..3 {
    add("memoir-20", "chapter-1-p1", "paragraph", Place::LineMiddle(line), "e");
    add("memoir-20", "chapter-1-p1", "paragraph", Place::LineEnd(line), "e");
  }
  add("memoir-20", "chapter-1-p2", "paragraph", Place::LineMiddle(0), " ");
  add("memoir-20", "chapter-1-p2", "paragraph", Place::LineMiddle(1), "é");
  for paragraph in ["chapter-1-p1", "chapter-1-p3", "chapter-1-p4", "chapter-1-p5", "chapter-1-p6", "chapter-1-p7", "chapter-1-p8", "chapter-1-p9"] {
    add("memoir-20", paragraph, "paragraph", Place::LastLineEnd, "eeee");
  }
  // The last line of the eighth paragraph has 36.77 pt of room: five letters fit, seven do not.
  add("memoir-20", "chapter-1-p8", "paragraph", Place::LastLineEnd, "eeeee");
  add("memoir-20", "chapter-1-p8", "paragraph", Place::LastLineEnd, "eeeeeee");
  add("memoir-20", "chapter-1", "heading", Place::LineMiddle(0), "e");
  add("memoir-20", "chapter-1", "heading", Place::LineEnd(0), "e");
  add("memoir-20", "epigraph-1", "quote attribution", Place::LineMiddle(0), "e");
  add("memoir-20", "epigraph-1", "quote attribution", Place::LineEnd(0), "e");
  add("memoir-20", "epigraph-1", "quote attribution", Place::LineMiddle(0), "é");
  add("memoir-20", "running-head", "page band", Place::LineMiddle(0), "e");
  add("memoir-20", "running-head", "page band", Place::LineEnd(0), "e");
  add("letter", "date", "one-line paragraph", Place::LineMiddle(0), "e");
  add("letter", "date", "one-line paragraph", Place::LineEnd(0), "e");
  add("letter", "salutation", "one-line paragraph", Place::LineEnd(0), "e");
  add("letter", "salutation", "one-line paragraph", Place::Before("Monsieur"), "T");
  add("letter", "salutation", "one-line paragraph", Place::After("Mada"), "f");
  add("letter", "p1", "paragraph", Place::LineMiddle(0), "e");
  add("letter", "p1", "paragraph", Place::LineEnd(0), "e");
  add("letter", "p1", "paragraph", Place::LineMiddle(1), "é");
  add("letter", "p1", "paragraph", Place::Before("ateliers"), "f");
  add("letter", "annexe-heading", "heading", Place::LineMiddle(0), "e");
  add("letter", "annexe-heading", "heading", Place::LineEnd(0), "e");
  add("letter", "references", "list item", Place::LineMiddle(0), "e");
  add("letter", "references", "list item", Place::LineEnd(0), "e");
  add("letter", "sender", "placed item", Place::LineMiddle(0), "e");
  add("letter", "sender", "placed item", Place::LineEnd(0), "e");
  add("letter", "recipient", "placed item with slots", Place::After("attention"), "e");
  add("letter", "subject", "paragraph with a slot", Place::After("candidature"), "e");
  for (node, kind) in [("title", "styled title"), ("part", "styled heading"), ("chapter", "styled heading"), ("section", "styled heading"), ("epigraph", "styled quote"), ("styled-p1", "styled paragraph"), ("styled-p3", "styled paragraph")] {
    add("styled", node, kind, Place::LineMiddle(0), "e");
    add("styled", node, kind, Place::LineEnd(0), "e");
    add("styled", node, kind, Place::LastLineEnd, "e");
  }
  add("tree", "title", "heading", Place::LineMiddle(0), "e");
  add("tree", "customer", "paragraph", Place::LineMiddle(0), "e");
  add("tree", "customer", "paragraph", Place::LineEnd(0), "e");
  add("tree", "invoice-lines", "table header cell", Place::LineMiddle(0), "e");
  add("tree", "invoice-lines", "table header cell", Place::LineEnd(0), "e");
  add("tree", "invoice-lines", "table header cell", Place::LineMiddle(0), "W");
  cases
}

fn px(pt: f64) -> String {
  format!("{:.2} pt / {:.2} px", pt, pt * PX_PER_PT)
}

/// `cargo test --release --lib -- --ignored --nocapture measures_the_echo_against_the_true_compile`.
#[test]
#[ignore]
fn measures_the_echo_against_the_true_compile() {
  for case in cases() {
    match measure(&case) {
      None => println!("SKIP {} {} (the place is not typable text)", case.bundle, case.node),
      Some(sample) => println!(
        "{} | {} | slack {:.2} pt for {:.2} pt | advance error {} | caret line {} | shaped {} | before caret moved {} | other lines {} | glyph x {} | moved glyphs {} | rest of page {} ({} moved line)",
        sample.label,
        sample.classes.join(", "),
        sample.slack,
        sample.advance,
        px(sample.advance_error),
        px(sample.line_error),
        px(sample.shaped_error),
        px(sample.before_moved),
        px(sample.other_error),
        px(sample.glyph_error),
        sample.moved_lines,
        px(sample.page_error),
        sample.page_moved,
      ),
    }
  }
}
