// Where the text of every text field lands on the pages of a compile: per page and per field, its lines (top,
// baseline, height) and its glyph clusters (the model offsets a cluster stands for, its x and its advance). The
// frontend sends, beside the node table, a leaf table: per text field its node, an opaque field key, its file and
// its segments, the same segment table the source map keeps (UTF-8 source bytes against UTF-16 model offsets). A
// laid-out glyph carries the span of the source it came from, which resolves to a byte of a leaf and so to a model
// offset. Spans resolve only against the sources the document was compiled from, so the walk runs at compile time,
// never later on a retained page: a retained frame's spans would resolve into newer text.
//
// A cluster is a run of glyphs standing for the same first model unit: a ligature covers several units, a chip one,
// an inserted hyphen none. Turned text is left out; text a clip hides is walked like the rest. The geometry of a page
// is kept by the page's visual hash and label signature, with the shape of every leaf it holds (its segments relative
// to its own start): a page that looks the same but holds a leaf whose text changed elsewhere (a paragraph running on
// from an earlier page) is walked again, since its offsets moved. With no leaf table nothing is walked or cached.
// While the echo is on (typst_echo.rs), each line also carries the runs it was printed with.
//
// Typst gives the spaces that end a line no width: before a soft break it keeps their glyphs with no advance, at the
// end of a paragraph or before a hard break it prints none. Each one is given the width of a space in the font and
// size of the line's last glyph (a cluster of its own where no glyph was printed), so a caret after it stands where a
// word processor draws it; the widths stop at the right edge of the box the line is set in.
//
// An empty field holds a blank segment in the preview: one hidden glyph in the field's look, standing for no model
// unit. It is given no width, so the field has one line, at the glyph's place and of its font's height, and a caret
// at offset 0 on it.

use std::collections::hash_map::DefaultHasher;
use std::collections::HashMap;
use std::hash::{Hash, Hasher};
use std::sync::Arc;

use serde::{Deserialize, Serialize, Serializer};
use typst::foundations::Label;
use typst::layout::{Abs, Frame, FrameItem, Point, Transform};
use typst::syntax::{FileId, Source, Span};
use typst::text::TextItem;
use typst::visualize::Paint;
#[cfg(test)]
use typst_layout::PagedDocument;

#[cfg(test)]
use crate::typst_regions::label_signature;
use crate::typst_echo;
use crate::typst_regions::{content_digest, file_id_of, NodeTable};
use crate::typst_span_index::SpanIndex;

// ####################
// # LEAF TABLE
// ####################

/// One text field of the leaf table: its node, the field key the frontend reads back, its file, and its segments as
/// `[sourceStart, sourceEnd, modelStart, modelEnd, kind]`, contiguous and sorted.
#[derive(Debug, Clone, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LeafEntry {
  pub node: String,
  pub field: String,
  pub file: String,
  pub segments: Vec<(usize, usize, usize, usize, String)>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
enum SegmentKind {
  Text,
  Escape,
  LineBreak,
  Atom,
  Blank,
  Syntax,
}

#[derive(Debug, Clone, Copy, Hash)]
struct Segment {
  source_start: usize,
  source_end: usize,
  model_start: usize,
  model_end: usize,
  kind: SegmentKind,
}

struct Leaf {
  node: String,
  field: String,
  file: FileId,
  start: usize,
  end: usize,
  segments: Vec<Segment>,
  /// The node, field and file, which name the leaf from one compile to the next.
  identity: u64,
  /// The segments relative to the leaf's first byte: equal shapes map the same glyphs to the same offsets.
  shape: u64,
}

/// The leaf table, indexed by file and start for the glyph lookups.
pub struct LeafTable {
  leaves: Vec<Leaf>,
  by_file: HashMap<FileId, Vec<usize>>,
  shapes: HashMap<u64, u64>,
}

fn segment_kind(name: &str) -> SegmentKind {
  match name {
    "text" => SegmentKind::Text,
    "escape" => SegmentKind::Escape,
    "linebreak" => SegmentKind::LineBreak,
    "atom" => SegmentKind::Atom,
    "blank" => SegmentKind::Blank,
    _ => SegmentKind::Syntax,
  }
}

