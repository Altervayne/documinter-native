// What `typst compile --font-path <folder> [--input key=value ...] <file>` sees, for the tests that compile an
// export the way a user's stock Typst does: files read from disk relative to the project root (the source's
// folder), a path that climbs out of the root refused, `sys.inputs` built from the `--input` pairs, the fonts
// the CLI embeds plus every font of the given folder. It leaves out system fonts and packages, which no export
// uses. Deliberately not the app's `CompileWorld`: that one serves files from memory with no inputs and only the
// bundled fonts, so it would prove the app, not stock Typst.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use typst::diag::{FileError, FileResult};
use typst::foundations::{Bytes, Datetime, Dict, IntoValue, Str};
use typst::syntax::{FileId, RootedPath, Source, VirtualPath, VirtualRoot};
use typst::text::{Font, FontBook};
use typst::utils::LazyHash;
use typst::{Library, LibraryExt, World};

pub struct DiskWorld {
  root:    PathBuf,
  library: LazyHash<Library>,
  book:    LazyHash<FontBook>,
  fonts:   Vec<Font>,
  main:    FileId,
  sources: Mutex<HashMap<FileId, Source>>,
}

pub fn disk_file_id(path: &str) -> FileId {
  RootedPath::new(VirtualRoot::Project, VirtualPath::new(path).expect("a valid virtual path")).intern()
}

/// The fonts the stock CLI embeds, plus each face of every file in `font_folder` (a licence text holds none).
pub fn stock_fonts_with(font_folder: Option<&Path>) -> Vec<Font> {
  let mut fonts: Vec<Font> = typst_assets::fonts().flat_map(|data| Font::iter(Bytes::new(data.to_vec()))).collect();
  if let Some(folder) = font_folder {
    let mut paths: Vec<PathBuf> = std::fs::read_dir(folder)
      .expect("the font folder is readable")
      .map(|entry| entry.expect("a folder entry").path())
      .collect();
    paths.sort();
    for path in paths {
      fonts.extend(Font::iter(Bytes::new(std::fs::read(&path).expect("a font folder file is readable"))));
    }
  }
  fonts
}

impl DiskWorld {
  /// A world rooted at `root` compiling `main` (a file name inside it), with `inputs` as `--input` pairs.
  pub fn new(root: &Path, main: &str, inputs: &[(&str, &str)], fonts: Vec<Font>) -> Self {
    let mut dictionary = Dict::new();
    for (key, value) in inputs {
      dictionary.insert(Str::from(*key), (*value).into_value());
    }
    Self {
      root: root.to_path_buf(),
      library: LazyHash::new(Library::builder().with_inputs(dictionary).build()),
      book: LazyHash::new(FontBook::from_fonts(&fonts)),
      fonts,
      main: disk_file_id(&format!("/{main}")),
      sources: Mutex::new(HashMap::new()),
    }
  }

  fn path_of(&self, id: FileId) -> PathBuf {
    self.root.join(id.vpath().get_without_slash())
  }
}

impl World for DiskWorld {
  fn library(&self) -> &LazyHash<Library> {
    &self.library
  }
  fn book(&self) -> &LazyHash<FontBook> {
    &self.book
  }
  fn main(&self) -> FileId {
    self.main
  }
  fn source(&self, id: FileId) -> FileResult<Source> {
    let mut sources = self.sources.lock().expect("the source cache mutex is not poisoned");
    if let Some(source) = sources.get(&id) {
      return Ok(source.clone());
    }
    let path = self.path_of(id);
    let text = std::fs::read_to_string(&path).map_err(|error| FileError::from_io(error, &path))?;
    let source = Source::new(id, text);
    sources.insert(id, source.clone());
    Ok(source)
  }
  fn file(&self, id: FileId) -> FileResult<Bytes> {
    let path = self.path_of(id);
    std::fs::read(&path).map(Bytes::new).map_err(|error| FileError::from_io(error, &path))
  }
  fn font(&self, index: usize) -> Option<Font> {
    self.fonts.get(index).cloned()
  }
  fn today(&self, _offset: Option<typst::foundations::Duration>) -> Option<Datetime> {
    None
  }
}
