// The contents pass test, native half. contentsGate.test.ts writes each table of contents as a Single .typ, some as the
// preview bundle and one as a Folder. The entries, their pages and colors, their links and the PDF's bookmarks are read
// back, then the boxes and the text geometry: an entry carries its heading's source spans, and belongs to the table of
// contents alone.

use lopdf::{decode_text_string, Dictionary, Document, Object};
use typst_layout::PagedDocument;

use crate::typst_compile::compile_bundle_with_sources_for_tests;
use crate::typst_gate_support::{compiled, gate_folder, line_text, page_lines, styled_lines, Bundle, StyledRun};
use crate::typst_pages::visual_hash;
use crate::typst_regions::{node_regions, ClickRegion, NodeTable, RegionCache};
use crate::typst_text_geometry::{text_geometry, FieldGeometry, GeometryCache, LeafTable};

const ENTRIES: [&str; 7] = ["1 | Summary | 1", "2 | Method | 2", "2.1 | Instruments | 2", "2.1.1 | Thermal camera | 2", "3 | Results at Les Tilleuls | 3", "3.1 | Building A | 4", "3.2 | Building B | 4"];

fn document(name: &str) -> PagedDocument {
  compiled(&gate_folder("contents"), &format!("{name}.typ"), &[])
}

/// The first `count` lines of page one from the one reading `title`, the title itself first.
fn contents_lines(document: &PagedDocument, title: &str, count: usize) -> Vec<Vec<StyledRun>> {
  let lines = styled_lines(document).swap_remove(0);
  let start = lines.iter().position(|line| joined(line) == title).unwrap_or_else(|| panic!("{title} prints"));
  lines.into_iter().skip(start).take(count).collect()
}

fn joined(line: &[StyledRun]) -> String {
  line.iter().map(|run| run.text.as_str()).collect::<String>().replace('\u{2060}', "").trim().to_string()
}

/// A line of the contents as its number, its text and its page.
fn entry(line: &[StyledRun]) -> String {
  let text = line_text(line).replace('\u{2060}', "");
  text.split(" | ").map(str::trim).filter(|part| !part.is_empty()).collect::<Vec<_>>().join(" | ")
}

/// The PDF's bookmarks at any depth, in order, and how many links its pages hold.
fn bookmarks_and_links(document: &PagedDocument) -> (Vec<String>, usize) {
  fn walk(pdf: &Document, first: Option<lopdf::ObjectId>, out: &mut Vec<String>) {
    let mut cursor = first;
    while let Some(id) = cursor {
      let item: &Dictionary = pdf.get_dictionary(id).expect("a bookmark");
      out.push(decode_text_string(item.get(b"Title").expect("a title")).expect("the title decodes"));
      walk(pdf, item.get(b"First").and_then(Object::as_reference).ok(), out);
      cursor = item.get(b"Next").and_then(Object::as_reference).ok();
    }
  }
  let bytes = typst_pdf::pdf(document, &typst_pdf::PdfOptions::default()).expect("the PDF is written");
  let pdf = Document::load_mem(&bytes).expect("the PDF loads");
  let root = pdf.catalog().expect("a catalog").get(b"Outlines").and_then(Object::as_reference).expect("bookmarks");
  let mut titles = Vec::new();
  walk(&pdf, pdf.get_dictionary(root).expect("the bookmarks").get(b"First").and_then(Object::as_reference).ok(), &mut titles);
  let links = pdf
    .get_pages()
    .values()
    .map(|&page| pdf.get_page_annotations(page).map_or(0, |annotations| annotations.iter().filter(|annotation| annotation.has(b"Dest") || annotation.has(b"A")).count()))
    .sum();
  (titles, links)
}

#[test]
fn lists_every_printed_heading_with_its_page() {
  for name in ["report", "folder/report"] {
    let report = document(name);
    let lines = contents_lines(&report, "Contents", 9);
    assert_eq!(lines[1..8].iter().map(|line| entry(line)).collect::<Vec<_>>(), ENTRIES, "{name}");
    // Hidden, blank and page template headings are not listed, nor the document title.
    assert_eq!(joined(&lines[8]), "1 Summary", "{name}");
  }
}

#[test]
fn an_entry_follows_its_renamed_heading() {
  let lines = contents_lines(&document("renamed"), "Contents", 3);
  assert_eq!(entry(&lines[2]), "2 | How it was measured | 2");
}

#[test]
fn lists_down_to_the_level_set_under_its_own_title() {
  let lines = contents_lines(&document("levels"), "In this report", 7);
  let listed: Vec<String> = lines[1..].iter().map(|line| entry(line)).collect();
  assert_eq!(listed, ["1 | Summary | 1", "2 | Method | 2", "2.1 | Instruments | 2", "3 | Results at Les Tilleuls | 3", "3.1 | Building A | 4", "3.2 | Building B | 4"]);
}

