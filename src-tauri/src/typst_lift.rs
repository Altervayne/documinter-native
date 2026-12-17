// The lift: a placed item's own pixels, separated from its page, so a drag can move the real item over the
// page without compiling or rasterizing per pointer move. From a page the preview already retains, two images:
// the base (the page with every group carrying the item's label removed) and the layer (those groups alone, on
// a transparent raster just large enough for everything they draw). A label on a placed item's outer box moves
// nothing when present (the item takes no flow space), so the base is exactly the page without the item, and the
// layer composited over it at its box gives back the page. The layer's box is snapped to the pixel grid of the
// density it is lifted at, so its pixels line up with the page's. Both images are served by the page scheme
// under `lift/<page hash>/<label as hex>/<pixels per pt x 1000>/<base|layer>.png`.

use serde::Serialize;
use typst::foundations::{Label, Smart, Str};
use typst::layout::{Abs, Frame, FrameItem, GroupItem, Point, Size, Transform};
use typst_layout::Page;

use crate::typst_pages::{parse_hash, pixels_per_pt_of, retained_page};

// ####################
// # CONSTANTS
// ####################

/// Pixels of transparent margin kept around the item's ink on each side, so an antialiased edge is never cut.
const LAYER_PADDING_PX: f64 = 1.0;

/// The longest label a lift URL carries, in bytes, so a malformed request cannot name an unbounded one.
const MAX_LABEL_BYTES: usize = 256;

// ####################
// # REQUEST AND RESULT
// ####################

/// Which of the two lift images a URL names.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum LiftPart {
  Base,
  Layer,
}

impl LiftPart {
  fn file_name(self) -> &'static str {
    match self {
      Self::Base => "base.png",
      Self::Layer => "layer.png",
    }
  }
}

/// A lift image request read from a scheme path.
#[derive(Debug, Clone, PartialEq)]
pub struct LiftRequest {
  pub hash: u128,
  pub label: Label,
  pub milli_pixels_per_pt: u32,
  pub part: LiftPart,
}

/// Where the layer image sits on its page, in pt, on the pixel grid of the density it was lifted at.
#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
pub struct LayerBox {
  pub x: f64,
  pub y: f64,
  pub width: f64,
  pub height: f64,
}

/// A lift as the frontend receives it: the two scheme paths (to wrap like a page image path) and the layer's box.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TypstLift {
  pub base_path: String,
  pub layer_path: String,
  pub layer: LayerBox,
}

// ####################
// # PATHS
// ####################

/// The scheme path of one lift image. The label travels as the hex of its UTF-8 bytes, so any label is path-safe.
pub fn lift_path(hash: u128, label: Label, milli_pixels_per_pt: u32, part: LiftPart) -> String {
  let label_hex: String = label.resolve().as_str().bytes().map(|byte| format!("{byte:02x}")).collect();
  format!("lift/{hash:032x}/{label_hex}/{milli_pixels_per_pt}/{}", part.file_name())
}

/// Reads a lift path, with its separators plain or percent-encoded. `None` for anything else, including a page path.
pub fn parse_lift_path(path: &str) -> Option<LiftRequest> {
  let decoded = path.trim_start_matches('/').replace("%2F", "/").replace("%2f", "/");
  let mut segments = decoded.split('/');
  if segments.next()? != "lift" {
    return None;
  }
  let hash = parse_hash(segments.next()?)?;
  let label = label_from_hex(segments.next()?)?;
  let milli_pixels_per_pt: u32 = segments.next()?.parse().ok()?;
  let part = match segments.next()? {
    "base.png" => LiftPart::Base,
    "layer.png" => LiftPart::Layer,
    _ => return None,
  };
  if segments.next().is_some() {
    return None;
  }
  Some(LiftRequest { hash, label, milli_pixels_per_pt, part })
}

fn label_from_hex(hex: &str) -> Option<Label> {
  if hex.is_empty() || !hex.len().is_multiple_of(2) || hex.len() > MAX_LABEL_BYTES * 2 {
    return None;
  }
  let bytes = (0..hex.len()).step_by(2).map(|index| u8::from_str_radix(hex.get(index..index + 2)?, 16).ok()).collect::<Option<Vec<u8>>>()?;
  label_of(&String::from_utf8(bytes).ok()?)
}

fn label_of(name: &str) -> Option<Label> {
  if name.len() > MAX_LABEL_BYTES {
    return None;
  }
  Label::construct(Str::from(name)).ok()
}

// ####################
// # FRAMES
// ####################

