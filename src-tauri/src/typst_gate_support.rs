// What the Press pass tests share: the checked-in folders, a compile on a stand-in for the stock `typst` command
// (the disk world with the stock fonts plus the ones the Folder ships), and the laid-out pages read back as
// visual lines of text, and as styled runs (glyph fill and weight) where a rule's looks are checked. Also the typing
// fixtures' bundles, and an edit of one that moves its tables the way the emitter would.

use std::path::{Path, PathBuf};

use serde::Deserialize;
use typst::foundations::Bytes;
use typst::layout::{Frame, FrameItem, Point};
use typst::text::{Font, TextItem};
use typst::visualize::Paint;
use typst_layout::PagedDocument;

use crate::typst_compile::{register_asset, SourceFile};
use crate::typst_disk_world::{stock_fonts_with, DiskWorld};
use crate::typst_export_fonts::EXPORT_FONT_FILES;
use crate::typst_regions::NodeEntry;
use crate::typst_text_geometry::LeafEntry;

// ####################
// # FOLDERS
// ####################

pub fn gate_folder(name: &str) -> PathBuf {
  Path::new(env!("CARGO_MANIFEST_DIR")).join("tests").join("press-gate").join(name)
}

/// The name of the file of a preview folder naming the virtual path of its logo, which is not a source file.
const LOGO_PATH_FILE: &str = "logo-path.txt";

/// Every file under `root` as a source file at its virtual path (`/` plus its path under `root`), in path order.
pub fn source_files(root: &Path) -> Vec<SourceFile> {
  fn collect(root: &Path, directory: &Path, files: &mut Vec<SourceFile>) {
    for entry in std::fs::read_dir(directory).expect("the folder is readable") {
      let path = entry.expect("a folder entry").path();
      if path.is_dir() {
        collect(root, &path, files);
        continue;
      }
      let relative = path.strip_prefix(root).expect("a file of the folder").to_string_lossy().replace('\\', "/");
      files.push(SourceFile { path: format!("/{relative}"), text: std::fs::read_to_string(&path).expect("a file is readable") });
    }
  }
  let mut files = Vec::new();
  collect(root, root, &mut files);
  files.sort_by(|first, second| first.path.cmp(&second.path));
  files
}

/// Every source file of a preview folder (the main source and its side files), then `data` as the data file. The
/// logo the folder names is registered with the compiler from the Folder beside it.
pub fn preview_bundle(language: &str, data: String) -> Vec<SourceFile> {
  let root = gate_folder(&format!("{language}-preview"));
  let logo = std::fs::read_to_string(root.join(LOGO_PATH_FILE)).expect("the logo path is readable");
  let logo_bytes = std::fs::read(gate_folder(language).join(logo.trim_start_matches('/'))).expect("the logo is readable");
  register_asset(&logo, logo_bytes).expect("the logo registers");
  let mut files: Vec<SourceFile> = source_files(&root).into_iter().filter(|file| file.path != format!("/{LOGO_PATH_FILE}")).collect();
  files.push(SourceFile { path: "/data.json".to_string(), text: data });
  files
}

/// A copy of a gate folder in a fresh directory, to add data files inside its root.
pub fn folder_copy(folder: &str, name: &str) -> PathBuf {
  fn copy(from: &Path, to: &Path) {
    std::fs::create_dir_all(to).expect("the copy folder is created");
    for entry in std::fs::read_dir(from).expect("the folder is readable") {
      let path = entry.expect("a folder entry").path();
      let target = to.join(path.file_name().expect("a file name"));
      if path.is_dir() {
        copy(&path, &target);
      } else {
        std::fs::copy(&path, &target).expect("a file is copied");
      }
    }
  }
  let root = std::env::temp_dir().join(format!("press-gate-{}-{name}-{}", folder.replace('/', "-"), std::process::id()));
  let _ = std::fs::remove_dir_all(&root);
  copy(&gate_folder(folder), &root);
  root
}

// ####################
// # COMPILING
// ####################

/// The fonts the stock CLI embeds plus the fonts the Folder ships (what `--font-path fonts` adds).
pub fn shipped_fonts() -> Vec<Font> {
  let mut fonts = stock_fonts_with(None);
  for (_, bytes) in EXPORT_FONT_FILES {
    fonts.extend(Font::iter(Bytes::new(bytes.to_vec())));
  }
  fonts
}

