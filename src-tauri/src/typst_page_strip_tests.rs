// The priority page's strip: the rectangle of its raster an edit changed, sent against the raster the webview shows.

use std::time::Instant;

use super::*;
use typst_raster::Damage;
use crate::typst_compile::{compile_bundle_with_sources_for_tests, compile_preview_in, PreviewRequest, PriorityPage, TypstCompileResult};
use crate::typst_gate_support::{bundle, insert_text};
use crate::typst_preview_session::{FileUpdate, PreviewSessions};

// ####################
// # HELPERS
// ####################

const LONG_PAGE: &str = "#set page(width: 300pt, height: 400pt, fill: white, margin: 20pt)\n#set text(size: 11pt)\n";

fn paragraph(edited: &str) -> String {
  format!("{LONG_PAGE}First line of a paragraph{edited} that runs on.\n\nA second paragraph below it, left as it is.\n\nA third one.")
}

fn request(session: &str, source: &str, version: u64, priority: PriorityPage) -> PreviewRequest {
  PreviewRequest {
    session: session.to_string(),
    files: vec![FileUpdate { path: "/main.typ".to_string(), version, text: Some(source.to_string()), splice: None }],
    priority_page: Some(priority),
    ..PreviewRequest::default()
  }
}

fn image_of(result: &TypstCompileResult<PageDescriptor>) -> (PageImage, Vec<u8>) {
  assert!(result.ok, "{:?}", result.errors);
  let image = result.page_image.expect("the priority page's image comes back");
  (image, result.image_bytes.as_deref().expect("the image has bytes").clone())
}

fn decoded_png(bytes: &[u8]) -> Raster {
  let mut reader = png::Decoder::new(std::io::Cursor::new(bytes)).read_info().expect("a valid PNG");
  let mut pixels = vec![0; reader.output_buffer_size().expect("a bounded buffer")];
  reader.next_frame(&mut pixels).expect("the frame decodes");
  Raster { width: reader.info().width, height: reader.info().height, pixels }
}

/// A strip drawn onto its base, as the webview's `putImageData` does.
fn applied(base: &Raster, image: &PageImage, bytes: &[u8]) -> Raster {
  let mut raster = base.clone();
  let row_bytes = image.width as usize * 4;
  for row in 0..image.height as usize {
    let start = ((image.top as usize + row) * raster.width as usize + image.left as usize) * 4;
    raster.pixels[start..start + row_bytes].copy_from_slice(&bytes[row * row_bytes..(row + 1) * row_bytes]);
  }
  raster
}

fn priority(base: Option<u64>) -> PriorityPage {
  PriorityPage { page: 0, milli: 2000, base }
}

// ####################
// # DAMAGE
// ####################

#[test]
fn finds_the_rectangle_two_rasters_differ_in() {
  let before = Raster { width: 4, height: 3, pixels: vec![255; 48] };
  assert_eq!(damage_between(&before, &before), Some(Damage::default()), "equal rasters differ nowhere");
  let mut after = before.clone();
  after.pixels[(4 + 1) * 4] = 0;
  after.pixels[(2 * 4 + 2) * 4 + 3] = 0;
  assert_eq!(damage_between(&before, &after), Some(Damage { left: 1, top: 1, width: 2, height: 2 }));
  let taller = Raster { width: 4, height: 4, pixels: vec![255; 64] };
  assert_eq!(damage_between(&before, &taller), None, "rasters of two sizes have no damage");
  assert_eq!(crop(&after, Damage { left: 1, top: 1, width: 2, height: 2 }).len(), 16, "four pixels of four bytes");
}

// ####################
// # STRIPS
// ####################

#[test]
fn sends_a_one_letter_edit_as_a_strip_a_few_rows_high() {
  let sessions = PreviewSessions::default();
  let first = compile_preview_in(&sessions, request("strip-letter", &paragraph(""), 1, priority(None)));
  let (whole, _) = image_of(&first);
  assert_eq!(whole.kind, PageImageKind::Png, "the first send is the whole page");
  assert_eq!((whole.page_width, whole.page_height), (600, 800));

  let second = compile_preview_in(&sessions, request("strip-letter", &paragraph("s"), 2, priority(Some(whole.generation))));
  let (strip, bytes) = image_of(&second);
  assert_eq!(strip.kind, PageImageKind::Strip, "an edit against the shown raster is a strip");
  assert_eq!(strip.base, Some(whole.generation));
  assert!(strip.generation > whole.generation, "the strip names a new raster");
  // One line of 11 pt text at 2 px per pt is about 30 rows.
  assert!(strip.height > 0 && strip.height <= 40, "a one-letter edit changes one line: {strip:?}");
  assert_eq!(bytes.len(), strip.width as usize * strip.height as usize * 4, "raw RGBA rows of the rectangle");
}

