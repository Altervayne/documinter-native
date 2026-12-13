use std::collections::HashMap;

use serde::Deserialize;
use typst::layout::{Frame, FrameItem};
use typst::syntax::{FileId, Source, SyntaxKind};
use typst_layout::PagedDocument;

use super::*;
use crate::typst_gate_support::{gate_folder, preview_bundle};
use crate::typst_pages::visual_hash;
use crate::typst_regions::{file_id_of, node_regions, NodeEntry, NodeTable, RegionCache};

// ####################
// # HELPERS
// ####################

fn file(path: &str, text: &str) -> SourceFile {
  SourceFile { path: path.to_string(), text: text.to_string() }
}

fn entry(id: &str, path: &str, start: usize, end: usize) -> NodeEntry {
  NodeEntry { id: id.to_string(), file: path.to_string(), start, end, anchor: None, atom: false, measures_overflow: false, repeat: false }
}

/// The atom row covering the first occurrence of `fragment` in the main source.
fn atom_over(source: &str, fragment: &str, id: &str) -> NodeEntry {
  NodeEntry { atom: true, ..node_over(source, fragment, id) }
}

/// The node row covering the first occurrence of `fragment` in the main source.
fn node_over(source: &str, fragment: &str, id: &str) -> NodeEntry {
  let start = source.find(fragment).unwrap_or_else(|| panic!("{fragment:?} is in the source"));
  entry(id, MAIN_PATH, start, start + fragment.len())
}

fn anchored(mut node: NodeEntry, label: &str) -> NodeEntry {
  node.anchor = Some(label.to_string());
  node
}

fn preview(source: &str, nodes: Vec<NodeEntry>) -> TypstCompileResult<PageDescriptor> {
  compile_files_to_preview(&main_only(source), nodes)
}

fn region<'a>(result: &'a TypstCompileResult<PageDescriptor>, id: &str) -> &'a ClickRegion {
  result.click_map.iter().find(|region| region.id == id).unwrap_or_else(|| panic!("{id} has a region: {:?}", result.click_map))
}

fn errors_of<Page>(result: &TypstCompileResult<Page>) -> Vec<&TypstDiagnostic> {
  result.diagnostics.iter().filter(|diagnostic| diagnostic.severity == DiagnosticSeverity::Error).collect()
}

/// A compiled bundle with its sources, for tests that walk the pages themselves.
fn compiled(files: &[SourceFile]) -> (PagedDocument, HashMap<FileId, Source>) {
  let compiled = compile_files(files).expect("the bundle is valid");
  let document = compiled.warned.output.unwrap_or_else(|errors| panic!("the bundle compiles: {errors:?}"));
  (document, compiled.sources)
}

/// Every glyph of a document in layout order: its text, and the file and byte its span resolves to (the node
/// offset plus the span offset for a Text node, the node offset for any other).
fn glyphs(document: &PagedDocument, sources: &HashMap<FileId, Source>) -> Vec<(String, Option<(FileId, usize)>)> {
  fn walk(frame: &Frame, sources: &HashMap<FileId, Source>, out: &mut Vec<(String, Option<(FileId, usize)>)>) {
    for (_, item) in frame.items() {
      match item {
        FrameItem::Group(group) => walk(&group.frame, sources, out),
        FrameItem::Text(text) => {
          for glyph in &text.glyphs {
            let (span, span_offset) = glyph.span;
            let place = span.id().and_then(|id| {
              let node = sources.get(&id)?.find(span)?;
              let byte = if node.kind() == SyntaxKind::Text { node.offset() + usize::from(span_offset) } else { node.offset() };
              Some((id, byte))
            });
            out.push((text.text[glyph.range()].to_string(), place));
          }
        }
        _ => {}
      }
    }
  }
  let mut out = Vec::new();
  for page in document.pages() {
    walk(&page.frame, sources, &mut out);
  }
  out
}

fn rendered_text(document: &PagedDocument, sources: &HashMap<FileId, Source>) -> String {
  glyphs(document, sources).into_iter().map(|(text, _)| text).collect()
}

fn page_hashes(files: &[SourceFile]) -> Vec<u128> {
  let (document, _) = compiled(files);
  document.pages().iter().map(visual_hash).collect()
}

// ####################
// # COMPILE
// ####################

#[test]
fn compiles_a_valid_document_to_at_least_one_page() {
  let result = compile_source_to_svg("#set page(width: 200pt, height: 200pt)\n= Title\n\nBody text.");
  assert!(result.ok, "expected a clean compile, got errors: {:?}", result.errors);
  assert!(!result.pages.is_empty(), "expected at least one rendered page");
  assert!(result.pages[0].contains("<svg"), "expected the page to be an SVG document");
  assert!(result.click_map.is_empty(), "the SVG path has no node table");
}

#[test]
fn reports_native_timings_with_the_result() {
  let result = compile_source_to_svg("#set page(width: 200pt, height: 200pt)\nTimed.");
  assert!(result.ok, "expected a clean compile, got errors: {:?}", result.errors);
  assert!(result.timings.compile_ms > 0.0, "a compile takes measurable time: {:?}", result.timings);
  assert!(result.timings.render_ms >= 0.0, "render time is never negative: {:?}", result.timings);

  let broken = compile_source_to_svg("#let broken = (");
  assert_eq!(broken.timings.render_ms, 0.0, "a failed compile renders nothing");
}

#[test]
fn describes_preview_pages_by_hash_and_size() {
  let source = "#set page(width: 200pt, height: 300pt)\nOne.\n#pagebreak()\nTwo.";
  let result = preview(source, vec![node_over(source, "One.", "aaa"), node_over(source, "Two.", "bbb")]);
  assert!(result.ok, "expected a clean compile, got errors: {:?}", result.errors);
  assert_eq!(result.pages.len(), 2, "one descriptor per page");
  assert_ne!(result.pages[0].hash, result.pages[1].hash, "different pages look different");
  assert!(result.pages.iter().all(|page| (page.width_pt - 200.0).abs() < 0.01 && (page.height_pt - 300.0).abs() < 0.01));
  assert_eq!((region(&result, "aaa").page, region(&result, "bbb").page), (0, 1), "the boxes come with the descriptors");

  let broken = preview("#let broken = (", Vec::new());
  assert!(!broken.ok && broken.pages.is_empty(), "a failed compile describes no pages");
  assert_eq!(broken.timings.render_ms, 0.0, "a failed compile hashes nothing");
}

#[test]
fn reports_errors_for_a_broken_document() {
  let result = compile_source_to_svg("#let broken = (");
  assert!(!result.ok, "expected a compile failure for malformed source");
  assert!(result.pages.is_empty(), "a failed compile should render no pages");
  assert!(!result.errors.is_empty(), "a failed compile should report at least one error");
}

#[test]
fn compiles_a_valid_document_to_pdf_bytes() {
  let bytes = compile_files_to_pdf(&main_only("#set page(width: 200pt, height: 200pt)\n= Title\n\nBody text."))
    .expect("expected a valid document to produce PDF bytes");
  assert!(bytes.starts_with(b"%PDF"), "expected the PDF magic header, got {:?}", &bytes[..bytes.len().min(8)]);
}

#[test]
fn reports_a_pdf_error_for_a_broken_document() {
  let error = compile_files_to_pdf(&main_only("#let x = (")).expect_err("expected a broken source to fail");
  assert!(!error.is_empty(), "a failed PDF compile should carry a message");
}

#[test]
fn reuses_the_world_across_changing_sources() {
  let first = compile_source_to_svg("#set page(width: 200pt, height: 200pt)\n= Alpha\n\nFirst body.");
  assert!(first.ok && !first.pages.is_empty(), "first source should compile: {:?}", first.errors);

  let second = compile_source_to_svg("#set page(width: 300pt, height: 300pt)\n= Beta\n\nSecond body, longer.\n\nMore.");
  assert!(second.ok && !second.pages.is_empty(), "a different source should compile: {:?}", second.errors);

  let broken = compile_source_to_svg("#let x = (");
  assert!(!broken.ok, "a broken source should fail");

  let recovered = compile_source_to_svg("#set page(width: 200pt, height: 200pt)\nRecovered.");
  assert!(recovered.ok && !recovered.pages.is_empty(), "the world should recover after a broken source: {:?}", recovered.errors);
}

#[test]
fn resolves_the_bundled_font_families() {
  let result =
    compile_source_to_svg("#set text(font: \"Inter\")\nBody in Inter.\n\n#show raw: set text(font: \"JetBrains Mono\")\n`code in mono`");
  assert!(result.ok, "expected a clean compile, got errors: {:?}", result.errors);
  let unknown_font = result.warnings.iter().any(|warning| warning.to_lowercase().contains("unknown font"));
  assert!(!unknown_font, "the bundled fonts should resolve, warnings: {:?}", result.warnings);
}

#[test]
fn typesets_equations_with_the_bundled_math_font() {
  let in_document = compile_source_to_svg(
    "#set text(font: \"Inter\")\nInline $x^2 + y^2 = z^2$ and display:\n\n$ sum_(i=1)^n x_i = integral_0^1 f(t) dif t $",
  );
  assert!(in_document.ok, "equations in a document should compile: {:?}", in_document.errors);

  let scaled = compile_source_to_svg("#text(size: 1.5em)[$ x^2 $]");
  assert!(scaled.ok, "a scaled equation should compile: {:?}", scaled.errors);

  // The math block preview's source shape (src/lib/typst/compileMathPreview.ts): a transparent page, and a
  // sentinel ink the frontend swaps for currentColor, so it must reach the SVG as that literal hex.
  let math_block_preview = compile_source_to_svg(
    "#set page(width: auto, height: auto, margin: 0pt, fill: none)\n#set text(size: 11pt, fill: rgb(\"#010203\"))\n$ a/b + sqrt(c) $",
  );
  assert!(math_block_preview.ok, "the math block preview should compile: {:?}", math_block_preview.errors);
  let svg = &math_block_preview.pages[0];
  assert!(svg.contains("#010203"), "the sentinel ink should appear literally in the SVG");
  assert!(!svg.to_lowercase().contains("#ffffff"), "a transparent page should paint no white background");
}