fn hash_of(value: impl Hash) -> u64 {
  let mut hasher = DefaultHasher::new();
  value.hash(&mut hasher);
  hasher.finish()
}

impl LeafTable {
  pub fn new(entries: Vec<LeafEntry>) -> Self {
    let mut leaves = Vec::new();
    let mut by_file: HashMap<FileId, Vec<usize>> = HashMap::new();
    for entry in entries {
      let Some(file) = file_id_of(&entry.file) else {
        continue;
      };
      let segments: Vec<Segment> = entry
        .segments
        .iter()
        .map(|(source_start, source_end, model_start, model_end, kind)| Segment {
          source_start: *source_start,
          source_end: *source_end,
          model_start: *model_start,
          model_end: *model_end,
          kind: segment_kind(kind),
        })
        .collect();
      let (Some(first), Some(last)) = (segments.first(), segments.last()) else {
        continue;
      };
      let (start, end) = (first.source_start, last.source_end);
      if end <= start {
        continue;
      }
      let relative: Vec<(usize, usize, usize, usize, SegmentKind)> = segments
        .iter()
        .map(|segment| (segment.source_start - start, segment.source_end - start, segment.model_start, segment.model_end, segment.kind))
        .collect();
      let identity = hash_of((&entry.node, &entry.field, &entry.file));
      let shape = hash_of(&relative);
      by_file.entry(file).or_default().push(leaves.len());
      leaves.push(Leaf { node: entry.node, field: entry.field, file, start, end, segments, identity, shape });
    }
    for rows in by_file.values_mut() {
      rows.sort_by_key(|&row| leaves[row].start);
    }
    let shapes = leaves.iter().map(|leaf| (leaf.identity, leaf.shape)).collect();
    Self { leaves, by_file, shapes }
  }

  pub fn is_empty(&self) -> bool {
    self.leaves.is_empty()
  }

  /// The leaf holding a byte of a file.
  fn leaf_at(&self, file: FileId, byte: usize) -> Option<usize> {
    let rows = self.by_file.get(&file)?;
    let after = rows.partition_point(|&row| self.leaves[row].start <= byte);
    let row = *rows.get(after.checked_sub(1)?)?;
    let leaf = &self.leaves[row];
    (leaf.start <= byte && byte < leaf.end).then_some(row)
  }
}

impl Leaf {
  /// The segment holding a byte of the leaf.
  fn segment_at(&self, byte: usize) -> Option<&Segment> {
    let after = self.segments.partition_point(|segment| segment.source_start <= byte);
    let segment = self.segments.get(after.checked_sub(1)?)?;
    (byte < segment.source_end).then_some(segment)
  }

  fn is_blank_at(&self, byte: usize) -> bool {
    self.segment_at(byte).is_some_and(|segment| segment.kind == SegmentKind::Blank)
  }

  /// The model units a glyph stands for, from the bytes of the character (or characters) it was shaped from. Text
  /// bytes are the model characters verbatim; any other segment stands for its model units as a whole, so a chip is
  /// one unit wherever in its call a glyph points. `None` for syntax, which no character owns. Glyphs come in reading
  /// order, so the units of a text segment are counted on from the `cursor` the previous glyph left.
  fn model_range(&self, text: &str, byte: usize, end_byte: usize, cursor: &mut TextCursor) -> Option<(usize, usize)> {
    let segment = self.segment_at(byte)?;
    match segment.kind {
      SegmentKind::Syntax => None,
      SegmentKind::Text => {
        let resumes = cursor.leaf == self.identity && cursor.segment == segment.source_start && cursor.byte <= byte;
        let (from_byte, from_units) = if resumes { (cursor.byte, cursor.units) } else { (segment.source_start, segment.model_start) };
        let start = from_units + utf16_length(text.get(from_byte..byte)?);
        *cursor = TextCursor { leaf: self.identity, segment: segment.source_start, byte, units: start };
        let end = start + utf16_length(text.get(byte..end_byte.clamp(byte, segment.source_end))?);
        Some((start, end.min(segment.model_end)))
      }
      _ => Some((segment.model_start, segment.model_end)),
    }
  }

