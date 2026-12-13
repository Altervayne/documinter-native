use std::time::Instant;

use super::*;
use crate::typst_compile::{compile_bundle_with_sources_for_tests, compile_preview_in, preview_response_body, PreviewRequest, SourceFile, TypstCompileResult};
use crate::typst_gate_support::{bundle, insert_text, Bundle};
use crate::typst_pages::{visual_hash, PageDescriptor, VisualHashCache};
use crate::typst_preview_session::{splice_between, ByteEdit, FileUpdate, PreviewSessions, Splice};
use crate::typst_regions::NodeEntry;
use crate::typst_text_geometry::LeafEntry;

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

/// What the frontend holds: the data of every page key and every field key it was sent.
#[derive(Default)]
struct Held {
  pages: HashMap<String, PageData>,
  fields: HashMap<String, FieldGeometry>,
}

impl Held {
  fn merge(&mut self, result: &TypstCompileResult<PageDescriptor>) {
    for data in &result.page_data {
      self.pages.insert(data.key.clone(), data.clone());
    }
    for data in &result.field_data {
      self.fields.insert(data.key.clone(), data.geometry.clone());
    }
  }

  /// Drops what the result no longer shows, as the frontend does.
  fn keep_shown(&mut self, result: &TypstCompileResult<PageDescriptor>) {
    self.pages.retain(|key, _| result.page_keys.contains(key));
    let shown: HashSet<&String> = self.pages.values().flat_map(|data| data.fields.iter().flatten()).collect();
    let shown: HashSet<String> = shown.into_iter().cloned().collect();
    self.fields.retain(|key, _| shown.contains(key));
  }

  /// A result's boxes and fields laid out from what the frontend holds, each on its page.
  fn laid_out(&self, result: &TypstCompileResult<PageDescriptor>) -> (Vec<ClickRegion>, Vec<FieldGeometry>) {
    let (mut regions, mut fields) = (Vec::new(), Vec::new());
    for (index, key) in result.page_keys.iter().enumerate() {
      let data = self.pages.get(key).unwrap_or_else(|| panic!("page {index} names a key the frontend was never sent"));
      regions.extend(data.regions.iter().cloned().map(|region| ClickRegion { page: index, ..region }));
      for field_key in data.fields.iter().flatten() {
        let field = self.fields.get(field_key).unwrap_or_else(|| panic!("page {index} names a field the frontend was never sent"));
        fields.push(FieldGeometry { page: index, ..field.clone() });
      }
    }
    (regions, fields)
  }

  fn page_keys(&self) -> Vec<String> {
    self.pages.keys().cloned().collect()
  }

  fn field_keys(&self) -> Vec<String> {
    self.fields.keys().cloned().collect()
  }
}

fn request(bundle: &Bundle, files: Vec<FileUpdate>, held: &Held) -> PreviewRequest {
  PreviewRequest {
    session: "tab".to_string(),
    files,
    nodes: bundle.nodes.clone(),
    leaves: Some(bundle.leaf_entries()),
    held: held.page_keys(),
    held_fields: held.field_keys(),
    ..PreviewRequest::default()
  }
}

fn cold(bundle: &Bundle) -> (TypstCompileResult<PageDescriptor>, Held) {
  let result = compile_preview_in(&PreviewSessions::default(), request(bundle, full_files(&bundle.files), &Held::default()));
  assert!(result.ok, "{:?}", result.errors);
  let mut held = Held::default();
  held.merge(&result);
  (result, held)
}

// ####################
// # DELTA
// ####################

#[test]
fn sends_only_the_pages_an_edit_changed_and_merges_into_a_full_compile() {
  let original = bundle("memoir-20");
  let sessions = PreviewSessions::default();
  let first = compile_preview_in(&sessions, request(&original, full_files(&original.files), &Held::default()));
  assert!(first.ok, "{:?}", first.errors);
  assert_eq!(first.page_data.len(), first.page_keys.iter().collect::<HashSet<_>>().len(), "a cold compile sends every key once");
  let mut held = Held::default();
  held.merge(&first);

  let mut edited = original.clone();
  insert_text(&mut edited, "chapter-1-p3", 12, "typed ");
  let delta = compile_preview_in(&sessions, request(&edited, spliced_files(&original.files, &edited.files, 2), &held));
  assert!(delta.ok, "{:?}", delta.errors);
  assert!((1..=4).contains(&delta.page_data.len()), "{} pages sent of {}", delta.page_data.len(), delta.page_keys.len());
  // The paragraph runs from the first page onto the second: its two halves are the only fields sent.
  let sent: Vec<&str> = delta.field_data.iter().map(|data| data.geometry.node.as_str()).collect();
  assert_eq!(sent, vec!["chapter-1-p3", "chapter-1-p3"]);
  held.merge(&delta);

  let (whole, whole_held) = cold(&edited);
  assert_eq!(delta.pages, whole.pages, "the same pages");
  assert_eq!(delta.page_keys, whole.page_keys, "the same keys");
  assert_eq!(held.laid_out(&delta), whole_held.laid_out(&whole), "the merged boxes and fields are a full compile's");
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
  assert_eq!(held.laid_out(&result).0, Vec::new());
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
  let ids: Vec<(String, usize)> = held.laid_out(&result).0.into_iter().map(|region| (region.id, region.page)).collect();
  assert_eq!(ids, vec![("first".to_string(), 0), ("second".to_string(), 1)]);
}

