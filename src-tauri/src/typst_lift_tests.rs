use typst::foundations::{Label, Str};
use typst_layout::{Page, PagedDocument};

use super::*;
use crate::typst_compile::{compile_bundle_for_tests, compile_document_for_tests};
use crate::typst_gate_support::{gate_folder, preview_bundle};
use crate::typst_pages::{remember_hashed_pages, render_page_png, serve_page, visual_hash};

// ####################
// # HELPERS
// ####################

/// The PAID stamp as a flow item: a sticky sibling right before its anchor, turned in place.
const STAMP: &str = r##"#block(sticky: true, below: 0pt)[#place(left, dx: 20mm, dy: 4mm)[#box[#rotate(-10deg, reflow: false)[#box(width: 44mm, height: 20mm, stroke: 2pt + rgb("#c0392b"), radius: 3mm)[#align(center + horizon)[#text(fill: rgb("#c0392b"), size: 20pt, weight: 800)[PAID]]]]] <place-stamp>]]"##;

/// A framed stamp's outer box, filled so the text under it does not show.
const COVERING_STAMP: &str = r##"#box[#rotate(-10deg, reflow: false)[#box(width: 44mm, height: 20mm, stroke: 2pt + rgb("#c0392b"), radius: 3mm, fill: rgb("#fde8e6"))[#align(center + horizon)[#text(fill: rgb("#c0392b"), size: 20pt, weight: 800)[PAID]]]]] <place-stamp>"##;

fn label(name: &str) -> Label {
  Label::construct(Str::from(name)).expect("a valid label")
}

fn compiled(source: &str) -> PagedDocument {
  compile_document_for_tests(source).expect("the test source compiles")
}

/// The Press invoice's preview bundle with `item` written before the totals, compiled by the app.
fn invoice_with(item: &str) -> PagedDocument {
  let data = std::fs::read_to_string(gate_folder("en").join("samples").join("long.json")).expect("the sample is readable");
  let mut files = preview_bundle("en", data);
  let main = files.iter_mut().find(|file| file.path == "/main.typ").expect("the bundle has its main file");
  assert!(main.text.contains("#align(right)[#table("), "the invoice has its right-aligned totals");
  main.text = main.text.replacen("#align(right)[#table(", &format!("{item}\n\n#align(right)[#table("), 1);
  compile_bundle_for_tests(&files).unwrap_or_else(|errors| panic!("the invoice compiles: {errors:?}"))
}

/// The page holding the label.
fn page_with(document: &PagedDocument, name: &str) -> Page {
  document.pages().iter().find(|page| holds_label(&page.frame, label(name))).cloned().unwrap_or_else(|| panic!("a page carries {name}"))
}

/// A PNG's size and straight RGBA pixels.
fn decoded(bytes: &[u8]) -> (u32, u32, Vec<u8>) {
  let mut reader = png::Decoder::new(std::io::Cursor::new(bytes)).read_info().expect("a valid PNG");
  let mut pixels = vec![0; reader.output_buffer_size().expect("a bounded buffer")];
  let info = reader.next_frame(&mut pixels).expect("the frame decodes");
  assert_eq!(info.color_type, png::ColorType::Rgba);
  pixels.truncate(info.buffer_size());
  (info.width, info.height, pixels)
}

