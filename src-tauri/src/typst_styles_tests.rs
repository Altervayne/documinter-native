// The styles pass test, native half. stylesGate.test.ts writes one export per case of a document's styles, every styled
// kind in it, beside what the style resolver says of each: face, size, weight, slant, color, the space
// around it, the pitch of Body's lines, the line and the bar of a heading, what is justified and what is hyphenated.
// Each export is compiled the way a user compiles it and read back; any difference fails.

use serde::Deserialize;
use typst::layout::{Frame, FrameItem, Point};
use typst::text::{FontStyle, TextItem};
use typst::visualize::Paint;
use typst_layout::PagedDocument;

use crate::typst_gate_support::{compiled, find_line, gate_folder, page_lines, styled_lines};

/// How far a distance on the page may sit from the resolver's, in points.
const SLACK: f64 = 0.02;

// ####################
// # EXPECTED
// ####################

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ExpectedLine {
  text: String,
  family: String,
  size_pt: f64,
  weight: f64,
  italic: bool,
  color: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ExpectedGap {
  from: String,
  to: String,
  space_pt: f64,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ExpectedPitch {
  from: String,
  to: String,
  multiple: f64,
  single_line: f64,
}

#[derive(Debug, Deserialize)]
struct ExpectedStroke {
  text: String,
  color: String,
}

#[derive(Debug, Deserialize)]
struct ExpectedEdge {
  text: String,
  justified: bool,
}

#[derive(Debug, Deserialize)]
struct ExpectedPage {
  name: String,
  lines: Vec<ExpectedLine>,
  gaps: Vec<ExpectedGap>,
  pitch: ExpectedPitch,
  rules: Vec<ExpectedStroke>,
  bars: Vec<ExpectedStroke>,
  edges: Vec<ExpectedEdge>,
  hyphens: bool,
}

// ####################
// # THE PAGE
// ####################

struct Run {
  x: f64,
  y: f64,
  item: TextItem,
}

struct Stroke {
  y: f64,
  is_vertical: bool,
  color: String,
}

/// The runs of one baseline, left to right.
struct Line {
  runs: Vec<Run>,
}

impl Line {
  /// Its text without its spaces: a stock heading's number is set apart by a gap, not by a space.
  fn text(&self) -> String {
    self.runs.iter().map(|run| squeezed(&run.item.text)).collect()
  }

  fn y(&self) -> f64 {
    self.runs[0].y
  }

  fn end(&self) -> f64 {
    self.runs.iter().map(|run| run.x + run.item.width().to_pt()).fold(0.0, f64::max)
  }

  /// The run its words are in: the last, after a heading's number.
  fn words(&self) -> &TextItem {
    &self.runs.last().expect("a line holds a run").item
  }

  fn cap_height(&self) -> f64 {
    let words = self.words();
    words.font.metrics().cap_height.at(words.size).to_pt()
  }
}

fn squeezed(text: &str) -> String {
  text.chars().filter(|character| !character.is_whitespace()).collect()
}

fn hex(paint: &Paint) -> String {
  match paint {
    Paint::Solid(color) => color.to_hex().to_string(),
    other => panic!("a plain color, not {other:?}"),
  }
}

fn walk(frame: &Frame, origin: Point, runs: &mut Vec<Run>, strokes: &mut Vec<Stroke>) {
  for (position, item) in frame.items() {
    let at = origin + *position;
    match item {
      FrameItem::Group(group) => walk(&group.frame, at, runs, strokes),
      FrameItem::Text(text) => runs.push(Run { x: at.x.to_pt(), y: at.y.to_pt(), item: text.clone() }),
      FrameItem::Shape(shape, _) => {
        // One side of a block is drawn as a line, or as a filled strip when its corners meet another side.
        let Some(paint) = shape.stroke.as_ref().map(|stroke| &stroke.paint).or(shape.fill.as_ref()) else { continue };
        let bounds = shape.geometry.bbox(None);
        let size = bounds.size();
        strokes.push(Stroke { y: (at.y + bounds.min.y).to_pt(), is_vertical: size.x < size.y, color: hex(paint) });
      }
      _ => {}
    }
  }
}

fn page_of(document: &PagedDocument) -> (Vec<Line>, Vec<Stroke>) {
  assert_eq!(document.pages().len(), 1, "the case prints on one page");
  let (mut runs, mut strokes) = (Vec::new(), Vec::new());
  walk(&document.pages()[0].frame, Point::zero(), &mut runs, &mut strokes);
  runs.sort_by(|first, second| first.y.total_cmp(&second.y));
  let mut lines: Vec<Line> = Vec::new();
  for run in runs {
    match lines.last_mut() {
      Some(line) if (run.y - line.y()).abs() <= 0.5 => line.runs.push(run),
      _ => lines.push(Line { runs: vec![run] }),
    }
  }
  for line in &mut lines {
    line.runs.sort_by(|first, second| first.x.total_cmp(&second.x));
  }
  // The accent bar of the page itself sits at its very top.
  strokes.retain(|stroke| stroke.y > 1.0);
  strokes.sort_by(|first, second| first.y.total_cmp(&second.y));
  (lines, strokes)
}

// ####################
// # COMPARING
// ####################

/// Every difference between a case's page and what the resolver says of it.
fn differences(page: &ExpectedPage, document: &PagedDocument) -> Vec<String> {
  let (lines, strokes) = page_of(document);
  let mut found = Vec::new();
  let texts: Vec<String> = lines.iter().map(Line::text).collect();
  let line_of = |text: &str| -> &Line {
    let wanted = squeezed(text);
    let index = texts.iter().position(|line| *line == wanted).unwrap_or_else(|| panic!("{} prints {text:?}: {texts:#?}", page.name));
    &lines[index]
  };
  // A long line is found by its first words, whose case a style may change; a number may come before them.
  let unnumbered = |text: &str| squeezed(text).to_lowercase().trim_start_matches(|character: char| character.is_ascii_digit() || character == '.').to_string();
  let index_starting = |text: &str| -> usize {
    let wanted = unnumbered(text);
    texts.iter().position(|line| unnumbered(line).starts_with(&wanted)).unwrap_or_else(|| panic!("{} prints {text:?}: {texts:#?}", page.name))
  };

  for wanted in &page.lines {
    // The source of a quote follows a dash.
    let line = if wanted.text == "Source mark" { lines.iter().find(|line| line.text().ends_with("Sourcemark")).expect("the source prints") } else { line_of(&wanted.text) };
    let words = line.words();
    let info = words.font.font().info();
    let weight = words.font.variations().0.iter().find(|(axis, _)| axis.to_bytes() == *b"wght").map_or_else(|| f64::from(info.variant.weight.to_number()), |(_, value)| f64::from(value.0));
    let printed = (info.family.as_str(), weight, info.variant.style != FontStyle::Normal, hex(&words.fill));
    if printed != (wanted.family.as_str(), wanted.weight, wanted.italic, wanted.color.clone()) || (words.size.to_pt() - wanted.size_pt).abs() > 0.002 {
      found.push(format!("{}: {:?} prints {printed:?} at {} pt, not {wanted:?}", page.name, wanted.text, words.size.to_pt()));
    }
  }
  for wanted in &page.gaps {
    let (from, to) = (line_of(&wanted.from), line_of(&wanted.to));
    let space = to.y() - from.y() - to.cap_height();
    if (space - wanted.space_pt).abs() > SLACK {
      found.push(format!("{}: {space:.3} pt from {:?} to {:?}, not {}", page.name, wanted.from, wanted.to, wanted.space_pt));
    }
  }

  let (first, second) = (line_of(&page.pitch.from), line_of(&page.pitch.to));
  let multiple = (second.y() - first.y()) / (page.pitch.single_line * first.words().size.to_pt());
  if (multiple - page.pitch.multiple).abs() > 0.006 {
    found.push(format!("{}: lines at {multiple:.4} of a single line, not {}", page.name, page.pitch.multiple));
  }

  for (kind, wanted, is_vertical) in [("line", &page.rules, false), ("bar", &page.bars, true)] {
    let drawn: Vec<&Stroke> = strokes.iter().filter(|stroke| stroke.is_vertical == is_vertical).collect();
    if drawn.len() != wanted.len() {
      found.push(format!("{}: {} {kind}s drawn, not {}", page.name, drawn.len(), wanted.len()));
      continue;
    }
    for (stroke, wanted) in drawn.iter().zip(wanted) {
      if stroke.color != wanted.color {
        found.push(format!("{}: the {kind} of {:?} is {}, not {}", page.name, wanted.text, stroke.color, wanted.color));
      }
      let index = index_starting(&wanted.text);
      let above = lines[..=index].last().expect("the heading's line").y();
      // A bar starts above its heading's baseline; a line sits under the last line of its heading, over the next text.
      let is_placed = if is_vertical { stroke.y < above && above - stroke.y < 40.0 } else { stroke.y > above && lines.iter().filter(|line| line.y() > stroke.y).count() > 0 };
      if !is_placed {
        found.push(format!("{}: the {kind} at {} is not the one of {:?}", page.name, stroke.y, wanted.text));
      }
    }
  }

  for wanted in &page.edges {
    // Two full lines end together only when justified. Not at the margin: a heading fills its own widest line.
    let index = index_starting(&wanted.text);
    let apart = lines[index].end() - lines[index + 1].end();
    if wanted.justified != (apart.abs() < 0.05) {
      found.push(format!("{}: the lines of {:?} end {apart:.3} pt apart, justified: {}", page.name, wanted.text, wanted.justified));
    }
  }
  let hyphens = lines[index_starting("Tight")..].iter().any(|line| line.text().ends_with(['-', '\u{2010}', '\u{ad}']));
  if hyphens != page.hyphens {
    found.push(format!("{}: hyphenated {hyphens}, not {}: {:?}", page.name, page.hyphens, &texts[index_starting("Tight")..]));
  }
  found
}

fn expected_pages() -> Vec<ExpectedPage> {
  let text = std::fs::read_to_string(gate_folder("styles").join("expected.json")).expect("styles/expected.json is readable");
  serde_json::from_str(&text).expect("styles/expected.json parses")
}

#[test]
fn every_page_prints_what_the_resolver_says() {
  let mut found = Vec::new();
  for page in expected_pages() {
    found.extend(differences(&page, &compiled(&gate_folder("styles"), &format!("{}.typ", page.name), &[])));
  }
  assert!(found.is_empty(), "{} differences:\n{}", found.len(), found.join("\n"));
}

#[test]
fn a_value_off_by_a_hundredth_of_its_kind_is_a_difference() {
  let mut pages = expected_pages();
  let page = pages.iter_mut().find(|page| page.name == "plain-all").expect("the case exists");
  let document = compiled(&gate_folder("styles"), "plain-all.typ", &[]);
  page.lines[1].size_pt += 0.1;
  page.gaps[0].space_pt += 0.1;
  page.pitch.multiple += 0.01;
  page.edges[0].justified = !page.edges[0].justified;
  page.hyphens = !page.hyphens;
  let found = differences(page, &document);
  assert_eq!(found.len(), 5, "{found:#?}");
}

// ####################
// # A BLOCK'S OWN
// ####################

#[test]
fn a_blocks_and_a_words_own_color_win_over_the_style() {
  let text = std::fs::read_to_string(gate_folder("styles").join("own.json")).expect("styles/own.json is readable");
  let colors: std::collections::BTreeMap<String, String> = serde_json::from_str(&text).expect("styles/own.json parses");
  let pages = styled_lines(&compiled(&gate_folder("styles"), "own-colors.typ", &[]));
  for (word, color) in colors {
    let run = pages.iter().flatten().flatten().find(|run| run.text.contains(&word)).unwrap_or_else(|| panic!("{word} prints"));
    assert_eq!(run.fill, color, "{word}");
  }
}

// ####################
// # KEEPS
// ####################

/// Every run's place, page by page.
fn places(source: &str) -> Vec<(usize, String, f64, f64)> {
  styled_lines(&compiled(&gate_folder("styles"), source, &[]))
    .iter()
    .enumerate()
    .flat_map(|(page, lines)| lines.iter().flatten().map(move |run| (page, run.text.clone(), run.x, run.y)))
    .collect()
}

#[test]
fn a_keep_moves_nothing_where_nothing_breaks() {
  for name in ["plain", "documint", "spaced"] {
    let (free, kept) = (places(&format!("keeps-{name}-free.typ")), places(&format!("keeps-{name}-kept.typ")));
    assert_eq!(free.len(), kept.len(), "{name}");
    let moved: Vec<String> = free
      .iter()
      .zip(&kept)
      .filter(|(before, after)| before.0 != after.0 || (before.2 - after.2).abs() > SLACK || (before.3 - after.3).abs() > SLACK)
      .map(|(before, after)| format!("{:?} from {:.3},{:.3} to {:.3},{:.3}", before.1, before.2, before.3, after.2, after.3))
      .collect();
    assert!(moved.is_empty(), "{name}:\n{}", moved.join("\n"));
  }
}

/// The pages of a subject's first and last lines.
fn ends(pages: &[Vec<String>], tag: &str) -> (usize, usize) {
  let page_of = |mark: String| find_line(pages, |line| line.contains(&mark)).unwrap_or_else(|| panic!("{mark} prints")).0;
  (page_of(format!("First{tag}")), page_of(format!("Last{tag}")))
}

#[test]
fn a_kept_block_takes_the_next_one_with_it_or_stays_whole() {
  let free = page_lines(&compiled(&gate_folder("styles"), "breaks-free.typ", &[]));
  let kept = page_lines(&compiled(&gate_folder("styles"), "breaks-kept.typ", &[]));
  for kind in ["next", "nextnarrow", "nexttitle", "together", "togethernarrow", "togethertable"] {
    let mut split_without = 0;
    for count in 0..=12 {
      let tag = format!("{kind}x{count}x");
      let (first, last) = ends(&kept, &tag);
      assert_eq!(first, last, "{tag} is kept on one page");
      let (first, last) = ends(&free, &tag);
      split_without += usize::from(first != last);
    }
    assert!(split_without > 0, "{kind} splits at some count without its keep");
  }
}
