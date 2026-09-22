// In-process Typst compiler for the live document preview. The frontend emits a `.typ` source from the
// current document and hands it here; this renders it to one SVG per page plus any diagnostics, so the
// preview shows the real Typst output and a compile failure surfaces as readable errors rather than a crash.

use serde::Serialize;
use typst::diag::Warned;
use typst_as_lib::{TypstAsLibError, TypstEngine};
use typst_layout::PagedDocument;
use typst_svg::SvgOptions;

// ####################
// # EMBEDDED FONTS
// ####################
// The document typography the app renders with: Inter for body and headings, JetBrains Mono for code,
// metadata, level-3 headings and table headers (see the document CSS in src/lib/export.ts). Both are
// variable fonts; Typst 0.15 instances every weight the emitter asks for from the single file. Bundled at
// build time so the compiler is self-contained and the preview matches the exported document. The paths
// resolve relative to this source file.

const INTER_FONT: &[u8] = include_bytes!("../fonts/Inter[opsz,wght].ttf");
const MONO_FONT: &[u8] = include_bytes!("../fonts/JetBrainsMono[wght].ttf");

// ####################
// # RESULT
// ####################
// Serialized to the frontend with camelCase keys to match the TypeScript result type. `ok` distinguishes a
// clean render (pages populated, errors empty) from a compile failure (pages empty, errors populated);
// warnings are carried in both cases.

/// One compiled preview: the rendered pages and any diagnostics.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TypstCompileResult {
  pub ok: bool,
  pub pages: Vec<String>,
  pub errors: Vec<String>,
  pub warnings: Vec<String>,
}

// ####################
// # COMPILE
// ####################

/// Builds the compiler engine from the embedded fonts and compiles the source to a paged document.
///
/// The one place the engine is built, so the SVG preview and the PDF export share a single compile path and
/// a single set of warnings. Returns the compile output (the document or the compile error) alongside the
/// warnings; neither surface treats a warning as a failure.
fn compile_source_to_document(source: &str) -> Warned<Result<PagedDocument, TypstAsLibError>> {
  let engine = TypstEngine::builder()
    .main_file(source)
    .fonts([INTER_FONT, MONO_FONT])
    .build();

  engine.compile::<PagedDocument>()
}

/// Compiles a Typst source string to one SVG document per page.
///
/// Never panics on bad input: an invalid document returns `ok = false` with the collected error messages,
/// reserving a genuine failure for the caller to treat as a host error. Warnings are always collected.
pub fn compile_source_to_svg(source: &str) -> TypstCompileResult {
  let Warned { output, warnings } = compile_source_to_document(source);
  let warnings = diagnostic_messages(&warnings);

  match output {
    Ok(document) => {
      let options = SvgOptions::default();
      let pages = document
        .pages()
        .iter()
        .map(|page| typst_svg::svg(page, &options))
        .collect();
      TypstCompileResult { ok: true, pages, errors: Vec::new(), warnings }
    }
    Err(error) => {
      let errors = match error {
        TypstAsLibError::TypstSource(diagnostics) => diagnostic_messages(&diagnostics),
        other => vec![other.to_string()],
      };
      TypstCompileResult { ok: false, pages: Vec::new(), errors, warnings }
    }
  }
}

/// Flattens a set of Typst diagnostics to their plain message lines.
fn diagnostic_messages(diagnostics: &[typst::diag::SourceDiagnostic]) -> Vec<String> {
  diagnostics
    .iter()
    .map(|diagnostic| diagnostic.message.to_string())
    .collect()
}

/// Joins a set of diagnostics into one readable error line, one message per `; ` segment. Falls back to a
/// generic message so a failure never surfaces as an empty string.
fn join_diagnostics(diagnostics: &[typst::diag::SourceDiagnostic]) -> String {
  let joined = diagnostic_messages(diagnostics).join("; ");
  if joined.is_empty() {
    "typst compilation failed with no diagnostics".to_string()
  } else {
    joined
  }
}

// ####################
// # PDF EXPORT
// ####################

/// Compiles a Typst source string to a single PDF document.
///
/// Returns the PDF bytes on a clean compile, or an `Err` carrying the joined diagnostic messages when the
/// source fails to compile or the PDF writer rejects the document. This is the export path, so a failure is
/// a plain `Err` rather than the preview's `ok = false` result. Warnings never fail the export.
pub fn compile_source_to_pdf(source: &str) -> Result<Vec<u8>, String> {
  let Warned { output, .. } = compile_source_to_document(source);
  let document = match output {
    Ok(document) => document,
    Err(TypstAsLibError::TypstSource(diagnostics)) => return Err(join_diagnostics(&diagnostics)),
    Err(other) => return Err(other.to_string()),
  };

  typst_pdf::pdf(&document, &typst_pdf::PdfOptions::default())
    .map_err(|diagnostics| join_diagnostics(&diagnostics))
}