// Guards the graph / diagram / image embedding path: Typst rasterizes an embedded SVG via resvg using the
// bundled fonts, so its text must render as real pixels. A rendered raster compresses larger than a blank one,
// so a clear size delta confirms the text is not silently dropped.
#[test]
fn embeds_an_svg_whose_text_renders() {
  fn embedded_svg_length(text_line_count: usize) -> usize {
    let lines: String = (0..text_line_count)
      .map(|row| {
        format!("<text x=\"6\" y=\"{}\" font-family=\"Inter\" font-size=\"18\">The quick brown fox 0123456789</text>", 24 + row * 30)
      })
      .collect();
    let inner_svg =
      format!("<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"420\" height=\"280\" viewBox=\"0 0 420 280\">{lines}</svg>");
    let escaped = inner_svg.replace('\\', "\\\\").replace('"', "\\\"");
    let source = format!("#set page(width: auto, height: auto, margin: 0pt)\n#image(bytes(\"{escaped}\"), format: \"svg\")");
    let result = compile_source_to_svg(&source);
    assert!(result.ok, "an embedded svg should compile: {:?}", result.errors);
    assert!(!result.pages.is_empty(), "expected a rendered page");
    result.pages[0].len()
  }
  let blank_length = embedded_svg_length(0);
  let text_length = embedded_svg_length(8);
  assert!(text_length > blank_length + 400, "embedded svg text should render as pixels (blank={blank_length}, with text={text_length})");
}

// ####################
// # MULTI-FILE WORLD
// ####################

#[test]
fn includes_a_side_file_and_replaces_it_in_place() {
  let main = "#set page(width: 200pt, height: auto, margin: 10pt)\n#set text(font: \"Inter\")\nBefore.\n\n#block(include \"/math/one.typ\")\n";
  let (document, sources) = compiled(&[file(MAIN_PATH, main), file("/math/one.typ", "$ x + y $")]);
  let first = rendered_text(&document, &sources);
  assert!(first.starts_with("Before.") && first.chars().count() > 7, "the side file is laid out: {first:?}");

  let (document, sources) = compiled(&[file(MAIN_PATH, main), file("/math/one.typ", "$ a - b $")]);
  let second = rendered_text(&document, &sources);
  assert!(second != first && second.contains('\u{1d44e}'), "the new side file text replaces the old: {second:?}");
  let side = file_id_of("/math/one.typ").expect("a valid path");
  assert_eq!(sources[&side].text(), "$ a - b $", "the side file keeps its id across the edit");
}

#[test]
fn drops_a_side_file_the_bundle_no_longer_names() {
  let main = "#set page(width: 200pt, height: auto)\n#block(include \"/math/gone.typ\")\n";
  let never_sent = preview(main, Vec::new());
  assert!(!never_sent.ok, "the file was never sent");
  let with_file = compile_files_to_preview(&[file(MAIN_PATH, main), file("/math/gone.typ", "$ z $")], Vec::new());
  assert!(with_file.ok, "the side file compiles: {:?}", with_file.errors);
  let include = node_over(main, "#block(include \"/math/gone.typ\")", "math");
  let without = compile_files_to_preview(&main_only(main), vec![include]);
  assert!(!without.ok, "a side file left out of the bundle is gone");
  let error = errors_of(&without)[0];
  assert!(error.message.contains("/math/gone.typ"), "the error names the missing file: {}", error.message);
  assert_eq!(error.node.as_deref(), Some("math"), "the error sits in the node that includes it");
}

#[test]
fn refuses_a_bundle_without_its_main_source_or_with_a_bad_path() {
  let no_main = compile_files_to_preview(&[file("/math/a.typ", "$ a $")], Vec::new());
  assert!(!no_main.ok && no_main.errors[0].contains(MAIN_PATH), "a bundle needs its main source: {:?}", no_main.errors);
  let shadowing = compile_files_to_preview(&[file(MAIN_PATH, "Hi."), file("/assets/x.png", "not an image")], Vec::new());
  assert!(!shadowing.ok, "a source cannot shadow an asset");
  let climbing = compile_files_to_pdf(&[file(MAIN_PATH, "Hi."), file("/math/../main.typ", "Other.")]);
  assert!(climbing.is_err(), "a source path cannot climb");
  let after = compile_source_to_svg("#set page(width: 100pt, height: 100pt)\nStill fine.");
  assert!(after.ok, "a refused bundle leaves the world usable: {:?}", after.errors);
}

// ####################
// # DIAGNOSTICS
// ####################

#[test]
fn places_an_error_in_a_side_file_by_file_range_line_and_node() {
  let main = "#set page(width: 200pt, height: auto)\nIntro.\n\n#block(include \"/math/m1.typ\")\n";
  let math = "$ x +\n  y +\n  #(1 +) $";
  let nodes = vec![
    node_over(main, "Intro.", "intro"),
    node_over(main, "#block(include \"/math/m1.typ\")", "m1"),
    entry("m1", "/math/m1.typ", 0, math.len()),
  ];
  let result = compile_files_to_preview(&[file(MAIN_PATH, main), file("/math/m1.typ", math)], nodes);
  assert!(!result.ok, "the broken equation fails the compile");
  let error = errors_of(&result)[0];
  assert_eq!(error.file.as_deref(), Some("/math/m1.typ"), "the error names the side file");
  assert_eq!(error.line, Some(3), "the error sits on the equation's third line");
  assert!(error.start.is_some_and(|start| start >= 14), "the range points into the third line: {error:?}");
  assert_eq!(error.node.as_deref(), Some("m1"), "the side file belongs to its node");
}

#[test]
fn places_an_error_in_the_main_file_in_its_innermost_node() {
  let source = "#set page(width: 300pt, height: 400pt)\nIntro.\n\n#grid(columns: (50%, 50%), [Left.], [#(1 +)])";
  let nodes = vec![
    node_over(source, "Intro.", "intro"),
    node_over(source, "#grid(columns: (50%, 50%), [Left.], [#(1 +)])", "box"),
    node_over(source, "Left.", "left"),
    node_over(source, "#(1 +)", "right"),
  ];
  let result = preview(source, nodes);
  let errors = errors_of(&result);
  assert!(!errors.is_empty(), "a failed compile carries error diagnostics");
  assert!(errors.iter().all(|error| error.node.as_deref() == Some("right")), "the error belongs to the nested node: {errors:?}");
  assert!(errors.iter().all(|error| error.file.as_deref() == Some(MAIN_PATH) && error.line == Some(4)));
  assert_eq!(result.errors.len(), errors.len(), "the plain error lines stay in step with the diagnostics");
}

#[test]
fn leaves_a_preamble_error_outside_every_node() {
  let source = "#let accent = rgb(\"#zz\")\n#set page(width: 300pt, height: 400pt)\nFirst.";
  let result = preview(source, vec![node_over(source, "First.", "aaa")]);
  let errors = errors_of(&result);
  assert!(!errors.is_empty(), "the invalid color fails the compile");
  assert!(errors.iter().all(|error| error.node.is_none() && error.line == Some(1)), "a preamble error belongs to no node: {errors:?}");
}

/// The text of every glyph whose span resolves into `range` of the main source, and the bytes they resolve to.
fn glyphs_in(document: &PagedDocument, sources: &HashMap<FileId, Source>, range: std::ops::Range<usize>) -> (String, Vec<usize>) {
  let main = project_file_id(VirtualPath::new(MAIN_PATH).expect("the main path is valid"));
  let inside: Vec<(String, usize)> = glyphs(document, sources)
    .into_iter()
    .filter_map(|(text, place)| place.filter(|(id, byte)| *id == main && range.contains(byte)).map(|(_, byte)| (text, byte)))
    .collect();
  (inside.iter().map(|(text, _)| text.as_str()).collect(), inside.into_iter().map(|(_, byte)| byte).collect())
}

#[test]
fn resolves_a_bound_value_to_the_call_that_prints_it_every_repeat_to_its_template() {
  let data = std::fs::read_to_string(gate_folder("en").join("samples").join("long.json")).expect("the sample is readable");
  let files = preview_bundle("en", data);
  let main = files.iter().find(|file| file.path == MAIN_PATH).expect("the bundle has its main file").text.clone();
  let (document, sources) = compiled(&files);

  let call = "#field(\"client.name\")";
  let start = main.find(call).expect("the chip is in the source");
  let (text, bytes) = glyphs_in(&document, &sources, start..start + call.len());
  assert_eq!(text, "Domaine des Aubiers", "the value's glyphs resolve into the call that prints it");
  assert!(bytes.iter().all(|byte| *byte == start + 1), "every glyph lands on the call itself, after its #");

  let repeated = "#field(\"description\", from: row)";
  let start = main.find(repeated).expect("the template chip is in the source");
  let (text, _) = glyphs_in(&document, &sources, start..start + repeated.len());
  assert!(text.starts_with("Brand audit and label brief") && text.ends_with("Project management"), "all 18 items resolve to the one template chip: {text}");
}

#[test]
fn places_an_error_inside_a_helper_on_the_node_that_called_it() {
  let source = "#let second(list) = list.at(1)\n#set page(width: 300pt, height: 400pt)\nFirst.\n\nSecond #second((1,)).";
  let result = preview(source, vec![node_over(source, "First.", "aaa"), node_over(source, "Second #second((1,)).", "bbb")]);
  let errors = errors_of(&result);
  assert!(!errors.is_empty(), "the out-of-bounds index fails the compile");
  assert!(errors.iter().all(|error| error.node.as_deref() == Some("bbb") && error.line == Some(1)), "the error is where it arose, on the calling node: {errors:?}");
}

#[test]
fn places_an_error_inside_an_imported_helper_on_the_calling_node() {
  let main = "#import \"/helpers.typ\": *\n#set page(width: 300pt, height: 400pt)\nFirst.\n\nSecond #second((1,)).";
  let files = [file(MAIN_PATH, main), file("/helpers.typ", "#let second(list) = list.at(1)\n")];
  let result = compile_files_to_preview(&files, vec![node_over(main, "First.", "aaa"), node_over(main, "Second #second((1,)).", "bbb")]);
  let errors = errors_of(&result);
  assert!(!errors.is_empty(), "the out-of-bounds index fails the compile");
  assert!(errors.iter().all(|error| error.node.as_deref() == Some("bbb") && error.file.as_deref() == Some("/helpers.typ")), "{errors:?}");
}

#[test]
fn leaves_an_error_no_node_called_to_the_document() {
  let main = "#import \"/helpers.typ\": *\n#set page(width: 300pt, height: 400pt)\nFirst.";
  let files = [file(MAIN_PATH, main), file("/helpers.typ", "#let broken = (1,).at(1)\n")];
  let result = compile_files_to_preview(&files, vec![node_over(main, "First.", "aaa")]);
  let errors = errors_of(&result);
  assert!(!errors.is_empty(), "the helper file fails on import");
  assert!(errors.iter().all(|error| error.node.is_none()), "an error on import belongs to no node: {errors:?}");
}

