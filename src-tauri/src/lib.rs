use std::sync::Mutex;
use tauri::{Emitter, Manager};
use tauri_plugin_fs::FsExt;

use crate::lock_recovery::lock_or_recover;

// The error log file in the app log folder, written by the frontend's error channel.
mod error_log;
// Locking shared state so a panic in one holder does not poison every later caller.
mod lock_recovery;
// Every Rust panic written to the error log and announced to the frontend.
mod panic_hook;
// The bookmarks outline written into a PDF the print engine produced.
mod pdf_outline;
// The system name and version for the Platform line of an error report.
mod platform;
mod pre_release;
// Recovery copies of unsaved documents, written when the whole app crashes.
mod recovery_copy;
// In-process Typst compiler backing the live document preview.
mod typst_compile;
// The fonts and licence texts the Typst Folder export ships beside the source.
mod typst_export_fonts;
// The preview's page images, rasterized on request and served under their own URI scheme.
mod typst_pages;
// A placed item lifted off its page for a drag: the page without it and the item alone.
mod typst_lift;
// The node table sent with each compile and the node boxes walked from the laid-out pages.
mod typst_regions;
// The page delta of a preview compile: each page's key, and the boxes and fields of the keys the frontend lacks.
mod typst_page_delta;
// What a preview session keeps between compiles: the sources it was sent last, applied splices, its walk caches.
mod typst_preview_session;
// Span lookups shared by the walks of a compiled document.
mod typst_span_index;
// Where each text field prints: its lines and glyph clusters, walked at compile time from the compile's own sources.
mod typst_text_geometry;
// The echo's switch, the runs its geometry carries, and the fonts behind them.
mod typst_echo;
// A stand-in for the stock `typst` command, for the tests that compile an export the way a user would.
#[cfg(test)]
mod typst_disk_world;
// What the Press pass tests share: the checked-in folders, a stock compile, the pages read back as text and looks.
#[cfg(test)]
mod typst_gate_support;
// The invoice filled from data, exported as a Folder and compiled from each of its data files.
#[cfg(test)]
mod typst_press_gate_tests;
// The conditional rules on the invoice, a statement and a reminder, and the parity probe of the rule evaluator.
#[cfg(test)]
mod typst_rules_gate_tests;
// The date formats, long, short and ISO, in each language of the helpers.
#[cfg(test)]
mod typst_dates_gate_tests;
// Every empty node keeps a box on the page: the emitted forms, and the golden document of every empty kind.
#[cfg(test)]
mod typst_empty_nodes_tests;

#[cfg(test)]
mod typst_master_forms_tests;

#[cfg(test)]
mod typst_table_lines_tests;

// The Documint page header promoted into the flow: logos, the title and the meta fields inside the text area.
#[cfg(test)]
mod typst_title_area_tests;

// Drops into grid cells and placed bodies: the real boxes the canvas resolves them against.
#[cfg(test)]
mod typst_cell_drops_tests;

// Flow placed items drawn on the page's layers, in front of the text or behind it.
#[cfg(test)]
mod typst_flow_items_tests;

// Content aligned inside a placed frame, and a frame fitting its content grown from its pinned side.
#[cfg(test)]
mod typst_content_align_tests;

// Header and footer band blocks kept inside the page, whatever the band's room.
#[cfg(test)]
mod typst_band_overflow_tests;

// Every paper of the catalog, turned both ways, and custom sizes: each page prints at its size.
#[cfg(test)]
mod typst_paper_tests;

// The repeating group: a Repeat and a repeated grid row exported and previewed, each copy labeled in the preview only.
#[cfg(test)]
mod typst_repeat_gate_tests;

// The node boxes of a repeat's copies: one box per copy for each template node, keyed by the copy's trail.
#[cfg(test)]
mod typst_repeat_regions_tests;

// The quote: its stock call under the document's quote rule, each text field boxed on its own.
#[cfg(test)]
mod typst_quote_tests;

