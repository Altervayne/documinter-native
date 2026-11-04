// The two per-page hot paths of the live preview: a page's visual hash, which keys its image, and the page
// rendered to a PNG by Typst's own rasterizer. Kept in their own crate so dev builds optimize them.

use std::hash::{DefaultHasher, Hash, Hasher};

use typst::layout::{Frame, FrameItem};
use typst::utils::Scalar;
use typst::visualize::Paint;
use typst_layout::Page;

// ####################
// # VISUAL HASH
// ####################

/// A hash of what a page LOOKS like: its fill, and the positions, text runs, shapes, images, transforms and clips
/// of its frame. Introspection tags, links, labels and source spans are skipped: they never reach the raster and
/// they shift on every edit, which would give every page a new key after any keystroke.
pub fn visual_hash(page: &Page) -> u128 {
  fn feed(frame: &Frame, hasher: &mut DefaultHasher) {
    frame.size().hash(hasher);
    for (position, item) in frame.items() {
      match item {
        FrameItem::Group(group) => {
          0u8.hash(hasher);
          position.hash(hasher);
          group.transform.hash(hasher);
          group.clip.hash(hasher);
          feed(&group.frame, hasher);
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
  // Two 64-bit passes, the second salted, make up the 128 bits.
  let mut first = DefaultHasher::new();
  page.fill.hash(&mut first);
  feed(&page.frame, &mut first);
  let mut second = DefaultHasher::new();
  0xdeadu16.hash(&mut second);
  page.fill.hash(&mut second);
  feed(&page.frame, &mut second);
  (u128::from(first.finish()) << 64) | u128::from(second.finish())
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
