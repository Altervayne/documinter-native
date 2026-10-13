// The node table and the node boxes of a compiled document. The frontend sends, with each compile, the byte
// range every model node occupies in every file; this module knows nothing else about the model. A laid-out
// glyph, shape or image carries the span of the source it came from, which resolves to a byte in a file and so
// to the innermost node holding it. A node's box on a page is the union of what resolves to it (and to its
// descendants), made as tall as any block or box that holds nothing but its content. A labeled group whose label
// the table names as a node's anchor (a quarantine stub, which draws nothing) gives that node its box too. The
// box is what the node draws; the width a block is laid out in is not recoverable here, since Typst merges a
// small soft frame (a page body, a grid cell) into its parent. Boxes are walked only for pages whose visual hash
// the previous walk did not see. An atom row (the call printing one bound value) is not a node: every run of
// glyphs it prints gets a box of its own under the atom's id, so a value repeated per item or wrapped over two
// lines is boxed where each piece sits. A rotated anchored node (a placed item turned in place) also gets its
// oriented frame, since its box is the axis-aligned hull of the turned shape and much larger than it. A node that
// draws vertical grid lines itself (a stroked table) reports their x, the one exact source for the boundaries of
// its `auto` columns. A node whose row asks for it (a placed item with a fixed height) reports how far the content
// of its labeled frame runs past the frame's bottom edge, measured in the frame's own upright coordinates. What a
// clipping group hides grows no box: content is boxed only as far as it shows inside every clip around it, so a
// picture a frame crops is boxed as the frame.

use std::collections::hash_map::{DefaultHasher, Entry};
use std::collections::{HashMap, HashSet};
use std::hash::{Hash, Hasher};
use std::sync::{Mutex, OnceLock};

use serde::{Deserialize, Serialize};
use typst::foundations::{Label, Str};
use typst::layout::{Abs, Frame, FrameItem, GroupItem, Point, Size, Transform};
use typst::syntax::{FileId, RootedPath, Source, Span, VirtualPath, VirtualRoot};
use typst::visualize::Geometry;
use typst_layout::PagedDocument;

// ####################
// # NODE TABLE
// ####################

/// One row of the node table: a model node's byte range in one file, and the label anchoring it when it draws
/// nothing a glyph walk could find. A node spanning a side file has one row per file.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NodeEntry {
  pub id: String,
  pub file: String,
  pub start: usize,
  pub end: usize,
  #[serde(default)]
  pub anchor: Option<String>,
  /// The row is the call printing one bound value rather than a node: its glyph runs are boxed one by one.
  #[serde(default)]
  pub atom: bool,
  /// The anchor's frame has a fixed height, and the content running past its bottom edge is reported.
  #[serde(default)]
  pub measures_overflow: bool,
  /// The row is a Repeat or a repeated grid row: in the preview, each of its copies is a group labeled
  /// `rep-<id>-<index>`, the index being the item's place in its array.
  #[serde(default)]
  pub repeat: bool,
}

/// The node table, indexed for lookups: rows per file sorted by start, each row's enclosing row, and per node
/// the nodes whose boxes grow with it (itself and its ancestors).
pub struct NodeTable {
  entries: Vec<NodeEntry>,
  node_of_entry: Vec<usize>,
  node_ids: Vec<String>,
  by_file: HashMap<FileId, Vec<usize>>,
  parent: Vec<Option<usize>>,
  lineage: Vec<Vec<usize>>,
  anchors: HashMap<Label, usize>,
  /// The nodes whose anchored frame reports the content running past it.
  measures_overflow: HashSet<usize>,
  /// Atom rows per file, sorted by start: (start, end, id).
  atoms: HashMap<FileId, Vec<(usize, usize, String)>>,
  fingerprint: u64,
}

/// The interned id of a virtual path, the same one the compile world gives the file.
pub fn file_id_of(path: &str) -> Option<FileId> {
  VirtualPath::new(path).ok().map(|vpath| RootedPath::new(VirtualRoot::Project, vpath).intern())
}