// Headings at the foot of a page: each moves on with its text, bare or inside its wrappers.
#[cfg(test)]
mod typst_heading_tests;

// A document's styles: each page prints what the style resolver says of it, field by field.
#[cfg(test)]
mod typst_styles_tests;

// Paragraphs in a custom style: each prints what the style resolver says, and typing in an empty one moves nothing.
#[cfg(test)]
mod typst_paragraph_styles_tests;

// Text colors read from the data: each word prints in the color the panels name, in every exported form.
#[cfg(test)]
mod typst_text_colors_tests;

// The colors a page template names: each header is a file of its own and finds the ones the template module binds.
#[cfg(test)]
mod typst_page_template_colors_tests;

// Dividers: every form, width and alignment, read back from the shapes on the page.
#[cfg(test)]
mod typst_dividers_tests;
#[cfg(test)]
mod typst_contents_tests;

// Captions of images and tables: long tables breaking under one, every container, each field of the caption style.
#[cfg(test)]
mod typst_captions_tests;

// Shape items on a page template: native shapes at their frames, their stroke parts and opacity, their paint order.
#[cfg(test)]
mod typst_shapes_tests;

// Shape items of the main flow: at their offsets from the paragraph they are anchored to, behind the text.
#[cfg(test)]
mod typst_anchored_shapes_tests;

// Gradient and tiling fills on shape items: each gradient's kind, stops and angle, the tilings, the scaled alpha.
#[cfg(test)]
mod typst_shape_paints_tests;

// An imported SVG on a page template: drawn as a vector image from its file or its text, filling its frame exactly.
#[cfg(test)]
mod typst_svg_decor_tests;

// Path shape items: their frames, curves through their stored nodes, a straight close, open paths left open.
#[cfg(test)]
mod typst_shape_paths_tests;

// Raw nodes: an error kept to its side file, a stub compiling in its place, scope not leaking, page effects refused.
#[cfg(test)]
mod typst_raw_nodes_tests;

// Raw nodes in a document filled from data: the Press names and the item in every form, the broken one left out alike.
#[cfg(test)]
mod typst_raw_press_tests;

// ####################
// # BINDER FOLDER GRANT
// ####################
// Grant a user-picked Binder folder to the fs scope at runtime; persisted-scope restores it next launch.

// Grant an EXISTING folder (open + launch-restore). Grant only, never creates, so a deleted Binder is
// not resurrected: the frontend's exists check then falls back to the Welcome screen.
#[tauri::command]
async fn allow_binder_directory(app: tauri::AppHandle, path: String) -> Result<(), String> {
  app
    .fs_scope()
    .allow_directory(&path, true)
    .map_err(|error| error.to_string())
}

// Create a NEW Binder folder then grant it (create only). std::fs is not gated by the fs capability
// scope, so creating the folder + its parents here avoids the chicken-and-egg where the scoped mkdir
// would need the not-yet-granted (and not-yet-existing) path already in scope.
#[tauri::command]
async fn create_binder_directory(app: tauri::AppHandle, path: String) -> Result<(), String> {
  std::fs::create_dir_all(&path).map_err(|error| format!("Could not create {path}: {error}"))?;
  app
    .fs_scope()
    .allow_directory(&path, true)
    .map_err(|error| error.to_string())
}

// Delete a Binder folder and everything under it (the user-confirmed "delete this Binder" action). std::fs
// (ungated), same trust model as create: the user drove it through a name-typed confirmation. The scope
// grant is left as-is; a stale grant to a now-gone folder is harmless.
//
// The frontend disposes the active Binder's backend (closing its index.sqlite + folder watch) BEFORE this
// runs, so the folder is unlocked. On Windows a just-closed handle can still linger a few ms, so retry with
// a short backoff; NotFound (already gone) counts as success. Sync, so the backoff sleep never blocks the
// async runtime.
#[tauri::command]
fn delete_binder_directory(path: String) -> Result<(), String> {
  let mut last_error = String::new();
  for attempt in 0..5 {
    match std::fs::remove_dir_all(&path) {
      Ok(()) => return Ok(()),
      Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(()),
      Err(error) => {
        last_error = format!("Could not delete {path}: {error}");
        if attempt < 4 {
          std::thread::sleep(std::time::Duration::from_millis(80));
        }
      }
    }
  }
  Err(last_error)
}

