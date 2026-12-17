// The cost of each way a preview page image can travel to the webview, on real pages: the raster, the encode and
// the bytes, per format, and the two ways the caret's page can come with its compile. Ignored by default; run them in
// release, where the numbers mean something:
// `cargo test --release --lib -- --ignored --nocapture compares_the_page_image_formats`.
// With RASTER_SAMPLES_DIR set, each encoded image is also written there, for a decode benchmark in a browser.

use std::time::Instant;

use serde::Deserialize;
use typst::utils::Scalar;
use typst_layout::Page;

use crate::typst_compile::{compile_bundle_with_sources_for_tests, compile_files_to_preview_with_priority, preview_response_body, PriorityPage, SourceFile};
use crate::typst_pages::serve_page;
use crate::typst_regions::NodeEntry;

#[derive(Deserialize)]
struct Bundle {
  files: Vec<SourceFile>,
}

fn bundle_page(name: &str, page_index: usize) -> Page {
  let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("tests").join("typing-geometry").join("bundles").join(format!("{name}.json"));
  let bundle: Bundle = serde_json::from_str(&std::fs::read_to_string(&path).expect("the bundle is readable")).expect("the bundle parses");
  let (document, _) = compile_bundle_with_sources_for_tests(&bundle.files).unwrap_or_else(|errors| panic!("{name} compiles: {errors:?}"));
  document.pages()[page_index].clone()
}

/// The median of `samples` runs of `work`, in milliseconds, and its last result.
fn timed<T>(samples: usize, mut work: impl FnMut() -> T) -> (f64, T) {
  let mut durations = Vec::with_capacity(samples);
  let mut last = None;
  for _ in 0..samples {
    let started = Instant::now();
    let result = work();
    durations.push(started.elapsed().as_secs_f64() * 1000.0);
    last = Some(result);
  }
  durations.sort_by(f64::total_cmp);
  (durations[samples / 2], last.expect("at least one sample"))
}

fn png_with(width: u32, height: u32, color: png::ColorType, data: &[u8], compression: png::Compression, filter: Option<png::Filter>) -> Vec<u8> {
  let mut bytes = Vec::new();
  let mut encoder = png::Encoder::new(&mut bytes, width, height);
  encoder.set_color(color);
  encoder.set_depth(png::BitDepth::Eight);
  encoder.set_compression(compression);
  if let Some(filter) = filter {
    encoder.set_filter(filter);
  }
  let mut writer = encoder.write_header().expect("the header writes");
  writer.write_image_data(data).expect("the data writes");
  writer.finish().expect("the image finishes");
  bytes
}

#[test]
#[ignore]
fn compares_the_page_image_formats() {
  let samples = 9;
  let samples_dir = std::env::var_os("RASTER_SAMPLES_DIR").map(std::path::PathBuf::from);
  // The letter's first page and a body page of the memoir, at fit width (760 CSS px) on a 1x and a 2x display, and
  // at 2 px per pt.
  for (name, page_index) in [("letter", 0), ("memoir-20", 3)] {
    let page = bundle_page(name, page_index);
    let width_pt = page.frame.size().x.to_pt();
    let densities = [((760.0 / width_pt * 1000.0_f64).round() / 1000.0, "fit 1x"), (2.0, "2.0"), ((1520.0 / width_pt * 1000.0_f64).round() / 1000.0, "fit 2x")];
    for (pixels_per_pt, label) in densities {
      let options = typst_render::RenderOptions { pixel_per_pt: Scalar::new(pixels_per_pt), render_bleed: false };
      let (render_ms, pixmap) = timed(samples, || typst_render::render(&page, &options));
      let (width, height) = (pixmap.width(), pixmap.height());
      let rgba = pixmap.data();
      let (strip_ms, rgb) = timed(samples, || rgba.as_chunks::<4>().0.iter().flat_map(|pixel| [pixel[0], pixel[1], pixel[2]]).collect::<Vec<u8>>());
      let encodings: Vec<(&str, f64, Vec<u8>)> = vec![
        {
          let (ms, bytes) = timed(samples, || png_with(width, height, png::ColorType::Rgba, rgba, png::Compression::Fast, None));
          ("png-fast-rgba", ms, bytes)
        },
        {
          let (ms, bytes) = timed(samples, || png_with(width, height, png::ColorType::Rgba, rgba, png::Compression::Fastest, None));
          ("png-fastest-rgba", ms, bytes)
        },
        {
          let (ms, bytes) = timed(samples, || png_with(width, height, png::ColorType::Rgb, &rgb, png::Compression::Fastest, None));
          ("png-fastest-rgb", ms + strip_ms, bytes)
        },
        {
          let (ms, bytes) = timed(samples, || png_with(width, height, png::ColorType::Rgb, &rgb, png::Compression::Fast, None));
          ("png-fast-rgb", ms + strip_ms, bytes)
        },
        {
          let (ms, bytes) = timed(samples, || png_with(width, height, png::ColorType::Rgba, rgba, png::Compression::NoCompression, Some(png::Filter::NoFilter)));
          ("png-stored-rgba", ms, bytes)
        },
        {
          let (ms, bytes) = timed(samples, || rgba.to_vec());
          ("raw-rgba", ms, bytes)
        },
      ];
      println!("{name} page {page_index} at {pixels_per_pt} px/pt ({label}): {width}x{height}, render {render_ms:.1} ms");
      for (format, encode_ms, bytes) in &encodings {
        println!("  {format:<17} encode {encode_ms:>6.1} ms   {:>6} KB   raster + encode {:>6.1} ms", bytes.len() / 1024, render_ms + encode_ms);
        if let Some(dir) = &samples_dir {
          let extension = if format.starts_with("raw") { "rgba" } else { "png" };
          std::fs::create_dir_all(dir).expect("the samples folder is writable");
          std::fs::write(dir.join(format!("{name}-{label}-{format}-{width}x{height}.{extension}").replace(' ', "_")), bytes).expect("the sample writes");
        }
      }
    }
  }
}

