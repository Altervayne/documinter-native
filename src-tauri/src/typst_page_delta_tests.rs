use std::time::Instant;

use super::*;
use crate::typst_compile::{compile_bundle_with_sources_for_tests, compile_preview_in, preview_response_body, PreviewRequest, SourceFile, TypstCompileResult};
use crate::typst_gate_support::{bundle, insert_text, Bundle};
use crate::typst_pages::{visual_hash, PageDescriptor};
use crate::typst_preview_session::{splice_between, FileUpdate, PreviewSessions};
use crate::typst_regions::NodeEntry;

// ####################
// # HELPERS
// ####################

fn full_files(files: &[SourceFile]) -> Vec<FileUpdate> {
  files.iter().map(|file| FileUpdate { path: file.path.clone(), version: 1, text: Some(file.text.clone()), splice: None }).collect()
}

/// Every file of `after` as a splice of the same file in `before`, version 1 to `version`.
fn spliced_files(before: &[SourceFile], after: &[SourceFile], version: u64) -> Vec<FileUpdate> {
  after
    .iter()
    .map(|file| {
      let old = before.iter().find(|old| old.path == file.path).expect("the file was sent before");
      splice_between(&file.path, version - 1, version, &old.text, &file.text)
    })
    .collect()
}

fn request(bundle: &Bundle, files: Vec<FileUpdate>, held: Vec<String>) -> PreviewRequest {
  PreviewRequest { session: "tab".to_string(), files, nodes: bundle.nodes.clone(), leaves: Some(bundle.leaf_entries()), priority_page: None, held }
}

/// What the frontend holds once a result is merged: the data of every key it was sent.
fn merge(held: &mut HashMap<String, PageData>, result: &TypstCompileResult<PageDescriptor>) {
  for data in &result.page_data {
    held.insert(data.key.clone(), data.clone());
  }
}

/// A result's boxes and fields laid out from what the frontend holds, each on its page.
fn laid_out(result: &TypstCompileResult<PageDescriptor>, held: &HashMap<String, PageData>) -> (Vec<ClickRegion>, Vec<FieldGeometry>) {
  let (mut regions, mut fields) = (Vec::new(), Vec::new());
  for (index, key) in result.page_keys.iter().enumerate() {
    let data = held.get(key).unwrap_or_else(|| panic!("page {index} names a key the frontend was never sent"));
    regions.extend(data.regions.iter().cloned().map(|region| ClickRegion { page: index, ..region }));
    fields.extend(data.geometry.iter().flatten().cloned().map(|field| FieldGeometry { page: index, ..field }));
  }
  (regions, fields)
}

fn cold(bundle: &Bundle) -> (TypstCompileResult<PageDescriptor>, HashMap<String, PageData>) {
  let result = compile_preview_in(&PreviewSessions::default(), request(bundle, full_files(&bundle.files), Vec::new()));
  assert!(result.ok, "{:?}", result.errors);
  let mut held = HashMap::new();
  merge(&mut held, &result);
  (result, held)
}

// ####################
// # DELTA
// ####################

#[test]
fn sends_only_the_pages_an_edit_changed_and_merges_into_a_full_compile() {
  let original = bundle("memoir-20");
  let sessions = PreviewSessions::default();
  let first = compile_preview_in(&sessions, request(&original, full_files(&original.files), Vec::new()));
  assert!(first.ok, "{:?}", first.errors);
  assert_eq!(first.page_data.len(), first.page_keys.iter().collect::<HashSet<_>>().len(), "a cold compile sends every key once");
  let mut held = HashMap::new();
  merge(&mut held, &first);

  let mut edited = original.clone();
  insert_text(&mut edited, "chapter-1-p3", 12, "typed ");
  let delta = compile_preview_in(&sessions, request(&edited, spliced_files(&original.files, &edited.files, 2), held.keys().cloned().collect()));
  assert!(delta.ok, "{:?}", delta.errors);
  assert!((1..=4).contains(&delta.page_data.len()), "{} pages sent of {}", delta.page_data.len(), delta.page_keys.len());
  merge(&mut held, &delta);

  let (whole, whole_held) = cold(&edited);
  assert_eq!(delta.pages, whole.pages, "the same pages");
  assert_eq!(delta.page_keys, whole.page_keys, "the same keys");
  assert_eq!(laid_out(&delta, &held), laid_out(&whole, &whole_held), "the merged boxes and fields are a full compile's");
}

