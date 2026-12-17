use super::*;

use lopdf::{decode_text_string, dictionary};

/// A fresh empty folder under the system temp folder, unique to the test.
fn scratch_folder(name: &str) -> PathBuf {
  let stamp = SystemTime::now().duration_since(UNIX_EPOCH).map(|elapsed| elapsed.as_nanos()).unwrap_or(0);
  let folder = std::env::temp_dir().join(format!("documinter-outline-{name}-{}-{stamp}", std::process::id()));
  let _ = fs::remove_dir_all(&folder);
  fs::create_dir_all(&folder).expect("the scratch folder is created");
  folder
}

/// The 8-page export printed by the app, copied into `folder`.
fn fixture_copy(folder: &Path) -> PathBuf {
  let fixture = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests").join("pdf-outline").join("sample.pdf");
  let path = folder.join("sample.pdf");
  fs::copy(fixture, &path).expect("the fixture is copied");
  path
}

/// A minimal PDF of `page_count` A4 pages, written to `folder`.
fn generated_pdf(folder: &Path, page_count: u32) -> PathBuf {
  let mut document = Document::with_version("1.5");
  let pages_id = document.new_object_id();
  let kids: Vec<Object> = (0..page_count)
    .map(|_| Object::Reference(document.add_object(dictionary! { "Type" => "Page", "Parent" => pages_id })))
    .collect();
  document.objects.insert(
    pages_id,
    Object::Dictionary(dictionary! {
      "Type" => "Pages",
      "Kids" => kids,
      "Count" => page_count as i64,
      "MediaBox" => vec![0.into(), 0.into(), 595.into(), 842.into()],
    }),
  );
  let catalog_id = document.add_object(dictionary! { "Type" => "Catalog", "Pages" => pages_id });
  document.trailer.set("Root", catalog_id);
  let path = folder.join("generated.pdf");
  document.save(&path).expect("the generated PDF is written");
  path
}

fn page_entry(title: &str, page_index: u32) -> OutlineEntry {
  OutlineEntry { title: title.to_owned(), target: OutlineTarget::Page { page_index } }
}

fn url_entry(title: &str, href: &str) -> OutlineEntry {
  OutlineEntry { title: title.to_owned(), target: OutlineTarget::Url { href: href.to_owned() } }
}

/// The outline items of the PDF at `path`, in `/Next` order.
fn outline_items(document: &Document) -> Vec<Dictionary> {
  let catalog = document.catalog().expect("a catalog");
  let root = document.get_dictionary(catalog.get(b"Outlines").unwrap().as_reference().unwrap()).unwrap();
  let mut items = Vec::new();
  let mut cursor = root.get(b"First").and_then(Object::as_reference).ok();
  while let Some(id) = cursor {
    let item = document.get_dictionary(id).unwrap().clone();
    cursor = item.get(b"Next").and_then(Object::as_reference).ok();
    items.push(item);
  }
  items
}

fn title_of(item: &Dictionary) -> String {
  decode_text_string(item.get(b"Title").unwrap()).unwrap()
}

/// The 0-based page index a page item's destination points at.
fn destination_page_index(document: &Document, item: &Dictionary) -> u32 {
  let page_id = item.get(b"Dest").unwrap().as_array().unwrap()[0].as_reference().unwrap();
  let (number, _) = document.get_pages().into_iter().find(|(_, id)| *id == page_id).expect("the destination is a page");
  number - 1
}

fn staging_files_in(folder: &Path) -> Vec<String> {
  fs::read_dir(folder)
    .unwrap()
    .map(|entry| entry.unwrap().file_name().to_string_lossy().into_owned())
    .filter(|name| name.ends_with(".outline.tmp"))
    .collect()
}

// ####################
// # ENTRY SHAPE
// ####################

#[test]
fn entries_deserialise_from_the_frontend_shape() {
  let json = r#"[
    { "title": "1. Introduction", "target": { "type": "page", "pageIndex": 0 } },
    { "title": "Site", "target": { "type": "url", "href": "https://example.com" } }
  ]"#;
  let entries: Vec<OutlineEntry> = serde_json::from_str(json).unwrap();
  assert_eq!(entries, [page_entry("1. Introduction", 0), url_entry("Site", "https://example.com")]);
}

