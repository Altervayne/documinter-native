// The echo spike's native side: a switch that makes the text geometry walk add, per line, the runs of glyphs it
// printed with the font instance, size and fill Typst used, and the fonts behind those runs for the webview to load
// as the same faces. Off by default and off in every test that does not ask for it, so the geometry, its digest and
// the response stay what they were. A font instance is named by its place in a registry kept for the process: the
// same face at the same variation coordinates keeps one id across compiles.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;

use serde::Serialize;
use tauri::ipc::Response;
use typst::text::{Font, FontInstance};

static IS_ENABLED: AtomicBool = AtomicBool::new(false);

/// The font instances runs were printed with, by id, and the distinct font files behind them.
struct EchoFonts {
  instances: Vec<FontInstance>,
  files: Vec<Font>,
}

static FONTS: Mutex<EchoFonts> = Mutex::new(EchoFonts { instances: Vec::new(), files: Vec::new() });

/// The code points whose advances are sent with each instance: printable Latin, Latin-1 and Latin Extended-A.
const ADVANCE_RANGE: std::ops::RangeInclusive<u32> = 0x20..=0x17F;

pub(crate) fn is_enabled() -> bool {
  IS_ENABLED.load(Ordering::Relaxed)
}

/// The id of a font instance, registered the first time it is seen.
pub(crate) fn font_id(font: &FontInstance) -> u32 {
  let mut fonts = FONTS.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
  if let Some(index) = fonts.instances.iter().position(|known| known == font) {
    return index as u32;
  }
  if !fonts.files.iter().any(|file| file == font.font()) {
    fonts.files.push(font.font().clone());
  }
  fonts.instances.push(font.clone());
  (fonts.instances.len() - 1) as u32
}

/// A registered font instance by id.
#[cfg(test)]
pub(crate) fn font_instance(id: u32) -> Option<FontInstance> {
  let fonts = FONTS.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
  fonts.instances.get(id as usize).cloned()
}

/// The advance of each character of a text in a font instance, in em, from its horizontal metrics alone: no
/// kerning, no ligature. `None` when the font has no glyph for one of them.
pub(crate) fn advance_em(font: &FontInstance, text: &str) -> Option<f64> {
  text.chars().map(|character| font.ttf().glyph_index(character).and_then(|glyph| font.x_advance(glyph.0)).map(|em| em.get())).sum()
}

/// One registered font instance as the webview loads it: its id, the file it comes from, its family, its variation
/// coordinates, and the advance in em of every character of `ADVANCE_RANGE` it has a glyph for.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EchoFont {
  pub id: u32,
  pub file: u32,
  pub family: String,
  pub variations: Vec<(String, f32)>,
  pub advances: Vec<(u32, f64)>,
}

#[tauri::command]
pub fn typst_echo_spike_set(enabled: bool) {
  IS_ENABLED.store(enabled, Ordering::Relaxed);
}

#[tauri::command]
pub fn typst_echo_spike_fonts() -> Vec<EchoFont> {
  let fonts = FONTS.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
  fonts
    .instances
    .iter()
    .enumerate()
    .map(|(id, font)| EchoFont {
      id: id as u32,
      file: fonts.files.iter().position(|file| file == font.font()).unwrap_or_default() as u32,
      family: font.info().family.clone(),
      variations: font.variations().0.iter().map(|(tag, value)| (tag.to_str_lossy().into_owned(), value.0)).collect(),
      advances: ADVANCE_RANGE
        .filter_map(|code| {
          let character = char::from_u32(code)?;
          advance_em(font, character.encode_utf8(&mut [0; 4])).map(|advance| (code, advance))
        })
        .collect(),
    })
    .collect()
}

/// The bytes of one font file runs were printed with, as a raw body the webview gives to a `FontFace`.
#[tauri::command]
pub fn typst_echo_spike_font_file(file: u32) -> Result<Response, String> {
  let fonts = FONTS.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
  fonts.files.get(file as usize).map(|font| Response::new(font.data().to_vec())).ok_or_else(|| format!("no echo font file {file}"))
}

#[cfg(test)]
#[path = "typst_echo_spike_tests.rs"]
mod tests;