#[test]
fn a_valid_document_carries_no_error_diagnostics() {
  let source = "#set page(width: 300pt, height: 400pt)\nFirst.\n\nSecond.";
  let result = preview(source, vec![node_over(source, "First.", "aaa"), node_over(source, "Second.", "bbb")]);
  assert!(result.ok, "expected a clean compile, got errors: {:?}", result.errors);
  assert!(errors_of(&result).is_empty(), "a clean compile has no error diagnostics: {:?}", result.diagnostics);
  assert_eq!(result.diagnostics.len(), result.warnings.len(), "any diagnostic left is a warning");
}

#[test]
fn carries_the_compiler_hints_of_a_diagnostic() {
  let result = compile_source_to_svg("$ ab $");
  assert!(!result.ok, "a multi-letter math variable fails the compile");
  let error = errors_of(&result)[0];
  assert!(!error.hints.is_empty(), "the unknown variable error comes with hints: {error:?}");
  assert!(error.hints.iter().all(|hint| !hint.is_empty()), "no hint is blank: {:?}", error.hints);
}

#[test]
fn serializes_diagnostics_in_camel_case() {
  let source = "#block[#(1 +)]";
  let result = preview(source, vec![node_over(source, source, "aaa")]);
  let json = serde_json::to_value(&result).expect("the result serializes");
  let first = &json["diagnostics"][0];
  assert_eq!(first["severity"], "error");
  assert_eq!(first["node"], "aaa");
  assert_eq!(first["file"], MAIN_PATH);
  assert_eq!(first["line"], 1);
  assert!(first["start"].is_number() && first["end"].is_number() && first["column"].is_number(), "a located diagnostic: {first}");
  assert!(first["hints"].is_array(), "a diagnostic without hints still carries the array");
  assert!(json["timings"]["regionsMs"].is_number(), "the region walk is timed: {}", json["timings"]);
}

// ####################
// # NODE BOXES
// ####################

#[test]
fn gives_each_node_a_box_on_its_page() {
  let source = "#set page(width: 300pt, height: 400pt, margin: 20pt)\n#set text(font: \"Inter\")\nFirst paragraph.\n\nSecond paragraph.";
  let result = preview(source, vec![node_over(source, "First paragraph.", "aaa"), node_over(source, "Second paragraph.", "bbb")]);
  assert!(result.ok, "a clean compile: {:?}", result.errors);
  let (first, second) = (region(&result, "aaa"), region(&result, "bbb"));
  assert!(first.width > 0.0 && first.height > 0.0, "a box has an extent: {first:?}");
  assert!(first.x >= 19.9 && first.y >= 15.0 && first.y < 25.0, "the box starts at the top margin: {first:?}");
  assert!(second.y >= first.y + first.height, "the second paragraph sits below the first: {first:?} {second:?}");
}

#[test]
fn grows_a_parent_box_over_its_children() {
  let source =
    "#set page(width: 300pt, height: 400pt, margin: 20pt)\n#set text(font: \"Inter\")\n#grid(columns: (50%, 50%), column-gutter: 1em, [Left side.], [Right side.])";
  let nodes = vec![
    node_over(source, "#grid(columns: (50%, 50%), column-gutter: 1em, [Left side.], [Right side.])", "box"),
    node_over(source, "Left side.", "left"),
    node_over(source, "Right side.", "right"),
  ];
  let result = preview(source, nodes);
  let (parent, left, right) = (region(&result, "box"), region(&result, "left"), region(&result, "right"));
  assert!(left.x + left.width <= right.x, "the columns sit side by side: {left:?} {right:?}");
  for child in [left, right] {
    assert!(
      child.x >= parent.x - 0.01 && child.x + child.width <= parent.x + parent.width + 0.01 && child.y >= parent.y - 0.01,
      "a child box sits inside its parent: {parent:?} {child:?}",
    );
  }
  let order: Vec<&str> = result.click_map.iter().map(|region| region.id.as_str()).collect();
  assert_eq!(order, ["box", "left", "right"], "a parent comes before its children, so theirs draw on top");
}

#[test]
fn boxes_a_node_by_what_it_draws_and_the_height_of_its_own_block() {
  let source = "#set page(width: 300pt, height: 400pt, margin: 20pt)\n#set text(font: \"Inter\")\n#block(fill: luma(230), inset: 8pt, width: 100%)[Short.]\n\n#block(inset: (bottom: 12pt))[Heading.]\n\n#block(width: 100%, above: 2em)[#align(center)[#box(width: 50pt, height: 20pt, fill: luma(100))]]";
  let result = preview(source, vec![
    node_over(source, "#block(fill: luma(230), inset: 8pt, width: 100%)[Short.]", "callout"),
    node_over(source, "#block(inset: (bottom: 12pt))[Heading.]", "heading"),
    node_over(source, "#block(width: 100%, above: 2em)[#align(center)[#box(width: 50pt, height: 20pt, fill: luma(100))]]", "figure"),
  ]);
  assert!((region(&result, "callout").width - 260.0).abs() < 0.01, "a callout draws its fill across the width: {:?}", region(&result, "callout"));
  let heading = region(&result, "heading");
  assert!(heading.width < 100.0, "a heading spans its glyphs: {heading:?}");
  assert!(heading.height > 20.0, "a heading's box takes its block's inset below the text: {heading:?}");
  let figure = region(&result, "figure");
  assert!((figure.width - 50.0).abs() < 0.01 && (figure.x - 125.0).abs() < 0.01, "a figure keeps its own size inside a spacing block: {figure:?}");
}

#[test]
fn gives_a_node_printing_upright_text_its_first_baseline() {
  let source = "#set page(width: 300pt, height: 400pt, margin: 20pt)
#set text(font: \"Inter\", size: 10pt)
First line of a long paragraph that wraps onto a second line of text.

#grid(columns: (50%, 50%), [#text(size: 20pt)[Big]], [Small])

#rotate(30deg)[Turned.]";
  let result = preview(source, vec![
    node_over(source, "First line of a long paragraph that wraps onto a second line of text.", "paragraph"),
    node_over(source, "#grid(columns: (50%, 50%), [#text(size: 20pt)[Big]], [Small])", "grid"),
    node_over(source, "Big", "big"),
    node_over(source, "Small", "small"),
    node_over(source, "#rotate(30deg)[Turned.]", "turned"),
  ]);
  assert!(result.ok, "a clean compile: {:?}", result.errors);
  let paragraph = region(&result, "paragraph");
  let baseline = paragraph.baseline.expect("a paragraph has a baseline");
  // Inter's ascender is 0.969 em: the first baseline sits that far below the top of the glyph box.
  assert!((baseline - paragraph.y - 9.69).abs() < 0.05, "the first line's baseline: {paragraph:?}");
  assert!(paragraph.height > 20.0, "the paragraph wraps onto a second line: {paragraph:?}");
  let (grid, big, small) = (region(&result, "grid"), region(&result, "big"), region(&result, "small"));
  let (big_baseline, small_baseline) = (big.baseline.expect("big has a baseline"), small.baseline.expect("small has a baseline"));
  assert!(small_baseline < big_baseline - 5.0, "top-aligned cells of different sizes: {big:?} {small:?}");
  assert_eq!(grid.baseline, Some(big_baseline.min(small_baseline)), "a node holding text takes its topmost baseline");
  assert_eq!(region(&result, "turned").baseline, None, "turned text has no page baseline");
}

// ####################
// # LAYOUT GEOMETRY
// ####################
// The frontend gives a block the width of its container from the emitted layout (src/lib/typst/regionGeometry.ts):
// the page between its margins, a grid cell from its percentage of the grid and the 1em gutter at the default
// 11pt text size, and a narrower block from its percentage and alignment. These pin those rules to what Typst
// lays out, measured by full-width fills.

const MM_TO_PT: f64 = 72.0 / 25.4;
const A4_WIDTH_PT: f64 = 595.2756;

fn fill_regions(page_setup: &str, body: &str, fills: &[(&str, &str)]) -> TypstCompileResult<PageDescriptor> {
  let source = format!("{page_setup}\n#set text(font: \"Inter\")\n{body}");
  let nodes = fills.iter().map(|(fragment, id)| node_over(&source, fragment, id)).collect();
  let result = preview(&source, nodes);
  assert!(result.ok, "the geometry source compiles: {:?}", result.errors);
  result
}

fn assert_span(region: &ClickRegion, x: f64, width: f64) {
  assert!((region.x - x).abs() < 0.05 && (region.width - width).abs() < 0.05, "expected x {x:.2} width {width:.2}, got {region:?}");
}

#[test]
fn lays_a_top_level_block_between_the_page_margins() {
  let fill = "#block(width: 100%, fill: luma(200))[Short.]";
  let a4 = fill_regions("#set page(paper: \"a4\", margin: (top: 20mm, right: 25mm, bottom: 20mm, left: 15mm))", fill, &[(fill, "a")]);
  assert_span(region(&a4, "a"), 15.0 * MM_TO_PT, A4_WIDTH_PT - 40.0 * MM_TO_PT);
  let landscape = fill_regions("#set page(paper: \"a4\", flipped: true, margin: (top: 20mm, right: 20mm, bottom: 20mm, left: 20mm))", fill, &[(fill, "a")]);
  assert_span(region(&landscape, "a"), 20.0 * MM_TO_PT, landscape.pages[0].width_pt - 40.0 * MM_TO_PT);
}

#[test]
fn lays_a_grid_cell_at_its_percentage_of_the_grid_after_the_gutter() {
  let left = "#block(width: 100%, fill: luma(200))[L]";
  let right = "#block(width: 100%, fill: luma(150))[R]";
  let body = format!("#grid(\n  columns: (25%, 75%),\n  column-gutter: 1em,\n  [{left}],\n  [{right}],\n)");
  let result = fill_regions("#set page(paper: \"a4\", margin: 20mm)", &body, &[(left, "left"), (right, "right")]);
  let (margin, width) = (20.0 * MM_TO_PT, A4_WIDTH_PT - 40.0 * MM_TO_PT);
  assert_span(region(&result, "left"), margin, width * 0.25);
  assert_span(region(&result, "right"), margin + width * 0.25 + 11.0, width * 0.75);
}

#[test]
fn lays_a_narrower_block_at_its_percentage_and_alignment() {
  let block = "#block(width: 50%, fill: luma(200))[Half.]";
  let body = format!("#block(width: 100%, above: 1em)[#align(center)[{block}]]\n\n#align(right)[#block(width: 30%, height: 10pt, fill: luma(150))[]]");
  let result = fill_regions("#set page(paper: \"a4\", margin: 20mm)", &body, &[(block, "half"), ("#block(width: 30%, height: 10pt, fill: luma(150))[]", "right")]);
  let (margin, width) = (20.0 * MM_TO_PT, A4_WIDTH_PT - 40.0 * MM_TO_PT);
  assert_span(region(&result, "half"), margin + width * 0.25, width * 0.5);
  assert_span(region(&result, "right"), margin + width * 0.7, width * 0.3);
}

