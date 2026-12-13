// The page delta of a live preview compile. Each page is named by a key over the digest of its node boxes and the
// keys of its text fields, so two pages share a key exactly when they carry the same data. Each text field is named
// by a key of its own, the digest of its serialized form. The frontend keeps the boxes of every page key and the
// lines of every field key it was sent, and names the keys it holds with each compile: a page whose key it holds goes
// back as its key alone, any other page as its boxes and the keys of its fields, and only the fields whose key it
// does not hold go in full, once per key. A keystroke so sends the field it changed, not every field of its page,
// and a field printed on every page (a running head) goes once. The digests are taken when a page is walked and kept
// with it in the walk caches, so a page served from the caches costs no hashing. The caches keep the pages of the
// document they last saw, so memory follows the document.
//
// The text fields are walked only on the pages a compile asks for (the pages in view and the caret's): a page left
// out carries no field keys, and its key says so, so the frontend asks for it again once it needs it. A page walked
// before is served from the caches whether asked for or not, and kept there.

use std::collections::hash_map::DefaultHasher;
use std::collections::{HashMap, HashSet};
use std::hash::{Hash, Hasher};
use std::sync::Arc;
use std::time::Instant;

use serde::Serialize;
use typst::syntax::{FileId, Source};
use typst_layout::PagedDocument;

use crate::typst_regions::{content_digest, label_signature, ClickRegion, NodeTable, PageRegions, RegionCache, RegionWalk};
use crate::typst_text_geometry::{CachedPage, FieldGeometry, GeometryCache, GeometryWalker, LeafTable};

/// The walk caches of one preview session.
#[derive(Default)]
pub struct WalkCaches {
  pub regions: RegionCache,
  pub geometry: GeometryCache,
}

/// One page's node boxes and the keys of its text fields in walk order, sent under its key. `fields` is left out
/// without a leaf table, and for a page whose fields were not asked for.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PageData {
  pub key: String,
  pub regions: Vec<ClickRegion>,
  #[serde(skip_serializing_if = "Option::is_none")]
  pub fields: Option<Vec<String>>,
}

/// One text field sent under its key, on page index 0.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FieldData {
  pub key: String,
  #[serde(flatten)]
  pub geometry: FieldGeometry,
}

/// A compile's pages as the frontend receives them: every page's key in page order, the data of the page keys it did
/// not hold, the fields of the field keys it did not hold, and the time the node boxes and the text fields took.
pub struct PageDelta {
  pub keys: Vec<String>,
  pub data: Vec<PageData>,
  pub fields: Vec<FieldData>,
  pub regions_ms: f64,
  pub geometry_ms: Option<f64>,
}

/// The keys the frontend holds, and the pages whose fields it asks for (`None` for every page).
#[derive(Default)]
pub struct HeldKeys {
  pub pages: HashSet<String>,
  pub fields: HashSet<String>,
  pub field_pages: Option<HashSet<usize>>,
}

/// The key of a page's data: 128 bits written as 32 hex digits, from two hashes of the same digests.
fn page_key(regions: u128, geometry: Option<u128>) -> String {
  let digest = |seed: u8| {
    let mut hasher = DefaultHasher::new();
    (seed, regions, geometry).hash(&mut hasher);
    hasher.finish()
  };
  format!("{:016x}{:016x}", digest(1), digest(2))
}

fn elapsed_ms(started: Instant) -> f64 {
  started.elapsed().as_secs_f64() * 1000.0
}

/// The delta of a compiled document against the keys the frontend holds. `hashes` are the pages' visual hashes in
/// page order; `leaves` is the leaf table, `None` when none was sent or it is empty.
pub fn page_delta(
  document: &PagedDocument,
  sources: &HashMap<FileId, Source>,
  nodes: &NodeTable,
  leaves: Option<&LeafTable>,
  hashes: &[u128],
  caches: &mut WalkCaches,
  held: &HeldKeys,
) -> PageDelta {
  let has_nodes = !nodes.is_empty();
  if has_nodes {
    caches.regions.prepare(nodes);
  }
  if leaves.is_some() {
    caches.geometry.prepare(nodes);
  }
  let no_regions = Arc::new(PageRegions { regions: Vec::new(), digest: content_digest(&Vec::<ClickRegion>::new()) });
  // Without a repeat no label changes a box or a field, so a document with none never pays for the signature.
  let labels_matter = nodes.has_repeats();
  let mut region_walk = RegionWalk::new(sources, nodes);
  let mut geometry_walk = leaves.map(|leaves| GeometryWalker::new(sources, nodes, leaves));
  let (mut next_regions, mut next_geometry) = (HashMap::new(), HashMap::new());
  let (mut keys, mut data, mut sent) = (Vec::new(), Vec::new(), HashSet::new());
  let (mut fields, mut sent_fields) = (Vec::new(), HashSet::new());
  let (mut regions_ms, mut geometry_ms) = (0.0, 0.0);
  for (index, (page, &hash)) in document.pages().iter().zip(hashes).enumerate() {
    let signature = if labels_matter { label_signature(&page.frame) } else { 0 };
    let cache_key = (hash, signature);

    let regions_started = Instant::now();
    let regions = if has_nodes {
      let regions = caches.regions.get(&cache_key).unwrap_or_else(|| Arc::new(region_walk.page(&page.frame)));
      next_regions.insert(cache_key, regions.clone());
      regions
    } else {
      no_regions.clone()
    };
    regions_ms += elapsed_ms(regions_started);

    let geometry_started = Instant::now();
    let is_asked = held.field_pages.as_ref().map_or(true, |pages| pages.contains(&index));
    let geometry: Option<Arc<CachedPage>> = match (&mut geometry_walk, leaves) {
      (Some(walker), Some(leaves)) => {
        let cached = caches.geometry.get(&cache_key, leaves);
        if cached.is_none() && !is_asked {
          None
        } else {
          Some(cached.unwrap_or_else(|| Arc::new(walker.page(&page.frame))))
        }
      }
      _ => None,
    };
    if let Some(geometry) = &geometry {
      next_geometry.insert(cache_key, geometry.clone());
    }
    let geometry = geometry.filter(|_| is_asked);
    geometry_ms += elapsed_ms(geometry_started);

    let key = page_key(regions.digest, geometry.as_ref().map(|cached| cached.digest));
    if let Some(geometry) = &geometry {
      for (field, field_key) in geometry.fields.iter().zip(&geometry.field_keys) {
        if !held.fields.contains(field_key) && sent_fields.insert(field_key.clone()) {
          fields.push(FieldData { key: field_key.clone(), geometry: field.clone() });
        }
      }
    }
    if !held.pages.contains(&key) && sent.insert(key.clone()) {
      data.push(PageData {
        key: key.clone(),
        regions: regions.regions.iter().cloned().map(|region| ClickRegion { page: index, ..region }).collect(),
        fields: geometry.map(|cached| cached.field_keys.clone()),
      });
    }
    keys.push(key);
  }
  if has_nodes {
    caches.regions.keep(next_regions);
  }
  if leaves.is_some() {
    caches.geometry.keep(next_geometry);
  }
  PageDelta { keys, data, fields, regions_ms, geometry_ms: leaves.map(|_| geometry_ms) }
}

#[cfg(test)]
#[path = "typst_page_delta_tests.rs"]
mod tests;