// ####################
// # PRIORITY PAGE
// ####################
// The two ways the caret's page can reach the webview with the compile that changed it, on the letter while typing:
// (a) the compile fills the PNG cache and the webview fetches the image through the scheme, a cache hit; (b) the
// image rides the compile's own response after the JSON. Both pay the same raster; they differ in what follows it.
// `cargo test --release --lib -- --ignored --nocapture measures_the_priority_page_paths`.

#[derive(Deserialize)]
struct TypingBundle {
  files: Vec<SourceFile>,
  nodes: Vec<NodeEntry>,
}

/// Inserts `text` right after the first `anchor` in the main source, shifting the node rows past it.
fn type_after(bundle: &mut TypingBundle, anchor: &str, text: &str) {
  let main = bundle.files.iter_mut().find(|file| file.path == "/main.typ").expect("the bundle has a main source");
  let byte = main.text.find(anchor).expect("the anchor is in the main source") + anchor.len();
  main.text.insert_str(byte, text);
  for entry in bundle.nodes.iter_mut().filter(|entry| entry.file == "/main.typ") {
    if entry.start > byte {
      entry.start += text.len();
    }
    if entry.end >= byte {
      entry.end += text.len();
    }
  }
}

fn median(mut values: Vec<f64>) -> f64 {
  values.sort_by(f64::total_cmp);
  values[values.len() / 2]
}

#[test]
#[ignore]
fn measures_the_priority_page_paths() {
  let anchor = "On me demande souvent";
  let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("tests").join("typing-geometry").join("bundles").join("letter.json");
  let mut bundle: TypingBundle = serde_json::from_str(&std::fs::read_to_string(&path).expect("the bundle is readable")).expect("the bundle parses");
  let before = compile_files_to_preview_with_priority(&bundle.files, bundle.nodes.clone(), Vec::new(), None);
  type_after(&mut bundle, anchor, "a");
  let after = compile_files_to_preview_with_priority(&bundle.files, bundle.nodes.clone(), Vec::new(), None);
  let page = (0..after.pages.len()).find(|index| before.pages.get(*index) != after.pages.get(*index)).expect("the edit changes a page");
  let width_pt = after.pages[page].width_pt;

  for (label, width_px) in [("fit 1x", 760.0), ("fit 2x", 1520.0)] {
    let milli = (width_px / width_pt * 1000.0_f64).ceil() as u32;
    let priority = Some(PriorityPage { page, milli, base: None });
    let (mut none, mut framed, mut json_only, mut scheme_hit, mut raster) = (Vec::new(), Vec::new(), Vec::new(), Vec::new(), Vec::new());
    let (mut png_bytes, mut json_bytes) = (0, 0);
    for keystroke in 0..50 {
      type_after(&mut bundle, anchor, "a");
      let started = Instant::now();
      let plain = compile_files_to_preview_with_priority(&bundle.files, bundle.nodes.clone(), Vec::new(), None);
      preview_response_body(&plain).expect("the body builds");
      let none_ms = started.elapsed().as_secs_f64() * 1000.0;

      type_after(&mut bundle, anchor, "a");
      let started = Instant::now();
      let result = compile_files_to_preview_with_priority(&bundle.files, bundle.nodes.clone(), Vec::new(), priority);
      let compiled_ms = started.elapsed().as_secs_f64() * 1000.0;
      let started = Instant::now();
      let body = preview_response_body(&result).expect("the body builds");
      let framed_ms = started.elapsed().as_secs_f64() * 1000.0;
      let started = Instant::now();
      let json = serde_json::to_vec(&result).expect("the result serializes");
      let json_ms = started.elapsed().as_secs_f64() * 1000.0;
      let started = Instant::now();
      let response = serve_page(&format!("/{}%2F{milli}.png", result.pages[page].hash));
      let hit_ms = started.elapsed().as_secs_f64() * 1000.0;
      assert_eq!(response.status(), tauri::http::StatusCode::OK);
      if keystroke >= 10 {
        none.push(none_ms);
        framed.push(compiled_ms + framed_ms);
        json_only.push(compiled_ms + json_ms);
        scheme_hit.push(hit_ms);
        raster.push(result.timings.image_ms.expect("a priority page was asked for"));
        png_bytes = body.len() - json.len() - 4;
        json_bytes = json.len();
      }
    }
    let (none, framed, json_only, scheme_hit, raster) = (median(none), median(framed), median(json_only), median(scheme_hit), median(raster));
    println!(
      "letter page {page} at {milli} ({label}): no priority {none:.2} ms | raster + encode {raster:.2} ms, PNG {} KB, JSON {} KB | \
       (a) result {json_only:.2} ms then a scheme hit {scheme_hit:.2} ms | (b) result with the image {framed:.2} ms",
      png_bytes / 1024,
      json_bytes / 1024,
    );
  }
}