// ####################
// # HIDE THE CACHE FOLDER
// ####################
// The `.documinter/` cache is dot-prefixed, which hides it on macOS / Linux, but Windows Explorer shows
// dot-folders. This sets the Windows hidden attribute (via attrib, no extra crate, no console flash). A
// no-op off Windows. Called after the cache folder is created; setting it again is harmless.
#[tauri::command]
fn set_path_hidden(path: String) -> Result<(), String> {
  #[cfg(windows)]
  {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    let windows_path = path.replace('/', "\\");
    std::process::Command::new("attrib")
      .args(["+h", &windows_path])
      .creation_flags(CREATE_NO_WINDOW)
      .output()
      .map_err(|error| error.to_string())?;
  }
  #[cfg(not(windows))]
  {
    let _ = path;
  }
  Ok(())
}

// ####################
// # DIALOG FILE I/O
// ####################
// Read / write a file at a user-picked dialog path. That path is outside the granted Binder scope, so it
// uses std::fs (ungated) rather than the scoped fs plugin: the user drove the native dialog, so the access
// is consented, the same trust model as create_binder_directory.

// Write a text export to the chosen path.
#[tauri::command]
fn write_text_file(path: String, contents: String) -> Result<(), String> {
  std::fs::write(&path, contents).map_err(|error| format!("Could not write {path}: {error}"))
}

// Write binary bytes (the gzip Tin) to the chosen path.
#[tauri::command]
fn write_binary_file(path: String, bytes: Vec<u8>) -> Result<(), String> {
  std::fs::write(&path, bytes).map_err(|error| format!("Could not write {path}: {error}"))
}

// Read a UTF-8 file at the chosen path (JSON / Markdown import).
#[tauri::command]
fn read_text_file(path: String) -> Result<String, String> {
  std::fs::read_to_string(&path).map_err(|error| format!("Could not read {path}: {error}"))
}

// Read raw bytes at the chosen path (the gzip Tin, decompressed on the frontend).
#[tauri::command]
fn read_binary_file(path: String) -> Result<Vec<u8>, String> {
  std::fs::read(&path).map_err(|error| format!("Could not read {path}: {error}"))
}

// ####################
// # LAUNCH FILE (.mint / .tin association)
// ####################
// Double-clicking a .mint document or a .tin bundle in the OS launches Documinter with the file path as
// an argument. The path is captured here (from argv on a cold start, or from a second instance's argv via
// single-instance) and drained once by the frontend, which decides by extension what to do with it.

// The pending launch path: set from argv, drained once by take_launch_file. Behind a Mutex so it can be
// shared managed state the single-instance callback also writes.
#[derive(Default)]
struct LaunchFile(Mutex<Option<String>>);

// The first argument naming a launchable file (a .mint document, a .tin bundle, or a .mintplate
// template), or None. args[0] is the executable, so it is skipped. `.mintplate` is checked before the
// `.mint` suffix would matter, but ends_with is exact so "x.mintplate" never matches ".mint" anyway.
fn first_launch_argument(args: &[String]) -> Option<String> {
  args
    .iter()
    .skip(1)
    .find(|argument| {
      let lower = argument.to_lowercase();
      lower.ends_with(".mint") || lower.ends_with(".tin") || lower.ends_with(".mintplate")
    })
    .cloned()
}

// Drain the pending launch path (returns it, then clears it). The frontend calls this once on mount to
// pick up a cold-start file.
#[tauri::command]
fn take_launch_file(state: tauri::State<'_, LaunchFile>) -> Option<String> {
  lock_or_recover(&state.0).take()
}