impl NodeTable {
  pub fn new(all_entries: Vec<NodeEntry>) -> Self {
    let (atom_entries, entries): (Vec<NodeEntry>, Vec<NodeEntry>) = all_entries.into_iter().partition(|entry| entry.atom);
    let mut atoms: HashMap<FileId, Vec<(usize, usize, String)>> = HashMap::new();
    for atom in &atom_entries {
      if atom.end <= atom.start {
        continue;
      }
      if let Some(id) = file_id_of(&atom.file) {
        atoms.entry(id).or_default().push((atom.start, atom.end, atom.id.clone()));
      }
    }
    for rows in atoms.values_mut() {
      rows.sort_by_key(|row| row.0);
    }

    let mut node_ids: Vec<String> = Vec::new();
    let mut node_index: HashMap<String, usize> = HashMap::new();
    let node_of_entry: Vec<usize> = entries
      .iter()
      .map(|entry| {
        *node_index.entry(entry.id.clone()).or_insert_with(|| {
          node_ids.push(entry.id.clone());
          node_ids.len() - 1
        })
      })
      .collect();

    let mut by_file: HashMap<FileId, Vec<usize>> = HashMap::new();
    for (index, entry) in entries.iter().enumerate() {
      if entry.end <= entry.start {
        continue;
      }
      if let Some(id) = file_id_of(&entry.file) {
        by_file.entry(id).or_default().push(index);
      }
    }

    // Rows nest, so after sorting by start (the wider row first on a tie) a stack of open rows yields each row's
    // innermost enclosing one.
    let mut parent = vec![None; entries.len()];
    for rows in by_file.values_mut() {
      rows.sort_by(|first, second| {
        entries[*first].start.cmp(&entries[*second].start).then(entries[*second].end.cmp(&entries[*first].end))
      });
      let mut open: Vec<usize> = Vec::new();
      for &row in rows.iter() {
        while open.last().is_some_and(|&top| entries[top].end <= entries[row].start) {
          open.pop();
        }
        parent[row] = open.last().copied();
        open.push(row);
      }
    }

    let mut rows_of_node: Vec<Vec<usize>> = vec![Vec::new(); node_ids.len()];
    for (row, &node) in node_of_entry.iter().enumerate() {
      rows_of_node[node].push(row);
    }
    let mut lineage: Vec<Vec<usize>> = vec![Vec::new(); node_ids.len()];
    for (node, nodes) in lineage.iter_mut().enumerate() {
      let mut seen = HashSet::new();
      let mut pending = vec![node];
      while let Some(current) = pending.pop() {
        if !seen.insert(current) {
          continue;
        }
        nodes.push(current);
        pending.extend(rows_of_node[current].iter().filter_map(|&row| parent[row]).map(|enclosing| node_of_entry[enclosing]));
      }
    }

    let anchors = entries
      .iter()
      .enumerate()
      .filter_map(|(row, entry)| {
        let name = entry.anchor.as_deref()?;
        Label::construct(Str::from(name)).ok().map(|label| (label, node_of_entry[row]))
      })
      .collect();

    let measures_overflow =
      entries.iter().enumerate().filter(|(_, entry)| entry.measures_overflow && entry.anchor.is_some()).map(|(row, _)| node_of_entry[row]).collect();

    let mut hasher = DefaultHasher::new();
    for (row, entry) in entries.iter().enumerate() {
      (&entry.id, &entry.file, &entry.anchor, entry.measures_overflow, entry.repeat, parent[row]).hash(&mut hasher);
    }
    for atom in &atom_entries {
      (&atom.id, &atom.file, atom.start, atom.end).hash(&mut hasher);
    }
    let fingerprint = hasher.finish();

    Self { entries, node_of_entry, node_ids, by_file, parent, lineage, anchors, measures_overflow, atoms, fingerprint }
  }

  /// The id of the atom holding a byte of a file.
  fn atom_at(&self, file: FileId, byte: usize) -> Option<&str> {
    let rows = self.atoms.get(&file)?;
    let after = rows.partition_point(|row| row.0 <= byte);
    let (start, end, id) = rows.get(after.checked_sub(1)?)?;
    (*start <= byte && byte < *end).then_some(id.as_str())
  }

