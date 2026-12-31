use super::*;

#[test]
fn reads_the_manifest_of_a_tagged_release() {
  let url = manifest_url("v3.0.0-rc.2").expect("a version tag is taken");
  assert_eq!(url.as_str(), "https://github.com/Altervayne/documinter-native/releases/download/v3.0.0-rc.2/latest.json");
}

#[test]
fn refuses_a_tag_that_would_leave_the_releases() {
  for tag in ["", "..", "v3/../../other", "v3?x=1", "v3#x", "v3 0", "https:evil"] {
    assert!(manifest_url(tag).is_none(), "{tag}");
  }
}
