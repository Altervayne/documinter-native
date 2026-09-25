// The fonts the Folder export ships. Stock Typst has neither Inter nor JetBrains Mono, so without them an exported
// document compiles in Libertinus Serif with an "unknown font family" warning. The Folder carries the bundled
// faces and their licence texts in a `fonts/` folder (the OFL requires the licence to travel with the fonts); the
// frontend packs them into the .zip, reading each file here by name as raw bytes, so the megabytes never cross the
// bridge as a JSON number array.

use tauri::ipc::Response;

use crate::typst_compile::{INTER_FONT, INTER_ITALIC_FONT, MONO_FONT};

const INTER_LICENCE: &[u8] = include_bytes!("../fonts/Inter-OFL.txt");
const MONO_LICENCE: &[u8] = include_bytes!("../fonts/JetBrainsMono-OFL.txt");

/// Every file of the Folder export's `fonts/` folder, by file name: each bundled font, then its licence text. The
/// math face is left out: stock Typst embeds the very same New Computer Modern Math.
pub const EXPORT_FONT_FILES: &[(&str, &[u8])] = &[
  ("Inter[opsz,wght].ttf", INTER_FONT),
  ("Inter-Italic[opsz,wght].ttf", INTER_ITALIC_FONT),
  ("Inter-OFL.txt", INTER_LICENCE),
  ("JetBrainsMono[wght].ttf", MONO_FONT),
  ("JetBrainsMono-OFL.txt", MONO_LICENCE),
];

/// The file names of the Folder export's `fonts/` folder, in the order they are packed.
#[tauri::command]
pub fn typst_export_font_names() -> Vec<String> {
  EXPORT_FONT_FILES.iter().map(|(name, _)| (*name).to_string()).collect()
}

/// One file of the `fonts/` folder as a raw byte body, which the frontend receives as an ArrayBuffer.
#[tauri::command]
pub fn typst_export_font_file(name: String) -> Result<Response, String> {
  EXPORT_FONT_FILES
    .iter()
    .find(|(file_name, _)| *file_name == name)
    .map(|(_, bytes)| Response::new(bytes.to_vec()))
    .ok_or_else(|| format!("no export font file is named {name}"))
}

#[cfg(test)]
#[path = "typst_export_fonts_tests.rs"]
mod tests;