#[test]
fn an_unknown_target_type_does_not_deserialise() {
  let json = r#"{ "title": "Lost", "target": { "type": "anchor", "pageIndex": 0 } }"#;
  assert!(serde_json::from_str::<OutlineEntry>(json).is_err());
}

// ####################
// # PATCHED OUTLINE
// ####################

#[test]
fn each_page_entry_points_at_its_page_in_the_fixture() {
  let folder = scratch_folder("pages");
  let path = fixture_copy(&folder);
  let entries = [page_entry("1. One", 0), page_entry("2. Two", 3), page_entry("3. Three", 7)];
  add_outline(&path, &entries, 8).unwrap();

  let document = Document::load(&path).unwrap();
  assert_eq!(document.get_pages().len(), 8);
  let items = outline_items(&document);
  let pages: Vec<u32> = items.iter().map(|item| destination_page_index(&document, item)).collect();
  assert_eq!(pages, [0, 3, 7]);
  let titles: Vec<String> = items.iter().map(title_of).collect();
  assert_eq!(titles, ["1. One", "2. Two", "3. Three"]);
  let _ = fs::remove_dir_all(&folder);
}

#[test]
fn titles_are_utf16_with_a_byte_order_mark_and_keep_accents() {
  let folder = scratch_folder("accents");
  let path = fixture_copy(&folder);
  add_outline(&path, &[page_entry("1. Premi\u{e8}re partie, \u{e9}t\u{e9} \u{e0} No\u{eb}l", 0)], 8).unwrap();

  let document = Document::load(&path).unwrap();
  let items = outline_items(&document);
  let raw = items[0].get(b"Title").unwrap().as_str().unwrap();
  assert_eq!(&raw[..2], [0xFE, 0xFF]);
  assert_eq!(title_of(&items[0]), "1. Premi\u{e8}re partie, \u{e9}t\u{e9} \u{e0} No\u{eb}l");
  let _ = fs::remove_dir_all(&folder);
}

#[test]
fn a_url_entry_becomes_a_uri_action() {
  let folder = scratch_folder("uri");
  let path = fixture_copy(&folder);
  add_outline(&path, &[url_entry("Site", "https://example.com/docs?page=2")], 8).unwrap();

  let document = Document::load(&path).unwrap();
  let items = outline_items(&document);
  assert!(items[0].get(b"Dest").is_err());
  let action = items[0].get(b"A").unwrap().as_dict().unwrap();
  assert_eq!(action.get(b"S").unwrap().as_name().unwrap(), b"URI");
  assert_eq!(action.get(b"URI").unwrap().as_str().unwrap(), b"https://example.com/docs?page=2");
  let _ = fs::remove_dir_all(&folder);
}

#[test]
fn a_url_outside_ascii_is_percent_encoded() {
  assert_eq!(uri_bytes("https://example.com/caf\u{e9} menu"), b"https://example.com/caf%C3%A9%20menu");
}

#[test]
fn a_page_destination_lands_at_the_top_of_the_page() {
  let folder = scratch_folder("top");
  let path = generated_pdf(&folder, 2);
  add_outline(&path, &[page_entry("Second", 1)], 2).unwrap();

  let document = Document::load(&path).unwrap();
  let items = outline_items(&document);
  let destination = items[0].get(b"Dest").unwrap().as_array().unwrap();
  assert_eq!(destination[1].as_name().unwrap(), b"XYZ");
  assert_eq!(destination[2], Object::Null);
  assert_eq!(destination[3].as_float_f64().unwrap(), 842.0);
  assert_eq!(destination[4], Object::Null);
  let _ = fs::remove_dir_all(&folder);
}

#[test]
fn the_outline_is_flat_and_opens_with_the_document() {
  let folder = scratch_folder("flat");
  let path = generated_pdf(&folder, 3);
  add_outline(&path, &[page_entry("A", 0), url_entry("B", "https://example.com"), page_entry("C", 2)], 3).unwrap();

  let document = Document::load(&path).unwrap();
  let catalog = document.catalog().unwrap();
  assert_eq!(catalog.get(b"PageMode").unwrap().as_name().unwrap(), b"UseOutlines");
  let root = document.get_dictionary(catalog.get(b"Outlines").unwrap().as_reference().unwrap()).unwrap();
  assert_eq!(root.get(b"Count").unwrap().as_i64().unwrap(), 3);
  let items = outline_items(&document);
  assert_eq!(items.len(), 3);
  assert!(items.iter().all(|item| item.get(b"First").is_err()));
  let _ = fs::remove_dir_all(&folder);
}