#[test]
fn splits_a_node_across_pages() {
  let words = "word ".repeat(400);
  let source = format!("#set page(width: 200pt, height: 200pt, margin: 20pt)\n#set text(font: \"Inter\")\n{words}");
  let result = preview(&source, vec![node_over(&source, words.trim_end(), "long")]);
  let pages: Vec<usize> = result.click_map.iter().filter(|region| region.id == "long").map(|region| region.page).collect();
  assert!(pages.len() >= 2 && pages.windows(2).all(|pair| pair[1] == pair[0] + 1), "one box per page: {pages:?}");
}

#[test]
fn maps_a_side_file_equation_to_its_node() {
  let main = "#set page(width: 300pt, height: auto, margin: 20pt)\nIntro.\n\n#block(include \"/math/eq.typ\")\n";
  let math = "$ a^2 + b^2 = c^2 $";
  let nodes = vec![
    node_over(main, "Intro.", "intro"),
    node_over(main, "#block(include \"/math/eq.typ\")", "eq"),
    entry("eq", "/math/eq.typ", 0, math.len()),
  ];
  let result = compile_files_to_preview(&[file(MAIN_PATH, main), file("/math/eq.typ", math)], nodes);
  assert!(result.ok, "a clean compile: {:?}", result.errors);
  let equation = region(&result, "eq");
  assert!(equation.y > region(&result, "intro").y && equation.height > 5.0, "the equation has its own box: {equation:?}");
  assert_eq!(result.click_map.iter().filter(|region| region.id == "eq").count(), 1, "one box for the two rows of one node");
}

#[test]
fn walks_only_pages_it_has_not_seen() {
  let source = "#set page(width: 200pt, height: 200pt)\nOne.\n#pagebreak()\nTwo.\n#pagebreak()\nThree.";
  let nodes = || vec![node_over(source, "One.", "a"), node_over(source, "Two.", "b"), node_over(source, "Three.", "c")];
  let (document, sources) = compiled(&main_only(source));
  let hashes: Vec<u128> = document.pages().iter().map(visual_hash).collect();
  let mut cache = RegionCache::default();

  let (first, walked) = node_regions(&document, &sources, &NodeTable::new(nodes()), &hashes, &mut cache);
  assert_eq!((first.len(), walked), (3, 3), "a first walk visits every page");
  let (again, walked) = node_regions(&document, &sources, &NodeTable::new(nodes()), &hashes, &mut cache);
  assert_eq!((again.clone(), walked), (first.clone(), 0), "unchanged pages reuse their boxes");

  let edited = source.replace("Two.", "Two, edited.");
  let (document, sources) = compiled(&main_only(&edited));
  let hashes: Vec<u128> = document.pages().iter().map(visual_hash).collect();
  let edited_nodes = vec![node_over(&edited, "One.", "a"), node_over(&edited, "Two, edited.", "b"), node_over(&edited, "Three.", "c")];
  let (_, walked) = node_regions(&document, &sources, &NodeTable::new(edited_nodes), &hashes, &mut cache);
  assert_eq!(walked, 1, "only the edited page is walked");

  let reshaped = vec![node_over(&edited, "One.", "a"), node_over(&edited, "Three.", "c")];
  let (_, walked) = node_regions(&document, &sources, &NodeTable::new(reshaped), &hashes, &mut cache);
  assert_eq!(walked, 3, "another table shape walks every page");
}

// The frontend's quarantine stub: an empty block of the failing block's last height, anchored by a label, so
// the page keeps its layout and the node still gets a box at that height.
// A bound value is printed by a call; its atom row boxes every piece of what the call prints on its own (each
// item of a repeat, each line of a wrapped value), and leaves the node boxes and the node a click resolves to as
// they were.
#[test]
fn boxes_each_value_an_atom_prints() {
  let source = "#set page(width: 300pt, height: 400pt)
#let value(text) = text
#block[Total #value(\"12,00\") due.

#for item in (\"alpha\", \"beta\") [#value(item) ]]";
  let block = &source[source.find("#block[").expect("the block is in the source")..];
  let nodes = vec![
    node_over(source, block, "paragraph"),
    atom_over(source, "#value(\"12,00\")", "chip-total"),
    atom_over(source, "#value(item)", "chip-item"),
  ];
  let with_atoms = preview(source, nodes);
  let without_atoms = preview(source, vec![node_over(source, block, "paragraph")]);
  assert!(with_atoms.ok, "compiles: {:?}", with_atoms.errors);
  let boxes = |id: &str| with_atoms.click_map.iter().filter(|region| region.id == id).count();
  assert_eq!(boxes("chip-total"), 1, "one printed value, one box: {:?}", with_atoms.click_map);
  assert_eq!(boxes("chip-item"), 2, "a value printed per item has a box per item: {:?}", with_atoms.click_map);
  assert_eq!(region(&with_atoms, "paragraph"), region(&without_atoms, "paragraph"), "the node box stays the same");
  let total = region(&with_atoms, "chip-total");
  assert!(total.width > 5.0 && total.width < 60.0, "the box spans the value's glyphs: {total:?}");
}

#[test]
fn boxes_a_quarantine_stub_by_its_anchor() {
  let source = "#set page(width: 300pt, height: 400pt)\nFirst.\n\n#block(width: 100%, height: 42pt)[] <blk-bbb>";
  let stub = anchored(node_over(source, "#block(width: 100%, height: 42pt)[] <blk-bbb>", "bbb"), "blk-bbb");
  let result = preview(source, vec![node_over(source, "First.", "aaa"), stub]);
  assert!(result.ok, "a stub compiles: {:?}", result.errors);
  assert!((region(&result, "bbb").height - 42.0).abs() < 0.01, "the stub box has the stub height: {:?}", region(&result, "bbb"));
}

// ####################
// # ROTATED ITEMS
// ####################

/// A placed item turned in place, written as a flow item: a sticky sibling right before its anchor paragraph.
fn rotated_item_source(angle: f64) -> String {
  format!(
    "#set page(paper: \"a4\", margin: 20mm)\n#set text(font: \"Inter\")\nBefore the item.\n\n#block(sticky: true, below: 0pt)[#place(left, dx: 20mm, dy: 4mm)[#box[#rotate({angle}deg, reflow: false)[#box(width: 120pt, height: 50pt, fill: rgb(\"#ff0000\"))]] <place-item>]]\n\nThe anchor paragraph."
  )
}

/// The placed item's node row: the whole sticky sibling, anchored by the label on the item's outer box.
fn rotated_item_node(source: &str) -> NodeEntry {
  let start = source.find("#block(sticky").expect("the item is in the source");
  let end = source.find("<place-item>]]").expect("the item is labeled") + "<place-item>]]".len();
  anchored(entry("item", MAIN_PATH, start, end), "place-item")
}

/// The page-space corners of every red rectangle the page draws.
fn red_rectangles(frame: &Frame, ts: typst::layout::Transform, out: &mut Vec<[(f64, f64); 4]>) {
  use typst::layout::{Abs, Point, Transform};
  use typst::visualize::{Color, Geometry, Paint};
  for (position, item) in frame.items() {
    let item_ts = ts.pre_concat(Transform::translate(position.x, position.y));
    match item {
      FrameItem::Group(group) => red_rectangles(&group.frame, item_ts.pre_concat(group.transform), out),
      FrameItem::Shape(shape, _) => {
        if let (Geometry::Rect(size), Some(Paint::Solid(color))) = (&shape.geometry, &shape.fill) {
          if *color == Color::from_u8(255, 0, 0, 255) {
            let corner = |x, y| {
              let point = Point::new(x, y).transform(item_ts);
              (point.x.to_pt(), point.y.to_pt())
            };
            out.push([corner(Abs::zero(), Abs::zero()), corner(size.x, Abs::zero()), corner(size.x, size.y), corner(Abs::zero(), size.y)]);
          }
        }
      }
      _ => {}
    }
  }
}

#[test]
fn gives_a_rotated_placed_item_its_oriented_frame() {
  for angle in [-10.0, -30.0, 45.0, 90.0] {
    let source = rotated_item_source(angle);
    let node = rotated_item_node(&source);
    let result = preview(&source, vec![node, node_over(&source, "The anchor paragraph.", "anchor")]);
    assert!(result.ok, "the rotated item compiles: {:?}", result.errors);
    let item = region(&result, "item");
    let frame = item.frame.unwrap_or_else(|| panic!("a rotated item has a frame: {item:?}"));
    assert!((frame.rotation - angle).abs() < 1e-9, "the frame turns by the item's angle: {frame:?}");
    assert!((frame.width - 120.0).abs() < 1e-9 && (frame.height - 50.0).abs() < 1e-9, "the frame is the unrotated box: {frame:?}");

    let (document, _) = compiled(&main_only(&source));
    let mut drawn = Vec::new();
    red_rectangles(&document.pages()[0].frame, typst::layout::Transform::identity(), &mut drawn);
    assert_eq!(drawn.len(), 1, "one drawn stamp");
    let (sine, cosine) = frame.rotation.to_radians().sin_cos();
    let corner = |along: f64, across: f64| {
      let (x, y) = (along * frame.width / 2.0, across * frame.height / 2.0);
      (frame.center_x + x * cosine - y * sine, frame.center_y + x * sine + y * cosine)
    };
    let predicted = [corner(-1.0, -1.0), corner(1.0, -1.0), corner(1.0, 1.0), corner(-1.0, 1.0)];
    let error = predicted
      .iter()
      .zip(drawn[0].iter())
      .map(|(ours, theirs)| (ours.0 - theirs.0).hypot(ours.1 - theirs.1))
      .fold(0.0, f64::max);
    assert!(error < 0.001, "{angle} deg: the frame's corners are the drawn corners, off by {error:.4} pt");
    if angle == -10.0 {
      let area_ratio = item.width * item.height / (frame.width * frame.height);
      assert!(area_ratio > 1.4, "the box stays the axis-aligned hull, larger than the frame: {area_ratio:.2}");
    }
    assert!(region(&result, "anchor").frame.is_none(), "an upright node has no frame");
  }
}

/// Three lines of 11 pt text in a clipping frame 20 pt tall, turned by `angle`, its row measuring its overflow.
fn overflowing_item(angle: f64) -> (String, NodeEntry) {
  let source = format!(
    "#set page(paper: \"a4\", margin: 20mm)\n#set text(font: \"Inter\", size: 11pt)\n#place(top + left, dx: 30mm, dy: 30mm)[#box[#rotate({angle}deg, reflow: false)[#box(width: 120pt, height: 20pt, clip: true, stroke: 1pt)[One \\ Two \\ Three]]] <place-item>]"
  );
  let node = NodeEntry { measures_overflow: true, ..anchored(entry("item", MAIN_PATH, 0, source.len()), "place-item") };
  (source, node)
}