/// Whether any group in a frame, at any depth, carries the label.
fn holds_label(frame: &Frame, label: Label) -> bool {
  frame.items().any(|(_, item)| match item {
    FrameItem::Group(group) => group.label == Some(label) || holds_label(&group.frame, label),
    _ => false,
  })
}

/// Every outermost group carrying the label, with the page-space transform of its position (before its own
/// transform). A labeled group nested inside another is drawn with its ancestor, so it is not listed again.
fn labeled_groups(frame: &Frame, ts: Transform, label: Label, found: &mut Vec<(Transform, GroupItem)>) {
  for (position, item) in frame.items() {
    if let FrameItem::Group(group) = item {
      let outer = ts.pre_concat(Transform::translate(position.x, position.y));
      if group.label == Some(label) {
        found.push((outer, group.clone()));
      } else {
        labeled_groups(&group.frame, outer.pre_concat(group.transform), label, found);
      }
    }
  }
}

/// Drops every group carrying the label. Only the frames on the way to one are copied; the rest stay shared.
fn remove_labeled(frame: &mut Frame, label: Label) {
  frame.retain(|item| match item {
    FrameItem::Group(group) if group.label == Some(label) => false,
    FrameItem::Group(group) => {
      if holds_label(&group.frame, label) {
        remove_labeled(&mut group.frame, label);
      }
      true
    }
    _ => true,
  });
}

/// A box under construction, in page points.
struct Hull {
  min_x: f64,
  min_y: f64,
  max_x: f64,
  max_y: f64,
}

impl Hull {
  fn new() -> Self {
    Self { min_x: f64::INFINITY, min_y: f64::INFINITY, max_x: f64::NEG_INFINITY, max_y: f64::NEG_INFINITY }
  }

  /// Grows over a local rectangle under a transform (all four corners, for a rotated group).
  fn cover(&mut self, ts: Transform, min: Point, max: Point) {
    for corner in [min, Point::new(max.x, min.y), Point::new(min.x, max.y), max] {
      let point = corner.transform(ts);
      self.min_x = self.min_x.min(point.x.to_pt());
      self.min_y = self.min_y.min(point.y.to_pt());
      self.max_x = self.max_x.max(point.x.to_pt());
      self.max_y = self.max_y.max(point.y.to_pt());
    }
  }

  /// Grows over everything a frame draws: its own rectangle and every nested one, each shape with its stroke
  /// (half of which hangs outside the shape), each image, and each glyph run to its font's widest glyph bounds.
  fn cover_frame(&mut self, frame: &Frame, ts: Transform) {
    self.cover(ts, Point::zero(), Point::new(frame.width(), frame.height()));
    for (position, item) in frame.items() {
      let item_ts = ts.pre_concat(Transform::translate(position.x, position.y));
      match item {
        FrameItem::Group(group) => self.cover_frame(&group.frame, item_ts.pre_concat(group.transform)),
        FrameItem::Shape(shape, _) => {
          let rect = shape.bbox(true);
          self.cover(item_ts, rect.min, rect.max);
        }
        FrameItem::Image(_, size, _) => self.cover(item_ts, Point::zero(), size.to_point()),
        FrameItem::Text(text) => {
          // The font's global bounds hold every glyph it has, so no accent, descender or overhang is cut.
          let bounds = text.font.ttf().global_bounding_box();
          let at = |units: i16| text.font.to_em(units).at(text.size);
          let stroke = text.stroke.as_ref().map_or(Abs::zero(), |stroke| stroke.thickness / 2.0);
          let mut x = Abs::zero();
          for glyph in &text.glyphs {
            let origin_x = x + glyph.x_offset.at(text.size);
            let shift_y = glyph.y_offset.at(text.size).abs();
            self.cover(
              item_ts,
              Point::new(origin_x + at(bounds.x_min) - stroke, -at(bounds.y_max) - shift_y - stroke),
              Point::new(origin_x + at(bounds.x_max) + stroke, -at(bounds.y_min) + shift_y + stroke),
            );
            x += glyph.x_advance.at(text.size);
          }
        }
        FrameItem::Link(..) | FrameItem::Tag(..) => {}
      }
    }
  }
}

// ####################
// # LIFT
// ####################