/// The layer drawn source-over onto the base at the layer's box, as a browser composites two stacked images, and
/// the worst channel difference against the real page with the number of pixels that differ at all.
fn composite_difference(page: &Page, name: &str, pixels_per_pt: f64) -> (u8, usize, LayerBox) {
  let label = label(name);
  let base = lifted_page(page, label, LiftPart::Base, pixels_per_pt).expect("the page carries the label");
  let layer_page = lifted_page(page, label, LiftPart::Layer, pixels_per_pt).expect("the page carries the label");
  let (layer, _) = layer_of(page, label, pixels_per_pt).expect("the layer has a box");
  let (width, height, mut composite) = decoded(&render_page_png(&base, pixels_per_pt).expect("the base renders"));
  let (layer_width, layer_height, layer_pixels) = decoded(&render_page_png(&layer_page, pixels_per_pt).expect("the layer renders"));
  let (_, _, real) = decoded(&render_page_png(page, pixels_per_pt).expect("the page renders"));
  assert_eq!((f64::from(layer_width), f64::from(layer_height)), ((layer.width * pixels_per_pt).round(), (layer.height * pixels_per_pt).round()), "the layer image is its box");
  let (offset_x, offset_y) = ((layer.x * pixels_per_pt).round() as u32, (layer.y * pixels_per_pt).round() as u32);
  for y in 0..layer_height {
    for x in 0..layer_width {
      let (target_x, target_y) = (x + offset_x, y + offset_y);
      if target_x >= width || target_y >= height {
        continue;
      }
      let source = &layer_pixels[((y * layer_width + x) * 4) as usize..][..4];
      let target = ((target_y * width + target_x) * 4) as usize;
      let alpha = f64::from(source[3]) / 255.0;
      for channel in 0..3 {
        let below = f64::from(composite[target + channel]);
        composite[target + channel] = (f64::from(source[channel]) * alpha + below * (1.0 - alpha)).round() as u8;
      }
    }
  }
  let worst = composite.iter().zip(&real).map(|(ours, theirs)| ours.abs_diff(*theirs)).max().unwrap_or(0);
  let differing = composite.chunks(4).zip(real.chunks(4)).filter(|(ours, theirs)| ours != theirs).count();
  (worst, differing, layer)
}

// ####################
// # PATHS
// ####################

#[test]
fn reads_back_the_lift_path_it_writes_plain_or_encoded() {
  let hash = 0x0123456789abcdef0123456789abcdef;
  for name in ["place-stamp", "place-\u{e9}:1.x"] {
    let path = lift_path(hash, label(name), 2000, LiftPart::Layer);
    let expected = Some(LiftRequest { hash, label: label(name), milli_pixels_per_pt: 2000, part: LiftPart::Layer });
    assert_eq!(parse_lift_path(&format!("/{path}")), expected, "{path}");
    assert_eq!(parse_lift_path(&format!("/{}", path.replace('/', "%2F"))), expected, "{path} percent-encoded");
  }
  assert!(lift_path(hash, label("place-stamp"), 2000, LiftPart::Base).ends_with("/base.png"));
}

#[test]
fn refuses_a_malformed_lift_path() {
  let hash = "0123456789abcdef0123456789abcdef";
  for path in [
    format!("/lift/{hash}/61/2000/other.png"),
    format!("/lift/{hash}/6/2000/base.png"),
    format!("/lift/{hash}/zz/2000/base.png"),
    format!("/lift/{hash}//2000/base.png"),
    format!("/lift/{hash}/61/2000/base.png/more"),
    "/lift/nothex/61/2000/base.png".to_string(),
    format!("/{hash}%2F2000.png"),
  ] {
    assert_eq!(parse_lift_path(&path), None, "{path}");
  }
}

// ####################
// # LIFT
// ####################

#[test]
fn lifts_the_invoice_stamp_and_composes_the_page_back() {
  let document = invoice_with(STAMP);
  let page = page_with(&document, "place-stamp");
  let (worst, differing, layer) = composite_difference(&page, "place-stamp", 2.0);
  assert!(worst <= 1, "the layer over the base is the page to rounding: worst {worst}/255, {differing} pixels");
  assert!(layer.width < 150.0 && layer.height < 100.0, "the layer is the stamp's size, not the page's: {layer:?}");
}

#[test]
fn lifts_a_flow_item_in_front_where_it_covers_text_and_composes_the_page_back() {
  let front = invoice_with(&format!("#flow-item-marker(right, dx: -10mm, dy: 2mm)[{COVERING_STAMP}]"));
  let (worst, differing, _) = composite_difference(&page_with(&front, "place-stamp"), "place-stamp", 2.0);
  // The frame's antialiased edge is stored with straight 8-bit alpha, so where it falls on text it comes back up
  // to 2/255 off; its opaque pixels are exact to rounding.
  assert!(worst <= 2, "the layer over the base is the page to rounding: worst {worst}/255, {differing} pixels");
  let in_flow = invoice_with(&format!("#block(sticky: true, below: 0pt, width: 100%)[#place(right, dx: -10mm, dy: 2mm)[{COVERING_STAMP}]]"));
  let (worst, differing, _) = composite_difference(&page_with(&in_flow, "place-stamp"), "place-stamp", 2.0);
  assert!(worst > 64, "placed in the flow, the text after its anchor paints over the stamp, which the layer hides: worst {worst}/255, {differing} pixels");
}

