use super::*;

use std::sync::{Arc, Mutex};

use crate::error_log::{read_and_compact, LOG_FILE_NAME};

#[test]
fn writes_a_panic_to_the_log_and_announces_it() {
  let folder = std::env::temp_dir().join(format!("documinter-panic-hook-{}-{}", std::process::id(), now_ms()));
  let _ = std::fs::remove_dir_all(&folder);
  let announced: Arc<Mutex<Vec<PanicRecord>>> = Arc::default();
  let sink = Arc::clone(&announced);
  install_panic_hook(
    folder.clone(),
    "2.0.4".to_string(),
    Box::new(move |record| crate::lock_recovery::lock_or_recover(&sink).push(record.clone())),
  );

  let outcome = std::panic::catch_unwind(|| panic!("the panic hook marker {}", 42));
  // Back to the default hook, so other tests' panics go only to the console.
  let _ = std::panic::take_hook();
  assert!(outcome.is_err());

  let records = crate::lock_recovery::lock_or_recover(&announced).clone();
  let record = records
    .iter()
    .find(|record| record.message.contains("the panic hook marker 42"))
    .expect("the panic is announced");
  assert!(record.message.starts_with("panicked at "), "{}", record.message);
  assert!(record.message.contains("panic_hook_tests.rs"), "{}", record.message);
  assert!(record.id.starts_with("E-") && record.id.len() == 6, "{}", record.id);

  assert!(folder.join(LOG_FILE_NAME).is_file());
  let lines = read_and_compact(&folder, now_ms()).unwrap();
  let line = lines.iter().find(|line| line.contains(&record.id)).expect("the panic is in the log");
  let entry: serde_json::Value = serde_json::from_str(line).unwrap();
  assert_eq!(entry["operation"], "rust.panic");
  assert_eq!(entry["source"], "rust-panic");
  assert_eq!(entry["appVersion"], "2.0.4");
  assert_eq!(entry["message"], record.message.as_str());
  let _ = std::fs::remove_dir_all(&folder);
}

#[test]
fn shortens_the_home_folder_whichever_slash_it_uses() {
  let home = Some("C:\\Users\\flooo");
  assert_eq!(
    shorten_home("panicked at C:\\Users\\flooo\\.cargo\\x.rs:1:1 and C:/Users/flooo/y.rs", home),
    "panicked at ~\\.cargo\\x.rs:1:1 and ~/y.rs"
  );
  assert_eq!(shorten_home("no home here", None), "no home here");
}

#[test]
fn reads_a_text_or_string_payload_with_its_location() {
  let text: Box<dyn std::any::Any + Send> = Box::new("boom");
  assert_eq!(panic_message(text.as_ref(), Some("src/lib.rs:1:2".to_string())), "panicked at src/lib.rs:1:2: boom");
  let owned: Box<dyn std::any::Any + Send> = Box::new(String::from("owned"));
  assert_eq!(panic_message(owned.as_ref(), None), "panicked: owned");
  let other: Box<dyn std::any::Any + Send> = Box::new(7_u8);
  assert_eq!(panic_message(other.as_ref(), None), "panicked: a panic with a non-text payload");
}

#[test]
fn caps_long_text_on_a_character_boundary() {
  let long = "\u{e9}".repeat(5000);
  let cut = capped(&long, MAX_MESSAGE_CHARS);
  assert_eq!(cut.chars().count(), MAX_MESSAGE_CHARS);
  assert!(cut.ends_with("..."));
}