#[test]
fn an_existing_outline_is_replaced() {
  let folder = scratch_folder("replace");
  let path = generated_pdf(&folder, 3);
  add_outline(&path, &[page_entry("Old one", 0), page_entry("Old two", 1)], 3).unwrap();
  let first_pass = Document::load(&path).unwrap();
  let old_root = first_pass.catalog().unwrap().get(b"Outlines").unwrap().as_reference().unwrap();
  let old_first = first_pass.get_dictionary(old_root).unwrap().get(b"First").unwrap().as_reference().unwrap();

  add_outline(&path, &[page_entry("New", 2)], 3).unwrap();
  let document = Document::load(&path).unwrap();
  let titles: Vec<String> = outline_items(&document).iter().map(title_of).collect();
  assert_eq!(titles, ["New"]);
  assert!(document.get_dictionary(old_root).is_err());
  assert!(document.get_dictionary(old_first).is_err());
  let _ = fs::remove_dir_all(&folder);
}

// ####################
// # REFUSALS
// ####################

#[test]
fn a_page_count_mismatch_refuses_and_leaves_the_file_byte_identical() {
  let folder = scratch_folder("mismatch");
  let path = fixture_copy(&folder);
  let before = fs::read(&path).unwrap();
  let result = add_outline(&path, &[page_entry("1. One", 0)], 7);
  assert!(matches!(result, Err(OutlineError::PageCountMismatch { expected: 7, found: 8 })));
  assert_eq!(fs::read(&path).unwrap(), before);
  assert!(staging_files_in(&folder).is_empty());
  let _ = fs::remove_dir_all(&folder);
}

#[test]
fn a_trailing_blank_page_refuses_with_a_mismatch() {
  let folder = scratch_folder("trailing");
  let path = fixture_copy(&folder);
  let mut document = Document::load(&path).unwrap();
  let pages_id = document.catalog().unwrap().get(b"Pages").unwrap().as_reference().unwrap();
  let blank_id = document.add_object(dictionary! { "Type" => "Page", "Parent" => pages_id });
  let pages = document.get_object_mut(pages_id).unwrap().as_dict_mut().unwrap();
  let count = pages.get(b"Count").unwrap().as_i64().unwrap();
  pages.get_mut(b"Kids").unwrap().as_array_mut().unwrap().push(Object::Reference(blank_id));
  pages.set("Count", count + 1);
  document.save(&path).unwrap();
  let before = fs::read(&path).unwrap();

  let result = add_outline(&path, &[page_entry("1. One", 0)], 8);
  assert!(matches!(result, Err(OutlineError::PageCountMismatch { expected: 8, found: 9 })));
  assert_eq!(fs::read(&path).unwrap(), before);
  let _ = fs::remove_dir_all(&folder);
}

#[test]
fn a_file_that_is_not_a_pdf_refuses_and_stays_byte_identical() {
  let folder = scratch_folder("garbage");
  let path = folder.join("garbage.pdf");
  fs::write(&path, b"not a pdf at all\n\x00\x01\x02").unwrap();
  let before = fs::read(&path).unwrap();
  let result = add_outline(&path, &[page_entry("1. One", 0)], 1);
  assert!(matches!(result, Err(OutlineError::Unreadable(_))));
  assert_eq!(fs::read(&path).unwrap(), before);
  assert!(staging_files_in(&folder).is_empty());
  let _ = fs::remove_dir_all(&folder);
}

#[test]
fn a_missing_file_refuses_as_unreadable() {
  let folder = scratch_folder("missing");
  let result = add_outline(&folder.join("absent.pdf"), &[page_entry("1. One", 0)], 1);
  assert!(matches!(result, Err(OutlineError::Unreadable(_))));
  let _ = fs::remove_dir_all(&folder);
}

#[test]
fn an_entry_past_the_last_page_refuses() {
  let folder = scratch_folder("range");
  let path = generated_pdf(&folder, 2);
  let before = fs::read(&path).unwrap();
  let result = add_outline(&path, &[page_entry("A", 0), page_entry("B", 2)], 2);
  assert!(matches!(result, Err(OutlineError::PageOutOfRange { page: 2, pages: 2 })));
  assert_eq!(fs::read(&path).unwrap(), before);
  let _ = fs::remove_dir_all(&folder);
}