  /// The innermost node holding a byte of a file, as an index into the node ids.
  fn innermost_node(&self, file: FileId, byte: usize) -> Option<usize> {
    let rows = self.by_file.get(&file)?;
    let after = rows.partition_point(|&row| self.entries[row].start <= byte);
    let mut candidate = rows.get(after.checked_sub(1)?).copied();
    while let Some(row) = candidate {
      let entry = &self.entries[row];
      if entry.start <= byte && byte < entry.end {
        return Some(self.node_of_entry[row]);
      }
      candidate = self.parent[row];
    }
    None
  }

  /// The id of the innermost node holding a byte of a file.
  pub fn node_at(&self, file: FileId, byte: usize) -> Option<&str> {
    self.innermost_node(file, byte).map(|node| self.node_ids[node].as_str())
  }

  pub fn is_empty(&self) -> bool {
    self.entries.is_empty() && self.atoms.is_empty()
  }
}

// ####################
// # REGIONS
// ####################

/// One node's box on one page: its id, the 0-based page index (aligned with the pages), and the box in Typst
/// points (the page size is in the same unit, so the frontend scales these straight into rendered pixels).
/// `frame` is set for a rotated anchored node only; `column_lines` and `row_lines` for a node drawing vertical and
/// horizontal grid lines only; `overflow` for a node measuring its frame's overflow, while its content runs past the
/// frame; `baseline` for a node printing upright text on the page, the page y of its first line's baseline.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ClickRegion {
  pub id: String,
  pub page: usize,
  pub x: f64,
  pub y: f64,
  pub width: f64,
  pub height: f64,
  #[serde(skip_serializing_if = "Option::is_none")]
  pub frame: Option<OrientedFrame>,
  /// The page x of each vertical grid line the node draws itself, ascending, one per distinct x.
  #[serde(skip_serializing_if = "Option::is_none")]
  pub column_lines: Option<Vec<f64>>,
  /// The page y of each horizontal grid line the node draws itself, ascending, one per distinct y.
  #[serde(skip_serializing_if = "Option::is_none")]
  pub row_lines: Option<Vec<f64>>,
  #[serde(skip_serializing_if = "Option::is_none")]
  pub overflow: Option<FrameOverflow>,
  /// The page y of the baseline of the topmost upright line of text the node (or a node inside it) prints here.
  #[serde(skip_serializing_if = "Option::is_none")]
  pub baseline: Option<f64>,
}

/// How far the content of a fixed-height frame runs past the frame's bottom edge: from that edge to the lowest ink,
/// in pt, and the number of inked lines whose top (the baseline less the cap height) is at or past it, which the
/// frame hides entirely when it clips.
#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FrameOverflow {
  pub overflow_pt: f64,
  pub hidden_lines: usize,
}

/// A rotated node's own frame on its page, in pt: its center, its unrotated size, and its rotation in degrees
/// about that center, clockwise on the page (as Typst's `rotate` and CSS's `rotate` both read an angle).
#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OrientedFrame {
  pub center_x: f64,
  pub center_y: f64,
  pub width: f64,
  pub height: f64,
  pub rotation: f64,
}

/// Below this many degrees a frame counts as upright.
const UPRIGHT_DEGREES: f64 = 1e-6;

/// Below this shear a line of text counts as upright.
const UPRIGHT_SHEAR: f64 = 1e-9;

/// Two grid lines closer than this many pt are the same line drawn in several segments.
const SAME_LINE_PT: f64 = 0.01;

/// Two lines of text whose tops are closer than this many pt are one line.
const SAME_TEXT_LINE_PT: f64 = 0.5;

/// Ink running past a frame's bottom edge by this many pt or less is not shown as running past it: a sliver of a
/// stroke under a fraction of a pixel at any zoom the page is read at.
const VISIBLE_OVERFLOW_PT: f64 = 0.5;

impl OrientedFrame {
  /// The frame of a local rectangle of `size` at the origin under a transform, or `None` when it is upright.
  fn rotated(ts: Transform, size: Size) -> Option<Self> {
    let rotation = ts.ky.get().atan2(ts.sx.get()).to_degrees();
    if rotation.abs() < UPRIGHT_DEGREES {
      return None;
    }
    let center = Point::new(size.x / 2.0, size.y / 2.0).transform(ts);
    Some(Self {
      center_x: center.x.to_pt(),
      center_y: center.y.to_pt(),
      width: size.x.to_pt() * ts.sx.get().hypot(ts.ky.get()),
      height: size.y.to_pt() * ts.kx.get().hypot(ts.sy.get()),
      rotation,
    })
  }