  /// The model offsets of the spaces and tabs the leaf's text holds from `offset` on, up to the first other character
  /// or a non-text segment.
  fn spaces_from(&self, text: &str, offset: usize) -> Vec<usize> {
    let mut spaces = Vec::new();
    let mut units = offset;
    let first = self.segments.partition_point(|segment| segment.model_end <= offset);
    for segment in &self.segments[first..] {
      if segment.kind != SegmentKind::Text || segment.model_start > units {
        break;
      }
      let Some(segment_text) = text.get(segment.source_start..segment.source_end) else {
        break;
      };
      let mut position = segment.model_start;
      for character in segment_text.chars() {
        let width = character.len_utf16();
        if position >= units {
          if character != ' ' && character != '\t' {
            return spaces;
          }
          spaces.push(position);
          units = position + width;
        }
        position += width;
      }
    }
    spaces
  }
}

/// Where the last glyph of a text segment was counted: its leaf, its segment's first byte, its byte and model offset.
#[derive(Default)]
struct TextCursor {
  leaf: u64,
  segment: usize,
  byte: usize,
  units: usize,
}

fn utf16_length(text: &str) -> usize {
  text.chars().map(char::len_utf16).sum()
}

// ####################
// # GEOMETRY
// ####################

/// One glyph cluster: `[modelStart, modelEnd, x, advance]`, model offsets in UTF-16 units of the field's text, x and
/// advance in page points. `modelStart == modelEnd` for a glyph standing for no model text (an inserted hyphen). The
/// frontend receives the points rounded to thousandths (see `rounded_pt`).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Cluster(pub usize, pub usize, pub f64, pub f64);

impl Serialize for Cluster {
  fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
    (self.0, self.1, rounded_pt(self.2), rounded_pt(self.3)).serialize(serializer)
  }
}

/// The steps per point the geometry the frontend receives is rounded to: a thousandth of a point is far below a
/// device pixel at any zoom, and it prints a glyph's x in a third of the digits of its full precision.
const STEPS_PER_PT: f64 = 1000.0;

/// A length in points rounded to a step. Dividing by the exact step count gives the double nearest the rounded
/// decimal, which prints in its shortest form.
fn rounded_pt(value: f64) -> f64 {
  (value * STEPS_PER_PT).round() / STEPS_PER_PT
}

fn serialize_rounded<S: Serializer>(value: &f64, serializer: S) -> Result<S::Ok, S::Error> {
  rounded_pt(*value).serialize(serializer)
}

/// One line of a field on a page, in page points: its top (the tallest ascender), its baseline and its height down to
/// the deepest descender, then its clusters from left to right, and with the echo on its runs from left to right.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GeometryLine {
  #[serde(serialize_with = "serialize_rounded")]
  pub top: f64,
  #[serde(serialize_with = "serialize_rounded")]
  pub baseline: f64,
  #[serde(serialize_with = "serialize_rounded")]
  pub height: f64,
  pub clusters: Vec<Cluster>,
  /// Whether the line starts inside a data value the line above began: the value is one model unit, so both lines
  /// hold a cluster of it.
  #[serde(skip_serializing_if = "std::ops::Not::not")]
  pub continues: bool,
  #[serde(skip_serializing_if = "Option::is_none")]
  pub runs: Option<Vec<EchoRun>>,
  /// What the walk keeps for the line's unprinted spaces.
  #[serde(skip)]
  tail: LineTail,
}

/// The right edge of a line's last glyph, the advance of a space in that glyph's font and size, and the right edge of
/// the box the line is set in, all in page points; and the line's first glyph in reading order, as its model offset
/// and, in a data value, its byte in the printed value (0 in text).
#[derive(Debug, Clone, Copy, PartialEq)]
struct LineTail {
  right: f64,
  space: f64,
  edge: f64,
  first: (usize, u16),
}

impl Default for LineTail {
  fn default() -> Self {
    Self { right: f64::NEG_INFINITY, space: 0.0, edge: f64::NEG_INFINITY, first: (usize::MAX, 0) }
  }
}