#[test]
fn names_a_page_with_its_fields_apart_from_the_same_page_without() {
  let letter = bundle("letter");
  let (with_fields, _) = cold(&letter);
  let without = compile_preview_in(&PreviewSessions::default(), PreviewRequest { leaves: None, ..request(&letter, full_files(&letter.files), &Held::default()) });
  assert!(without.ok && without.page_data.iter().all(|data| data.fields.is_none()));
  assert!(with_fields.page_data.iter().all(|data| data.fields.is_some()));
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
    page_delta(document, sources, &nodes, Some(&leaves), &hashes, caches, &HeldKeys::default())
  };
  delta_of(&long, &long_sources, &memoir, &mut caches);
  assert_eq!(caches.regions.page_count(), caches.geometry.page_count());
  assert!(caches.geometry.page_count() >= 15, "the memoir's pages are kept");
  let (short, short_sources) = compile_bundle_with_sources_for_tests(&letter.files).expect("the letter compiles");
  delta_of(&short, &short_sources, &letter, &mut caches);
  assert!(caches.regions.page_count() <= short.pages().len() && caches.geometry.page_count() <= short.pages().len(), "the memoir's pages are gone");
}

#[test]
fn walks_the_fields_of_the_pages_asked_for_and_the_others_once_asked() {
  let memoir = bundle("memoir-20");
  let sessions = PreviewSessions::default();
  let asked = |held: &Held, pages: &[usize], files: Vec<FileUpdate>| PreviewRequest { field_pages: Some(pages.to_vec()), ..request(&memoir, files, held) };
  let first = compile_preview_in(&sessions, asked(&Held::default(), &[1], full_files(&memoir.files)));
  assert!(first.ok, "{:?}", first.errors);
  let with_fields: Vec<usize> = first
    .page_keys
    .iter()
    .enumerate()
    .filter(|(_, key)| first.page_data.iter().any(|data| &data.key == *key && data.fields.is_some()))
    .map(|(index, _)| index)
    .collect();
  assert_eq!(with_fields, vec![1], "only the page asked for carries its fields");
  let mut held = Held::default();
  held.merge(&first);

  let second = compile_preview_in(&sessions, asked(&held, &[1, 3], spliced_files(&memoir.files, &memoir.files, 2)));
  assert!(second.ok, "{:?}", second.errors);
  assert_eq!(second.page_data.len(), 1, "only the page newly asked for goes again");
  assert_eq!(second.page_keys[3], second.page_data[0].key);
  held.merge(&second);

  let (whole, whole_held) = cold(&memoir);
  let on = |fields: Vec<FieldGeometry>, pages: &[usize]| fields.into_iter().filter(|field| pages.contains(&field.page)).collect::<Vec<_>>();
  assert_eq!(held.laid_out(&second).1, on(whole_held.laid_out(&whole).1, &[1, 3]), "the fields walked are a full compile's");
}

#[test]
fn sends_a_field_printed_alike_on_every_page_once() {
  let (result, held) = cold(&bundle("memoir-20"));
  let running_heads = result.field_data.iter().filter(|data| data.geometry.node == "running-head").count();
  let printed = held.laid_out(&result).1.into_iter().filter(|field| field.node == "running-head").count();
  assert!(printed >= 15, "the running head prints on {printed} pages");
  assert_eq!(running_heads, 1, "one key for every page it prints on alike");
}