/// A stock compile of the Folder at `root`: the document, or the error messages; and the warnings either way.
pub fn stock_compile(root: &Path, source: &str, inputs: &[(&str, &str)]) -> (Result<PagedDocument, Vec<String>>, Vec<String>) {
  let world = DiskWorld::new(root, source, inputs, shipped_fonts());
  let warned = typst::compile::<PagedDocument>(&world);
  let warnings = warned.warnings.iter().map(|warning| warning.message.to_string()).collect();
  let output = warned.output.map_err(|errors| errors.iter().map(|error| error.message.to_string()).collect());
  (output, warnings)
}

/// A stock compile that must succeed with no warning, its PDF written: the document.
pub fn compiled(root: &Path, source: &str, inputs: &[(&str, &str)]) -> PagedDocument {
  let (output, warnings) = stock_compile(root, source, inputs);
  let document = output.unwrap_or_else(|errors| panic!("{source} {inputs:?} compiles: {errors:?}"));
  assert!(warnings.is_empty(), "{source} {inputs:?} compiles with no warning: {warnings:?}");
  typst_pdf::pdf(&document, &typst_pdf::PdfOptions::default()).unwrap_or_else(|errors| panic!("the PDF is written: {errors:?}"));
  document
}

// ####################
// # PAGES AS TEXT
// ####################

/// One run of glyphs as laid out: where it starts and ends, its text (without the zero-width spaces a tree outline
/// carries between its parts, which only mark where it may wrap) and its looks.
#[derive(Clone, Debug)]
pub struct StyledRun {
  pub y:      f64,
  pub x:      f64,
  pub end:    f64,
  pub text:   String,
  /// The glyph fill as `#rrggbb`, or empty for a fill that is not a plain color.
  pub fill:   String,
  /// The weight the glyphs are drawn at: the `wght` axis of a variable face, else the face's own weight.
  pub weight: f32,
}

fn styled_run(text: &TextItem, at: Point) -> StyledRun {
  let info = text.font.font().info();
  let axis = |tag: &[u8; 4]| text.font.variations().0.iter().find(|(axis, _)| axis.to_bytes() == *tag).map(|(_, value)| value.0);
  let weight = axis(b"wght").unwrap_or_else(|| f32::from(info.variant.weight.to_number()));
  let fill = match &text.fill {
    Paint::Solid(color) => color.to_hex().to_string(),
    _ => String::new(),
  };
  StyledRun { y: at.y.to_pt(), x: at.x.to_pt(), end: at.x.to_pt() + text.width().to_pt(), text: text.text.as_str().replace('\u{200b}', ""), fill, weight }
}

/// Each page's runs as visual lines, top to bottom, each line's runs left to right.
pub fn styled_lines(document: &PagedDocument) -> Vec<Vec<Vec<StyledRun>>> {
  fn walk(frame: &Frame, origin: Point, out: &mut Vec<StyledRun>) {
    for (position, item) in frame.items() {
      let at = origin + *position;
      match item {
        // A group clipped to no area prints nothing (the preview's caret marker of an empty field).
        FrameItem::Group(group) if group.clip.is_some() && (group.frame.width().to_pt() <= 0.0 || group.frame.height().to_pt() <= 0.0) => {}
        FrameItem::Group(group) => walk(&group.frame, at, out),
        FrameItem::Text(text) => out.push(styled_run(text, at)),
        _ => {}
      }
    }
  }
  document
    .pages()
    .iter()
    .map(|page| {
      let mut runs = Vec::new();
      walk(&page.frame, Point::zero(), &mut runs);
      runs.sort_by(|first, second| first.y.total_cmp(&second.y));
      let mut lines: Vec<Vec<StyledRun>> = Vec::new();
      for run in runs {
        match lines.last_mut() {
          Some(line) if (run.y - line[0].y).abs() <= 1.0 => line.push(run),
          _ => lines.push(vec![run]),
        }
      }
      for line in &mut lines {
        line.sort_by(|first, second| first.x.total_cmp(&second.x));
      }
      lines
    })
    .collect()
}

/// A line's text: touching runs as one string, runs apart (table cells) with " | " between them.
pub fn line_text(line: &[StyledRun]) -> String {
  let mut text = String::new();
  let mut end = f64::NEG_INFINITY;
  for run in line {
    if !text.is_empty() && run.x - end >= 1.0 {
      text.push_str(" | ");
    }
    text.push_str(&run.text);
    end = run.end;
  }
  text
}

/// Each page's text as visual lines, top to bottom.
pub fn page_lines(document: &PagedDocument) -> Vec<Vec<String>> {
  styled_lines(document).iter().map(|lines| lines.iter().map(|line| line_text(line)).collect()).collect()
}