/// The share of a line one text item printed: its x and width in page points, the font instance's id in the echo
/// registry, the size in points, and the fill as `#rrggbb` (or `#rrggbbaa`), `None` for a gradient or tiling.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EchoRun {
  pub x: f64,
  pub width: f64,
  pub font: u32,
  pub size: f64,
  pub fill: Option<String>,
  /// The text item it came from, while the page is walked.
  #[serde(skip)]
  item: u64,
}

/// Where one field prints on one page: its node and field key as the leaf table names them, the trail of the copy it
/// was printed in when it lies in a repeat, and its lines from top to bottom.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FieldGeometry {
  pub page: usize,
  pub node: String,
  pub field: String,
  #[serde(skip_serializing_if = "Option::is_none")]
  pub copy: Option<Vec<u32>>,
  pub lines: Vec<GeometryLine>,
}

/// Two baselines closer than this many pt are one line.
const SAME_BASELINE_PT: f64 = 0.5;

/// Below this shear a line of text counts as upright.
const UPRIGHT_SHEAR: f64 = 1e-9;

// ####################
// # CACHE
// ####################

/// A walked page: its fields (page index 0), per leaf it holds the leaf's identity and shape at the walk, each
/// field's key (the digest of its serialized form, which names it to the frontend), and the digest of those keys.
pub struct CachedPage {
  pub fields: Vec<FieldGeometry>,
  pub field_keys: Vec<String>,
  pub leaves: Vec<(u64, u64)>,
  pub digest: u128,
}

/// The geometry of the last walk, by page visual hash and label signature, for one node-table shape.
#[derive(Default)]
pub struct GeometryCache {
  fingerprint: u64,
  with_runs: bool,
  pages: HashMap<(u128, u64), Arc<CachedPage>>,
}

impl GeometryCache {
  /// Readies the cache for the pages of a compile read through `nodes`: a table of another shape, or the echo
  /// switched since the last walk, drops every page.
  pub(crate) fn prepare(&mut self, nodes: &NodeTable) {
    let with_runs = typst_echo::is_enabled();
    if self.fingerprint != nodes.fingerprint() || self.with_runs != with_runs {
      self.pages.clear();
      self.fingerprint = nodes.fingerprint();
      self.with_runs = with_runs;
    }
  }

  /// The fields of a page walked before, by its visual hash and label signature, while every leaf it holds keeps the
  /// shape it had then.
  pub(crate) fn get(&self, page: &(u128, u64), leaves: &LeafTable) -> Option<Arc<CachedPage>> {
    self.pages.get(page).filter(|cached| cached.leaves.iter().all(|(identity, shape)| leaves.shapes.get(identity) == Some(shape))).cloned()
  }

  /// Keeps these pages, and only these, for the next compile.
  pub(crate) fn keep(&mut self, pages: HashMap<(u128, u64), Arc<CachedPage>>) {
    self.pages = pages;
  }

  #[cfg(test)]
  pub(crate) fn page_count(&self) -> usize {
    self.pages.len()
  }
}

/// The text fields of one compile's pages, walked one page at a time.
pub struct GeometryWalker<'a> {
  sources: &'a HashMap<FileId, Source>,
  nodes: &'a NodeTable,
  leaves: &'a LeafTable,
  spans: SpanIndex,
  with_runs: bool,
}

impl<'a> GeometryWalker<'a> {
  pub fn new(sources: &'a HashMap<FileId, Source>, nodes: &'a NodeTable, leaves: &'a LeafTable) -> Self {
    Self::with_runs(sources, nodes, leaves, typst_echo::is_enabled())
  }

  pub(crate) fn with_runs(sources: &'a HashMap<FileId, Source>, nodes: &'a NodeTable, leaves: &'a LeafTable, with_runs: bool) -> Self {
    Self { sources, nodes, leaves, spans: SpanIndex::default(), with_runs }
  }

  pub fn page(&mut self, frame: &Frame) -> CachedPage {
    GeometryWalk::new(self.sources, self.nodes, self.leaves, &mut self.spans, self.with_runs).page(frame)
  }
}