#[test]
fn a_table_patch_compiles_like_the_full_tables_and_a_stale_one_asks_for_them() {
  let original = bundle("memoir-20");
  let sessions = PreviewSessions::default();
  let first = compile_preview_in(&sessions, PreviewRequest { tables_version: 1, ..request(&original, full_files(&original.files), &Held::default()) });
  assert!(first.ok, "{:?}", first.errors);
  let mut held = Held::default();
  held.merge(&first);
  let mut bundle = original.clone();
  let sending = Sending { patches_tables: true, field_pages: None };
  let mut last = first;
  for (version, (node, offset, text)) in [("chapter-1-p3", 12, "typed "), ("chapter-1-p1", 0, "\u{e9}t\u{e9} "), ("chapter-2-p4", 30, "x")].into_iter().enumerate() {
    let version = version as u64 + 2;
    let before = bundle.clone();
    insert_text(&mut bundle, node, offset, text);
    let files = spliced_files(&before.files, &bundle.files, version);
    let body = request_json(&before, &bundle, &files, &held, sending, version);
    let patch: serde_json::Value = serde_json::from_slice(&body).expect("the request parses");
    assert!(patch["tablePatch"]["nodes"].as_array().expect("node rows").len() < bundle.nodes.len() / 10, "a keystroke patches a few rows");
    last = compile_preview_in(&sessions, serde_json::from_slice(&body).expect("the request parses"));
    assert!(last.ok, "{:?}", last.errors);
    held.merge(&last);
    held.keep_shown(&last);
  }
  let (whole, whole_held) = cold(&bundle);
  assert_eq!(last.pages, whole.pages, "the spliced sources print the pages of the full ones");
  assert_eq!(held.laid_out(&last), whole_held.laid_out(&whole), "the patched tables box and walk like the full ones");

  let before = bundle.clone();
  insert_text(&mut bundle, "chapter-1-p2", 5, "y");
  let files = spliced_files(&before.files, &bundle.files, 5);
  let mut stale: serde_json::Value = serde_json::from_slice(&request_json(&before, &bundle, &files, &held, sending, 5)).expect("the request parses");
  stale["tablePatch"]["base"] = serde_json::json!(1);
  let refused = compile_preview_in(&sessions, serde_json::from_value(stale).expect("the request parses"));
  assert!(!refused.ok && refused.tables_resync, "a patch of tables the session does not hold is refused");
  let full = compile_preview_in(&sessions, PreviewRequest { tables_version: 6, ..request(&bundle, spliced_files(&bundle.files, &bundle.files, 6), &held) });
  assert!(full.ok, "{:?}", full.errors);
}

#[test]
fn the_hash_cache_gives_the_hashes_of_a_full_walk() {
  let original = bundle("memoir-20");
  let mut edited = original.clone();
  insert_text(&mut edited, "chapter-1-p3", 12, "typed ");
  let mut cache = VisualHashCache::default();
  for files in [&original.files, &edited.files, &original.files] {
    let (document, _) = compile_bundle_with_sources_for_tests(files).expect("the memoir compiles");
    let expected: Vec<u128> = document.pages().iter().map(visual_hash).collect();
    assert_eq!(cache.hash_pages(document.pages()), expected);
  }
  assert!(cache.frame_count() > 0);
}

// ####################
// # COST
// ####################

fn percentiles(mut values: Vec<f64>) -> (f64, f64) {
  values.sort_by(f64::total_cmp);
  let at = |rank: f64| values[((rank * values.len() as f64).ceil() as usize).clamp(1, values.len()) - 1];
  (at(0.5), at(0.95))
}

fn node_json(node: &NodeEntry) -> serde_json::Value {
  serde_json::json!({
    "id": node.id, "file": node.file, "start": node.start, "end": node.end, "anchor": node.anchor, "atom": node.atom,
    "measuresOverflow": node.measures_overflow, "repeat": node.repeat,
  })
}

fn leaf_json(leaf: &LeafEntry) -> serde_json::Value {
  serde_json::json!({ "node": leaf.node, "field": leaf.field, "file": leaf.file, "segments": leaf.segments })
}

/// The byte edit a splice of `before` makes.
fn byte_edit(before: &str, splice: &Splice) -> ByteEdit {
  let byte = |units: usize| before.char_indices().scan(0, |count, (index, character)| {
    let at = *count;
    *count += character.len_utf16();
    Some((at, index))
  }).find(|(at, _)| *at == units).map_or(before.len(), |(_, index)| index);
  ByteEdit { start: byte(splice.start), end: byte(splice.end), inserted: splice.insert.len() }
}