#[test]
fn keeps_a_thick_stroke_and_rotated_corners_inside_the_layer() {
  let source = r##"#set page(width: 300pt, height: 300pt, margin: 20pt, fill: white)
#set text(font: "Inter")
Before.

#block(sticky: true, below: 0pt)[#place(left, dx: 60pt, dy: 40pt)[#box[#rotate(35deg, reflow: false)[#box(width: 120pt, height: 50pt, stroke: 6pt + rgb("#c0392b"), fill: rgb("#fde8e6"))[#text(size: 18pt, style: "italic")[Lifted]]]] <place-item>]]

After."##;
  let page = compiled(source).pages()[0].clone();
  for pixels_per_pt in [1.0, 2.0, 2.25, 3.0] {
    let (worst, differing, layer) = composite_difference(&page, "place-item", pixels_per_pt);
    assert!(worst <= 1, "{pixels_per_pt} px/pt: worst {worst}/255 over {differing} pixels, layer {layer:?}");
  }
}

#[test]
fn lifts_a_line_of_no_height_with_its_stroke() {
  let line = r##"#box(width: 200pt, height: 0pt, line(length: 100%, stroke: 2pt + rgb("#1b365d")))"##;
  for turn in [line.to_string(), format!("#rotate(30deg, reflow: false)[{line}]")] {
    let source = format!("#set page(width: 300pt, height: 200pt, margin: 20pt, fill: white)\n#place(top + left, dx: 40pt, dy: 80pt)[#box[{turn}] <place-rule>]");
    let page = compiled(&source).pages()[0].clone();
    for pixels_per_pt in [1.0, 2.0, 3.0] {
      let (worst, differing, layer) = composite_difference(&page, "place-rule", pixels_per_pt);
      assert!(worst <= 1, "{turn:?} at {pixels_per_pt} px/pt: worst {worst}/255 over {differing} pixels, layer {layer:?}");
      assert!(layer.height >= 2.0 && layer.width >= 2.0, "{turn:?}: the layer holds the stroke: {layer:?}");
    }
  }
}

#[test]
fn removes_the_item_from_the_base_as_a_compile_without_it_would() {
  let with = "#set page(width: 300pt, height: 200pt, margin: 20pt, fill: white)\n#set text(font: \"Inter\")\nBefore.\n\n#block(sticky: true, below: 0pt)[#place(left, dx: 30pt, dy: 10pt)[#box[#box(width: 60pt, height: 20pt, fill: red)] <place-item>]]\n\nAfter.";
  let without = "#set page(width: 300pt, height: 200pt, margin: 20pt, fill: white)\n#set text(font: \"Inter\")\nBefore.\n\nAfter.";
  let page = compiled(with).pages()[0].clone();
  let base = lifted_page(&page, label("place-item"), LiftPart::Base, 2.0).expect("the page carries the label");
  let reference = compiled(without).pages()[0].clone();
  assert_eq!(render_page_png(&base, 2.0), render_page_png(&reference, 2.0), "the base is the page compiled without the item");
  assert!(!holds_label(&base.frame, label("place-item")) && holds_label(&page.frame, label("place-item")), "only the copy loses the item");
}

#[test]
fn removes_a_flow_item_in_front_from_the_base_as_a_compile_without_it_would() {
  let helpers = std::fs::read_to_string(gate_folder("masters").join("bundle").join("template.typ")).expect("the letter's template module is readable");
  let head = format!("{helpers}\n#set page(width: 300pt, height: 200pt, margin: 20pt, fill: white, background: flow-items(\"behind\"), foreground: flow-items(\"front\"))\n#set text(font: \"Inter\")\nBefore.\n\n");
  let with = format!("{head}#flow-item-marker(left, dx: 30pt, dy: -6pt)[#box[#box(width: 60pt, height: 20pt, fill: red)] <place-item>]\n\nAfter the item, under it.");
  let without = format!("{head}After the item, under it.");
  let page = compiled(&with).pages()[0].clone();
  let base = lifted_page(&page, label("place-item"), LiftPart::Base, 2.0).expect("the page carries the label");
  let reference = compiled(&without).pages()[0].clone();
  assert_eq!(render_page_png(&base, 2.0), render_page_png(&reference, 2.0), "the base is the page compiled without the item");
  let (worst, differing, _) = composite_difference(&page, "place-item", 2.0);
  assert!(worst <= 1, "the layer over the base is the page to rounding: worst {worst}/255, {differing} pixels");
}