/// Every field's geometry on every page, and how many pages had to be walked. `page_hashes` are the pages' visual
/// hashes in page order; `sources` the files the document was compiled from.
#[cfg(test)]
pub fn text_geometry(
  document: &PagedDocument,
  sources: &HashMap<FileId, Source>,
  nodes: &NodeTable,
  leaves: &LeafTable,
  page_hashes: &[u128],
  cache: &mut GeometryCache,
) -> (Vec<FieldGeometry>, usize) {
  if leaves.is_empty() {
    return (Vec::new(), 0);
  }
  cache.prepare(nodes);
  let labels_matter = nodes.has_repeats();
  let mut walker = GeometryWalker::new(sources, nodes, leaves);
  let mut fields = Vec::new();
  let mut next_pages = HashMap::new();
  let mut walked = 0;
  for (index, page) in document.pages().iter().enumerate() {
    let signature = if labels_matter { label_signature(&page.frame) } else { 0 };
    let key = page_hashes.get(index).map(|&hash| (hash, signature));
    let page_geometry = match key.and_then(|key| cache.get(&key, leaves)) {
      Some(cached) => cached,
      None => {
        walked += 1;
        Arc::new(walker.page(&page.frame))
      }
    };
    fields.extend(page_geometry.fields.iter().cloned().map(|field| FieldGeometry { page: index, ..field }));
    if let Some(key) = key {
      next_pages.insert(key, page_geometry);
    }
  }
  cache.keep(next_pages);
  (fields, walked)
}

// ####################
// # WALK
// ####################

/// What a glyph's span resolves to: its file, its leaf, the byte of the character it was shaped from, and the end of
/// that character's bytes (`None` when the glyph prints text its source does not hold, an inserted hyphen).
type Resolved = Option<(FileId, usize, usize, Option<usize>)>;

/// A field's lines while the page is walked, keyed by leaf and copy trail.
type OpenField = (usize, Option<usize>);

/// A cluster while its glyphs are read: its field, its model range, its page x and its right edge.
type OpenCluster = (OpenField, usize, usize, f64, f64);

struct GeometryWalk<'a> {
  sources: &'a HashMap<FileId, Source>,
  nodes: &'a NodeTable,
  leaves: &'a LeafTable,
  spans: &'a mut SpanIndex,
  /// The copies around the frame being walked, outermost first: the repeat and the trail's index in `trails`.
  copies: Vec<(usize, usize)>,
  copy_labels: HashMap<Label, Option<(usize, usize)>>,
  trails: Vec<Vec<u32>>,
  /// Per leaf, the repeats holding its node, itself included.
  repeats_of_leaf: HashMap<usize, Vec<usize>>,
  cursor: TextCursor,
  lines: HashMap<OpenField, Vec<GeometryLine>>,
  order: Vec<OpenField>,
  /// The run of the text item being walked, when lines carry runs.
  run: Option<EchoRun>,
  items: u64,
  /// The right edges of the groups around the frame being walked, the page's first.
  edges: Vec<f64>,
  /// The advance of a space in the font and size of the text item being walked, and the right edge of its group.
  space: f64,
  edge: f64,
}

/// The bytes at the start of `source` that print as `glyph_text`: the same text, or the letters whose capitals it is
/// (a heading printed in capitals keeps its source in lowercase). One letter may print as two capitals.
fn printed_length(source: &str, glyph_text: &str) -> Option<usize> {
  if source.starts_with(glyph_text) {
    return Some(glyph_text.len());
  }
  let mut printed = glyph_text.chars().peekable();
  let mut length = 0;
  for letter in source.chars() {
    if printed.peek().is_none() {
      break;
    }
    for capital in letter.to_uppercase() {
      if printed.next().is_some_and(|character| character != capital) {
        return None;
      }
    }
    length += letter.len_utf8();
  }
  (length > 0 && printed.peek().is_none()).then_some(length)
}

impl<'a> GeometryWalk<'a> {
  fn new(sources: &'a HashMap<FileId, Source>, nodes: &'a NodeTable, leaves: &'a LeafTable, spans: &'a mut SpanIndex, with_runs: bool) -> Self {
    Self {
      sources,
      nodes,
      leaves,
      spans,
      copies: Vec::new(),
      copy_labels: HashMap::new(),
      trails: Vec::new(),
      repeats_of_leaf: HashMap::new(),
      cursor: TextCursor::default(),
      lines: HashMap::new(),
      order: Vec::new(),
      run: with_runs.then_some(EchoRun { x: 0.0, width: 0.0, font: 0, size: 0.0, fill: None, item: 0 }),
      items: 0,
      edges: Vec::new(),
      space: 0.0,
      edge: 0.0,
    }
  }

