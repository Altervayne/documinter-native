use super::*;

use std::time::{Duration, UNIX_EPOCH};

/// A fresh empty folder under the system temp folder, unique to the test.
fn scratch_folder(name: &str) -> PathBuf {
  let stamp = SystemTime::now().duration_since(UNIX_EPOCH).map(|elapsed| elapsed.as_nanos()).unwrap_or(0);
  let folder = std::env::temp_dir().join(format!("documinter-recovery-{name}-{}-{stamp}", std::process::id()));
  let _ = fs::remove_dir_all(&folder);
  fs::create_dir_all(&folder).expect("the scratch folder is created");
  folder
}

const TAB: &str = "6f1c2b9e-0d4a-4e8b-9a51-2c7d3e4f5a60";

/// The texts read back, in order.
fn contents_of(copies: &[StoredCopy]) -> Vec<&str> {
  copies.iter().map(|copy| copy.contents.as_str()).collect()
}

#[test]
fn writes_a_copy_and_reads_it_back() {
  let folder = scratch_folder("write");
  let path = write_copy(&folder.join(RECOVERY_FOLDER_NAME), TAB, "{\"title\":\"Invoice\"}").unwrap();
  assert!(path.is_file());
  let copies = read_copies(&folder.join(RECOVERY_FOLDER_NAME)).unwrap();
  assert_eq!(copies, [StoredCopy { name: TAB.to_owned(), contents: "{\"title\":\"Invoice\"}".to_owned() }]);
  let _ = fs::remove_dir_all(&folder);
}

#[test]
fn replaces_a_copy_of_the_same_name_and_leaves_no_staging_file() {
  let folder = scratch_folder("replace");
  write_copy(&folder, TAB, "first").unwrap();
  write_copy(&folder, TAB, "second").unwrap();
  assert_eq!(contents_of(&read_copies(&folder).unwrap()), ["second"]);
  assert_eq!(fs::read_dir(&folder).unwrap().count(), 1);
  let _ = fs::remove_dir_all(&folder);
}

#[test]
fn reads_copies_oldest_first_and_skips_other_files() {
  let folder = scratch_folder("order");
  write_copy(&folder, "older", "a").unwrap();
  let older = fs::File::options().write(true).open(folder.join("older.json")).unwrap();
  older.set_modified(SystemTime::now() - Duration::from_secs(60)).unwrap();
  drop(older);
  write_copy(&folder, "newer", "b").unwrap();
  fs::write(folder.join("notes.txt"), "not a copy").unwrap();
  fs::write(folder.join("bad name.json"), "not a copy").unwrap();
  let copies = read_copies(&folder).unwrap();
  assert_eq!(contents_of(&copies), ["a", "b"]);
  assert_eq!(copies.iter().map(|copy| copy.name.as_str()).collect::<Vec<_>>(), ["older", "newer"]);
  let _ = fs::remove_dir_all(&folder);
}

#[test]
fn a_missing_folder_holds_no_copies() {
  let folder = scratch_folder("missing").join("never-created");
  assert!(read_copies(&folder).unwrap().is_empty());
}

#[test]
fn refuses_a_name_that_could_leave_the_folder() {
  let folder = scratch_folder("refuse");
  for name in ["", "..\\escape", "../escape", "a/b", "name.json", &"x".repeat(65)] {
    let error = write_copy(&folder, name, "x").unwrap_err();
    assert_eq!(error.kind(), io::ErrorKind::InvalidInput, "{name}");
  }
  assert_eq!(fs::read_dir(&folder).unwrap().count(), 0);
  let _ = fs::remove_dir_all(&folder);
}

#[test]
fn deletes_a_copy_and_treats_a_missing_one_as_deleted() {
  let folder = scratch_folder("delete");
  write_copy(&folder, TAB, "x").unwrap();
  delete_copy(&folder, TAB).unwrap();
  delete_copy(&folder, TAB).unwrap();
  assert!(read_copies(&folder).unwrap().is_empty());
  let _ = fs::remove_dir_all(&folder);
}

#[test]
fn a_copy_read_back_by_its_name_deletes_by_that_name() {
  let folder = scratch_folder("roundtrip");
  write_copy(&folder, "tab-a", "a").unwrap();
  write_copy(&folder, "tab-b", "b").unwrap();
  let first = read_copies(&folder).unwrap().into_iter().find(|copy| copy.contents == "a").unwrap();
  delete_copy(&folder, &first.name).unwrap();
  assert_eq!(contents_of(&read_copies(&folder).unwrap()), ["b"]);
  let _ = fs::remove_dir_all(&folder);
}

#[test]
fn a_copy_serializes_with_its_name_and_text() {
  let copy = StoredCopy { name: TAB.to_owned(), contents: "x".to_owned() };
  let json = serde_json::to_string(&copy).unwrap();
  assert_eq!(json, format!("{{\"name\":\"{TAB}\",\"contents\":\"x\"}}"));
}