#[test]
fn entries_print_in_the_body_color_and_the_title_as_a_level_one_heading() {
  let lines = contents_lines(&document("report"), "Contents", 8);
  // Neither the accent of a link nor a heading's own blue.
  let strays: Vec<&StyledRun> = lines[1..].iter().flatten().filter(|run| run.fill != "#374151").collect();
  assert!(strays.is_empty(), "{strays:?}");
  let french = contents_lines(&document("french"), "Table des mati\u{e8}res", 4);
  assert!(french[0].iter().all(|run| run.fill == "#7f1d1d"));
  assert!(french[1..].iter().flatten().all(|run| run.fill == "#1f2a44"));
  // A level the numbering skips starts where its indent puts it, with no gap for a number.
  assert_eq!([entry(&french[1]), entry(&french[2])], ["1. | First chapter | 1", "A part | 1"]);
}

#[test]
fn a_document_with_no_heading_prints_the_title_alone() {
  assert_eq!(page_lines(&document("no-headings"))[0][0], "Contents");
  assert_eq!(page_lines(&document("no-headings"))[0].len(), 2);
  assert_eq!(page_lines(&document("nothing"))[0].len(), 1);
  assert_eq!(entry(&styled_lines(&document("untitled"))[0][0]), "1. | First chapter | 1");
}

#[test]
fn each_entry_links_to_its_heading_and_the_bookmarks_stay_the_headings() {
  let (bookmarks, links) = bookmarks_and_links(&document("report"));
  assert_eq!(links, ENTRIES.len());
  let ends = |text: &str| bookmarks.iter().filter(|bookmark| bookmark.ends_with(text)).count();
  assert_eq!([ends("Contents"), ends("Method"), ends("Building B"), ends("Running head")], [0, 1, 1, 4], "{bookmarks:?}");
}

// ####################
// # THE CLICK MAP
// ####################

fn walked(name: &str) -> (Vec<ClickRegion>, Vec<FieldGeometry>) {
  let path = gate_folder("contents").join(format!("{name}.json"));
  let bundle: Bundle = serde_json::from_str(&std::fs::read_to_string(path).expect("the bundle is readable")).expect("the bundle parses");
  let (document, sources) = compile_bundle_with_sources_for_tests(&bundle.files).unwrap_or_else(|errors| panic!("{name} compiles: {errors:?}"));
  let hashes: Vec<u128> = document.pages().iter().map(visual_hash).collect();
  let nodes = NodeTable::new(bundle.nodes.clone());
  let (regions, _) = node_regions(&document, &sources, &nodes, &hashes, &mut RegionCache::default());
  let (fields, _) = text_geometry(&document, &sources, &nodes, &LeafTable::new(bundle.leaf_entries()), &hashes, &mut GeometryCache::default());
  (regions, fields)
}

fn boxes<'a>(regions: &'a [ClickRegion], id: &str) -> Vec<&'a ClickRegion> {
  regions.iter().filter(|region| region.id == id).collect()
}

#[test]
fn the_contents_own_their_entries_and_a_heading_keeps_one_box() {
  for name in ["report", "renamed"] {
    let (regions, fields) = walked(name);
    let contents = boxes(&regions, "toc");
    assert_eq!(contents.len(), 1, "{name}");
    assert!(contents[0].page == 0 && contents[0].height > 100.0, "{name}: {}", contents[0].height);
    for (id, page) in [("summary", 0), ("method", 1), ("instruments", 1), ("camera", 1), ("site", 2)] {
      let own = boxes(&regions, id);
      assert_eq!(own.iter().map(|region| region.page).collect::<Vec<_>>(), [page], "{name}: {id}");
      assert!(page > 0 || own[0].y >= contents[0].y + contents[0].height, "{name}: {id} lies under the contents");
      let printed: Vec<usize> = fields.iter().filter(|field| field.node == id).map(|field| field.page).collect();
      assert_eq!(printed, [page], "{name}: {id} has the lines of its own print alone");
    }
    // The headings of a Repeat keep a box per copy, on the page they print on.
    assert!(boxes(&regions, "building").iter().all(|region| region.page == 3), "{name}");
  }
}

#[test]
fn the_box_is_the_width_set_and_stays_where_nothing_is_listed() {
  let (narrow, _) = walked("narrow");
  let (nothing, _) = walked("nothing");
  let (half, whole) = (boxes(&narrow, "toc")[0].width, boxes(&nothing, "toc")[0].width);
  assert!((half * 2.0 - whole).abs() < 0.05, "{half} {whole}");
  assert!(boxes(&nothing, "toc")[0].height > 5.0);
}