pub fn page_text(pages: &[Vec<String>]) -> String {
  pages.iter().map(|lines| lines.join("\n")).collect::<Vec<_>>().join("\n\n")
}

/// Where a line sits: its page and its index on the page, the first match.
pub fn find_line(pages: &[Vec<String>], wanted: impl Fn(&str) -> bool) -> Option<(usize, usize)> {
  pages.iter().enumerate().find_map(|(page, lines)| lines.iter().position(|line| wanted(line)).map(|index| (page, index)))
}

pub fn count_lines(pages: &[Vec<String>], wanted: &str) -> usize {
  pages.iter().flatten().filter(|line| line.as_str() == wanted).count()
}

pub fn assert_prints(pages: &[Vec<String>], strings: &[&str], label: &str) {
  let text = page_text(pages);
  for wanted in strings {
    assert!(text.contains(wanted), "{label} prints {wanted:?}:\n{text}");
  }
}

// ####################
// # BUNDLES
// ####################
// The typing fixtures as the frontend emits them (typingFixtures.test.ts writes tests/typing-geometry/bundles/): the
// files, the node table, and the leaf table with each leaf's model text.

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BundleLeaf {
  pub node: String,
  pub field: String,
  pub file: String,
  pub segments: Vec<(usize, usize, usize, usize, String)>,
  #[serde(default)]
  pub model_text: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Bundle {
  pub files: Vec<SourceFile>,
  pub nodes: Vec<NodeEntry>,
  pub leaves: Vec<BundleLeaf>,
}

impl Bundle {
  pub fn leaf_entries(&self) -> Vec<LeafEntry> {
    self
      .leaves
      .iter()
      .map(|leaf| LeafEntry { node: leaf.node.clone(), field: leaf.field.clone(), file: leaf.file.clone(), segments: leaf.segments.clone() })
      .collect()
  }
}

pub fn typing_folder() -> PathBuf {
  std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("tests").join("typing-geometry")
}

pub fn bundle(name: &str) -> Bundle {
  let path = typing_folder().join("bundles").join(format!("{name}.json"));
  serde_json::from_str(&std::fs::read_to_string(&path).expect("the bundle is readable")).expect("the bundle parses")
}

/// Inserts `text` into a bundle at a model offset inside a text segment of one leaf, moving every byte range and
/// segment after it the way the emitter would.
pub fn insert_text(bundle: &mut Bundle, node: &str, model_offset: usize, text: &str) {
  let leaf_index = bundle.leaves.iter().position(|leaf| leaf.node == node).expect("the leaf exists");
  let leaf = &bundle.leaves[leaf_index];
  let file_path = leaf.file.clone();
  let file = bundle.files.iter().position(|file| file.path == file_path).expect("the leaf's file is in the bundle");
  let segment = leaf.segments.iter().find(|segment| segment.4 == "text" && segment.2 <= model_offset && model_offset < segment.3).expect("a text segment holds the offset");
  let mut units = segment.2;
  let mut byte = segment.0;
  for character in bundle.files[file].text[segment.0..segment.1].chars() {
    if units >= model_offset {
      break;
    }
    units += character.len_utf16();
    byte += character.len_utf8();
  }
  bundle.files[file].text.insert_str(byte, text);
  let (bytes, added) = (text.len(), text.encode_utf16().count());
  for entry in bundle.nodes.iter_mut().filter(|entry| entry.file == file_path) {
    if entry.start > byte {
      entry.start += bytes;
    }
    if entry.end > byte {
      entry.end += bytes;
    }
  }
  for (index, leaf) in bundle.leaves.iter_mut().enumerate().filter(|(_, leaf)| leaf.file == file_path) {
    for segment in &mut leaf.segments {
      let holds = segment.0 <= byte && byte < segment.1;
      if segment.0 > byte {
        segment.0 += bytes;
      }
      if segment.1 > byte {
        segment.1 += bytes;
      }
      if index == leaf_index && (holds || segment.2 >= model_offset) {
        if !holds {
          segment.2 += added;
        }
        segment.3 += added;
      }
    }
    if index == leaf_index {
      if let Some(model) = leaf.model_text.as_mut() {
        let at = model.char_indices().scan(0, |units, (index, character)| {
          let here = *units;
          *units += character.len_utf16();
          Some((here, index))
        }).find(|(units, _)| *units == model_offset).map(|(_, index)| index).unwrap_or(model.len());
        model.insert_str(at, text);
      }
    }
  }
}