/// The table patch the frontend sends for an edit from `before` to `after`: the rows the splices' byte edits do not
/// move into place.
fn table_patch(before: &Bundle, after: &Bundle, files: &[FileUpdate], base: u64) -> serde_json::Value {
  let edits: HashMap<String, ByteEdit> = files
    .iter()
    .filter_map(|file| {
      let splice = file.splice.as_ref()?;
      let text = &before.files.iter().find(|old| old.path == file.path)?.text;
      Some((file.path.clone(), byte_edit(text, splice)))
    })
    .collect();
  let moved = |file: &str, start: usize, end: usize| match edits.get(file) {
    Some(edit) => edit.move_start(start).zip(edit.move_end(end)),
    None => Some((start, end)),
  };
  let nodes: Vec<serde_json::Value> = after
    .nodes
    .iter()
    .enumerate()
    .filter(|(index, node)| {
      let old = &before.nodes[*index];
      moved(&old.file, old.start, old.end).map(|(start, end)| NodeEntry { start, end, ..old.clone() }).as_ref() != Some(*node)
    })
    .map(|(index, node)| serde_json::json!([index, node_json(node)]))
    .collect();
  let (old_leaves, new_leaves) = (before.leaf_entries(), after.leaf_entries());
  let leaves: Vec<serde_json::Value> = new_leaves
    .iter()
    .enumerate()
    .filter(|(index, leaf)| {
      let old = &old_leaves[*index];
      let segments: Option<Vec<_>> = old
        .segments
        .iter()
        .map(|(start, end, model_start, model_end, kind)| moved(&old.file, *start, *end).map(|(start, end)| (start, end, *model_start, *model_end, kind.clone())))
        .collect();
      segments.map(|segments| LeafEntry { segments, ..old.clone() }).as_ref() != Some(*leaf)
    })
    .map(|(index, leaf)| serde_json::json!([index, leaf_json(leaf)]))
    .collect();
  serde_json::json!({ "base": base, "nodes": nodes, "nodeCount": after.nodes.len(), "leaves": leaves, "leafCount": new_leaves.len() })
}

/// How a bench request is sent: the tables in full or as a patch, and the pages whose fields it asks for.
#[derive(Clone, Copy)]
struct Sending {
  patches_tables: bool,
  field_pages: Option<&'static [usize]>,
}

/// The request as the frontend serializes it, for its size. `before` is the bundle the session last saw, `version` the
/// tables' version.
fn request_json(before: &Bundle, after: &Bundle, updates: &[FileUpdate], held: &Held, sending: Sending, version: u64) -> Vec<u8> {
  let files: Vec<serde_json::Value> = updates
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
  let mut request = serde_json::json!({
    "session": "tab", "files": files, "held": held.page_keys(), "heldFields": held.field_keys(), "tablesVersion": version,
  });
  if sending.patches_tables {
    request["tablePatch"] = table_patch(before, after, updates, version - 1);
  } else {
    request["nodes"] = after.nodes.iter().map(node_json).collect();
    request["leaves"] = after.leaf_entries().iter().map(leaf_json).collect();
  }
  if let Some(pages) = sending.field_pages {
    request["fieldPages"] = serde_json::json!(pages);
  }
  serde_json::to_vec(&request).expect("the request serializes")
}