// The Binder root for a file: the nearest ancestor directory that holds a `.documinter/` folder, or None
// for a loose file outside any Binder. std::fs (ungated), same trust model as the dialog paths above: the
// OS handed us this path from a user double-click.
#[tauri::command]
fn resolve_binder_root(file_path: String) -> Option<String> {
  let mut current = std::path::Path::new(&file_path).parent();
  while let Some(directory) = current {
    if directory.join(".documinter").is_dir() {
      return Some(directory.to_string_lossy().into_owned());
    }
    current = directory.parent();
  }
  None
}

// ####################
// # DIRECT-TO-FILE PDF
// ####################
// Render the frontend's paged print HTML to a real A4 PDF at a chosen path with no OS print dialog. The
// HTML lands in a temp file that a HIDDEN webview loads, so its own engine lays out the pages; then
// WebView2's PrintToPdf writes them to the target. Windows-only: PrintToPdf lives on ICoreWebView2_7, a
// WebView2 interface. Off Windows the command errors so the frontend prints through the browser instead.

// A monotone stamp for the temp file name + hidden window label, so two concurrent renders never collide.
#[cfg(windows)]
fn pdf_render_stamp() -> u128 {
  use std::sync::atomic::{AtomicU64, Ordering};
  use std::time::{SystemTime, UNIX_EPOCH};
  static COUNTER: AtomicU64 = AtomicU64::new(0);
  let nanos = SystemTime::now()
    .duration_since(UNIX_EPOCH)
    .map(|elapsed| elapsed.as_nanos())
    .unwrap_or(0);
  nanos.wrapping_add(COUNTER.fetch_add(1, Ordering::Relaxed) as u128)
}

// Drive the loaded webview's WebView2 to write the PDF. Runs on the thread that owns the webview (inside
// with_webview), where COM calls are legal. PrintToPdf is asynchronous: its completion handler fires later
// on this same thread, so `done` carries the outcome back to the awaiting command.
#[cfg(windows)]
unsafe fn render_webview_to_pdf(
  platform: tauri::webview::PlatformWebview,
  path: &str,
  landscape: bool,
  done: std::sync::mpsc::Sender<Result<(), String>>,
) -> Result<(), String> {
  use webview2_com::Microsoft::Web::WebView2::Win32::{
    ICoreWebView2Environment6, ICoreWebView2_7, COREWEBVIEW2_PRINT_ORIENTATION_LANDSCAPE,
    COREWEBVIEW2_PRINT_ORIENTATION_PORTRAIT,
  };
  use webview2_com::PrintToPdfCompletedHandler;
  use windows::core::{Interface, PCWSTR};

  // The controller yields the CoreWebView2; ICoreWebView2_7 carries PrintToPdf and Environment6 mints a
  // print settings object. Both reach their interface through a QueryInterface cast.
  let core = platform
    .controller()
    .CoreWebView2()
    .map_err(|error| error.to_string())?;
  let printer: ICoreWebView2_7 = core.cast().map_err(|error| error.to_string())?;
  let environment: ICoreWebView2Environment6 = platform
    .environment()
    .cast()
    .map_err(|error| error.to_string())?;

  // A4 in inches, zero margins (the HTML owns them), backgrounds on so accent / callout fills print.
  // Orientation follows the document format.
  let settings = environment
    .CreatePrintSettings()
    .map_err(|error| error.to_string())?;
  let orientation = if landscape {
    COREWEBVIEW2_PRINT_ORIENTATION_LANDSCAPE
  } else {
    COREWEBVIEW2_PRINT_ORIENTATION_PORTRAIT
  };
  settings
    .SetOrientation(orientation)
    .map_err(|error| error.to_string())?;
  settings.SetPageWidth(8.27).map_err(|error| error.to_string())?;
  settings.SetPageHeight(11.69).map_err(|error| error.to_string())?;
  settings.SetMarginTop(0.0).map_err(|error| error.to_string())?;
  settings.SetMarginBottom(0.0).map_err(|error| error.to_string())?;
  settings.SetMarginLeft(0.0).map_err(|error| error.to_string())?;
  settings.SetMarginRight(0.0).map_err(|error| error.to_string())?;
  settings
    .SetShouldPrintBackgrounds(true)
    .map_err(|error| error.to_string())?;

  // A null-terminated wide path for the LPCWSTR argument, kept alive across the call. The handler maps
  // its HRESULT + success flag onto the channel.
  let target: Vec<u16> = path.encode_utf16().chain(std::iter::once(0)).collect();
  let handler = PrintToPdfCompletedHandler::create(Box::new(move |result, is_successful| {
    match result {
      Ok(()) if is_successful => {
        let _ = done.send(Ok(()));
      }
      Ok(()) => {
        let _ = done.send(Err("pdf-print-unsuccessful".to_string()));
      }
      Err(error) => {
        let _ = done.send(Err(error.to_string()));
      }
    }
    Ok(())
  }));

  printer
    .PrintToPdf(PCWSTR(target.as_ptr()), &settings, &handler)
    .map_err(|error| error.to_string())?;
  Ok(())
}

