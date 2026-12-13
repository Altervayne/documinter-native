// The per-page hot paths of the live preview: a page's visual hash, which keys its image, the page rasterized by
// Typst's own renderer and encoded as a PNG, and the rectangle two rasters of a page differ in. Kept in their own
// crate so dev builds optimize them.

use std::collections::HashMap;
use std::hash::{Hash, Hasher};

use typst::layout::{Frame, FrameItem};
use typst::utils::Scalar;
use typst::visualize::Paint;
use typst_layout::Page;

// ####################
// # VISUAL HASH
// ####################

/// A hash of what a page LOOKS like: its fill, and the positions, text runs, shapes, images, transforms and clips
/// of its frame. Introspection tags, links, labels and source spans are skipped: they never reach the raster and
/// they shift on every edit, which would give every page a new key after any keystroke. A group's frame enters its
/// parent's hash as its own hash, so the hash of a frame depends only on what it holds.
pub fn visual_hash(page: &Page) -> u128 {
  page_hash(page, &mut None)
}

/// The visual hashes of a compile's pages, a group frame's hash kept by the frame it was taken from. A frame an
/// edit did not touch is the same allocation in the next compile (layout reuses it whole), so only what changed is
/// hashed again: the hash of one keystroke costs the frames it rebuilt, not every glyph of every page. A kept frame
/// is held, so its allocation cannot be reused by another frame while its hash is kept; a frame no compile of the
/// last two named is dropped.
#[derive(Default)]
pub struct VisualHashCache {
  frames: HashMap<FrameIdentity, (u128, u64, Frame)>,
  generation: u64,
}

/// A frame's identity: where its items live, how many there are, and its size, which a frame sharing the items of
/// another may set apart.
type FrameIdentity = (usize, usize, u64, u64);

fn identity_of(frame: &Frame) -> FrameIdentity {
  let items = frame.items().as_slice();
  let size = frame.size();
  (items.as_ptr() as usize, items.len(), size.x.to_raw().to_bits(), size.y.to_raw().to_bits())
}

impl VisualHashCache {
  /// The visual hash of each page, equal to `visual_hash` of it.
  pub fn hash_pages(&mut self, pages: &[Page]) -> Vec<u128> {
    self.generation += 1;
    let mut cache = Some(&mut *self);
    let hashes = pages.iter().map(|page| page_hash(page, &mut cache)).collect();
    let oldest_kept = self.generation.saturating_sub(1);
    self.frames.retain(|_, (_, used, _)| *used >= oldest_kept);
    hashes
  }

  /// How many group frames the cache keeps.
  pub fn frame_count(&self) -> usize {
    self.frames.len()
  }
}

fn page_hash(page: &Page, cache: &mut Option<&mut VisualHashCache>) -> u128 {
  let frame = frame_hash(&page.frame, cache);
  typst::utils::hash128(&(&page.fill, frame))
}

/// The hash of a frame from its own items, each group standing for the hash of its frame.
fn frame_hash(frame: &Frame, cache: &mut Option<&mut VisualHashCache>) -> u128 {
  let mut groups = Vec::new();
  for (_, item) in frame.items() {
    if let FrameItem::Group(group) = item {
      groups.push(group_frame_hash(&group.frame, cache));
    }
  }
  typst::utils::hash128(&OwnItems { frame, groups: &groups })
}

fn group_frame_hash(frame: &Frame, cache: &mut Option<&mut VisualHashCache>) -> u128 {
  let identity = identity_of(frame);
  if let Some(kept) = cache.as_deref_mut() {
    let generation = kept.generation;
    if let Some((hash, used, _)) = kept.frames.get_mut(&identity) {
      *used = generation;
      return *hash;
    }
  }
  let hash = frame_hash(frame, cache);
  if let Some(kept) = cache.as_deref_mut() {
    let generation = kept.generation;
    kept.frames.insert(identity, (hash, generation, frame.clone()));
  }
  hash
}

/// A frame's own items as the visual hash reads them, with the hashes of its groups' frames in item order.
struct OwnItems<'a> {
  frame: &'a Frame,
  groups: &'a [u128],
}

impl Hash for OwnItems<'_> {
  fn hash<H: Hasher>(&self, hasher: &mut H) {
    self.frame.size().hash(hasher);
    let mut groups = self.groups.iter();
    for (position, item) in self.frame.items() {
      match item {
        FrameItem::Group(group) => {
          0u8.hash(hasher);
          position.hash(hasher);
          group.transform.hash(hasher);
          group.clip.hash(hasher);
          groups.next().hash(hasher);
        }
        FrameItem::Text(text) => {
          1u8.hash(hasher);
          position.hash(hasher);
          text.font.hash(hasher);
          text.size.hash(hasher);
          text.fill.hash(hasher);
          text.stroke.hash(hasher);
          text.text.hash(hasher);
          for glyph in &text.glyphs {
            (glyph.id, glyph.x_advance, glyph.x_offset, glyph.y_advance, glyph.y_offset, glyph.range.clone()).hash(hasher);
          }
        }
        FrameItem::Shape(shape, _) => {
          2u8.hash(hasher);
          position.hash(hasher);
          shape.hash(hasher);
        }
        FrameItem::Image(image, size, _) => {
          3u8.hash(hasher);
          position.hash(hasher);
          image.hash(hasher);
          size.hash(hasher);
        }
        FrameItem::Link(..) | FrameItem::Tag(..) => {}
      }
    }
  }
}