  /// The oriented frame of an anchored group: the group itself when it is turned, else the one group it wraps
  /// (a `rotate` puts its body in a group carrying the rotation), followed down while each frame draws nothing
  /// but that one group. `None` for an upright item.
  fn of_group(group: &GroupItem, item_ts: Transform) -> Option<Self> {
    let mut ts = item_ts.pre_concat(group.transform);
    let mut frame = &group.frame;
    loop {
      if let Some(oriented) = Self::rotated(ts, frame.size()) {
        return Some(oriented);
      }
      let mut drawn = frame.items().filter(|(_, item)| !matches!(item, FrameItem::Tag(_) | FrameItem::Link(..)));
      let (position, FrameItem::Group(child)) = drawn.next()? else {
        return None;
      };
      if drawn.next().is_some() {
        return None;
      }
      ts = ts.pre_concat(Transform::translate(position.x, position.y)).pre_concat(child.transform);
      frame = &child.frame;
    }
  }
}

impl FrameOverflow {
  /// The overflow of an anchored group's sized frame, or `None` while its content fits. The sized frame is the
  /// group's own, followed down while it draws nothing but one group of the same size (the upright frame inside a
  /// `rotate`, the clipped frame inside a clipping box), so the measure is taken in its upright coordinates. Fitting
  /// is read off the ink: a last line set on the frame's bottom edge hangs its font's descender below it, which
  /// prints nothing unless a glyph descends that far.
  fn of_group(group: &GroupItem) -> Option<Self> {
    let mut frame = &group.frame;
    loop {
      let mut drawn = frame.items().filter(|(_, item)| !matches!(item, FrameItem::Tag(_) | FrameItem::Link(..)));
      let only_child = match (drawn.next(), drawn.next()) {
        (Some((position, FrameItem::Group(child))), None) => Some((position, child)),
        _ => None,
      };
      match only_child {
        Some((position, child)) if is_same_box(*position, child, frame.size()) => frame = &child.frame,
        _ => break,
      }
    }
    let height = frame.size().y.to_pt();
    let mut lines: Vec<(f64, f64)> = Vec::new();
    text_lines(frame, Transform::identity(), &mut lines);
    let lowest = lines.iter().map(|line| line.1).fold(f64::NEG_INFINITY, f64::max);
    let overflow_pt = lowest - height;
    if overflow_pt <= VISIBLE_OVERFLOW_PT {
      return None;
    }
    Some(Self { overflow_pt, hidden_lines: lines.iter().filter(|line| line.0 >= height - SAME_LINE_PT).count() })
  }
}

/// Whether a frame's one child group is the same box again: at the frame's origin and of its size, whatever its
/// transform (a rotation turns it about its center).
fn is_same_box(position: Point, child: &GroupItem, size: Size) -> bool {
  position.x.approx_empty() && position.y.approx_empty() && child.frame.size().x.approx_eq(size.x) && child.frame.size().y.approx_eq(size.y)
}

/// The inked lines of text a frame holds at any depth, each as its top (the baseline less the cap height) and the
/// bottom of its ink, in the frame's coordinates. A run printing no ink (spaces alone) adds nothing.
fn text_lines(frame: &Frame, ts: Transform, lines: &mut Vec<(f64, f64)>) {
  for (position, item) in frame.items() {
    let item_ts = ts.pre_concat(Transform::translate(position.x, position.y));
    match item {
      FrameItem::Group(group) => text_lines(&group.frame, item_ts.pre_concat(group.transform), lines),
      FrameItem::Text(text) => {
        // The run's ink about its baseline, y down; the box's corners come out of their y-up glyph boxes swapped.
        let ink = text.bbox();
        if !ink.min.x.to_pt().is_finite() {
          continue;
        }
        let ink_below = ink.min.y.to_pt().max(ink.max.y.to_pt());
        let baseline = Point::zero().transform(item_ts).y.to_pt();
        let top = baseline - text.font.metrics().cap_height.at(text.size).to_pt();
        let bottom = baseline + ink_below;
        match lines.iter_mut().find(|line| (line.0 - top).abs() < SAME_TEXT_LINE_PT) {
          Some(line) => line.1 = line.1.max(bottom),
          None => lines.push((top, bottom)),
        }
      }
      _ => {}
    }
  }
}

