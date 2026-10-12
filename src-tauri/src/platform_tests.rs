use super::*;

#[test]
fn names_windows_11_from_its_build_number() {
  assert_eq!(windows_name("Windows 10 Pro", 10, 0, 26200), "Windows 11 Pro 10.0.26200");
}

#[test]
fn keeps_windows_10_below_the_first_windows_11_build() {
  assert_eq!(windows_name("Windows 10 Home", 10, 0, 19045), "Windows 10 Home 10.0.19045");
}

#[test]
fn falls_back_to_windows_without_a_product_name() {
  assert_eq!(windows_name("  ", 10, 0, 22631), "Windows 10.0.22631");
}

#[test]
fn names_a_system_by_its_os_alone() {
  assert_eq!(plain_system_name("windows"), "Windows");
  assert_eq!(plain_system_name("macos"), "macOS");
  assert_eq!(plain_system_name("linux"), "Linux");
  assert_eq!(plain_system_name("freebsd"), "freebsd");
}

#[cfg(windows)]
#[test]
fn reads_this_machine_as_a_windows_name_with_a_build() {
  let name = platform_description();
  assert!(name.starts_with("Windows"), "{name}");
  assert!(name.chars().any(|character| character.is_ascii_digit()), "{name}");
}
