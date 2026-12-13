// The two per-page hot paths of the live preview: a page's visual hash, which keys its image, and the page
// rendered to a PNG by Typst's own rasterizer. Kept in their own crate so dev builds optimize them.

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
// # PNG RENDER
// ####################

/// Rasterizes a page with Typst's own renderer and encodes it as a PNG. tiny-skia's pixels are premultiplied
/// while PNG stores straight alpha. The preview pages carry an opaque solid fill, and everything drawn over an
/// opaque pixel leaves it opaque, where the two forms are the same, so that buffer is encoded as is. Any other
/// page is demultiplied first. The fill is checked rather than the pixels, since a per-pixel scan costs more
/// than the encode itself.
///
/// The encode is the fastest deflate with the Up filter: on text pages it takes 70% of the adaptive filter's
/// time for files 10 to 18% larger, which the webview decodes as fast. Uncompressed PNG or raw pixels would carry
/// 9 to 16 times the bytes through the URI scheme, which costs more than the encode saves.
pub fn render_page_png(page: &Page, pixels_per_pt: f64) -> Result<Vec<u8>, String> {
  let pixmap = typst_render::render(
    page,
    &typst_render::RenderOptions { pixel_per_pt: Scalar::new(pixels_per_pt), render_bleed: false },
  );
  let has_opaque_fill = matches!(
    page.fill_or_white(),
    Some(Paint::Solid(color)) if !matches!(color.to_process().alpha(), Some(alpha) if alpha < 1.0)
  );
  let straight_alpha: Option<Vec<u8>> = if has_opaque_fill {
    None
  } else {
    Some(
      pixmap
        .pixels()
        .iter()
        .flat_map(|pixel| {
          let color = pixel.demultiply();
          [color.red(), color.green(), color.blue(), color.alpha()]
        })
        .collect(),
    )
  };
  let data = straight_alpha.as_deref().unwrap_or(pixmap.data());

  let mut bytes = Vec::new();
  let mut encoder = png::Encoder::new(&mut bytes, pixmap.width(), pixmap.height());
  encoder.set_color(png::ColorType::Rgba);
  encoder.set_depth(png::BitDepth::Eight);
  encoder.set_compression(png::Compression::Fastest);
  let mut writer = encoder.write_header().map_err(|error| error.to_string())?;
  writer.write_image_data(data).map_err(|error| error.to_string())?;
  writer.finish().map_err(|error| error.to_string())?;
  Ok(bytes)
}