  fn page(mut self, frame: &Frame) -> CachedPage {
    self.edges.push(frame.width().to_pt());
    self.frame(frame, Transform::identity());
    let mut held: Vec<(u64, u64)> = Vec::new();
    let mut fields = Vec::new();
    for key in std::mem::take(&mut self.order) {
      let Some(mut lines) = self.lines.remove(&key) else {
        continue;
      };
      let leaf = &self.leaves.leaves[key.0];
      lines.sort_by(|first, second| first.baseline.total_cmp(&second.baseline));
      let printed: std::collections::HashSet<usize> = lines.iter().flat_map(|line| line.clusters.iter().map(|cluster| cluster.0)).collect();
      let text = self.sources.get(&leaf.file).map(|source| source.text());
      let measure = measure_of(&lines);
      for line in &mut lines {
        line.clusters.sort_by(|first, second| first.2.total_cmp(&second.2));
        line.continues = line.tail.first.1 > 0;
        if let Some(text) = text {
          widen_trailing_spaces(line, leaf, text, &printed, measure);
        }
        if let Some(runs) = &mut line.runs {
          runs.sort_by(|first, second| first.x.total_cmp(&second.x));
        }
      }
      if !held.iter().any(|(identity, _)| *identity == leaf.identity) {
        held.push((leaf.identity, leaf.shape));
      }
      fields.push(FieldGeometry { page: 0, node: leaf.node.clone(), field: leaf.field.clone(), copy: key.1.map(|trail| self.trails[trail].clone()), lines });
    }
    let field_keys: Vec<String> = fields.iter().map(|field| format!("{:032x}", content_digest(field))).collect();
    CachedPage { digest: content_digest(&field_keys), fields, field_keys, leaves: held }
  }

  fn frame(&mut self, frame: &Frame, ts: Transform) {
    for (position, item) in frame.items() {
      let item_ts = ts.pre_concat(Transform::translate(position.x, position.y));
      match item {
        // An entry of a table of contents carries its heading's spans, and is no line of that heading.
        FrameItem::Group(group) if group.label.is_some_and(|label| self.nodes.contents_of_label(label).is_some()) => {}
        FrameItem::Group(group) => {
          let copy = group.label.and_then(|label| self.copy_of(label));
          if let Some(copy) = copy {
            self.copies.push(copy);
          }
          let group_ts = item_ts.pre_concat(group.transform);
          let left = Point::zero().transform(group_ts).x.to_pt();
          let right = Point::new(group.frame.width(), Abs::zero()).transform(group_ts).x.to_pt();
          self.edges.push(left.max(right));
          self.frame(&group.frame, group_ts);
          self.edges.pop();
          if copy.is_some() {
            self.copies.pop();
          }
        }
        FrameItem::Text(text) => self.text(text, item_ts),
        _ => {}
      }
    }
  }

  fn copy_of(&mut self, label: Label) -> Option<(usize, usize)> {
    if let Some(known) = self.copy_labels.get(&label) {
      return *known;
    }
    let resolved = self.nodes.copy_of_label(label).map(|(repeat, trail)| {
      self.trails.push(trail);
      (repeat, self.trails.len() - 1)
    });
    self.copy_labels.insert(label, resolved);
    resolved
  }

  /// The trail of the innermost open copy of a repeat holding the leaf's node.
  fn trail_of(&mut self, leaf: usize) -> Option<usize> {
    if self.copies.is_empty() {
      return None;
    }
    let nodes = self.nodes;
    let leaves = self.leaves;
    let repeats = self.repeats_of_leaf.entry(leaf).or_insert_with(|| nodes.repeat_lineage(&leaves.leaves[leaf].node));
    self.copies.iter().rev().find(|(repeat, _)| repeats.contains(repeat)).map(|(_, trail)| *trail)
  }

