use super::*;
use crate::typst_compile::{compile_preview_in, PreviewRequest};

// ####################
// # HELPERS
// ####################

const MAIN: &str = "/main.typ";

fn full(path: &str, version: u64, text: &str) -> FileUpdate {
  FileUpdate { path: path.to_string(), version, text: Some(text.to_string()), splice: None }
}

fn main_text(prepared: &PreparedSources) -> String {
  let main = source_file_id(MAIN).expect("the main path is valid");
  prepared.sources.iter().find(|source| source.id() == main).expect("the main source is handed out").text().to_string()
}

fn resynced(outcome: Result<PreparedSources, SessionRefusal>) -> Vec<String> {
  match outcome {
    Err(SessionRefusal::Resync(paths)) => paths,
    Err(SessionRefusal::Invalid(message)) => panic!("refused as invalid: {message}"),
    Ok(prepared) => panic!("prepared {:?}", main_text(&prepared)),
  }
}

fn request(session: &str, files: Vec<FileUpdate>) -> PreviewRequest {
  PreviewRequest { session: session.to_string(), files, ..PreviewRequest::default() }
}

// ####################
// # SPLICES
// ####################

#[test]
fn applies_a_splice_to_the_text_it_was_cut_from() {
  let mut sessions = Sessions::default();
  let (before, after) = ("Hello world, typed on the page.", "Hello brave world, typed on the page!");
  sessions.prepare("tab", &[full(MAIN, 1, before)]).expect("the full text is taken");
  let prepared = sessions.prepare("tab", &[splice_between(MAIN, 1, 2, before, after)]).expect("the splice applies");
  assert_eq!(main_text(&prepared), after);
  let unchanged = sessions.prepare("tab", &[splice_between(MAIN, 2, 2, after, after)]).expect("an empty splice applies");
  assert_eq!(main_text(&unchanged), after);
}

#[test]
fn applies_a_splice_beside_characters_outside_the_basic_plane() {
  let mut sessions = Sessions::default();
  let before = format!("{}\u{1F600} and \u{1F680}{}", "a".repeat(40), "b".repeat(40));
  let after = format!("{}\u{1F600} or \u{1F681}{}", "a".repeat(40), "b".repeat(40));
  sessions.prepare("tab", &[full(MAIN, 1, &before)]).expect("the full text is taken");
  let prepared = sessions.prepare("tab", &[splice_between(MAIN, 1, 2, &before, &after)]).expect("the splice applies");
  assert_eq!(main_text(&prepared), after);
}

#[test]
fn an_edit_applied_compiles_like_the_full_text() {
  let before = "#set page(width: 200pt, height: 120pt)\nFirst paragraph.\n\nSecond paragraph.\n#pagebreak()\nLast page.";
  let after = "#set page(width: 200pt, height: 120pt)\nFirst paragraph, edited.\n\nSecond paragraph.\n#pagebreak()\nLast page.";
  let sessions = PreviewSessions::default();
  let first = compile_preview_in(&sessions, request("tab", vec![full(MAIN, 1, before)]));
  assert!(first.ok, "{:?}", first.errors);
  let spliced = compile_preview_in(&sessions, request("tab", vec![splice_between(MAIN, 1, 2, before, after)]));
  let whole = compile_preview_in(&PreviewSessions::default(), request("tab", vec![full(MAIN, 1, after)]));
  assert!(spliced.ok && whole.ok, "{:?} {:?}", spliced.errors, whole.errors);
  assert_eq!(spliced.pages, whole.pages, "the same pages");
  assert_eq!(spliced.page_keys, whole.page_keys, "the same page keys");
  assert_ne!(spliced.pages[0], first.pages[0], "the edit shows");
}

// ####################
// # DESYNCHRONIZATION
// ####################

