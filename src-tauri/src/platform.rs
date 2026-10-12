// The system line of an error report, for "Windows 11 Pro 10.0.26200". The webview's user agent only says
// "Windows NT 10.0", which Windows 10 and 11 share, so the edition and build are read here once at startup.
// On Windows they come from the registry (the values winver shows); elsewhere the OS name is enough.

// ####################
// # NAMES
// ####################

/// The first Windows build that is Windows 11.
const FIRST_WINDOWS_11_BUILD: u32 = 22000;

/// "Windows 11 Pro 10.0.26200" from the registry's product name and version numbers. Windows 11 still
/// stores "Windows 10 ..." as its product name; its build number tells the two apart.
pub fn windows_name(product_name: &str, major: u32, minor: u32, build: u32) -> String {
  let product = product_name.trim();
  let product = if build >= FIRST_WINDOWS_11_BUILD && product.starts_with("Windows 10") {
    product.replacen("Windows 10", "Windows 11", 1)
  } else if product.is_empty() {
    "Windows".to_string()
  } else {
    product.to_string()
  };
  format!("{product} {major}.{minor}.{build}")
}

/// The OS name alone, from `std::env::consts::OS`: the line outside Windows, and on Windows when the
/// registry cannot be read.
pub fn plain_system_name(os: &str) -> String {
  match os {
    "windows" => "Windows".to_string(),
    "macos" => "macOS".to_string(),
    "linux" => "Linux".to_string(),
    other => other.to_string(),
  }
}

// ####################
// # WINDOWS REGISTRY
// ####################

#[cfg(windows)]
mod registry {
  use windows::core::{w, PCWSTR};
  use windows::Win32::Foundation::ERROR_SUCCESS;
  use windows::Win32::System::Registry::{RegGetValueW, HKEY_LOCAL_MACHINE, RRF_RT_REG_DWORD, RRF_RT_REG_SZ};

  const CURRENT_VERSION_KEY: PCWSTR = w!("SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion");
  /// Room for a product name, in UTF-16 units.
  const TEXT_CAPACITY: usize = 256;

  pub fn read_text(value_name: PCWSTR) -> Option<String> {
    let mut buffer = [0u16; TEXT_CAPACITY];
    let mut size = (TEXT_CAPACITY * 2) as u32;
    // SAFETY: the buffer outlives the call and `size` holds its length in bytes.
    let status = unsafe {
      RegGetValueW(
        HKEY_LOCAL_MACHINE,
        CURRENT_VERSION_KEY,
        value_name,
        RRF_RT_REG_SZ,
        None,
        Some(buffer.as_mut_ptr().cast()),
        Some(&mut size),
      )
    };
    if status != ERROR_SUCCESS {
      return None;
    }
    let length = buffer.iter().position(|&unit| unit == 0).unwrap_or(buffer.len());
    Some(String::from_utf16_lossy(&buffer[..length]))
  }

  pub fn read_number(value_name: PCWSTR) -> Option<u32> {
    let mut value = 0u32;
    let mut size = std::mem::size_of::<u32>() as u32;
    // SAFETY: `value` outlives the call and `size` holds its length in bytes.
    let status = unsafe {
      RegGetValueW(
        HKEY_LOCAL_MACHINE,
        CURRENT_VERSION_KEY,
        value_name,
        RRF_RT_REG_DWORD,
        None,
        Some((&mut value as *mut u32).cast()),
        Some(&mut size),
      )
    };
    (status == ERROR_SUCCESS).then_some(value)
  }

  /// The product name and version as winver shows them, or None when the build number cannot be read.
  pub fn system_name() -> Option<String> {
    let build = read_text(w!("CurrentBuildNumber"))?.trim().parse::<u32>().ok()?;
    let product = read_text(w!("ProductName")).unwrap_or_default();
    let major = read_number(w!("CurrentMajorVersionNumber")).unwrap_or(10);
    let minor = read_number(w!("CurrentMinorVersionNumber")).unwrap_or(0);
    Some(super::windows_name(&product, major, minor, build))
  }
}

// ####################
// # COMMAND
// ####################

/// The system's name and version, for the Platform line of an error report.
#[tauri::command]
pub fn platform_description() -> String {
  #[cfg(windows)]
  if let Some(name) = registry::system_name() {
    return name;
  }
  plain_system_name(std::env::consts::OS)
}

#[cfg(test)]
#[path = "platform_tests.rs"]
mod tests;