/// The boxes of the last walk, by page visual hash, valid for one node-table shape. A page that looks the same
/// and a table of the same shape resolve to the same boxes, so such a page is not walked again.
#[derive(Default)]
pub struct RegionCache {
  fingerprint: u64,
  pages: HashMap<u128, Vec<ClickRegion>>,
}

/// The process-wide cache the preview command walks through.
pub fn region_cache() -> &'static Mutex<RegionCache> {
  static CACHE: OnceLock<Mutex<RegionCache>> = OnceLock::new();
  CACHE.get_or_init(|| Mutex::new(RegionCache::default()))
}

/// Every node's boxes on every page, and how many pages had to be walked. `page_hashes` are the pages' visual
/// hashes, in page order; `sources` are the files the document was compiled from.
pub fn node_regions(
  document: &PagedDocument,
  sources: &HashMap<FileId, Source>,
  table: &NodeTable,
  page_hashes: &[u128],
  cache: &mut RegionCache,
) -> (Vec<ClickRegion>, usize) {
  if table.is_empty() {
    return (Vec::new(), 0);
  }
  if cache.fingerprint != table.fingerprint {
    cache.pages.clear();
    cache.fingerprint = table.fingerprint;
  }
  let mut walk = Walk {
    sources,
    table,
    spans: HashMap::new(),
    atom_spans: HashMap::new(),
    atom_boxes: Vec::new(),
    frames: HashMap::new(),
    own_boxes: HashMap::new(),
    column_lines: HashMap::new(),
    row_lines: HashMap::new(),
    overflows: HashMap::new(),
    baselines: HashMap::new(),
    clip: None,
  };
  let mut regions = Vec::new();
  let mut next_pages = HashMap::new();
  let mut walked = 0;
  for (index, page) in document.pages().iter().enumerate() {
    let hash = page_hashes.get(index).copied();
    let cached = hash.and_then(|hash| cache.pages.get(&hash)).cloned();
    let page_regions = match cached {
      Some(page_regions) => page_regions,
      None => {
        walked += 1;
        walk.page(&page.frame)
      }
    };
    regions.extend(page_regions.iter().cloned().map(|region| ClickRegion { page: index, ..region }));
    if let Some(hash) = hash {
      next_pages.insert(hash, page_regions);
    }
  }
  cache.pages = next_pages;
  (regions, walked)
}

/// Sorts line positions and keeps one per line, whatever the number of segments it was drawn in.
fn distinct_ascending(mut positions: Vec<f64>) -> Vec<f64> {
  positions.sort_by(f64::total_cmp);
  positions.dedup_by(|later, earlier| (*later - *earlier).abs() < SAME_LINE_PT);
  positions
}

// ####################
// # WALK
// ####################

/// A box under construction, in page points.
#[derive(Clone, Copy)]
struct Bounds {
  min_x: f64,
  min_y: f64,
  max_x: f64,
  max_y: f64,
}

impl Bounds {
  /// The page-space bounds of a local rectangle under a transform (all four corners, for a rotated group).
  fn of(ts: Transform, min: Point, max: Point) -> Self {
    let corners = [min, Point::new(max.x, min.y), Point::new(min.x, max.y), max].map(|corner| corner.transform(ts));
    let mut bounds = Self { min_x: f64::INFINITY, min_y: f64::INFINITY, max_x: f64::NEG_INFINITY, max_y: f64::NEG_INFINITY };
    for corner in corners {
      bounds.min_x = bounds.min_x.min(corner.x.to_pt());
      bounds.min_y = bounds.min_y.min(corner.y.to_pt());
      bounds.max_x = bounds.max_x.max(corner.x.to_pt());
      bounds.max_y = bounds.max_y.max(corner.y.to_pt());
    }
    bounds
  }