// ####################
// # RASTER
// ####################

/// A page rasterized at one density: its size in pixels and its pixels as straight-alpha RGBA rows, top to bottom.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Raster {
  pub width: u32,
  pub height: u32,
  pub pixels: Vec<u8>,
}

/// True when the page's fill is an opaque solid paint. Everything drawn over an opaque pixel leaves it opaque, so the
/// page's premultiplied and straight-alpha pixels are the same bytes.
pub fn has_opaque_fill(page: &Page) -> bool {
  matches!(
    page.fill_or_white(),
    Some(Paint::Solid(color)) if !matches!(color.to_process().alpha(), Some(alpha) if alpha < 1.0)
  )
}

/// Rasterizes a page with Typst's own renderer. tiny-skia's pixels are premultiplied while PNG and the webview's
/// image data take straight alpha. A page with an opaque fill keeps its buffer as is; any other page is demultiplied.
/// The fill is checked rather than the pixels, since a per-pixel scan costs more than a PNG encode.
pub fn render_page_rgba(page: &Page, pixels_per_pt: f64) -> Raster {
  let pixmap = typst_render::render(
    page,
    &typst_render::RenderOptions { pixel_per_pt: Scalar::new(pixels_per_pt), render_bleed: false },
  );
  let (width, height) = (pixmap.width(), pixmap.height());
  let pixels = if has_opaque_fill(page) {
    pixmap.take()
  } else {
    pixmap
      .pixels()
      .iter()
      .flat_map(|pixel| {
        let color = pixel.demultiply();
        [color.red(), color.green(), color.blue(), color.alpha()]
      })
      .collect()
  };
  Raster { width, height, pixels }
}

// ####################
// # PNG RENDER
// ####################

/// Encodes a raster as a PNG with the fastest deflate and the Up filter: on text pages it takes 70% of the adaptive
/// filter's time for files 10 to 18% larger, which the webview decodes as fast. Uncompressed PNG or raw pixels of a
/// whole page would carry 9 to 16 times the bytes, which costs more than the encode saves.
pub fn encode_png(raster: &Raster) -> Result<Vec<u8>, String> {
  let mut bytes = Vec::new();
  let mut encoder = png::Encoder::new(&mut bytes, raster.width, raster.height);
  encoder.set_color(png::ColorType::Rgba);
  encoder.set_depth(png::BitDepth::Eight);
  encoder.set_compression(png::Compression::Fastest);
  let mut writer = encoder.write_header().map_err(|error| error.to_string())?;
  writer.write_image_data(&raster.pixels).map_err(|error| error.to_string())?;
  writer.finish().map_err(|error| error.to_string())?;
  Ok(bytes)
}

/// Rasterizes a page and encodes it as a PNG.
pub fn render_page_png(page: &Page, pixels_per_pt: f64) -> Result<Vec<u8>, String> {
  encode_png(&render_page_rgba(page, pixels_per_pt))
}

// ####################
// # DAMAGE
// ####################

/// A rectangle of a raster, in pixels. Zero wide and zero high when two rasters are equal.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct Damage {
  pub left: u32,
  pub top: u32,
  pub width: u32,
  pub height: u32,
}

impl Damage {
  pub fn area(&self) -> u64 {
    u64::from(self.width) * u64::from(self.height)
  }
}

/// The smallest rectangle outside which `after` has the pixels of `before`, or `None` when their sizes differ. Rows
/// are compared whole, so an unchanged row costs one slice comparison; only a changed row is scanned for its first and
/// last changed pixel.
pub fn damage_between(before: &Raster, after: &Raster) -> Option<Damage> {
  if before.width != after.width || before.height != after.height || before.pixels.len() != after.pixels.len() {
    return None;
  }
  let row_bytes = before.width as usize * 4;
  if row_bytes == 0 || before.height == 0 {
    return Some(Damage::default());
  }
  let (mut top, mut bottom) = (None, 0);
  let (mut left, mut right) = (before.width as usize, 0);
  for (row, (old, new)) in before.pixels.chunks_exact(row_bytes).zip(after.pixels.chunks_exact(row_bytes)).enumerate() {
    if old == new {
      continue;
    }
    top.get_or_insert(row);
    bottom = row + 1;
    let old_pixels = old.chunks_exact(4);
    let new_pixels = new.chunks_exact(4);
    let first = old_pixels.clone().zip(new_pixels.clone()).position(|(old_pixel, new_pixel)| old_pixel != new_pixel).unwrap_or(0);
    let from_end = old_pixels.rev().zip(new_pixels.rev()).position(|(old_pixel, new_pixel)| old_pixel != new_pixel).unwrap_or(0);
    left = left.min(first);
    right = right.max(before.width as usize - from_end);
  }
  let Some(top) = top else {
    return Some(Damage::default());
  };
  Some(Damage { left: left as u32, top: top as u32, width: (right - left) as u32, height: (bottom - top) as u32 })
}

/// The pixels of a rectangle of a raster, row after row. The rectangle lies within the raster.
pub fn crop(raster: &Raster, damage: Damage) -> Vec<u8> {
  let row_bytes = raster.width as usize * 4;
  let (left, width) = (damage.left as usize * 4, damage.width as usize * 4);
  let mut pixels = Vec::with_capacity(width * damage.height as usize);
  for row in damage.top as usize..(damage.top + damage.height) as usize {
    let start = row * row_bytes + left;
    pixels.extend_from_slice(&raster.pixels[start..start + width]);
  }
  pixels
}