#[test]
fn refuses_a_splice_of_another_version_and_takes_the_full_text_after() {
  let mut sessions = Sessions::default();
  sessions.prepare("tab", &[full(MAIN, 1, "One.")]).expect("the full text is taken");
  assert_eq!(resynced(sessions.prepare("tab", &[splice_between(MAIN, 7, 8, "Two.", "Two!")])), vec![MAIN]);
  let kept = sessions.prepare("tab", &[splice_between(MAIN, 1, 2, "One.", "One!")]).expect("the file was left as it was");
  assert_eq!(main_text(&kept), "One!");
  let recovered = sessions.prepare("tab", &[full(MAIN, 3, "Three.")]).expect("a full text always applies");
  assert_eq!(main_text(&recovered), "Three.");
}

#[test]
fn drops_a_file_whose_splice_fails_its_check() {
  let mut sessions = Sessions::default();
  sessions.prepare("tab", &[full(MAIN, 1, "Typed text.")]).expect("the full text is taken");
  let mut update = splice_between(MAIN, 1, 2, "Typed text.", "Typed texts.");
  if let Some(splice) = update.splice.as_mut() {
    splice.check ^= 1;
  }
  assert_eq!(resynced(sessions.prepare("tab", &[update])), vec![MAIN]);
  let after = splice_between(MAIN, 1, 2, "Typed text.", "Typed texts.");
  assert_eq!(resynced(sessions.prepare("tab", &[after])), vec![MAIN], "the broken text is gone, no splice applies to it");
  assert_eq!(main_text(&sessions.prepare("tab", &[full(MAIN, 3, "Typed texts.")]).expect("the full text applies")), "Typed texts.");
}

#[test]
fn refuses_a_splice_of_the_wrong_length_or_inside_a_surrogate_pair() {
  let mut sessions = Sessions::default();
  let text = "Smile \u{1F600} here.";
  sessions.prepare("tab", &[full(MAIN, 1, text)]).expect("the full text is taken");
  let mut longer = splice_between(MAIN, 1, 2, text, "Smile \u{1F600} there.");
  if let Some(splice) = longer.splice.as_mut() {
    splice.length += 1;
  }
  assert_eq!(resynced(sessions.prepare("tab", &[longer])), vec![MAIN]);
  let split = FileUpdate {
    path: MAIN.to_string(),
    version: 2,
    text: None,
    splice: Some(Splice { base: 1, start: 7, end: 7, insert: "x".to_string(), length: 17, check: 0 }),
  };
  assert_eq!(resynced(sessions.prepare("tab", &[split])), vec![MAIN]);
  assert_eq!(main_text(&sessions.prepare("tab", &[splice_between(MAIN, 1, 2, text, "Smile.")]).expect("the text was kept")), "Smile.");
}

#[test]
fn asks_for_a_file_the_session_never_had() {
  let mut sessions = Sessions::default();
  assert_eq!(resynced(sessions.prepare("tab", &[splice_between(MAIN, 1, 2, "A.", "B.")])), vec![MAIN]);
}

#[test]
fn a_request_the_session_refuses_compiles_nothing_and_names_the_file() {
  let result = compile_preview_in(&PreviewSessions::default(), request("tab", vec![splice_between(MAIN, 4, 5, "A.", "B.")]));
  assert!(!result.ok && result.pages.is_empty());
  assert_eq!(result.resync, vec![MAIN]);
  let json = serde_json::to_value(&result).expect("the result serializes");
  assert_eq!(json["resync"], serde_json::json!([MAIN]));
}

#[test]
fn hashes_the_window_around_an_edit_as_the_frontend_does() {
  // The same text and hash are held in sourceSplice.test.ts.
  let text = "Typst \u{1F600} types, \u{e9}t\u{e9} fast.";
  assert_eq!(splice_check(&Lines::new(text.to_string()), 6, 2), Some(0x5378_c995));
  let long = format!("{}\u{1F600}{}", "a".repeat(40), "b".repeat(40));
  let units: Vec<u16> = long.encode_utf16().collect();
  // 32 units before an edit at 73 fall on the second half of the pair at 40, so the window starts at 40.
  assert_eq!(splice_check(&Lines::new(long.clone()), 73, 0), Some(fnv1a_utf16(units[40..].iter().copied())));
}

