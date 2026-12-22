use std::collections::BTreeSet;
use std::path::{Path, PathBuf};

use typst::layout::{Frame, FrameItem};
use typst_layout::PagedDocument;

use super::*;
use crate::typst_disk_world::{stock_fonts_with, DiskWorld};

// The Folder source the frontend's exporter writes for a small document using every bundled face; its Vitest
// suite checks the exporter still writes exactly this.
const FOLDER_SOURCE: &str = include_str!("../../src/lib/typst/folderExport.fixture.typ");
const FOLDER_SOURCE_NAME: &str = "fonts.typ";
// The same for a document set in the serif, which ships no file of it.
const SERIF_SOURCE: &str = include_str!("../../src/lib/typst/serifExport.fixture.typ");

// ####################
// # HELPERS
// ####################

/// The Folder export unpacked into a fresh directory: the source at its root and `fonts/` beside it.
fn unpacked_folder(name: &str) -> PathBuf {
  let root = std::env::temp_dir().join(format!("typst-folder-export-{name}-{}", std::process::id()));
  let _ = std::fs::remove_dir_all(&root);
  std::fs::create_dir_all(root.join("fonts")).expect("the fonts folder is created");
  std::fs::write(root.join(FOLDER_SOURCE_NAME), FOLDER_SOURCE).expect("the source is written");
  for (file_name, bytes) in EXPORT_FONT_FILES {
    std::fs::write(root.join("fonts").join(file_name), bytes).expect("a font file is written");
  }
  root
}

/// Compiles the unpacked folder's source, returning the document and the warning messages.
fn compile_folder(root: &Path, font_folder: Option<&Path>) -> (PagedDocument, Vec<String>) {
  let world = DiskWorld::new(root, FOLDER_SOURCE_NAME, &[], stock_fonts_with(font_folder));
  let warned = typst::compile::<PagedDocument>(&world);
  let warnings = warned.warnings.iter().map(|warning| warning.message.to_string()).collect();
  let document = warned.output.unwrap_or_else(|errors| panic!("the Folder source compiles: {errors:?}"));
  (document, warnings)
}

fn font_families(document: &PagedDocument) -> BTreeSet<String> {
  fn walk(frame: &Frame, out: &mut BTreeSet<String>) {
    for (_, item) in frame.items() {
      match item {
        FrameItem::Group(group) => walk(&group.frame, out),
        FrameItem::Text(text) => {
          out.insert(text.font.info().family.clone());
        }
        _ => {}
      }
    }
  }
  let mut families = BTreeSet::new();
  for page in document.pages() {
    walk(&page.frame, &mut families);
  }
  families
}

fn has_unknown_font_warning(warnings: &[String]) -> bool {
  warnings.iter().any(|warning| warning.to_lowercase().contains("unknown font family"))
}

// ####################
// # TESTS
// ####################

#[test]
fn lists_each_bundled_font_beside_its_licence() {
  let names = typst_export_font_names();
  assert_eq!(names.len(), EXPORT_FONT_FILES.len());
  for font in ["Inter[opsz,wght].ttf", "Inter-Italic[opsz,wght].ttf", "JetBrainsMono[wght].ttf"] {
    assert!(names.iter().any(|name| name == font), "{font} travels with the Folder");
  }
  assert!(names.iter().all(|name| !name.starts_with("NewCMMath")), "stock Typst embeds the math face, so it does not travel");
  let licences = [
    ("Inter-OFL.txt", "SIL OPEN FONT LICENSE Version 1.1"),
    ("JetBrainsMono-OFL.txt", "SIL OPEN FONT LICENSE Version 1.1"),
  ];
  for (name, licence) in licences {
    let (_, bytes) = EXPORT_FONT_FILES
      .iter()
      .find(|(file_name, _)| *file_name == name)
      .unwrap_or_else(|| panic!("{name} travels with the Folder"));
    assert!(String::from_utf8_lossy(bytes).contains(licence), "{name} holds the {licence} text");
  }
}

#[test]
fn refuses_a_file_the_fonts_folder_does_not_hold() {
  assert!(typst_export_font_file("../typst_compile.rs".to_string()).is_err());
  assert!(typst_export_font_file("Inter-OFL.txt".to_string()).is_ok());
}

#[test]
fn compiles_the_folder_export_with_only_its_shipped_fonts() {
  let root = unpacked_folder("shipped");
  let (document, warnings) = compile_folder(&root, Some(&root.join("fonts")));
  let families = font_families(&document);
  let _ = std::fs::remove_dir_all(&root);

  assert!(!has_unknown_font_warning(&warnings), "every font the source names is in the Folder: {warnings:?}");
  for family in ["Inter", "JetBrains Mono", "New Computer Modern Math"] {
    assert!(families.contains(family), "the page is set in {family}: {families:?}");
  }
  assert!(!families.contains("Libertinus Serif"), "nothing falls back to the stock text face: {families:?}");
}

#[test]
fn compiles_a_serif_export_with_no_serif_file_in_its_folder() {
  let root = unpacked_folder("serif");
  std::fs::write(root.join(FOLDER_SOURCE_NAME), SERIF_SOURCE).expect("the source is written");
  let (document, warnings) = compile_folder(&root, Some(&root.join("fonts")));
  let families = font_families(&document);
  let _ = std::fs::remove_dir_all(&root);

  assert!(EXPORT_FONT_FILES.iter().all(|(name, _)| !name.starts_with("Libertinus")), "stock Typst embeds the serif");
  assert!(warnings.is_empty(), "{warnings:?}");
  assert!(families.contains("Libertinus Serif"), "{families:?}");
}

#[test]
fn falls_back_with_a_warning_without_the_fonts_folder() {
  let root = unpacked_folder("bare");
  let (_, warnings) = compile_folder(&root, None);
  let _ = std::fs::remove_dir_all(&root);
  assert!(has_unknown_font_warning(&warnings), "stock Typst alone lacks the text faces: {warnings:?}");
}