// Windows: stage the HTML, load it in a hidden window, wait for the load, then render to the chosen path.
// The bookmarks go in after the render. The result is the reason the saved PDF has none (the file itself is
// fine), or null when it has them or none were asked for.
#[cfg(windows)]
#[tauri::command]
async fn print_html_to_pdf(
  app: tauri::AppHandle,
  html: String,
  path: String,
  landscape: bool,
  outline: Vec<pdf_outline::OutlineEntry>,
  expected_pages: u32,
) -> Result<Option<String>, String> {
  use std::sync::mpsc;
  use std::sync::{Arc, Mutex};
  use std::time::Duration;
  use tauri::webview::PageLoadEvent;
  use tauri::{WebviewUrl, WebviewWindowBuilder};

  // Stage the HTML as a temp file the hidden webview loads over file://. std::fs (ungated) writes it,
  // matching the dialog-path trust model above.
  let stamp = pdf_render_stamp();
  let temp_path = std::env::temp_dir().join(format!("documinter-print-{stamp}.html"));
  std::fs::write(&temp_path, html).map_err(|error| error.to_string())?;
  let file_url =
    tauri::Url::from_file_path(&temp_path).map_err(|_| "pdf-bad-temp-path".to_string())?;

  // A hidden A4-sized window pointed at the staged file. on_page_load signals load completion; its Sender
  // sits behind a Mutex so the closure meets the hook's Fn + Sync bound.
  let (load_tx, load_rx) = mpsc::channel::<()>();
  let load_tx = Arc::new(Mutex::new(load_tx));
  let window = WebviewWindowBuilder::new(&app, format!("pdf-render-{stamp}"), WebviewUrl::External(file_url))
    .visible(false)
    .inner_size(816.0, 1056.0)
    .on_page_load(move |_window, payload| {
      if payload.event() == PageLoadEvent::Finished {
        if let Ok(sender) = load_tx.lock() {
          let _ = sender.send(());
        }
      }
    })
    .build()
    .map_err(|error| error.to_string())?;

  // Wait for the load before printing, or the PDF comes out blank. Bounded so a load that never fires
  // cannot wedge the command. The short settle covers late webfont / image decode the load event misses.
  let _ = load_rx.recv_timeout(Duration::from_secs(15));
  std::thread::sleep(Duration::from_millis(400));

  // Reach the webview on its own thread and print. The completion handler fires there later; the channel
  // carries its result back, bounded so a handler that never fires still returns.
  let (done_tx, done_rx) = mpsc::channel::<Result<(), String>>();
  let render_path = path.clone();
  let dispatch = window.with_webview(move |platform| {
    let outcome = unsafe { render_webview_to_pdf(platform, &render_path, landscape, done_tx.clone()) };
    if let Err(error) = outcome {
      let _ = done_tx.send(Err(error));
    }
  });

  let result = match dispatch {
    Ok(()) => done_rx
      .recv_timeout(Duration::from_secs(60))
      .unwrap_or_else(|_| Err("pdf-print-timeout".to_string())),
    Err(error) => Err(error.to_string()),
  };

  // Best-effort teardown whether the render succeeded or failed.
  let _ = window.close();
  let _ = std::fs::remove_file(&temp_path);
  result?;
  Ok(pdf_outline::apply_outline(std::path::Path::new(&path), outline, expected_pages))
}