#[test]
fn sends_a_key_two_pages_share_once_and_lays_it_on_both() {
  let text = "#set page(width: 120pt, height: 80pt)\nSame.\n#pagebreak()\nSame.";
  let files = vec![SourceFile { path: "/main.typ".to_string(), text: text.to_string() }];
  let bundle = Bundle { files, nodes: Vec::new(), leaves: Vec::new() };
  let (result, held) = cold(&bundle);
  assert_eq!(result.page_keys.len(), 2);
  assert_eq!(result.page_keys[0], result.page_keys[1], "two pages carrying the same data share a key");
  assert_eq!(result.page_data.len(), 1, "the shared key is sent once");
  assert_eq!(laid_out(&result, &held).0, Vec::new());
}

#[test]
fn names_two_pages_apart_when_their_boxes_differ() {
  let text = "#set page(width: 120pt, height: 80pt)\nSame.\n#pagebreak()\nSame.";
  let first = text.find("Same.").expect("the first paragraph");
  let second = text.rfind("Same.").expect("the second paragraph");
  let node = |id: &str, start: usize| NodeEntry {
    id: id.to_string(),
    file: "/main.typ".to_string(),
    start,
    end: start + 5,
    anchor: None,
    atom: false,
    measures_overflow: false,
    repeat: false,
  };
  let files = vec![SourceFile { path: "/main.typ".to_string(), text: text.to_string() }];
  let bundle = Bundle { files, nodes: vec![node("first", first), node("second", second)], leaves: Vec::new() };
  let (result, held) = cold(&bundle);
  assert_ne!(result.page_keys[0], result.page_keys[1], "the same look holding other nodes is other data");
  let ids: Vec<(String, usize)> = laid_out(&result, &held).0.into_iter().map(|region| (region.id, region.page)).collect();
  assert_eq!(ids, vec![("first".to_string(), 0), ("second".to_string(), 1)]);
}

#[test]
fn names_a_page_with_its_fields_apart_from_the_same_page_without() {
  let letter = bundle("letter");
  let (with_fields, _) = cold(&letter);
  let without = compile_preview_in(&PreviewSessions::default(), PreviewRequest { leaves: None, ..request(&letter, full_files(&letter.files), Vec::new()) });
  assert!(without.ok && without.page_data.iter().all(|data| data.geometry.is_none()));
  assert!(with_fields.page_data.iter().all(|data| data.geometry.is_some()));
  assert!(with_fields.page_keys.iter().zip(&without.page_keys).all(|(left, right)| left != right));
}

#[test]
fn keeps_only_the_pages_of_the_document_last_compiled() {
  let (long, long_sources) = compile_bundle_with_sources_for_tests(&bundle("memoir-20").files).expect("the memoir compiles");
  let memoir = bundle("memoir-20");
  let letter = bundle("letter");
  let mut caches = WalkCaches::default();
  let delta_of = |document: &PagedDocument, sources: &HashMap<FileId, Source>, bundle: &Bundle, caches: &mut WalkCaches| {
    let hashes: Vec<u128> = document.pages().iter().map(visual_hash).collect();
    let (nodes, leaves) = (NodeTable::new(bundle.nodes.clone()), LeafTable::new(bundle.leaf_entries()));
    page_delta(document, sources, &nodes, Some(&leaves), &hashes, caches, &HashSet::new())
  };
  delta_of(&long, &long_sources, &memoir, &mut caches);
  assert_eq!(caches.regions.page_count(), caches.geometry.page_count());
  assert!(caches.geometry.page_count() >= 15, "the memoir's pages are kept");
  let (short, short_sources) = compile_bundle_with_sources_for_tests(&letter.files).expect("the letter compiles");
  delta_of(&short, &short_sources, &letter, &mut caches);
  assert!(caches.regions.page_count() <= short.pages().len() && caches.geometry.page_count() <= short.pages().len(), "the memoir's pages are gone");
}

// ####################
// # COST
// ####################