/// The layer's box for a label on a page at a density, and the labeled groups it holds. `None` when the page
/// holds no group with the label, or when everything it draws lies off the page.
fn layer_of(page: &Page, label: Label, pixels_per_pt: f64) -> Option<(LayerBox, Vec<(Transform, GroupItem)>)> {
  let mut groups = Vec::new();
  labeled_groups(&page.frame, Transform::identity(), label, &mut groups);
  if groups.is_empty() {
    return None;
  }
  let mut hull = Hull::new();
  for (outer, group) in &groups {
    hull.cover_frame(&group.frame, outer.pre_concat(group.transform));
  }
  let page_size = page.frame.size();
  let left = ((hull.min_x * pixels_per_pt).floor() - LAYER_PADDING_PX).max(0.0);
  let top = ((hull.min_y * pixels_per_pt).floor() - LAYER_PADDING_PX).max(0.0);
  let right = ((hull.max_x * pixels_per_pt).ceil() + LAYER_PADDING_PX).min((page_size.x.to_pt() * pixels_per_pt).round());
  let bottom = ((hull.max_y * pixels_per_pt).ceil() + LAYER_PADDING_PX).min((page_size.y.to_pt() * pixels_per_pt).round());
  if right <= left || bottom <= top {
    return None;
  }
  let layer = LayerBox { x: left / pixels_per_pt, y: top / pixels_per_pt, width: (right - left) / pixels_per_pt, height: (bottom - top) / pixels_per_pt };
  Some((layer, groups))
}

/// The page to rasterize for one half of a lift, or `None` when the page holds no group with the label.
pub fn lifted_page(page: &Page, label: Label, part: LiftPart, pixels_per_pt: f64) -> Option<Page> {
  match part {
    LiftPart::Base => {
      if !holds_label(&page.frame, label) {
        return None;
      }
      let mut base = page.clone();
      remove_labeled(&mut base.frame, label);
      Some(base)
    }
    LiftPart::Layer => {
      let (layer, groups) = layer_of(page, label, pixels_per_pt)?;
      let mut frame = Frame::hard(Size::new(Abs::pt(layer.width), Abs::pt(layer.height)));
      let to_layer = Transform::translate(Abs::pt(-layer.x), Abs::pt(-layer.y));
      for (outer, group) in groups {
        let mut holder = Frame::soft(Size::zero());
        holder.push(Point::zero(), FrameItem::Group(group));
        let mut placed = GroupItem::new(holder);
        placed.transform = to_layer.pre_concat(outer);
        frame.push(Point::zero(), FrameItem::Group(placed));
      }
      let mut layer_page = page.clone();
      layer_page.frame = frame;
      layer_page.fill = Smart::Custom(None);
      Some(layer_page)
    }
  }
}

/// Resolves a lift request against the retained pages: the two image paths and the layer's box. The density is
/// quantized to the URL's thousandths first, so the box is the one the layer image is rendered at.
pub fn lift(page_hash: &str, label: &str, pixels_per_pt: f64) -> Result<TypstLift, String> {
  let hash = parse_hash(page_hash).ok_or_else(|| format!("malformed page hash {page_hash}"))?;
  let label = label_of(label).ok_or_else(|| format!("invalid label {label:?}"))?;
  let out_of_bounds = || format!("lift density out of bounds: {pixels_per_pt}");
  let milli = (pixels_per_pt * 1000.0).round();
  if !(0.0..=f64::from(u32::MAX)).contains(&milli) {
    return Err(out_of_bounds());
  }
  let milli_pixels_per_pt = milli as u32;
  let pixels_per_pt = pixels_per_pt_of(milli_pixels_per_pt).ok_or_else(out_of_bounds)?;
  let page = retained_page(hash).ok_or_else(|| "no retained page has this hash".to_string())?;
  let (layer, _) = layer_of(&page, label, pixels_per_pt).ok_or_else(|| format!("no item labeled {} on this page", label.resolve().as_str()))?;
  Ok(TypstLift {
    base_path: lift_path(hash, label, milli_pixels_per_pt, LiftPart::Base),
    layer_path: lift_path(hash, label, milli_pixels_per_pt, LiftPart::Layer),
    layer,
  })
}

// ####################
// # COMMAND
// ####################

/// Lifts the item carrying `label` off the retained page `page_hash` at a density: the scheme paths of the page
/// without it and of the item alone, and where the item's layer sits. Fails on a page no retained compile holds
/// (an older compile) or a label the page does not carry; the frontend then keeps its outline preview.
#[tauri::command]
pub async fn typst_lift(page_hash: String, label: String, pixels_per_pt: f64) -> Result<TypstLift, String> {
  tauri::async_runtime::spawn_blocking(move || lift(&page_hash, &label, pixels_per_pt))
    .await
    .map_err(|join_error| join_error.to_string())?
}

#[cfg(test)]
#[path = "typst_lift_tests.rs"]
mod tests;