  fn resolve(&mut self, span: Span, span_offset: u16, glyph_text: &str) -> Resolved {
    let (file, offset, length, is_text) = self.spans.node(self.sources, span)?;
    let byte = if is_text { offset + usize::from(span_offset) } else { offset };
    let leaf = self.leaves.leaf_at(file, byte)?;
    let end = if is_text {
      let source = self.sources.get(&file)?.text();
      source.get(byte..).and_then(|rest| printed_length(rest, glyph_text)).map(|length| byte + length)
    } else {
      Some(offset + length)
    };
    Some((file, leaf, byte, end))
  }

  fn text(&mut self, text: &TextItem, ts: Transform) {
    let is_upright = ts.ky.get().abs() < UPRIGHT_SHEAR && ts.kx.get().abs() < UPRIGHT_SHEAR && ts.sy.get() > 0.0;
    if !is_upright {
      return;
    }
    let metrics = text.font.metrics();
    let baseline = Point::zero().transform(ts).y.to_pt();
    let top = Point::new(Abs::zero(), -metrics.ascender.at(text.size)).transform(ts).y.to_pt();
    let bottom = Point::new(Abs::zero(), -metrics.descender.at(text.size)).transform(ts).y.to_pt();
    let space = text.font.ttf().glyph_index(' ').and_then(|glyph| text.font.x_advance(glyph.0)).map_or(Abs::zero(), |advance| advance.at(text.size));
    self.space = Point::new(space, Abs::zero()).transform(ts).x.to_pt() - Point::zero().transform(ts).x.to_pt();
    self.edge = self.edges.last().copied().unwrap_or(f64::INFINITY);
    if self.run.is_some() {
      self.items += 1;
      let fill = match &text.fill {
        Paint::Solid(color) => Some(color.to_hex().to_string()),
        _ => None,
      };
      self.run = Some(EchoRun { x: 0.0, width: 0.0, font: typst_echo::font_id(&text.font), size: text.size.to_pt(), fill, item: self.items });
    }
    let mut pen = Abs::zero();
    // The cluster being built, and the lowest byte of a data value its glyphs were shaped from.
    let mut open: Option<(OpenCluster, u16)> = None;
    for glyph in &text.glyphs {
      let advance = glyph.x_advance.at(text.size);
      let left = Point::new(pen, Abs::zero()).transform(ts).x.to_pt();
      let mut right = Point::new(pen + advance, Abs::zero()).transform(ts).x.to_pt();
      pen += advance;
      let (span, span_offset) = glyph.span;
      let Some((file, leaf, byte, end)) = self.resolve(span, span_offset, &text.text[glyph.range()]) else {
        continue;
      };
      if self.leaves.leaves[leaf].is_blank_at(byte) {
        right = left;
      }
      let sources = self.sources;
      let Some(source) = sources.get(&file) else {
        continue;
      };
      let Some((model_start, model_end)) = self.leaves.leaves[leaf].model_range(source.text(), byte, end.unwrap_or(byte), &mut self.cursor) else {
        continue;
      };
      let is_atom = self.leaves.leaves[leaf].segment_at(byte).is_some_and(|segment| segment.kind == SegmentKind::Atom);
      let value_byte = if is_atom { span_offset } else { 0 };
      let field = (leaf, self.trail_of(leaf));
      match &mut open {
        Some(((open_field, start, open_end, _, edge), first_byte)) if *open_field == field && *start == model_start => {
          *open_end = (*open_end).max(model_end);
          *edge = right;
          *first_byte = (*first_byte).min(value_byte);
        }
        _ => {
          if let Some((cluster, first_byte)) = open.take() {
            self.push_cluster(cluster, first_byte, top, baseline, bottom);
          }
          open = Some(((field, model_start, model_end, left, right), value_byte));
        }
      }
    }
    if let Some((cluster, first_byte)) = open {
      self.push_cluster(cluster, first_byte, top, baseline, bottom);
    }
  }