  fn union(self, other: Self) -> Self {
    Self {
      min_x: self.min_x.min(other.min_x),
      min_y: self.min_y.min(other.min_y),
      max_x: self.max_x.max(other.max_x),
      max_y: self.max_y.max(other.max_y),
    }
  }

  /// The overlap of two boxes; its min passes its max on an axis where they do not meet.
  fn intersection(self, other: Self) -> Self {
    Self {
      min_x: self.min_x.max(other.min_x),
      min_y: self.min_y.max(other.min_y),
      max_x: self.max_x.min(other.max_x),
      max_y: self.max_y.min(other.max_y),
    }
  }

  fn is_empty(&self) -> bool {
    self.min_x > self.max_x || self.min_y > self.max_y
  }
}

struct Walk<'a> {
  sources: &'a HashMap<FileId, Source>,
  table: &'a NodeTable,
  /// Each span's innermost node, resolved once per walk.
  spans: HashMap<Span, Option<usize>>,
  /// Each span's atom, resolved once per walk.
  atom_spans: HashMap<Span, Option<String>>,
  /// The atom boxes of the page being walked, one per glyph run.
  atom_boxes: Vec<(String, Bounds)>,
  /// The oriented frames of the page being walked, per rotated anchored node.
  frames: HashMap<usize, OrientedFrame>,
  /// What each node draws itself on the page being walked, the nodes it holds left out.
  own_boxes: HashMap<usize, Bounds>,
  /// The x of each vertical grid line of the page being walked, per node drawing it.
  column_lines: HashMap<usize, Vec<f64>>,
  /// The y of each horizontal grid line of the page being walked, per node drawing it.
  row_lines: HashMap<usize, Vec<f64>>,
  /// The overflow of the page being walked, per node measuring its frame whose content runs past it.
  overflows: HashMap<usize, FrameOverflow>,
  /// The topmost baseline of upright text on the page being walked, per node printing it or holding a node that
  /// does.
  baselines: HashMap<usize, f64>,
  /// The page-space bounds of every clip around the frame being walked, intersected; `None` outside any clip.
  clip: Option<Bounds>,
}