// Off Windows there is no PrintToPdf; error out so the frontend falls back to the browser print.
#[cfg(not(windows))]
#[tauri::command]
async fn print_html_to_pdf(
  _app: tauri::AppHandle,
  _html: String,
  _path: String,
  _landscape: bool,
  _outline: Vec<pdf_outline::OutlineEntry>,
  _expected_pages: u32,
) -> Result<Option<String>, String> {
  Err("pdf-unsupported-platform".to_string())
}

// ####################
// # CLIPBOARD READ GRANT
// ####################
// Ctrl+V reads the system clipboard with navigator.clipboard, and WebView2 asks the user a browser-style
// permission question for that. The app answers it itself, so pasting feels native. The grant is for the
// clipboard-read kind and for the app's OWN page only; every other kind, and every other origin, keeps
// WebView2's default behaviour.

// The origins the app's page is served from in a development build: the Vite dev server (build.devUrl in
// tauri.conf.json, which may land on the next port when 5173 is taken).
#[cfg(any(windows, test))]
const DEVELOPMENT_ORIGINS: [&str; 2] = ["http://localhost:5173", "http://localhost:5174"];

// The origins Tauri serves the bundled page from in a release build: http or https on Windows (by the
// useHttpsScheme setting), and the tauri scheme elsewhere.
#[cfg(any(windows, test))]
const RELEASE_ORIGINS: [&str; 3] = ["http://tauri.localhost", "https://tauri.localhost", "tauri://localhost"];

// Whether a permission request comes from the app's own page. Only scheme://host[:port] is compared,
// exactly: a lookalike host, another port, user info, an empty or malformed URI all fail.
#[cfg(any(windows, test))]
fn is_own_page_origin(uri: &str, development: bool) -> bool {
  let Some((scheme, remainder)) = uri.split_once("://") else {
    return false;
  };
  let authority = remainder.split(['/', '?', '#']).next().unwrap_or("");
  let origin = format!("{}://{}", scheme.to_ascii_lowercase(), authority.to_ascii_lowercase());
  let allowed: &[&str] = if development { &DEVELOPMENT_ORIGINS } else { &RELEASE_ORIGINS };
  allowed.contains(&origin.as_str())
}

// Answer one permission request: allow a clipboard read from the app's own page, touch nothing else. Setting
// a state other than the default is what keeps WebView2 from showing its own prompt.
#[cfg(windows)]
unsafe fn answer_permission_request(
  arguments: &webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2PermissionRequestedEventArgs,
) -> windows::core::Result<()> {
  use webview2_com::Microsoft::Web::WebView2::Win32::{
    COREWEBVIEW2_PERMISSION_KIND, COREWEBVIEW2_PERMISSION_KIND_CLIPBOARD_READ, COREWEBVIEW2_PERMISSION_STATE_ALLOW,
  };
  use webview2_com::take_pwstr;
  use windows::core::PWSTR;

  let mut kind = COREWEBVIEW2_PERMISSION_KIND::default();
  arguments.PermissionKind(&mut kind)?;
  if kind != COREWEBVIEW2_PERMISSION_KIND_CLIPBOARD_READ {
    return Ok(());
  }

  let mut raw_uri = PWSTR::null();
  arguments.Uri(&mut raw_uri)?;
  let uri = take_pwstr(raw_uri);
  if is_own_page_origin(&uri, cfg!(debug_assertions)) {
    arguments.SetState(COREWEBVIEW2_PERMISSION_STATE_ALLOW)?;
  }
  Ok(())
}