#[test]
fn measures_the_overflow_of_a_fixed_height_frame_in_its_upright_coordinates() {
  let (source, node) = overflowing_item(0.0);
  let upright = region(&preview(&source, vec![node]), "item").overflow.expect("three lines run past a 20 pt frame");
  assert_eq!(upright.hidden_lines, 1, "the third line starts past the frame: {upright:?}");
  assert!(upright.overflow_pt > 10.0, "{upright:?}");
  for angle in [-10.0, 35.0] {
    let (source, node) = overflowing_item(angle);
    let turned = region(&preview(&source, vec![node]), "item").overflow.expect("a turned frame overflows as much");
    assert_eq!(turned.hidden_lines, upright.hidden_lines, "{angle} deg");
    assert!((turned.overflow_pt - upright.overflow_pt).abs() < 0.01, "{angle} deg: {turned:?} against {upright:?}");
  }
  let (source, node) = overflowing_item(0.0);
  let unmeasured = NodeEntry { measures_overflow: false, ..node };
  assert!(region(&preview(&source, vec![unmeasured]), "item").overflow.is_none(), "a row that does not ask is never measured");
  let json = serde_json::to_value(upright).expect("an overflow serializes");
  assert_eq!(json.as_object().expect("an object").keys().collect::<Vec<_>>(), ["hiddenLines", "overflowPt"], "in camel case");
}

#[test]
fn leaves_an_upright_region_as_it_was() {
  let source = rotated_item_source(0.0);
  let node = rotated_item_node(&source);
  let result = preview(&source, vec![node]);
  let item = region(&result, "item");
  assert!(item.frame.is_none() && item.column_lines.is_none(), "an upright item has neither: {item:?}");
  assert!((item.width - 120.0).abs() < 0.01 && (item.height - 50.0).abs() < 0.01, "its box is its frame: {item:?}");
  let json = serde_json::to_value(item).expect("a region serializes");
  let mut keys: Vec<&str> = json.as_object().expect("an object").keys().map(String::as_str).collect();
  keys.sort_unstable();
  assert_eq!(keys, ["height", "id", "page", "width", "x", "y"], "the region carries only its original keys");
}

#[test]
fn serializes_an_oriented_frame_in_camel_case() {
  let source = rotated_item_source(-10.0);
  let node = rotated_item_node(&source);
  let result = preview(&source, vec![node]);
  let json = serde_json::to_value(region(&result, "item")).expect("a region serializes");
  for key in ["centerX", "centerY", "width", "height", "rotation"] {
    assert!(json["frame"][key].is_number(), "frame.{key}: {json}");
  }
}

// ####################
// # TABLE COLUMN LINES
// ####################

const COLUMN_TABLE_PAGE: &str = "#set page(width: 400pt, height: 300pt, margin: 20pt)\n#set text(font: \"Inter\")\n";

#[test]
fn reports_the_column_lines_of_a_stroked_table() {
  let table = "#table(columns: (60pt, auto, 1fr), [A], [Auto column], [Cell C], [Row two], [Longer auto text], [C2])";
  let source = format!("{COLUMN_TABLE_PAGE}{table}");
  let nodes = vec![node_over(&source, table, "table"), node_over(&source, "Longer auto text", "auto"), node_over(&source, "Cell C", "last")];
  let result = preview(&source, nodes);
  assert!(result.ok, "the table compiles: {:?}", result.errors);
  let lines = region(&result, "table").column_lines.clone().unwrap_or_else(|| panic!("a stroked table has lines: {:?}", region(&result, "table")));
  assert_eq!(lines.len(), 4, "one line per column boundary, the outer edges included: {lines:?}");
  let expected = [20.0, 80.0, region(&result, "last").x - 5.0, 380.0];
  for (line, expected) in lines.iter().zip(expected) {
    assert!((line - expected).abs() < 0.01, "line at {line:.2}, expected {expected:.2}: {lines:?}");
  }
  assert!((region(&result, "auto").x - 5.0 - lines[1]).abs() < 0.01, "the auto column starts at its line plus the cell inset");
  assert!(region(&result, "auto").column_lines.is_none(), "a cell's text draws no line");
}

#[test]
fn reports_no_column_lines_for_a_stroke_less_table_or_its_container() {
  let bare = "#table(stroke: none, columns: (auto, 1fr), [A], [B])";
  let grid = "#grid(columns: (1fr, 1fr), [Left], [#table(columns: (auto, auto), [x], [y])])";
  let source = format!("{COLUMN_TABLE_PAGE}{bare}\n\n{grid}");
  let nodes = vec![node_over(&source, bare, "bare"), node_over(&source, grid, "grid"), node_over(&source, "#table(columns: (auto, auto), [x], [y])", "inner")];
  let result = preview(&source, nodes);
  assert!(result.ok, "the tables compile: {:?}", result.errors);
  assert!(region(&result, "bare").column_lines.is_none(), "a stroke-less table has none: {:?}", region(&result, "bare"));
  assert!(region(&result, "grid").column_lines.is_none(), "a grid holding a stroked table does not take its lines");
  assert_eq!(region(&result, "inner").column_lines.as_ref().map(Vec::len), Some(3), "the nested table keeps its own");
}

#[test]
fn reports_the_row_lines_of_a_stroked_table_one_per_distinct_edge() {
  let table = "#table(columns: (60pt, 1fr), [A], [B], [Row two], [Taller \\ cell], [Three], [C3])";
  let source = format!("{COLUMN_TABLE_PAGE}{table}");
  let result = preview(&source, vec![node_over(&source, table, "table")]);
  assert!(result.ok, "the table compiles: {:?}", result.errors);
  let table_region = region(&result, "table");
  let lines = table_region.row_lines.clone().unwrap_or_else(|| panic!("a stroked table has row lines: {table_region:?}"));
  assert_eq!(lines.len(), 4, "one line per row edge, the outer edges included: {lines:?}");
  // The box takes the strokes whole: the default 1 pt line reaches half a point past each outer edge.
  let (top, bottom) = (table_region.y + 0.5, table_region.y + table_region.height - 0.5);
  assert!((lines[0] - top).abs() < 0.01 && (lines[3] - bottom).abs() < 0.01, "{lines:?} against {table_region:?}");
  assert!(lines.windows(2).all(|pair| pair[1] > pair[0]), "ascending: {lines:?}");
  assert!(lines[2] - lines[1] > lines[1] - lines[0], "the two-line row is the tallest: {lines:?}");
}

#[test]
fn reports_the_row_lines_of_transparent_probe_strokes_and_none_for_a_stroke_less_table() {
  let probed = "#table(stroke: rgb(0, 0, 0, 0), columns: (auto, 1fr), [A], [B], [C], [D])";
  let bare = "#table(stroke: none, columns: (auto, 1fr), [E], [F])";
  let source = format!("{COLUMN_TABLE_PAGE}{probed}\n\n{bare}");
  let result = preview(&source, vec![node_over(&source, probed, "probed"), node_over(&source, bare, "bare")]);
  assert!(result.ok, "the tables compile: {:?}", result.errors);
  assert_eq!(region(&result, "probed").row_lines.as_ref().map(Vec::len), Some(3), "{:?}", region(&result, "probed"));
  assert_eq!(region(&result, "probed").column_lines.as_ref().map(Vec::len), Some(3), "{:?}", region(&result, "probed"));
  assert!(region(&result, "bare").row_lines.is_none(), "a stroke-less table has none: {:?}", region(&result, "bare"));
  let json = serde_json::to_value(region(&result, "probed")).expect("a region serializes");
  assert!(json["rowLines"].is_array(), "in camel case: {json}");
}

// The preview probes a grid with an auto column (writeGrid in src/lib/typst/emitNode.ts); the frontend reads its
// cells' extents back from the lines (drawnColumnSpans in src/lib/typst/regionGeometry.ts).
#[test]
fn reports_the_column_lines_of_a_probed_grid_one_per_edge_or_both_sides_of_each_column_with_a_gutter() {
  let plain = "#grid(columns: (1fr, auto), stroke: rgb(0, 0, 0, 0), [Left side], [Page 1 of 9])";
  let gutter = "#grid(columns: (auto, 1fr), column-gutter: 20pt, stroke: rgb(0, 0, 0, 0), [Number], [Right side])";
  let source = format!("{COLUMN_TABLE_PAGE}{plain}\n\n{gutter}");
  let nodes = vec![
    node_over(&source, plain, "plain"),
    node_over(&source, "Page 1 of 9", "number"),
    node_over(&source, gutter, "gutter"),
    node_over(&source, "Right side", "right"),
  ];
  let result = preview(&source, nodes);
  assert!(result.ok, "the grids compile: {:?}", result.errors);
  let plain_lines = region(&result, "plain").column_lines.clone().unwrap_or_else(|| panic!("a probed grid has lines: {:?}", region(&result, "plain")));
  assert_eq!(plain_lines.len(), 3, "one line per edge: {plain_lines:?}");
  assert!((plain_lines[0] - 20.0).abs() < 0.01 && (plain_lines[2] - 380.0).abs() < 0.01, "{plain_lines:?}");
  let number = region(&result, "number");
  assert!(number.x >= plain_lines[1] - 0.01 && number.x - plain_lines[1] < 1.0, "the auto column starts at its line: {plain_lines:?} {number:?}");
  assert!(number.column_lines.is_none(), "a cell's text draws no line");
  let gutter_lines = region(&result, "gutter").column_lines.clone().unwrap_or_else(|| panic!("a probed grid has lines: {:?}", region(&result, "gutter")));
  assert_eq!(gutter_lines.len(), 4, "both sides of each column: {gutter_lines:?}");
  assert!((gutter_lines[2] - gutter_lines[1] - 20.0).abs() < 0.01, "the gutter lies between the two inner lines: {gutter_lines:?}");
  assert!((region(&result, "right").x - gutter_lines[2]).abs() < 1.0, "the second column starts after the gutter: {gutter_lines:?}");
}