#[test]
fn refuses_a_base_it_did_not_send_at_this_density() {
  let sessions = PreviewSessions::default();
  let first = compile_preview_in(&sessions, request("strip-base", &paragraph(""), 1, priority(None)));
  let (whole, _) = image_of(&first);

  let unknown = compile_preview_in(&sessions, request("strip-base", &paragraph("a"), 2, priority(Some(whole.generation + 1000))));
  assert_eq!(image_of(&unknown).0.kind, PageImageKind::Png, "an unknown base gets the whole page");

  let zoomed = PriorityPage { page: 0, milli: 3000, base: Some(whole.generation) };
  let other_density = compile_preview_in(&sessions, request("strip-base", &paragraph("ab"), 3, zoomed));
  assert_eq!(image_of(&other_density).0.kind, PageImageKind::Png, "a base of another density gets the whole page");

  let other_session = compile_preview_in(&sessions, request("strip-base-other", &paragraph("abc"), 1, priority(Some(whole.generation))));
  assert_eq!(image_of(&other_session).0.kind, PageImageKind::Png, "a base of another session gets the whole page");
}

#[test]
fn keeps_only_the_two_newest_bases_of_a_page() {
  let sessions = PreviewSessions::default();
  let mut generations = Vec::new();
  for (version, edited) in ["", "a", "ab"].into_iter().enumerate() {
    let result = compile_preview_in(&sessions, request("strip-kept", &paragraph(edited), version as u64 + 1, priority(None)));
    generations.push(image_of(&result).0.generation);
  }
  let oldest = compile_preview_in(&sessions, request("strip-kept", &paragraph("abc"), 4, priority(Some(generations[0]))));
  assert_eq!(image_of(&oldest).0.kind, PageImageKind::Png, "a base two sends old is gone");
  let previous = compile_preview_in(&sessions, request("strip-kept", &paragraph("abcd"), 5, priority(Some(generations[2]))));
  assert_eq!(image_of(&previous).0.kind, PageImageKind::Strip, "the newest base before it is still kept");
}

#[test]
fn sends_nothing_when_the_page_looks_as_the_base_does() {
  let sessions = PreviewSessions::default();
  let first = compile_preview_in(&sessions, request("strip-same", &paragraph(""), 1, priority(None)));
  let (whole, _) = image_of(&first);
  let again = compile_preview_in(&sessions, request("strip-same", &paragraph(""), 2, priority(Some(whole.generation))));
  assert!(again.ok && again.page_image.is_none() && again.image_bytes.is_none(), "the webview already shows this page");
}

#[test]
fn draws_the_same_pixels_from_a_base_and_its_strip_as_from_the_whole_page() {
  let sessions = PreviewSessions::default();
  let first = compile_preview_in(&sessions, request("strip-pixels", &paragraph(""), 1, priority(None)));
  let (whole, png) = image_of(&first);
  let base = decoded_png(&png);
  let second = compile_preview_in(&sessions, request("strip-pixels", &paragraph(" with more words"), 2, priority(Some(whole.generation))));
  let (strip, bytes) = image_of(&second);
  assert_eq!(strip.kind, PageImageKind::Strip);
  let expected = decoded_png(&page_png(&second.pages[0].hash, 2.0).expect("the new page renders"));
  assert!(applied(&base, &strip, &bytes) == expected, "base plus strip is the whole new page");
}

#[test]
fn sends_a_whole_page_when_the_strip_would_cover_most_of_it() {
  let sessions = PreviewSessions::default();
  let first = compile_preview_in(&sessions, request("strip-large", &paragraph(""), 1, priority(None)));
  let (whole, _) = image_of(&first);
  let filled = format!("{LONG_PAGE}#rect(width: 100%, height: 100%, fill: blue)");
  let second = compile_preview_in(&sessions, request("strip-large", &filled, 2, priority(Some(whole.generation))));
  assert_eq!(image_of(&second).0.kind, PageImageKind::Png, "a page redrawn whole goes as a PNG");
}

// ####################
// # TIMING
// ####################

fn median(mut values: Vec<f64>) -> f64 {
  values.sort_by(f64::total_cmp);
  values[values.len() / 2]
}