/// One keystroke's round trip through the command, before and after the delta: 40 one-letter inserts in a paragraph
/// of the 100-page memoir, the first 10 dropped. "Full" sends every text and the full tables and holds nothing, as
/// every compile did before; "delta" sends splices, a table patch, and the keys it holds, and asks for the fields of
/// the caret's page and the next. Rust time runs from the request's bytes to the response's.
/// `cargo test --release --lib -- --ignored --nocapture measures_a_keystroke_round_trip`.
#[test]
#[ignore]
fn measures_a_keystroke_round_trip() {
  let original = bundle("memoir-100");
  for delta in [false, true] {
    let sessions = PreviewSessions::default();
    let mut bundle = original.clone();
    let first = compile_preview_in(&sessions, PreviewRequest { tables_version: 1, ..request(&bundle, full_files(&bundle.files), &Held::default()) });
    let mut held = Held::default();
    held.merge(&first);
    let (mut request_bytes, mut response_bytes, mut rust, mut pages_sent) = (Vec::new(), Vec::new(), Vec::new(), Vec::new());
    for keystroke in 0..40_u64 {
      let before = bundle.clone();
      insert_text(&mut bundle, "chapter-1-p3", 12 + keystroke as usize, "a");
      let version = keystroke + 2;
      let body = if delta {
        let files = spliced_files(&before.files, &bundle.files, version);
        let sending = Sending { patches_tables: true, field_pages: Some(&[0, 1]) };
        request_json(&before, &bundle, &files, &held, sending, version)
      } else {
        let sending = Sending { patches_tables: false, field_pages: None };
        request_json(&before, &bundle, &full_files(&bundle.files), &Held::default(), sending, version)
      };
      let started = Instant::now();
      let parsed: PreviewRequest = serde_json::from_slice(&body).expect("the request parses");
      let result = compile_preview_in(&sessions, parsed);
      let response = preview_response_body(&result).expect("the body builds");
      let elapsed = started.elapsed().as_secs_f64() * 1000.0;
      assert!(result.ok, "{:?}", result.errors);
      held.merge(&result);
      held.keep_shown(&result);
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

/// One scenario of `measures_the_typing_stages`: the first compile of a fresh session, then 30 one-letter inserts
/// of `letter` into `node` at `offset`, the first 10 dropped, each stage's p50. Each run types its own letter, so no
/// run compiles a text another run left in the memo cache.
fn typing_stages(name: &str, node: &str, offset: usize, sending: Sending, letter: &str) {
  let original = bundle(name);
  let sessions = PreviewSessions::default();
  let mut bundle = original.clone();
  let first_request = request_json(&bundle, &bundle, &full_files(&bundle.files), &Held::default(), Sending { patches_tables: false, ..sending }, 1);
  let started = Instant::now();
  let first = compile_preview_in(&sessions, serde_json::from_slice(&first_request).expect("the request parses"));
  let first_ms = started.elapsed().as_secs_f64() * 1000.0;
  let first_bytes = preview_response_body(&first).expect("the body builds").len();
  println!(
    "{name}: first compile {first_ms:.1} ms (compile {:.1}, hash {:.1}, regions {:.1}, geometry {:.1}), response {:.1} KB",
    first.timings.compile_ms,
    first.timings.render_ms,
    first.timings.regions_ms,
    first.timings.geometry_ms.unwrap_or(0.0),
    first_bytes as f64 / 1024.0,
  );
  let mut held = Held::default();
  held.merge(&first);
  let mut columns: Vec<Vec<f64>> = vec![Vec::new(); 9];
  for keystroke in 0..30_u64 {
    let before = bundle.clone();
    insert_text(&mut bundle, node, offset + keystroke as usize, letter);
    let version = keystroke + 2;
    let files = spliced_files(&before.files, &bundle.files, version);
    let body = request_json(&before, &bundle, &files, &held, sending, version);
    let started = Instant::now();
    let parsed: PreviewRequest = serde_json::from_slice(&body).expect("the request parses");
    let result = compile_preview_in(&sessions, parsed);
    let response = preview_response_body(&result).expect("the body builds");
    let total = started.elapsed().as_secs_f64() * 1000.0;
    assert!(result.ok, "{:?}", result.errors);
    held.merge(&result);
    held.keep_shown(&result);
    if keystroke >= 10 {
      let timings = &result.timings;
      let row = [
        total,
        timings.compile_ms,
        timings.render_ms,
        timings.regions_ms,
        timings.geometry_ms.unwrap_or(0.0),
        body.len() as f64 / 1024.0,
        response.len() as f64 / 1024.0,
        result.page_data.len() as f64,
        result.field_data.len() as f64,
      ];
      for (column, value) in columns.iter_mut().zip(row) {
        column.push(value);
      }
    }
  }
  let p50 = |values: &Vec<f64>| percentiles(values.clone()).0;
  println!(
    "{name}, typing in {node}: total {:.1} ms (compile {:.1}, hash {:.1}, regions {:.2}, geometry {:.2}), request {:.1} KB, response {:.1} KB, pages sent {}, fields sent {}",
    p50(&columns[0]),
    p50(&columns[1]),
    p50(&columns[2]),
    p50(&columns[3]),
    p50(&columns[4]),
    p50(&columns[5]),
    p50(&columns[6]),
    p50(&columns[7]),
    p50(&columns[8]),
  );
}

/// The cost of each stage of the preview command on the 100-page memoir: the first compile of a session, typing in
/// a paragraph, and typing in the running head, a field of the page template that prints on every page.
/// `cargo test --release --lib -- --ignored --nocapture measures_the_typing_stages`.
#[test]
#[ignore]
fn measures_the_typing_stages() {
  let whole = Sending { patches_tables: false, field_pages: None };
  let in_view = Sending { patches_tables: true, field_pages: Some(&[0, 1]) };
  for (label, sending, letters) in [("tables in full, fields of every page", whole, ["q", "w"]), ("table patch, fields of pages 0 and 1", in_view, ["z", "x"])] {
    println!("-- {label}");
    typing_stages("memoir-100", "chapter-1-p3", 12, sending, letters[0]);
    typing_stages("memoir-100", "running-head", 3, sending, letters[1]);
  }
}