// The frontend's quarantine error panel (errorPanelSource in src/lib/typst/emitBlock.ts), in the document colors
// of each theme: a warning-glyph title, a message, a hint, and a message written to break out of its string. It
// compiles, keeps its box at full width, and grows with its text.
#[test]
fn compiles_a_quarantine_error_panel_in_both_themes() {
  fn panel_source(colors: (&str, &str, &str, &str), message: &str) -> String {
    let (fill, accent, text, muted) = colors;
    format!(
      "#set page(width: 300pt, height: 400pt, margin: 20pt)\n#set text(font: \"Inter\")\nBefore.\n\n\
       #block(width: 100%, fill: rgb(\"{fill}\"), stroke: (left: 3pt + rgb(\"{accent}\"), rest: 0.75pt + rgb(\"{accent}\").transparentize(55%)), \
       radius: 3pt, inset: (x: 10pt, y: 8pt))[#{{ set text(size: 0.8em); set par(spacing: 0.45em); \
       text(weight: 600, fill: rgb(\"{accent}\"), \"\u{26A0} Math error - line 3\"); parbreak(); {message}; parbreak(); \
       text(fill: rgb(\"{muted}\"), \"Hint: close the bracket\") }}] <blk-bbb>\n\nAfter.",
      message = message.replace("TEXT", text),
    )
  }
  const LIGHT: (&str, &str, &str, &str) = ("#fff1f2", "#e11d48", "#374151", "#6b7280");
  const DARK: (&str, &str, &str, &str) = ("#1f0a0a", "#f85149", "#c9d1d9", "#8b949e");
  let one_line = r#"text(fill: rgb("TEXT"), "unclosed delimiter")"#;
  let two_lines = r#"text(fill: rgb("TEXT"), "expected expression"); linebreak(); text(fill: rgb("TEXT"), "\"); panic(\"pwned\") }] <blk-ccc> #let x = \\")"#;

  for colors in [LIGHT, DARK] {
    let boxes = [one_line, two_lines].map(|message| {
      let source = panel_source(colors, message);
      let panel_start = source.find("#block(width: 100%, fill").expect("the panel is in the source");
      let panel_end = source.find(" <blk-bbb>").expect("the anchor is in the source") + " <blk-bbb>".len();
      let nodes = vec![
        node_over(&source, "Before.", "aaa"),
        anchored(entry("bbb", MAIN_PATH, panel_start, panel_end), "blk-bbb"),
        node_over(&source, "After.", "ccc"),
      ];
      let result = preview(&source, nodes);
      assert!(result.ok, "the error panel compiles: {:?}", result.errors);
      assert_eq!(result.click_map.iter().filter(|region| region.id == "ccc").count(), 1, "the hostile message adds no box");
      let panel = region(&result, "bbb");
      (panel.width, panel.height)
    });
    assert!((260.0..262.0).contains(&boxes[0].0), "the panel spans the text width, its stroke included: {}", boxes[0].0);
    assert!(boxes[1].1 > boxes[0].1 + 5.0, "a second message line grows the panel ({} -> {})", boxes[0].1, boxes[1].1);
  }
}

#[test]
fn covers_the_error_panel_warning_glyph_with_a_bundled_font() {
  let world = CompileWorld::new();
  assert!(world.fonts.iter().any(|font| font.info().coverage.contains(0x26A0)), "a bundled font draws the warning sign");
}

// ####################
// # EMITTED FORMS
// ####################

const DOCUMINT_HEADINGS: &str = "#let accent = rgb(\"#2dcea8\")\n#set page(width: 300pt, height: auto, margin: 20pt)\n#set text(font: \"Inter\")\n\
  #set heading(numbering: (..nums) => if nums.pos().len() == 1 { numbering(\"1.\", ..nums) })\n\
  #show heading.where(level: 1): it => [#v(1.6em, weak: true)#block(width: 100%, inset: (left: 0.75em, bottom: 0.45em), stroke: (left: 3pt + accent, bottom: 0.5pt + rgb(\"#e5e7eb\")))[#text(size: 1.2em, weight: 600, fill: rgb(\"#111827\"))[#if it.numbering != none [#counter(heading).display(it.numbering) ]#it.body]]#v(1em, weak: true)]\n\
  #show heading.where(level: 2): it => [#v(1.75em, weak: true)#block[#text(size: 0.95em, weight: 600, fill: rgb(\"#111827\"))[#it.body]]#v(0.6em, weak: true)]\n";

#[test]
fn numbers_level_one_headings_only() {
  let source = format!("{DOCUMINT_HEADINGS}\n= First title\n\nBody.\n\n== Sub one\n\n#counter(heading).step()\n\n= Third title\n");
  let (document, sources) = compiled(&main_only(&source));
  let text = rendered_text(&document, &sources);
  assert!(text.contains("1. First title"), "a section carries its number: {text:?}");
  assert!(text.contains("Sub one") && !text.contains("1.1"), "a level-2 heading stays unnumbered: {text:?}");
  assert!(text.contains("3. Third title"), "an untitled section still counts: {text:?}");
}

#[test]
fn a_counter_step_leaves_the_layout_unchanged() {
  let with_step = format!("{DOCUMINT_HEADINGS}\nOne paragraph.\n\n#counter(heading).step()\n\nAnother paragraph.\n");
  let without = format!("{DOCUMINT_HEADINGS}\nOne paragraph.\n\nAnother paragraph.\n");
  assert_eq!(page_hashes(&main_only(&with_step)), page_hashes(&main_only(&without)));
}

#[test]
fn an_included_equation_lays_out_like_the_inline_one() {
  let head = "#set page(width: 300pt, height: auto, margin: 20pt)\n#set text(font: \"Inter\")\nBefore the equation.\n\n";
  let math = "$ sum_(i=1)^n x_i = integral_0^1 f(t) dif t $";
  for (included, inline) in [
    ("#block(include \"/math/m.typ\")", format!("#block[{math}]")),
    ("#block(text(size: 1.5em, include \"/math/m.typ\"))", format!("#block[#text(size: 1.5em)[{math}]]")),
  ] {
    let project = page_hashes(&[file(MAIN_PATH, &format!("{head}{included}\n\nAfter.\n")), file("/math/m.typ", math)]);
    let standalone = page_hashes(&main_only(&format!("{head}{inline}\n\nAfter.\n")));
    assert_eq!(project, standalone, "{included} lays out like {inline}");
  }
}

#[test]
fn keeps_a_page_setup_inside_an_equation_to_its_own_file() {
  let main = "#set page(width: 300pt, height: auto)\nText.\n\n#block(include \"/math/m.typ\")\n";
  let math = "$ x $\n#set page(width: 120pt)\n$ y $";
  let result =
    compile_files_to_preview(&[file(MAIN_PATH, main), file("/math/m.typ", math)], vec![entry("m", "/math/m.typ", 0, math.len())]);
  let error = errors_of(&result).into_iter().next().expect("the page setup is refused");
  assert_eq!((error.file.as_deref(), error.node.as_deref()), (Some("/math/m.typ"), Some("m")), "and located in the equation: {error:?}");
}

// ####################
// # HOSTILE STRINGS
// ####################

/// One case of the shared hostile-string fixture: the model text, the leaf source the writer produced, and its
/// segments as `[sourceStart, sourceEnd, modelStart, modelEnd, kind]` (UTF-8 bytes, UTF-16 units).
#[derive(Deserialize)]
struct HostileCase {
  name: String,
  lang: String,
  model: String,
  source: String,
  segments: Vec<(usize, usize, usize, usize, String)>,
}

#[derive(Deserialize)]
struct HostileFixture {
  cases: Vec<HostileCase>,
}

const HOSTILE_FIXTURE: &str = include_str!("../../src/lib/typst/hostileStrings.fixture.json");

/// The model offset (UTF-16) a leaf byte stands for, or `None` on syntax: the fixture's segments read the way the
/// frontend's source map reads them.
fn model_offset(case: &HostileCase, characters: &HashMap<usize, char>, byte: usize) -> Option<usize> {
  let (source_start, _, model_start, model_end, kind) = case.segments.iter().find(|segment| byte >= segment.0 && byte < segment.1)?;
  match kind.as_str() {
    "syntax" => None,
    "text" => {
      let (mut consumed, mut model) = (*source_start, *model_start);
      while model < *model_end {
        let character = characters[&model];
        if consumed + character.len_utf8() > byte {
          return Some(model);
        }
        consumed += character.len_utf8();
        model += character.len_utf16();
      }
      Some(model)
    }
    _ => Some(*model_start),
  }
}

#[test]
fn prints_every_hostile_string_as_its_model_text() {
  let fixture: HostileFixture = serde_json::from_str(HOSTILE_FIXTURE).expect("the fixture parses");
  assert!(fixture.cases.len() >= 26, "the fixture holds the hostile corpus");
  let after_call = fixture.cases.iter().filter(|case| case.name.starts_with("after call ")).count();
  assert_eq!(after_call, 4, "text after a function call is covered");
  for case in &fixture.cases {
    let mut characters = HashMap::new();
    let mut unit = 0;
    for character in case.model.chars() {
      characters.insert(unit, character);
      unit += character.len_utf16();
    }
    for (context, open, close) in [("top", "", "\n"), ("block", "#block[", "]\n"), ("cell", "#table(columns: 1, [", "])\n")] {
      let preamble = format!(
        "#set page(width: 460pt, height: auto, margin: 10pt)\n#set text(font: \"Inter\", size: 10pt, lang: \"{}\")\n\n{open}",
        case.lang,
      );
      let source = format!("{preamble}{}{close}", case.source);
      let leaf = preamble.len()..preamble.len() + case.source.len();
      let label = format!("{} / {context}", case.name);
      let (document, sources) = compiled(&main_only(&source));
      let mut covered = std::collections::HashSet::new();
      let mut previous = 0;
      for (text, place) in glyphs(&document, &sources) {
        let byte = place.map(|(_, byte)| byte).filter(|byte| leaf.contains(byte));
        let model = byte.and_then(|byte| model_offset(case, &characters, byte - leaf.start));
        let model = model.unwrap_or_else(|| panic!("{label}: glyph {text:?} maps to no model character"));
        assert!(model >= previous, "{label}: glyph {text:?} at {model} runs backwards from {previous}");
        previous = model;
        covered.insert(model);
        let expected = characters[&model];
        let loose = matches!(expected, '"' | '\'') || expected.is_whitespace() || text == "\u{ad}";
        assert!(loose || text.starts_with(expected), "{label}: glyph {text:?} stands for {expected:?}");
      }
      for (&unit, &character) in &characters {
        // A glyph-less character is normal for a second space, a line break or a combining mark.
        let may_vanish = character.is_whitespace() || ('\u{300}'..='\u{36f}').contains(&character);
        assert!(may_vanish || covered.contains(&unit), "{label}: {character:?} at {unit} printed no glyph");
      }
    }
  }
}

// ####################
// # ASSETS
// ####################