#[test]
fn an_empty_list_leaves_the_file_untouched() {
  let folder = scratch_folder("empty");
  let path = fixture_copy(&folder);
  let before = fs::read(&path).unwrap();
  add_outline(&path, &[], 99).unwrap();
  assert_eq!(fs::read(&path).unwrap(), before);
  let _ = fs::remove_dir_all(&folder);
}

// ####################
// # FILE SWAP
// ####################

#[test]
fn a_successful_patch_leaves_no_staging_file() {
  let folder = scratch_folder("staging");
  let path = fixture_copy(&folder);
  add_outline(&path, &[page_entry("1. One", 0)], 8).unwrap();
  assert!(staging_files_in(&folder).is_empty());
  let names: Vec<String> = fs::read_dir(&folder).unwrap().map(|entry| entry.unwrap().file_name().to_string_lossy().into_owned()).collect();
  assert_eq!(names, ["sample.pdf"]);
  let _ = fs::remove_dir_all(&folder);
}

// A read-only target refuses the rename on Windows, the one platform the PDF print path runs on.
#[cfg(windows)]
#[test]
fn a_failed_swap_keeps_the_original_and_removes_the_staging_file() {
  let folder = scratch_folder("locked");
  let path = fixture_copy(&folder);
  let before = fs::read(&path).unwrap();
  let mut permissions = fs::metadata(&path).unwrap().permissions();
  permissions.set_readonly(true);
  fs::set_permissions(&path, permissions.clone()).unwrap();

  let result = add_outline(&path, &[page_entry("1. One", 0)], 8);

  #[allow(clippy::permissions_set_readonly_false)]
  permissions.set_readonly(false);
  fs::set_permissions(&path, permissions).unwrap();
  assert!(matches!(result, Err(OutlineError::Write(_))));
  assert_eq!(fs::read(&path).unwrap(), before);
  assert!(staging_files_in(&folder).is_empty());
  let _ = fs::remove_dir_all(&folder);
}

#[test]
fn the_command_path_writes_the_outline_and_reports_nothing() {
  let folder = scratch_folder("command-ok");
  let path = fixture_copy(&folder);
  let reason = apply_outline(&path, vec![page_entry("1. One", 0), page_entry("2. Two", 3)], 8);
  assert_eq!(reason, None);
  let document = Document::load(&path).unwrap();
  assert_eq!(outline_items(&document).len(), 2);
  let _ = fs::remove_dir_all(&folder);
}

#[test]
fn the_command_path_reports_a_mismatch_and_keeps_the_file() {
  let folder = scratch_folder("command-mismatch");
  let path = fixture_copy(&folder);
  let before = fs::read(&path).unwrap();
  let reason = apply_outline(&path, vec![page_entry("1. One", 0)], 7);
  assert!(reason.is_some());
  assert_eq!(fs::read(&path).unwrap(), before);
  let _ = fs::remove_dir_all(&folder);
}

#[test]
fn the_command_path_with_no_outline_leaves_the_file_alone() {
  let folder = scratch_folder("command-empty");
  let path = fixture_copy(&folder);
  let before = fs::read(&path).unwrap();
  assert_eq!(apply_outline(&path, Vec::new(), 0), None);
  assert_eq!(fs::read(&path).unwrap(), before);
  let _ = fs::remove_dir_all(&folder);
}

#[test]
fn only_web_and_mail_addresses_survive_the_command_path() {
  let folder = scratch_folder("command-schemes");
  let path = fixture_copy(&folder);
  let entries = vec![
    url_entry("web", "https://example.com/a"),
    url_entry("plain", "HTTP://example.com"),
    url_entry("mail", "mailto:someone@example.com"),
    url_entry("script", "javascript:alert(1)"),
    url_entry("file", "file:///C:/secret.txt"),
    url_entry("data", "data:text/html,hi"),
    url_entry("relative", "/local/page"),
    page_entry("1. One", 0),
  ];
  assert_eq!(apply_outline(&path, entries, 8), None);
  let document = Document::load(&path).unwrap();
  let titles: Vec<String> = outline_items(&document).iter().map(title_of).collect();
  assert_eq!(titles, vec!["web", "plain", "mail", "1. One"]);
  let _ = fs::remove_dir_all(&folder);
}