fn timed_ms<T>(work: impl FnOnce() -> T) -> (f64, T) {
  let started = Instant::now();
  let result = work();
  (started.elapsed().as_secs_f64() * 1000.0, result)
}

/// One-letter inserts into a paragraph of the 100-page memoir: the strip's diff and bytes against the PNG of the whole
/// page, at fit width on a 1x and a 2x display, then the priority image through the command with and without a base.
/// `cargo test --release --lib -- --ignored --nocapture measures_the_strip_of_a_keystroke`.
#[test]
#[ignore]
fn measures_the_strip_of_a_keystroke() {
  let original = bundle("memoir-100");
  let (before, _) = compile_bundle_with_sources_for_tests(&original.files).expect("the memoir compiles");
  let mut edited = original.clone();
  insert_text(&mut edited, "chapter-1-p3", 12, "a");
  let (after, _) = compile_bundle_with_sources_for_tests(&edited.files).expect("the edited memoir compiles");
  let page = (0..after.pages().len()).find(|index| visual_hash(&before.pages()[*index]) != visual_hash(&after.pages()[*index])).expect("the edit changes a page");
  let width_pt = after.pages()[page].frame.size().x.to_pt();

  for (label, width_px) in [("fit 1x", 760.0), ("fit 2x", 1520.0)] {
    let milli = (width_px / width_pt * 1000.0_f64).ceil() as u32;
    let pixels_per_pt = f64::from(milli) / 1000.0;
    let base = render_page_rgba(&before.pages()[page], pixels_per_pt);
    let (mut render, mut diff, mut cropped, mut encode) = (Vec::new(), Vec::new(), Vec::new(), Vec::new());
    let (mut strip_bytes, mut png_bytes, mut damage) = (0, 0, Damage::default());
    for _ in 0..9 {
      let (render_ms, raster) = timed_ms(|| render_page_rgba(&after.pages()[page], pixels_per_pt));
      let (diff_ms, found) = timed_ms(|| damage_between(&base, &raster).expect("one size"));
      let (crop_ms, strip) = timed_ms(|| crop(&raster, found));
      let (encode_ms, png) = timed_ms(|| encode_png(&raster).expect("the page encodes"));
      render.push(render_ms);
      diff.push(diff_ms);
      cropped.push(crop_ms);
      encode.push(encode_ms);
      (strip_bytes, png_bytes, damage) = (strip.len(), png.len(), found);
    }
    println!(
      "memoir-100 page {page} at {milli} ({label}), {}x{} px: render {:.2} ms | strip {}x{} at ({}, {}), diff {:.2} ms + crop {:.2} ms, {} KB | PNG encode {:.2} ms, {} KB | raw page {} KB",
      base.width,
      base.height,
      median(render),
      damage.width,
      damage.height,
      damage.left,
      damage.top,
      median(diff),
      median(cropped),
      strip_bytes / 1024,
      median(encode),
      png_bytes / 1024,
      base.pixels.len() / 1024,
    );

    for chained in [false, true] {
      let sessions = PreviewSessions::default();
      let session = format!("strip-bench-{label}-{chained}");
      let mut bundle = original.clone();
      let full = |bundle: &crate::typst_gate_support::Bundle, version: u64, base: Option<u64>| PreviewRequest {
        session: session.clone(),
        files: bundle.files.iter().map(|file| FileUpdate { path: file.path.clone(), version, text: Some(file.text.clone()), splice: None }).collect(),
        nodes: bundle.nodes.clone(),
        priority_page: Some(PriorityPage { page, milli, base }),
        ..PreviewRequest::default()
      };
      let mut generation = compile_preview_in(&sessions, full(&bundle, 1, None)).page_image.map(|image| image.generation);
      let (mut image_ms, mut bytes) = (Vec::new(), Vec::new());
      for keystroke in 0..30_u64 {
        insert_text(&mut bundle, "chapter-1-p3", 12 + keystroke as usize, "a");
        let result = compile_preview_in(&sessions, full(&bundle, keystroke + 2, if chained { generation } else { None }));
        assert!(result.ok, "{:?}", result.errors);
        generation = result.page_image.map(|image| image.generation).or(generation);
        if keystroke >= 10 {
          image_ms.push(result.timings.image_ms.expect("a priority page was asked for"));
          bytes.push(result.image_bytes.as_deref().map_or(0, Vec::len) as f64);
        }
      }
      println!(
        "  through the command, {}: priority image {:.2} ms, {:.1} KB",
        if chained { "strip against the shown raster" } else { "whole page every key" },
        median(image_ms),
        median(bytes) / 1024.0,
      );
    }
  }
}