fn percentiles(mut values: Vec<f64>) -> (f64, f64) {
  values.sort_by(f64::total_cmp);
  let at = |rank: f64| values[((rank * values.len() as f64).ceil() as usize).clamp(1, values.len()) - 1];
  (at(0.5), at(0.95))
}

/// The request as the frontend serializes it, for its size.
fn request_json(bundle: &Bundle, files: &[FileUpdate], held: &[String]) -> Vec<u8> {
  let files: Vec<serde_json::Value> = files
    .iter()
    .map(|file| match (&file.text, &file.splice) {
      (Some(text), _) => serde_json::json!({ "path": file.path, "version": file.version, "text": text }),
      (None, Some(splice)) => serde_json::json!({
        "path": file.path, "version": file.version,
        "splice": { "base": splice.base, "start": splice.start, "end": splice.end, "insert": splice.insert, "length": splice.length, "check": splice.check },
      }),
      (None, None) => serde_json::json!({ "path": file.path }),
    })
    .collect();
  let nodes: Vec<serde_json::Value> =
    bundle.nodes.iter().map(|node| serde_json::json!({ "id": node.id, "file": node.file, "start": node.start, "end": node.end })).collect();
  let leaves: Vec<serde_json::Value> = bundle
    .leaves
    .iter()
    .map(|leaf| serde_json::json!({ "node": leaf.node, "field": leaf.field, "file": leaf.file, "segments": leaf.segments }))
    .collect();
  serde_json::to_vec(&serde_json::json!({ "session": "tab", "files": files, "nodes": nodes, "leaves": leaves, "held": held })).expect("the request serializes")
}

/// One keystroke's round trip through the command, before and after the delta: 40 one-letter inserts in a paragraph
/// of the 100-page memoir, the first 10 dropped. "Full" sends every text and holds nothing, as every compile did
/// before; "delta" sends splices and the keys it holds. Rust time runs from the request's bytes to the response's.
/// `cargo test --release --lib -- --ignored --nocapture measures_a_keystroke_round_trip`.
#[test]
#[ignore]
fn measures_a_keystroke_round_trip() {
  let original = bundle("memoir-100");
  for delta in [false, true] {
    let sessions = PreviewSessions::default();
    let mut bundle = original.clone();
    let first = compile_preview_in(&sessions, request(&bundle, full_files(&bundle.files), Vec::new()));
    let mut held: HashSet<String> = first.page_data.iter().map(|data| data.key.clone()).collect();
    let (mut request_bytes, mut response_bytes, mut rust, mut pages_sent) = (Vec::new(), Vec::new(), Vec::new(), Vec::new());
    for keystroke in 0..40_u64 {
      let before = bundle.files.clone();
      insert_text(&mut bundle, "chapter-1-p3", 12 + keystroke as usize, "a");
      let (files, held_now) = if delta {
        (spliced_files(&before, &bundle.files, keystroke + 2), held.iter().cloned().collect::<Vec<_>>())
      } else {
        (full_files(&bundle.files), Vec::new())
      };
      let body = request_json(&bundle, &files, &held_now);
      let started = Instant::now();
      let parsed: PreviewRequest = serde_json::from_slice(&body).expect("the request parses");
      let result = compile_preview_in(&sessions, parsed);
      let response = preview_response_body(&result).expect("the body builds");
      let elapsed = started.elapsed().as_secs_f64() * 1000.0;
      assert!(result.ok, "{:?}", result.errors);
      held.extend(result.page_data.iter().map(|data| data.key.clone()));
      held.retain(|key| result.page_keys.contains(key));
      if keystroke >= 10 {
        request_bytes.push(body.len() as f64);
        response_bytes.push(response.len() as f64);
        rust.push(elapsed);
        pages_sent.push(result.page_data.len() as f64);
      }
    }
    let ((request, _), (response, _), rust, (sent, _)) = (percentiles(request_bytes), percentiles(response_bytes), percentiles(rust), percentiles(pages_sent));
    println!(
      "memoir-100, {}: request {:.1} KB, response {:.1} KB, pages sent {sent}, Rust p50 {:.2} p95 {:.2} ms",
      if delta { "delta" } else { "full" },
      request / 1024.0,
      response / 1024.0,
      rust.0,
      rust.1,
    );
  }
}