// ####################
// # SESSIONS
// ####################

#[test]
fn keeps_only_the_most_recently_used_sessions() {
  let mut sessions = Sessions::default();
  for index in 0..MAX_SESSIONS {
    sessions.prepare(&format!("tab-{index}"), &[full(MAIN, 1, "Text.")]).expect("the full text is taken");
  }
  sessions.prepare("tab-0", &[splice_between(MAIN, 1, 1, "Text.", "Text.")]).expect("the first session is used again");
  sessions.prepare("tab-new", &[full(MAIN, 1, "Text.")]).expect("a new session is made");
  assert_eq!(sessions.sessions.len(), MAX_SESSIONS);
  assert!(sessions.sessions.contains_key("tab-0") && !sessions.sessions.contains_key("tab-1"), "the least recently used goes");
}

#[test]
fn forgets_the_files_a_request_no_longer_names() {
  let mut sessions = Sessions::default();
  sessions.prepare("tab", &[full(MAIN, 1, "#include \"side.typ\""), full("/side.typ", 1, "Side.")]).expect("both are taken");
  let prepared = sessions.prepare("tab", &[full(MAIN, 2, "Alone.")]).expect("the main file is taken");
  assert_eq!(prepared.sources.len(), 1);
  assert_eq!(resynced(sessions.prepare("tab", &[full(MAIN, 3, "Alone."), splice_between("/side.typ", 1, 2, "Side.", "Side!")])), vec!["/side.typ"]);
}

#[test]
fn refuses_a_bad_path_or_a_file_without_text_before_touching_the_session() {
  let mut sessions = Sessions::default();
  sessions.prepare("tab", &[full(MAIN, 1, "Kept.")]).expect("the full text is taken");
  let bad_path = sessions.prepare("tab", &[full(MAIN, 2, "Lost."), full("/assets/x.typ", 1, "No.")]);
  assert!(matches!(bad_path, Err(SessionRefusal::Invalid(_))));
  let empty = FileUpdate { path: MAIN.to_string(), version: 2, text: None, splice: None };
  assert!(matches!(sessions.prepare("tab", &[empty]), Err(SessionRefusal::Invalid(_))));
  assert_eq!(main_text(&sessions.prepare("tab", &[splice_between(MAIN, 1, 2, "Kept.", "Kept!")]).expect("the text was kept")), "Kept!");
}

// ####################
// # TABLES
// ####################

#[test]
fn moves_a_range_by_where_it_sits_against_the_edit() {
  let insertion = ByteEdit { start: 10, end: 10, inserted: 3 };
  assert_eq!((insertion.move_start(9), insertion.move_start(10), insertion.move_start(11)), (Some(9), Some(10), Some(14)));
  assert_eq!((insertion.move_end(9), insertion.move_end(10), insertion.move_end(11)), (Some(9), Some(13), Some(14)));
  let replacement = ByteEdit { start: 10, end: 14, inserted: 1 };
  assert_eq!((replacement.move_start(10), replacement.move_start(12), replacement.move_start(14)), (Some(10), None, Some(11)));
  assert_eq!((replacement.move_end(10), replacement.move_end(12), replacement.move_end(14)), (Some(10), None, Some(11)));
}

#[test]
fn reports_the_byte_edit_of_each_splice() {
  let mut sessions = Sessions::default();
  let (before, after) = ("caf\u{e9} au lait", "caf\u{e9} noir au lait");
  sessions.prepare("tab", &[full(MAIN, 1, before)]).expect("the full text is taken");
  let prepared = sessions.prepare("tab", &[splice_between(MAIN, 1, 2, before, after)]).expect("the splice applies");
  assert_eq!(prepared.edits.get(MAIN), Some(&ByteEdit { start: 6, end: 6, inserted: 5 }));
}