// A 1x1 grayscale PNG with valid chunk checksums. Each asset test registers under its own path, since the world
// is shared by every test.
const PNG_1X1: &[u8] = &[
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00,
  0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x00, 0x00, 0x00, 0x00, 0x3a, 0x7e, 0x9b, 0x55, 0x00, 0x00, 0x00, 0x0a, 0x49,
  0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x68, 0x00, 0x00, 0x00, 0x82, 0x00, 0x81, 0x77, 0xcd, 0x72, 0xb6, 0x00, 0x00,
  0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
];

fn image_source(path: &str) -> String {
  format!("#set page(width: 200pt, height: 200pt, margin: 20pt)\n#align(center)[#image(\"{path}\", width: 50%)]")
}

fn image_node(source: &str) -> Vec<NodeEntry> {
  vec![node_over(source, &source[source.find("#align").expect("the image is in the source")..], "img")]
}

#[test]
fn compiles_an_image_from_a_registered_asset() {
  register_asset("/assets/registered-test.png", PNG_1X1.to_vec()).expect("a valid asset path registers");
  let source = image_source("/assets/registered-test.png");
  let result = preview(&source, image_node(&source));
  assert!(result.ok, "a registered asset compiles: {:?}", result.errors);
  assert_eq!(result.pages.len(), 1, "expected one page");
  let image = region(&result, "img");
  assert!((image.height - 80.0).abs() < 0.01, "a square image at half of the 160pt text width is 80pt tall: {image:?}");
}

#[test]
fn keeps_serving_a_registered_asset_across_compiles() {
  register_asset("/assets/kept-test.png", PNG_1X1.to_vec()).expect("a valid asset path registers");
  let first = compile_source_to_svg(&image_source("/assets/kept-test.png"));
  assert!(first.ok, "the first compile reads the asset: {:?}", first.errors);
  let unrelated = compile_source_to_svg("#set page(width: 200pt, height: 200pt)\nNo image.");
  assert!(unrelated.ok, "an unrelated compile runs in between: {:?}", unrelated.errors);
  let again = compile_source_to_svg(&image_source("/assets/kept-test.png"));
  assert!(again.ok, "a later compile still reads the asset: {:?}", again.errors);
  register_asset("/assets/kept-test.png", PNG_1X1.to_vec()).expect("registering a held path again is harmless");
  let pdf = compile_files_to_pdf(&main_only(&image_source("/assets/kept-test.png"))).expect("the PDF export reads the asset");
  assert!(pdf.starts_with(b"%PDF"), "expected the PDF magic header");
}

#[test]
fn reports_a_missing_asset_as_a_node_diagnostic_naming_its_path() {
  let source = image_source("/assets/never-registered.png");
  let result = preview(&source, image_node(&source));
  assert!(!result.ok, "an unregistered asset fails the compile");
  let error = errors_of(&result)[0];
  assert!(
    error.message.contains("file not found (searched at /assets/never-registered.png)"),
    "the message names the missing asset path: {}",
    error.message,
  );
  assert_eq!(error.node.as_deref(), Some("img"), "the error sits in the image node");

  let pdf_error = compile_files_to_pdf(&main_only(&source)).expect_err("the PDF export fails too");
  assert!(pdf_error.contains("searched at /assets/never-registered.png"), "the PDF error names the path: {pdf_error}");
}

fn asset_path_id(path: &str) -> FileId {
  project_file_id(VirtualPath::new(path).expect("a valid asset path"))
}

// Eviction runs on a world of its own: the shared world serves the other asset tests in parallel.
#[test]
fn retains_only_the_listed_assets() {
  let mut world = CompileWorld::new();
  for path in ["/assets/kept-a.png", "/assets/kept-b.png", "/assets/dropped.png"] {
    world.add_asset(asset_path_id(path), PNG_1X1.to_vec());
  }
  let keep = asset_ids(&["/assets/kept-a.png".to_string(), "/assets/kept-b.png".to_string()]);
  assert_eq!(world.retain_assets(&keep), 1, "one asset is not listed");
  assert!(world.file(asset_path_id("/assets/kept-a.png")).is_ok(), "a listed asset stays");
  assert!(world.file(asset_path_id("/assets/kept-b.png")).is_ok(), "a listed asset stays");
  let dropped = world.file(asset_path_id("/assets/dropped.png")).expect_err("an unlisted asset is gone");
  assert!(matches!(dropped, FileError::NotFound(_)), "a dropped asset reads as a missing file: {dropped:?}");
  assert_eq!(world.retain_assets(&keep), 0, "retaining the same list again drops nothing");
  assert_eq!(world.retain_assets(&HashSet::new()), 2, "an empty list drops everything");
}

#[test]
fn an_evicted_asset_can_be_registered_again() {
  let mut world = CompileWorld::new();
  let id = asset_path_id("/assets/again.png");
  world.add_asset(id, PNG_1X1.to_vec());
  world.retain_assets(&HashSet::new());
  world.add_asset(id, PNG_1X1.to_vec());
  assert_eq!(world.file(id).expect("registered again").as_slice(), PNG_1X1, "the bytes are back");
}

#[test]
fn lists_only_paths_inside_the_asset_folder() {
  let ids = asset_ids(&[
    "/assets/one.png".to_string(),
    "/main.typ".to_string(),
    "assets/relative.png".to_string(),
    "/assets/../main.typ".to_string(),
  ]);
  assert_eq!(ids, HashSet::from([asset_path_id("/assets/one.png")]), "only the asset path counts");
}

#[test]
fn rejects_an_asset_path_outside_the_asset_folder() {
  assert!(register_asset("/main.typ", PNG_1X1.to_vec()).is_err(), "the main source cannot be shadowed");
  assert!(register_asset("assets/relative.png", PNG_1X1.to_vec()).is_err(), "a path must be rooted in the asset folder");
  assert!(register_asset("/assets/../main.typ", PNG_1X1.to_vec()).is_err(), "a path cannot climb out of the folder");
}

// ####################
// # TIMING
// ####################

// Prints the node boxes' cost on a long document, cold and after a one-page edit:
// `cargo test --lib -- --ignored --nocapture times_the_node_boxes_of_a_long_document`.
#[test]
#[ignore]
fn times_the_node_boxes_of_a_long_document() {
  let paragraph = "Typesetting a dense page of body text with enough words per line to fill the measure. ".repeat(5);
  let build = |edited: &str| {
    let mut source = format!("{DOCUMINT_HEADINGS}#set page(paper: \"a4\", margin: 20mm)\n");
    let mut nodes = Vec::new();
    for section in 0..40 {
      source.push_str(&format!("\n= Section {section}\n"));
      for index in 0..6 {
        let text = if section == 20 && index == 2 { format!("{edited}{paragraph}") } else { paragraph.clone() };
        source.push('\n');
        let start = source.len();
        source.push_str(&text);
        nodes.push(entry(&format!("p-{section}-{index}"), MAIN_PATH, start, source.len()));
        source.push('\n');
      }
    }
    (source, nodes)
  };
  let (source, nodes) = build("");
  let (document, sources) = compiled(&main_only(&source));
  let hashes: Vec<u128> = document.pages().iter().map(visual_hash).collect();
  let mut cache = RegionCache::default();
  let started = Instant::now();
  let (regions, walked) = node_regions(&document, &sources, &NodeTable::new(nodes), &hashes, &mut cache);
  let cold_ms = elapsed_ms(started);

  let (source, nodes) = build("Edited. ");
  let (document, sources) = compiled(&main_only(&source));
  let hashes: Vec<u128> = document.pages().iter().map(visual_hash).collect();
  let started = Instant::now();
  let (_, walked_after_edit) = node_regions(&document, &sources, &NodeTable::new(nodes), &hashes, &mut cache);
  let edit_ms = elapsed_ms(started);
  println!(
    "{} pages, {} boxes: full walk {cold_ms:.2} ms ({walked} pages), after a one-paragraph edit {edit_ms:.2} ms ({walked_after_edit} pages)",
    document.pages().len(),
    regions.len(),
  );
}

#[test]
fn sets_emphasis_in_the_bundled_italic_face() {
  let document = compile_document_for_tests("#set text(font: \"Inter\")\nUpright and #emph[slanted] words.")
    .expect("the source compiles");
  let mut styles = Vec::new();
  fn walk(frame: &typst::layout::Frame, styles: &mut Vec<(String, typst::text::FontStyle)>) {
    for (_, item) in frame.items() {
      match item {
        typst::layout::FrameItem::Group(group) => walk(&group.frame, styles),
        typst::layout::FrameItem::Text(text) => {
          let info = text.font.info();
          styles.push((text.text.to_string(), info.variant.style));
        }
        _ => {}
      }
    }
  }
  walk(&document.pages()[0].frame, &mut styles);
  let slanted = styles.iter().find(|(text, _)| text.contains("slanted")).expect("the emphasised run is laid out");
  assert_eq!(slanted.1, typst::text::FontStyle::Italic, "emphasis uses the real italic face: {styles:?}");
  let upright = styles.iter().find(|(text, _)| text.contains("Upright")).expect("the upright run is laid out");
  assert_eq!(upright.1, typst::text::FontStyle::Normal, "plain text stays upright: {styles:?}");
}

// ####################
// # IMAGE FRAMES
// ####################

/// A placed item 120 x 50 pt holding one picture `aspect` times as wide as it is tall, filling the frame by `fit`,
/// written as the emitter writes an image frame: a clipping box of the frame's size around the image.
fn image_frame_source(aspect: f64, fit: &str) -> String {
  let (width, height) = (100.0 * aspect, 100.0);
  format!(
    "#set page(paper: \"a4\", margin: 20mm)\nBefore.\n\n#place(top + left, dx: 30mm, dy: 30mm)[#box[#box(width: 120pt, height: 50pt, clip: true, stroke: 1pt + rgb(\"#000000\"))[#image(bytes(\"<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 {width} {height}'><rect width='{width}' height='{height}' fill='blue'/></svg>\"), format: \"svg\", width: 100%, height: 100%, fit: \"{fit}\")]] <place-item>]"
  )
}

/// Page-space bounds as (min x, min y, max x, max y).
type PageBounds = (f64, f64, f64, f64);

fn page_bounds(ts: typst::layout::Transform, size: typst::layout::Size) -> PageBounds {
  use typst::layout::Point;
  let corners = [Point::zero(), Point::new(size.x, typst::layout::Abs::zero()), Point::new(typst::layout::Abs::zero(), size.y), Point::new(size.x, size.y)]
    .map(|corner| corner.transform(ts));
  corners.iter().fold((f64::INFINITY, f64::INFINITY, f64::NEG_INFINITY, f64::NEG_INFINITY), |bounds, corner| {
    (bounds.0.min(corner.x.to_pt()), bounds.1.min(corner.y.to_pt()), bounds.2.max(corner.x.to_pt()), bounds.3.max(corner.y.to_pt()))
  })
}