// ####################
// # COMMAND
// ####################

/// Compiles a Typst source to per-page SVG for the preview panel. The compile is CPU-bound, so it runs on
/// the blocking pool to keep the async runtime and the UI responsive. The returned `Err` is reserved for a
/// host failure (the worker could not run); a document that fails to compile still resolves to `Ok` with
/// `ok = false` and the error messages.
#[tauri::command]
pub async fn compile_typst_to_svg(source: String) -> Result<TypstCompileResult, String> {
  tauri::async_runtime::spawn_blocking(move || compile_source_to_svg(&source))
    .await
    .map_err(|join_error| join_error.to_string())
}

/// Compiles a Typst source to a single PDF document for the export flow. The compile and the PDF write are
/// CPU-bound, so they run on the blocking pool to keep the async runtime and the UI responsive. Unlike the
/// preview command, a compile or write failure resolves to `Err` with a readable message; success resolves
/// to the PDF bytes, which Tauri delivers to the frontend as a byte array. The outer `Err` also covers a
/// host failure where the worker itself could not run.
#[tauri::command]
pub async fn compile_typst_to_pdf(source: String) -> Result<Vec<u8>, String> {
  tauri::async_runtime::spawn_blocking(move || compile_source_to_pdf(&source))
    .await
    .map_err(|join_error| join_error.to_string())?
}

// ####################
// # TESTS
// ####################

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn compiles_a_valid_document_to_at_least_one_page() {
    let result = compile_source_to_svg("#set page(width: 200pt, height: 200pt)\n= Title\n\nBody text.");
    assert!(result.ok, "expected a clean compile, got errors: {:?}", result.errors);
    assert!(!result.pages.is_empty(), "expected at least one rendered page");
    assert!(result.pages[0].contains("<svg"), "expected the page to be an SVG document");
    assert!(result.errors.is_empty(), "a clean compile should have no errors");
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
    let bytes = compile_source_to_pdf("#set page(width: 200pt, height: 200pt)\n= Title\n\nBody text.")
      .expect("expected a valid document to produce PDF bytes");
    assert!(bytes.starts_with(b"%PDF"), "expected the PDF magic header, got {:?}", &bytes[..bytes.len().min(8)]);
  }

  #[test]
  fn reports_a_pdf_error_for_a_broken_document() {
    let error = compile_source_to_pdf("#let x = (").expect_err("expected a broken source to fail");
    assert!(!error.is_empty(), "a failed PDF compile should carry a message");
  }

  #[test]
  fn resolves_the_bundled_font_families() {
    let result = compile_source_to_svg(
      "#set text(font: \"Inter\")\nBody in Inter.\n\n#show raw: set text(font: \"JetBrains Mono\")\n`code in mono`",
    );
    assert!(result.ok, "expected a clean compile, got errors: {:?}", result.errors);
    let unknown_font = result
      .warnings
      .iter()
      .any(|warning| warning.to_lowercase().contains("unknown font"));
    assert!(!unknown_font, "the bundled fonts should resolve, warnings: {:?}", result.warnings);
  }

  // Guards the graph / diagram / image embedding path: Typst rasterizes an embedded SVG via resvg using the
  // bundled fonts, so its text must render as real pixels. A rendered raster compresses larger than a blank
  // one, so a clear size delta confirms the text is not silently dropped.
  #[test]
  fn embeds_an_svg_whose_text_renders() {
    fn embedded_svg_length(text_line_count: usize) -> usize {
      let lines: String = (0..text_line_count)
        .map(|row| format!("<text x=\"6\" y=\"{}\" font-family=\"Inter\" font-size=\"18\">The quick brown fox 0123456789</text>", 24 + row * 30))
        .collect();
      let inner_svg = format!("<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"420\" height=\"280\" viewBox=\"0 0 420 280\">{lines}</svg>");
      let escaped = inner_svg.replace('\\', "\\\\").replace('"', "\\\"");
      let source = format!("#set page(width: auto, height: auto, margin: 0pt)\n#image(bytes(\"{escaped}\"), format: \"svg\")");
      let result = compile_source_to_svg(&source);
      assert!(result.ok, "an embedded svg should compile: {:?}", result.errors);
      assert!(!result.pages.is_empty(), "expected a rendered page");
      result.pages[0].len()
    }
    let blank_length = embedded_svg_length(0);
    let text_length  = embedded_svg_length(8);
    assert!(
      text_length > blank_length + 400,
      "embedded svg text should render as pixels (blank={blank_length}, with text={text_length})",
    );
  }
}