// Register the permission handler on the loaded webview. Runs on the thread that owns the webview (inside
// with_webview). The event token is dropped on purpose: the registration is never removed, WebView2 keeps
// its own reference to the handler, and both live as long as the window.
#[cfg(windows)]
unsafe fn allow_own_clipboard_read(platform: tauri::webview::PlatformWebview) -> Result<(), String> {
  use webview2_com::PermissionRequestedEventHandler;

  let core = platform
    .controller()
    .CoreWebView2()
    .map_err(|error| error.to_string())?;
  let handler = PermissionRequestedEventHandler::create(Box::new(|_sender, arguments| {
    // A failed read of the request leaves it unanswered, which is the default behaviour.
    if let Some(arguments) = arguments {
      let _ = answer_permission_request(&arguments);
    }
    Ok(())
  }));
  let mut token = 0i64;
  core
    .add_PermissionRequested(&handler, &mut token)
    .map_err(|error| error.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    // Single-instance MUST be first: a second launch (a .mint or .tin double-clicked while running)
    // focuses the open window and forwards its argv here instead of spawning a duplicate. The callback
    // stores the launched file + notifies the frontend, which opens it.
    .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
      if let Some(path) = first_launch_argument(&argv) {
        if let Some(state) = app.try_state::<LaunchFile>() {
          *lock_or_recover(&state.0) = Some(path.clone());
        }
        let _ = app.emit("launch-open-file", path);
      }
      if let Some(window) = app.get_webview_window("main") {
        let _ = window.set_focus();
      }
    }))
    // Opens external links in the OS default handler instead of the webview.
    .plugin(tauri_plugin_opener::init())
    // Filesystem access for the Binder folder, with the native change watcher.
    .plugin(tauri_plugin_fs::init())
    .plugin(tauri_plugin_dialog::init())
    // SQLite for the rebuildable `.documinter/index.sqlite` search cache.
    .plugin(tauri_plugin_sql::Builder::default().build())
    // Persists the runtime-granted Binder-folder scope across restarts.
    .plugin(tauri_plugin_persisted_scope::init())
    // In-app updates from the signed latest.json on the public GitHub releases; process holds the relaunch.
    .plugin(tauri_plugin_updater::Builder::new().build())
    .plugin(tauri_plugin_process::init())
    // The pending launch path (.mint or .tin), drained by take_launch_file.
    .manage(LaunchFile::default())
    // The live Typst preview's page images. Rasterizing a page takes tens of milliseconds, so each request is
    // answered from the blocking pool, never on the thread that owns the webview.
    .register_asynchronous_uri_scheme_protocol(typst_pages::PAGE_SCHEME, |_context, request, responder| {
      let path = request.uri().path().to_string();
      tauri::async_runtime::spawn_blocking(move || responder.respond(typst_pages::serve_page_guarded(&path)));
    })
    // Capture a cold-start launch argument (a double-click that launched this instance) before the
    // frontend mounts, so its take_launch_file call finds it.
    .setup(|app| {
      let args: Vec<String> = std::env::args().collect();
      if let Some(path) = first_launch_argument(&args) {
        *lock_or_recover(&app.state::<LaunchFile>().0) = Some(path);
      }
      // Paste without WebView2's clipboard permission prompt.
      #[cfg(windows)]
      if let Some(window) = app.get_webview_window("main") {
        let _ = window.with_webview(|platform| {
          if let Err(error) = unsafe { allow_own_clipboard_read(platform) } {
            eprintln!("Could not register the clipboard permission handler: {error}");
          }
        });
      }
      // From here on a panic reaches the error log and the frontend. Without a log folder it still reaches
      // the default hook.
      if let Ok(log_directory) = app.path().app_log_dir() {
        let handle = app.handle().clone();
        let app_version = app.package_info().version.to_string();
        panic_hook::install_panic_hook(
          log_directory,
          app_version,
          Box::new(move |record| {
            let _ = handle.emit(panic_hook::PANIC_EVENT, record);
          }),
        );
      }
      Ok(())
    })
    .invoke_handler(tauri::generate_handler![
      allow_binder_directory,
      create_binder_directory,
      delete_binder_directory,
      set_path_hidden,
      write_text_file,
      write_binary_file,
      read_text_file,
      read_binary_file,
      take_launch_file,
      resolve_binder_root,
      print_html_to_pdf,
      typst_compile::compile_typst_to_svg,
      typst_compile::compile_typst_preview,
      typst_compile::compile_typst_to_pdf,
      typst_compile::register_typst_assets,
      typst_compile::retain_typst_assets,
      typst_lift::typst_lift,
      typst_pages::typst_page_png,
      typst_export_fonts::typst_export_font_names,
      typst_export_fonts::typst_export_font_file,
      typst_echo::typst_echo_set,
      typst_echo::typst_echo_fonts,
      typst_echo::typst_echo_font_file,
      error_log::append_error_log,
      error_log::read_error_log,
      error_log::clear_error_log,
      platform::platform_description,
      pre_release::check_release_update,
      recovery_copy::write_recovery_copy,
      recovery_copy::read_recovery_copies,
      recovery_copy::delete_recovery_copy
    ])
    .run(tauri::generate_context!())
    .expect("error while running tauri application");
}

