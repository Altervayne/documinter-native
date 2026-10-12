use super::*;

/// A fresh empty folder under the system temp folder, unique to the test.
fn scratch_folder(name: &str) -> PathBuf {
  let folder = std::env::temp_dir().join(format!("documinter-error-log-{name}-{}-{}", std::process::id(), now_ms()));
  let _ = fs::remove_dir_all(&folder);
  fs::create_dir_all(&folder).expect("the scratch folder is created");
  folder
}

fn entry_line(id: &str, last_seen: u64, message: &str) -> String {
  serde_json::json!({ "id": id, "operation": "document.open", "message": message, "lastSeen": last_seen }).to_string()
}

fn ids(lines: &[String]) -> Vec<String> {
  lines.iter().map(|line| line_key(line).expect("a kept line is an entry").0).collect()
}

const NOW: u64 = 1_760_000_000_000;

#[test]
fn appends_entries_and_reads_them_back_oldest_first() {
  let folder = scratch_folder("append");
  append_lines(&folder, &[entry_line("E-AAAA", NOW - 2, "a"), entry_line("E-BBBB", NOW - 1, "b")]).unwrap();
  append_lines(&folder, &[entry_line("E-CCCC", NOW, "c")]).unwrap();
  assert_eq!(ids(&read_and_compact(&folder, NOW).unwrap()), ["E-AAAA", "E-BBBB", "E-CCCC"]);
  let _ = fs::remove_dir_all(&folder);
}

#[test]
fn creates_the_log_folder_on_the_first_write() {
  let folder = scratch_folder("create").join("logs");
  append_lines(&folder, &[entry_line("E-AAAA", NOW, "a")]).unwrap();
  assert!(folder.join(LOG_FILE_NAME).is_file());
  let _ = fs::remove_dir_all(folder.parent().unwrap());
}

#[test]
fn refuses_lines_that_are_not_entries() {
  let folder = scratch_folder("refuse");
  let multi_line = format!("{}\n{}", entry_line("E-AAAA", NOW, "a"), entry_line("E-BBBB", NOW, "b"));
  let huge = entry_line("E-CCCC", NOW, &"x".repeat(MAX_LINE_BYTES));
  append_lines(&folder, &["not json".to_string(), "{\"id\":\"E-DDDD\"}".to_string(), multi_line, huge]).unwrap();
  assert!(!folder.join(LOG_FILE_NAME).exists());
  let _ = fs::remove_dir_all(&folder);
}

#[test]
fn keeps_the_newest_line_of_a_repeated_entry() {
  let lines = [entry_line("E-AAAA", NOW - 10, "first"), entry_line("E-BBBB", NOW - 5, "b"), entry_line("E-AAAA", NOW, "again")];
  let kept = kept_lines(&lines, NOW);
  assert_eq!(ids(&kept), ["E-BBBB", "E-AAAA"]);
  assert!(kept[1].contains("again"));
}

#[test]
fn drops_entries_older_than_thirty_days() {
  let lines = [entry_line("E-OLD1", NOW - MAX_AGE_MS - 1, "old"), entry_line("E-EDGE", NOW - MAX_AGE_MS, "edge"), entry_line("E-NEW1", NOW, "new")];
  assert_eq!(ids(&kept_lines(&lines, NOW)), ["E-EDGE", "E-NEW1"]);
}

#[test]
fn keeps_at_most_two_hundred_entries_the_most_recent() {
  let lines: Vec<String> = (0..250u64).map(|index| entry_line(&format!("E-{index:04}"), NOW - 250 + index, "x")).collect();
  let kept = kept_lines(&lines, NOW);
  assert_eq!(kept.len(), MAX_ENTRIES);
  assert_eq!(ids(&kept).first().map(String::as_str), Some("E-0050"));
  assert_eq!(ids(&kept).last().map(String::as_str), Some("E-0249"));
}

#[test]
fn rotates_past_one_megabyte_and_reads_across_both_files() {
  let folder = scratch_folder("rotate");
  let padding = "y".repeat(10_000);
  let first_batch: Vec<String> = (0..110).map(|index| entry_line(&format!("E-A{index:03}"), NOW - 1000 + index, &padding)).collect();
  append_lines(&folder, &first_batch).unwrap();
  assert!(folder.join(PREVIOUS_LOG_FILE_NAME).is_file(), "a log past 1 MB rotates");
  assert!(!folder.join(LOG_FILE_NAME).exists());

  append_lines(&folder, &[entry_line("E-B000", NOW, "after the rotation")]).unwrap();
  let kept = read_and_compact(&folder, NOW).unwrap();
  assert_eq!(kept.len(), 111);
  assert_eq!(ids(&kept).last().map(String::as_str), Some("E-B000"));
  assert!(!folder.join(PREVIOUS_LOG_FILE_NAME).exists(), "the read folds both files into one");
  assert_eq!(read_lines(&folder.join(LOG_FILE_NAME)).unwrap().len(), 111);
  let _ = fs::remove_dir_all(&folder);
}

#[test]
fn compacting_rewrites_the_file_to_the_kept_entries() {
  let folder = scratch_folder("compact");
  append_lines(&folder, &[entry_line("E-OLD1", NOW - MAX_AGE_MS - 1, "old"), entry_line("E-AAAA", NOW - 1, "a"), entry_line("E-AAAA", NOW, "a2")]).unwrap();
  read_and_compact(&folder, NOW).unwrap();
  let on_disk = read_lines(&folder.join(LOG_FILE_NAME)).unwrap();
  assert_eq!(ids(&on_disk), ["E-AAAA"]);
  assert!(on_disk[0].contains("a2"));
  assert!(!folder.join(COMPACTING_FILE_NAME).exists());
  let _ = fs::remove_dir_all(&folder);
}

#[test]
fn clear_empties_the_log_and_tolerates_a_missing_one() {
  let folder = scratch_folder("clear");
  append_lines(&folder, &[entry_line("E-AAAA", NOW, "a")]).unwrap();
  fs::write(folder.join(PREVIOUS_LOG_FILE_NAME), entry_line("E-BBBB", NOW, "b") + "\n").unwrap();
  clear(&folder).unwrap();
  assert!(read_and_compact(&folder, NOW).unwrap().is_empty());
  clear(&folder).unwrap();
  let _ = fs::remove_dir_all(&folder);
}

#[test]
fn reading_a_missing_log_is_empty() {
  let folder = scratch_folder("missing");
  assert!(read_and_compact(&folder.join("nowhere"), NOW).unwrap().is_empty());
  let _ = fs::remove_dir_all(&folder);
}