#[test]
fn finds_no_item_for_a_label_the_page_does_not_carry() {
  let page = compiled("#set page(width: 200pt, height: 200pt)\nNo items.").pages()[0].clone();
  assert!(lifted_page(&page, label("place-missing"), LiftPart::Base, 2.0).is_none());
  assert!(lifted_page(&page, label("place-missing"), LiftPart::Layer, 2.0).is_none());
}

// ####################
// # REQUESTS
// ####################

#[test]
fn answers_a_lift_request_with_its_paths_and_serves_both_images() {
  let document = compiled(&format!("#set page(width: 300pt, height: 300pt, margin: 20pt, fill: white)\n#set text(font: \"Inter\")\nText.\n\n{STAMP}\n\nMore text."));
  let hashes: Vec<u128> = document.pages().iter().map(visual_hash).collect();
  let descriptors = remember_hashed_pages(&document, &hashes);
  let lift = lift(&descriptors[0].hash, "place-stamp", 2.0).expect("the retained page carries the stamp");
  assert_eq!(lift.base_path, format!("lift/{}/{}/2000/base.png", descriptors[0].hash, "706c6163652d7374616d70"));
  assert_eq!(lift.layer_path, lift.base_path.replace("base.png", "layer.png"));
  for path in [&lift.base_path, &lift.layer_path] {
    let response = serve_page(&format!("/{}", path.replace('/', "%2F")));
    assert_eq!(response.status(), tauri::http::StatusCode::OK, "{path}");
    assert!(response.body().starts_with(b"\x89PNG"), "{path} is a PNG");
  }
  let (width, height, _) = decoded(serve_page(&format!("/{}", lift.layer_path)).body());
  assert_eq!((f64::from(width), f64::from(height)), (lift.layer.width * 2.0, lift.layer.height * 2.0), "the layer image is the size of its box");
  let json = serde_json::to_value(&lift).expect("a lift serializes");
  assert!(json["basePath"].is_string() && json["layerPath"].is_string() && json["layer"]["width"].is_number(), "camelCase keys: {json}");
}

/// JavaScript's `encodeURIComponent`, which Tauri's `convertFileSrc` applies to the whole scheme path.
fn encode_uri_component(text: &str) -> String {
  text
    .bytes()
    .map(|byte| match byte {
      b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'!' | b'~' | b'*' | b'\'' | b'(' | b')' => char::from(byte).to_string(),
      _ => format!("%{byte:02X}"),
    })
    .collect()
}

// The frontend (pageLift.ts) wraps both paths with `convertFileSrc(path, 'typstpage')`: on Windows
// `http://typstpage.localhost/<encoded>`, elsewhere `typstpage://localhost/<encoded>`. The scheme handler in lib.rs
// hands `request.uri().path()` to `serve_page`, so the images must be served from exactly that path, for a label
// written from a real node id.
#[test]
fn serves_both_images_at_the_urls_the_webview_asks_for() {
  let name = "place-3f2a9c1e-7b4d-4e8a-9f10-2c3d4e5f6a7b";
  let stamp = STAMP.replace("<place-stamp>", &format!("<{name}>"));
  let document = compiled(&format!("#set page(width: 300pt, height: 300pt, margin: 20pt, fill: white)\n#set text(font: \"Inter\")\nThe webview asks.\n\n{stamp}"));
  let hashes: Vec<u128> = document.pages().iter().map(visual_hash).collect();
  let descriptors = remember_hashed_pages(&document, &hashes);
  let lift = lift(&descriptors[0].hash, name, 1.875).expect("the retained page carries the item");
  for path in [&lift.base_path, &lift.layer_path] {
    for url in [format!("http://typstpage.localhost/{}", encode_uri_component(path)), format!("typstpage://localhost/{}", encode_uri_component(path))] {
      let uri: tauri::http::Uri = url.parse().expect("the webview's URL is a valid URI");
      let response = serve_page(uri.path());
      assert_eq!(response.status(), tauri::http::StatusCode::OK, "{url}");
      assert_eq!(response.headers()[tauri::http::header::CONTENT_TYPE], "image/png", "{url}");
      assert!(response.body().starts_with(b"\x89PNG"), "{url} is a PNG");
    }
  }
}