#[cfg(test)]
mod own_page_origin_tests {
  use super::is_own_page_origin;

  #[test]
  fn development_accepts_the_dev_server_ports() {
    assert!(is_own_page_origin("http://localhost:5173/", true));
    assert!(is_own_page_origin("http://localhost:5173/some/page?x=1#top", true));
    assert!(is_own_page_origin("http://localhost:5174", true));
  }

  #[test]
  fn release_accepts_the_tauri_origins() {
    assert!(is_own_page_origin("http://tauri.localhost/", false));
    assert!(is_own_page_origin("https://tauri.localhost/index.html", false));
    assert!(is_own_page_origin("tauri://localhost", false));
    assert!(is_own_page_origin("HTTP://Tauri.Localhost/", false));
  }

  #[test]
  fn a_build_refuses_the_other_builds_origins() {
    assert!(!is_own_page_origin("http://tauri.localhost/", true));
    assert!(!is_own_page_origin("http://localhost:5173/", false));
    assert!(!is_own_page_origin("http://localhost:5174/", false));
  }

  #[test]
  fn other_sites_and_lookalikes_are_refused() {
    for development in [true, false] {
      assert!(!is_own_page_origin("https://example.com/", development));
      assert!(!is_own_page_origin("http://tauri.localhost.evil.com/", development));
      assert!(!is_own_page_origin("http://localhost:5173.evil.com/", development));
      assert!(!is_own_page_origin("http://localhost:5173@evil.com/", development));
      assert!(!is_own_page_origin("http://evil.com/?next=http://localhost:5173", development));
      assert!(!is_own_page_origin("http://localhost:8080/", development));
      assert!(!is_own_page_origin("http://localhost/", development));
      assert!(!is_own_page_origin("https://localhost:5173/", development));
    }
  }

  #[test]
  fn empty_and_malformed_uris_are_refused() {
    for development in [true, false] {
      assert!(!is_own_page_origin("", development));
      assert!(!is_own_page_origin("about:blank", development));
      assert!(!is_own_page_origin("localhost:5173", development));
      assert!(!is_own_page_origin("://", development));
      assert!(!is_own_page_origin("tauri.localhost", development));
    }
  }
}
