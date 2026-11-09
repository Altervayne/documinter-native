// The page delta of a live preview compile. Each page is named by a key over the digests of its node boxes and its
// text fields as the frontend receives them, so two pages share a key exactly when they carry the same data. The
// frontend keeps the boxes and fields of every key it was sent and names the keys it holds with each compile: a
// page whose key it holds goes back as its key alone, any other page in full, once per key. The digests are taken
// when a page is walked and kept with it in the walk caches, so a page served from the caches costs no hashing. The
// caches keep the pages of the document they last saw, so memory follows the document.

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

/// One page's node boxes and text fields, sent under its key. `geometry` is left out without a leaf table.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PageData {
  pub key: String,
  pub regions: Vec<ClickRegion>,
  #[serde(skip_serializing_if = "Option::is_none")]
  pub geometry: Option<Vec<FieldGeometry>>,
}

/// A compile's pages as the frontend receives them: every page's key in page order, the data of the keys it did not
/// hold, and the time the node boxes and the text fields took.
pub struct PageDelta {
  pub keys: Vec<String>,
  pub data: Vec<PageData>,
  pub regions_ms: f64,
  pub geometry_ms: Option<f64>,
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
  held: &HashSet<String>,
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
    let geometry: Option<Arc<CachedPage>> = match (&mut geometry_walk, leaves) {
      (Some(walker), Some(leaves)) => Some(caches.geometry.get(&cache_key, leaves).unwrap_or_else(|| Arc::new(walker.page(&page.frame)))),
      _ => None,
    };
    if let Some(geometry) = &geometry {
      next_geometry.insert(cache_key, geometry.clone());
    }
    geometry_ms += elapsed_ms(geometry_started);

    let key = page_key(regions.digest, geometry.as_ref().map(|cached| cached.digest));
    if !held.contains(&key) && sent.insert(key.clone()) {
      data.push(PageData {
        key: key.clone(),
        regions: regions.regions.iter().cloned().map(|region| ClickRegion { page: index, ..region }).collect(),
        geometry: geometry.map(|cached| cached.fields.iter().cloned().map(|field| FieldGeometry { page: index, ..field }).collect()),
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
  PageDelta { keys, data, regions_ms, geometry_ms: leaves.map(|_| geometry_ms) }
}

#[cfg(test)]
#[path = "typst_page_delta_tests.rs"]
mod tests;