#[test]
fn refuses_a_lift_of_an_unknown_label_page_or_density() {
  let document = compiled("#set page(width: 200pt, height: 200pt)\nNothing placed.");
  let hashes: Vec<u128> = document.pages().iter().map(visual_hash).collect();
  let descriptors = remember_hashed_pages(&document, &hashes);
  let hash = &descriptors[0].hash;
  assert!(lift(hash, "place-missing", 2.0).expect_err("no such item").contains("no item labeled place-missing"));
  assert!(lift("ffffffffffffffffffffffffffffffff", "place-stamp", 2.0).expect_err("no such page").contains("no retained page"));
  assert!(lift("short", "place-stamp", 2.0).is_err(), "a malformed hash");
  assert!(lift(hash, "", 2.0).is_err(), "an empty label");
  for density in [0.0, 99.0, f64::NAN, -1.0] {
    assert!(lift(hash, "place-missing", density).expect_err("out of bounds").contains("density"), "{density}");
  }
  let unknown_label = lift_path(hashes[0], label("place-missing"), 2000, LiftPart::Layer);
  assert_eq!(serve_page(&format!("/{unknown_label}")).status(), tauri::http::StatusCode::NOT_FOUND);
}

// ####################
// # TIMING
// ####################

// Prints what a lift costs on the invoice at 2 and 3 px per pt, base and layer, each rendered and encoded:
// `cargo test --lib -- --ignored --nocapture times_a_lift_on_the_invoice`.
#[test]
#[ignore]
fn times_a_lift_on_the_invoice() {
  let document = invoice_with(STAMP);
  let page = page_with(&document, "place-stamp");
  let label = label("place-stamp");
  let median = |mut samples: Vec<f64>| {
    samples.sort_by(f64::total_cmp);
    samples[samples.len() / 2]
  };
  let elapsed_ms = |started: std::time::Instant| started.elapsed().as_secs_f64() * 1000.0;
  for pixels_per_pt in [2.0, 3.0] {
    let (mut full, mut base, mut layer, mut frames) = (Vec::new(), Vec::new(), Vec::new(), Vec::new());
    let mut sizes = (0, 0);
    for _ in 0..15 {
      let started = std::time::Instant::now();
      render_page_png(&page, pixels_per_pt).expect("the page renders");
      full.push(elapsed_ms(started));
      let started = std::time::Instant::now();
      let base_page = lifted_page(&page, label, LiftPart::Base, pixels_per_pt).expect("the base");
      let layer_page = lifted_page(&page, label, LiftPart::Layer, pixels_per_pt).expect("the layer");
      frames.push(elapsed_ms(started));
      let started = std::time::Instant::now();
      let base_bytes = render_page_png(&base_page, pixels_per_pt).expect("the base renders");
      base.push(elapsed_ms(started));
      let started = std::time::Instant::now();
      let layer_bytes = render_page_png(&layer_page, pixels_per_pt).expect("the layer renders");
      layer.push(elapsed_ms(started));
      sizes = (base_bytes.len(), layer_bytes.len());
    }
    let (worst, differing, box_of) = composite_difference(&page, "place-stamp", pixels_per_pt);
    println!(
      "{pixels_per_pt} px/pt: page {:.2} ms | base {:.2} ms ({} KB) | layer {:.2} ms ({} KB, {:.0} x {:.0} pt) | both frames built {:.3} ms | composite against the page: worst {worst}/255, {differing} pixels differ",
      median(full),
      median(base),
      sizes.0 / 1024,
      median(layer),
      sizes.1 / 1024,
      box_of.width,
      box_of.height,
      median(frames),
    );
  }
}