fn overlap(first: PageBounds, second: PageBounds) -> PageBounds {
  (first.0.max(second.0), first.1.max(second.1), first.2.min(second.2), first.3.min(second.3))
}

/// Every picture the page draws, as its full bounds and the part of it every clip around it lets show.
fn drawn_images(frame: &Frame, ts: typst::layout::Transform, clip: Option<PageBounds>, out: &mut Vec<(PageBounds, PageBounds)>) {
  use typst::layout::Transform;
  for (position, item) in frame.items() {
    let item_ts = ts.pre_concat(Transform::translate(position.x, position.y));
    match item {
      FrameItem::Group(group) => {
        let group_ts = item_ts.pre_concat(group.transform);
        let inner_clip = group.clip.as_ref().map(|curve| {
          let rect = curve.bbox(None);
          let own = page_bounds(group_ts.pre_concat(Transform::translate(rect.min.x, rect.min.y)), rect.size());
          clip.map_or(own, |outer| overlap(outer, own))
        });
        drawn_images(&group.frame, group_ts, inner_clip.or(clip), out);
      }
      FrameItem::Image(_, size, _) => {
        let full = page_bounds(item_ts, *size);
        out.push((full, clip.map_or(full, |clip| overlap(clip, full))));
      }
      _ => {}
    }
  }
}

fn within(inner: PageBounds, outer: PageBounds) -> bool {
  const SLACK: f64 = 0.01;
  inner.0 >= outer.0 - SLACK && inner.1 >= outer.1 - SLACK && inner.2 <= outer.2 + SLACK && inner.3 <= outer.3 + SLACK
}

#[test]
fn keeps_an_image_frame_and_its_picture_inside_the_frame_box_for_every_fit() {
  for fit in ["cover", "contain", "stretch"] {
    for aspect in [0.5, 1.0, 3.0] {
      let source = image_frame_source(aspect, fit);
      let start = source.find("#place").expect("the item is in the source");
      let image_start = source.find("#image").expect("the image is in the source");
      let image_end = source.find(")]] <place-item>").expect("the image ends before the frame") + 1;
      let item = anchored(entry("item", MAIN_PATH, start, source.len()), "place-item");
      let result = preview(&source, vec![item, entry("image", MAIN_PATH, image_start, image_end)]);
      assert!(result.ok, "{fit} {aspect}: compiles: {:?}", result.errors);

      let frame_box = region(&result, "item");
      let (left, top) = (50.0 * 72.0 / 25.4, 50.0 * 72.0 / 25.4);
      let expected = (left, top, left + 120.0, top + 50.0);
      // The region also holds the outer half of the 1 pt border, which the canvas takes off (placedLayoutBox).
      let bordered = (expected.0 - 0.5, expected.1 - 0.5, expected.2 + 0.5, expected.3 + 0.5);
      let item_bounds = (frame_box.x, frame_box.y, frame_box.x + frame_box.width, frame_box.y + frame_box.height);
      assert!(within(item_bounds, bordered) && within(bordered, item_bounds), "{fit} {aspect}: the item's region is its frame: {frame_box:?}");
      let image_box = region(&result, "image");
      assert!(within((image_box.x, image_box.y, image_box.x + image_box.width, image_box.y + image_box.height), expected), "{fit} {aspect}: {image_box:?}");

      let (document, _) = compiled(&main_only(&source));
      let mut images = Vec::new();
      drawn_images(&document.pages()[0].frame, typst::layout::Transform::identity(), None, &mut images);
      assert_eq!(images.len(), 1, "{fit} {aspect}: one picture");
      let (full, shown) = images[0];
      assert!(within(shown, expected), "{fit} {aspect}: nothing shows outside the frame: {shown:?}");
      match fit {
        "cover" => assert!(within(expected, full), "{aspect}: Cover fills the frame and crops the rest: {full:?}"),
        "stretch" => assert!(within(full, expected) && within(expected, full), "{aspect}: Stretch is the frame: {full:?}"),
        _ => {
          assert!(within(full, expected), "{aspect}: Contain fits inside: {full:?}");
          let (width, height) = (full.2 - full.0, full.3 - full.1);
          assert!((width / height - aspect).abs() < 0.01, "{aspect}: Contain keeps the picture's aspect: {full:?}");
          assert!((width - 120.0).abs() < 0.01 || (height - 50.0).abs() < 0.01, "{aspect}: Contain touches two sides: {full:?}");
        }
      }
    }
  }
}

#[test]
fn boxes_only_what_a_clip_lets_show() {
  let source = "#set page(width: 300pt, height: 300pt, margin: 20pt)\n#box(width: 100pt, height: 20pt, clip: true)[#block(width: 200pt, height: 200pt, fill: red)]";
  let result = preview(source, vec![node_over(source, "#block(width: 200pt, height: 200pt, fill: red)", "inner")]);
  let inner = region(&result, "inner");
  assert!((inner.width - 100.0).abs() < 0.01 && (inner.height - 20.0).abs() < 0.01, "the block is boxed as far as it shows: {inner:?}");
}

/// An image frame with no file yet, as the emitter writes it: one following its image keeps the fallback 16 : 10
/// shape inside its padding, one with a height keeps the frame.
#[test]
fn boxes_an_image_frame_with_no_file_by_its_fallback_shape() {
  let cases = [
    ("#box(width: 60mm, inset: 2mm)[#block(width: 100%, height: (60mm - 2 * 2mm) * 0.625)[] <blk-img>]", 60.0, 56.0 * 0.625 + 4.0),
    ("#box(width: 60mm, height: 15mm, clip: true)[#block(width: 100%, height: 100%)[] <blk-img>]", 60.0, 15.0),
    ("#box(height: 15mm)[#block(width: 15mm * 1.6, height: 100%)[] <blk-img>]", 24.0, 15.0),
  ];
  for (frame, width_mm, height_mm) in cases {
    let source = format!("#set page(paper: \"a4\", margin: 20mm)\nBefore.\n\n#place(top + left, dx: 30mm, dy: 30mm)[#box[{frame}] <place-item>]");
    let start = source.find("#place").expect("the item is in the source");
    let blank = source.find("#block(width: 100%").or_else(|| source.find("#block(width: 15mm")).expect("the blank box is in the source");
    let item = anchored(entry("item", MAIN_PATH, start, source.len()), "place-item");
    let image = anchored(entry("img", MAIN_PATH, blank, source.find(" <blk-img>").expect("the blank box is labeled") + " <blk-img>".len()), "blk-img");
    let result = preview(&source, vec![item, image]);
    assert!(result.ok, "{frame}: compiles: {:?}", result.errors);
    let item = region(&result, "item");
    let to_mm = |points: f64| points * 25.4 / 72.0;
    assert!((to_mm(item.width) - width_mm).abs() < 0.01 && (to_mm(item.height) - height_mm).abs() < 0.01, "{frame}: {item:?}");
  }
}

/// A sender's address: six right-aligned lines of 11 pt Inter, 83.8 pt tall from the first line's cap height to
/// the last baseline, in a slot whose frame is `height` tall at 50 mm under the top margin, set to Warn. Its last
/// line prints no descender.
fn address_slot(height: &str, last_line: &str) -> (String, Vec<NodeEntry>) {
  let address = format!("Atelier Brune #linebreak() 14 rue de la Forge #linebreak() Batiment B #linebreak() 69002 Lyon #linebreak() France #linebreak() {last_line}");
  let source = format!(
    "#set page(paper: \"a4\", margin: 20mm)\n#set text(font: \"Inter\", size: 11pt)\n#place(top + left, dx: 110mm, dy: 50mm)[#box[#box(width: 80mm, height: {height})[#align(right)[{address}]]] <place-item>]"
  );
  let item = NodeEntry { measures_overflow: true, ..anchored(entry("item", MAIN_PATH, 0, source.len()), "place-item") };
  let slot = node_over(&source, &address, "slot");
  (source, vec![item, slot])
}

#[test]
fn never_reports_an_overflow_for_text_whose_ink_fits_its_frame() {
  let (source, nodes) = address_slot("30mm", "04 72 00 00 00");
  let fits = preview(&source, nodes);
  assert!(fits.ok, "the address compiles: {:?}", fits.errors);
  assert_eq!(region(&fits, "item").overflow, None, "six lines whose ink ends inside the frame do not run past it");

  let (source, nodes) = address_slot("29.6mm", "Pay by 30 days");
  let descends = region(&preview(&source, nodes), "item").overflow.expect("descenders printed past the frame run past it");
  assert!(descends.overflow_pt > 0.5 && descends.hidden_lines == 0, "the last line is cut, not hidden: {descends:?}");
}

#[test]
fn boxes_an_upright_placed_item_by_its_frame_not_by_the_text_it_holds() {
  let (source, nodes) = address_slot("30mm", "04 72 00 00 00");
  let result = preview(&source, nodes);
  let item = region(&result, "item");
  let frame_top = (20.0 + 50.0) * 72.0 / 25.4;
  assert!((item.y - frame_top).abs() < 0.01, "the box starts at the frame's top, not at the first line's ascender: {item:?}");
  assert!((item.height - 30.0 * 72.0 / 25.4).abs() < 0.01, "the box ends at the frame's bottom: {item:?}");
  let slot = region(&result, "slot");
  assert!(slot.y < item.y, "the text keeps its own box, reaching above the frame: {slot:?}");
}


// ####################
// # POISONED WORLD
// ####################

#[test]
fn a_world_poisoned_by_a_panicking_compile_drops_its_sources_and_compiles_again() {
  let world = Mutex::new(CompileWorld::new());
  {
    let mut guard = lock_world(&world);
    guard.set_files(&main_only("= Before the panic")).unwrap();
    let asset = project_file_id(VirtualPath::new("/assets/held.png").unwrap());
    guard.add_asset(asset, vec![1, 2, 3]);
  }
  let outcome = std::thread::scope(|scope| {
    scope
      .spawn(|| {
        let _guard = world.lock();
        panic!("a compile panicked while holding the world");
      })
      .join()
  });
  assert!(outcome.is_err());
  assert!(world.is_poisoned());

  let mut guard = lock_world(&world);
  assert!(guard.sources.is_empty(), "a poisoned world keeps none of the aborted compile's sources");
  assert_eq!(guard.assets.len(), 1, "a poisoned world keeps its registered assets");
  guard.set_files(&main_only("= After the panic")).unwrap();
  let document = typst::compile::<PagedDocument>(&*guard).output.expect("the recovered world compiles");
  assert_eq!(document.pages().len(), 1);
  drop(guard);
  assert!(!world.is_poisoned());
}
