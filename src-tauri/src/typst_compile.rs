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

/// Compiles a Typst source string to one SVG document per page.
///
/// Never panics on bad input: an invalid document returns `ok = false` with the collected error messages,
/// reserving a genuine failure for the caller to treat as a host error. Warnings are always collected.
pub fn compile_source_to_svg(source: &str) -> TypstCompileResult {
  let engine = TypstEngine::builder()
    .main_file(source)
    .fonts([INTER_FONT, MONO_FONT])
    .build();

  let Warned { output, warnings } = engine.compile::<PagedDocument>();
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
}