impl Walk<'_> {
  fn page(&mut self, frame: &Frame) -> Vec<ClickRegion> {
    let mut boxes: HashMap<usize, Bounds> = HashMap::new();
    self.atom_boxes.clear();
    self.frames.clear();
    self.own_boxes.clear();
    self.column_lines.clear();
    self.row_lines.clear();
    self.overflows.clear();
    self.baselines.clear();
    self.clip = None;
    self.frame(frame, Transform::identity(), &mut boxes);
    let mut nodes: Vec<usize> = boxes.keys().copied().collect();
    nodes.sort_unstable();
    let anchored: HashSet<usize> = self.table.anchors.values().copied().collect();
    let region = |id: String, bounds: Bounds| ClickRegion {
      id,
      page: 0,
      x: bounds.min_x,
      y: bounds.min_y,
      width: bounds.max_x - bounds.min_x,
      height: bounds.max_y - bounds.min_y,
      frame: None,
      column_lines: None,
      row_lines: None,
      overflow: None,
      baseline: None,
    };
    let mut regions: Vec<ClickRegion> = nodes
      .into_iter()
      .map(|node| {
        let frame = self.frames.remove(&node);
        // An upright anchored node (a placed item) is boxed by its labelled frame and what it draws itself, its
        // border's outer half included. What it holds has boxes of its own: a line of text set in the frame reaches
        // past it by its font's ascender and descender, which would put the box off the frame.
        let own = self.own_boxes.get(&node).copied().filter(|_| frame.is_none() && anchored.contains(&node));
        ClickRegion {
          frame,
          column_lines: self.column_lines.remove(&node).map(distinct_ascending),
          row_lines: self.row_lines.remove(&node).map(distinct_ascending),
          overflow: self.overflows.remove(&node),
          baseline: self.baselines.remove(&node),
          ..region(self.table.node_ids[node].clone(), own.unwrap_or(boxes[&node]))
        }
      })
      .collect();
    regions.extend(self.atom_boxes.drain(..).map(|(id, bounds)| region(id, bounds)));
    regions
  }

  /// The atom holding the source a span points at.
  fn atom_of(&mut self, span: Span) -> Option<String> {
    if let Some(known) = self.atom_spans.get(&span) {
      return known.clone();
    }
    let resolved = span.id().and_then(|file| {
      let offset = self.sources.get(&file)?.find(span)?.offset();
      self.table.atom_at(file, offset).map(str::to_string)
    });
    self.atom_spans.insert(span, resolved.clone());
    resolved
  }

  /// Ends a run of glyphs sharing a span: grows its node's box, notes its baseline (None for turned text), and
  /// gives its atom a box of its own.
  fn close_run(
    &mut self,
    boxes: &mut HashMap<usize, Bounds>,
    touched: &mut HashSet<usize>,
    span: Span,
    node: Option<usize>,
    bounds: Bounds,
    baseline: Option<f64>,
  ) {
    if let Some(node) = node {
      self.grow(boxes, node, bounds);
      touched.insert(node);
      if let (Some(baseline), Some(_)) = (baseline, self.shown(bounds)) {
        self.note_baseline(node, baseline);
      }
    }
    if !self.table.atoms.is_empty() {
      if let (Some(atom), Some(shown)) = (self.atom_of(span), self.shown(bounds)) {
        self.atom_boxes.push((atom, shown));
      }
    }
  }

  /// The part of `bounds` inside the clips around the frame being walked, or `None` when they hide all of it.
  fn shown(&self, bounds: Bounds) -> Option<Bounds> {
    let shown = self.clip.map_or(bounds, |clip| clip.intersection(bounds));
    (!shown.is_empty()).then_some(shown)
  }

  /// The innermost node of the source a span points at. The node offset is enough: a span always lies inside
  /// the node its bytes belong to.
  fn node_of(&mut self, span: Span) -> Option<usize> {
    if let Some(known) = self.spans.get(&span) {
      return *known;
    }
    let resolved = span.id().and_then(|file| {
      let offset = self.sources.get(&file)?.find(span)?.offset();
      self.table.innermost_node(file, offset)
    });
    self.spans.insert(span, resolved);
    resolved
  }

  fn grow(&mut self, boxes: &mut HashMap<usize, Bounds>, node: usize, bounds: Bounds) {
    let Some(bounds) = self.shown(bounds) else {
      return;
    };
    self.own_boxes.entry(node).and_modify(|existing| *existing = existing.union(bounds)).or_insert(bounds);
    for &member in &self.table.lineage[node] {
      boxes.entry(member).and_modify(|existing| *existing = existing.union(bounds)).or_insert(bounds);
    }
  }

  /// Keeps the topmost baseline for a node and every node holding it.
  fn note_baseline(&mut self, node: usize, baseline: f64) {
    for &member in &self.table.lineage[node] {
      self.baselines.entry(member).and_modify(|existing| *existing = existing.min(baseline)).or_insert(baseline);
    }
  }

  /// Grows the boxes' vertical extent only; a node with no box yet takes the bounds whole.
  fn grow_vertically(&self, boxes: &mut HashMap<usize, Bounds>, node: usize, bounds: Bounds) {
    let Some(bounds) = self.shown(bounds) else {
      return;
    };
    for &member in &self.table.lineage[node] {
      boxes
        .entry(member)
        .and_modify(|existing| {
          existing.min_y = existing.min_y.min(bounds.min_y);
          existing.max_y = existing.max_y.max(bounds.max_y);
        })
        .or_insert(bounds);
    }
  }

  /// Walks one frame, growing the boxes, and returns the innermost nodes its items resolved to.
  fn frame(&mut self, frame: &Frame, ts: Transform, boxes: &mut HashMap<usize, Bounds>) -> HashSet<usize> {
    let mut touched = HashSet::new();
    for (position, item) in frame.items() {
      let item_ts = ts.pre_concat(Transform::translate(position.x, position.y));
      match item {
        FrameItem::Group(group) => {
          let group_ts = item_ts.pre_concat(group.transform);
          let outer_clip = self.clip;
          if let Some(curve) = &group.clip {
            let rect = curve.bbox(None);
            let own = Bounds::of(group_ts, rect.min, rect.max);
            self.clip = Some(outer_clip.map_or(own, |outer| outer.intersection(own)));
          }
          let inner = self.frame(&group.frame, group_ts, boxes);
          self.clip = outer_clip;
          let size = group.frame.size();
          let bounds = Bounds::of(group_ts, Point::zero(), Point::new(size.x, size.y));
          if let Some(node) = group.label.and_then(|label| self.table.anchors.get(&label).copied()) {
            self.grow(boxes, node, bounds);
            touched.insert(node);
            if let Entry::Vacant(slot) = self.frames.entry(node) {
              if let Some(oriented) = OrientedFrame::of_group(group, item_ts) {
                slot.insert(oriented);
              }
            }
            if self.table.measures_overflow.contains(&node) {
              if let Entry::Vacant(slot) = self.overflows.entry(node) {
                if let Some(overflow) = FrameOverflow::of_group(group) {
                  slot.insert(overflow);
                }
              }
            }
          }
          // A block or box (the hard frames) holding one node's content alone gives that node its height: a
          // heading's inset and rule, a callout's padding. Only the height: a spacing block around an image is as
          // wide as the page, the image is not. The horizontal extent of a block is its container's, which the
          // caller knows from the emitted layout. A block of no height holds only placed content (a flow item's
          // sticky wrapper), which lies wherever it was placed, not at the block.
          if group.frame.kind().is_hard() && inner.len() == 1 && !size.y.approx_empty() {
            if let Some(&node) = inner.iter().next() {
              self.grow_vertically(boxes, node, bounds);
            }
          }
          touched.extend(inner);
        }
        FrameItem::Text(text) => {
          let metrics = text.font.metrics();
          let top = -metrics.ascender.at(text.size);
          let bottom = -metrics.descender.at(text.size);
          // A turned line has no page-wide baseline.
          let is_upright = item_ts.ky.get().abs() < UPRIGHT_SHEAR && item_ts.kx.get().abs() < UPRIGHT_SHEAR && item_ts.sy.get() > 0.0;
          let baseline = is_upright.then(|| Point::zero().transform(item_ts).y.to_pt());
          // Glyphs sharing a span sit side by side, so one box per run of them.
          let mut x = Abs::zero();
          let mut run: Option<(Span, Option<usize>, Abs)> = None;
          for glyph in &text.glyphs {
            let span = glyph.span.0;
            let continues_run = matches!(run, Some((run_span, _, _)) if run_span == span);
            if !continues_run {
              if let Some((run_span, node, start)) = run {
                self.close_run(boxes, &mut touched, run_span, node, Bounds::of(item_ts, Point::new(start, top), Point::new(x, bottom)), baseline);
              }
              run = Some((span, self.node_of(span), x));
            }
            x += glyph.x_advance.at(text.size);
          }
          if let Some((run_span, node, start)) = run {
            self.close_run(boxes, &mut touched, run_span, node, Bounds::of(item_ts, Point::new(start, top), Point::new(x, bottom)), baseline);
          }
        }
        FrameItem::Shape(shape, span) => {
          if let Some(node) = self.node_of(*span) {
            let rect = shape.bbox(true);
            self.grow(boxes, node, Bounds::of(item_ts, rect.min, rect.max));
            touched.insert(node);
            // Only the node the line resolves to: a grid holding a stroked table does not take the table's lines.
            if let Geometry::Line(delta) = shape.geometry {
              let (start, end) = (Point::zero().transform(item_ts), delta.transform(item_ts));
              let (width, height) = ((start.x - end.x).to_pt().abs(), (start.y - end.y).to_pt().abs());
              let vertical = width < SAME_LINE_PT && height >= SAME_LINE_PT;
              let horizontal = height < SAME_LINE_PT && width >= SAME_LINE_PT;
              if vertical && shape.stroke.is_some() {
                self.column_lines.entry(node).or_default().push(start.x.to_pt());
              }
              if horizontal && shape.stroke.is_some() {
                self.row_lines.entry(node).or_default().push(start.y.to_pt());
              }
            }
          }
        }
        FrameItem::Image(_, size, span) => {
          if let Some(node) = self.node_of(*span) {
            self.grow(boxes, node, Bounds::of(item_ts, Point::zero(), Point::new(size.x, size.y)));
            touched.insert(node);
          }
        }
        _ => {}
      }
    }
    touched
  }
}