  fn push_cluster(&mut self, cluster: OpenCluster, first_byte: u16, top: f64, baseline: f64, bottom: f64) {
    let (field, start, end, left, right) = cluster;
    if !self.lines.contains_key(&field) {
      self.order.push(field);
    }
    let lines = self.lines.entry(field).or_default();
    let line = match lines.iter_mut().position(|line| (line.baseline - baseline).abs() < SAME_BASELINE_PT) {
      Some(index) => &mut lines[index],
      None => {
        lines.push(GeometryLine {
          top,
          baseline,
          height: bottom - top,
          clusters: Vec::new(),
          continues: false,
          runs: self.run.as_ref().map(|_| Vec::new()),
          tail: LineTail::default(),
        });
        lines.last_mut().expect("a line was just added")
      }
    };
    let line_bottom = (line.top + line.height).max(bottom);
    line.top = line.top.min(top);
    line.height = line_bottom - line.top;
    line.clusters.push(Cluster(start, end, left, right - left));
    if right >= line.tail.right {
      line.tail.right = right;
      line.tail.space = self.space;
    }
    line.tail.edge = line.tail.edge.max(self.edge);
    line.tail.first = line.tail.first.min((start, first_byte));
    if let (Some(run), Some(runs)) = (&self.run, &mut line.runs) {
      match runs.iter_mut().find(|known| known.item == run.item) {
        Some(known) => {
          let edge = (known.x + known.width).max(right);
          known.x = known.x.min(left);
          known.width = edge - known.x;
        }
        None => runs.push(EchoRun { x: left, width: right - left, ..run.clone() }),
      }
    }
  }
}

/// How far a hanging hyphen or punctuation mark may stick out past the measure, in points.
const HANGING_PT: f64 = 3.0;

/// The measure a field's lines on a page are set to, when it has several: the right edge of the narrowest of the lines
/// reaching to within a hanging mark of the widest, so a mark hanging past it does not count. The box a single line is
/// set in may be wider than its measure.
fn measure_of(lines: &[GeometryLine]) -> Option<f64> {
  if lines.len() < 2 {
    return None;
  }
  let rights: Vec<f64> = lines.iter().map(|line| line.clusters.iter().map(|cluster| cluster.2 + cluster.3).fold(f64::NEG_INFINITY, f64::max)).collect();
  let widest = rights.iter().copied().fold(f64::NEG_INFINITY, f64::max);
  rights.into_iter().filter(|right| *right >= widest - HANGING_PT).reduce(f64::min)
}

/// Gives the spaces ending a line a space's width each, the last ones narrowed to nothing at the right edge of the
/// line's box or at `measure`: the ones Typst kept with no advance (before a soft break), then the ones it printed no
/// glyph for, which get a cluster each unless another cluster of the field prints them.
fn widen_trailing_spaces(line: &mut GeometryLine, leaf: &Leaf, text: &str, printed: &std::collections::HashSet<usize>, measure: Option<f64>) {
  let is_kept_space = |cluster: &Cluster| cluster.3.abs() < 1e-9 && cluster.1 == cluster.0 + 1 && leaf.spaces_from(text, cluster.0).first() == Some(&cluster.0);
  let mut kept = line.clusters.len();
  while kept > 1 && is_kept_space(&line.clusters[kept - 1]) {
    kept -= 1;
  }
  let Some(ink) = kept.checked_sub(1).and_then(|index| line.clusters.get(index)).copied() else {
    return;
  };
  let tail = line.tail;
  let edge = tail.edge.min(measure.unwrap_or(f64::INFINITY));
  let widened = |x: f64| (x + tail.space).min(edge).max(x);
  let mut x = ink.2 + ink.3;
  for cluster in &mut line.clusters[kept..] {
    let right = widened(x);
    *cluster = Cluster(cluster.0, cluster.1, x, right - x);
    x = right;
  }
  let end = line.clusters.last().map_or(ink.1, |cluster| cluster.1);
  for offset in leaf.spaces_from(text, end) {
    if printed.contains(&offset) {
      break;
    }
    let right = widened(x);
    line.clusters.push(Cluster(offset, offset + 1, x, right - x));
    x = right;
  }
  // The spaces are set in the run of the line's last glyph.
  if let Some(run) = line.runs.as_mut().and_then(|runs| runs.iter_mut().max_by(|first, second| (first.x + first.width).total_cmp(&(second.x + second.width)))) {
    run.width = run.width.max(x - run.x);
  }
}

#[cfg(test)]
#[path = "typst_text_geometry_tests.rs"]
mod tests;
