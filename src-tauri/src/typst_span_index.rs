// Span lookups for the walks of a compiled document. A glyph, shape or image carries the span of the source it was
// made from; the walks resolve it to the syntax node it names, which gives a byte of a file. A markup file's root
// holds every paragraph's text, spaces and quotes as its direct children, and the stock lookup scans them one by
// one, so a page of text cost a scan of the file per word. Here the root's children are indexed once per file and
// searched. Spans resolve only against the sources the document was compiled from, so an index lives for one
// compile's walks.

use std::collections::HashMap;

use typst::syntax::{FileId, Source, Span, SyntaxKind, SyntaxNode};

// ####################
// # SPANS
// ####################

/// A syntax node a span names: its file, its first byte, its length, whether it is plain text.
pub type SpanNode = Option<(FileId, usize, usize, bool)>;

/// The spans of one compile's sources, resolved to their syntax nodes. The root's children are indexed once per file
/// (their span numbers rise in source order) and searched, and only the child found is descended into.
#[derive(Default)]
pub struct SpanIndex {
  roots: HashMap<FileId, Vec<(u64, usize)>>,
  known: HashMap<Span, SpanNode>,
}

impl SpanIndex {
  pub fn node(&mut self, sources: &HashMap<FileId, Source>, span: Span) -> SpanNode {
    if let Some(known) = self.known.get(&span) {
      return *known;
    }
    let resolved = span.id().and_then(|file| {
      let source = sources.get(&file)?;
      let found = self.locate(file, source, span).or_else(|| {
        let node = source.find(span)?;
        Some((node.offset(), node.len(), node.kind()))
      });
      found.map(|(offset, length, kind)| (file, offset, length, kind == SyntaxKind::Text))
    });
    self.known.insert(span, resolved);
    resolved
  }

  /// The file and first byte of the syntax node a span names.
  pub fn offset(&mut self, sources: &HashMap<FileId, Source>, span: Span) -> Option<(FileId, usize)> {
    self.node(sources, span).map(|(file, offset, _, _)| (file, offset))
  }

  fn locate(&mut self, file: FileId, source: &Source, span: Span) -> Option<(usize, usize, SyntaxKind)> {
    let root = source.root();
    let target = span.into_raw().get();
    if root.span() == span {
      return Some((0, root.len(), root.kind()));
    }
    let children = self.roots.entry(file).or_insert_with(|| {
      let mut offset = 0;
      root
        .children()
        .map(|child| {
          let entry = (child.span().into_raw().get(), offset);
          offset += child.len();
          entry
        })
        .collect()
    });
    let index = children.partition_point(|(number, _)| *number <= target).checked_sub(1)?;
    descend(root.children().as_slice().get(index)?, children[index].1, target)
  }
}

/// The node numbered `target` in a subtree starting at `offset`: a parent's number is below its children's, and
/// siblings' numbers rise left to right.
fn descend(node: &SyntaxNode, offset: usize, target: u64) -> Option<(usize, usize, SyntaxKind)> {
  if node.span().into_raw().get() == target {
    return Some((offset, node.len(), node.kind()));
  }
  let children = node.children().as_slice();
  let mut child_offset = offset;
  for (index, child) in children.iter().enumerate() {
    let next = children.get(index + 1).map(|sibling| sibling.span().into_raw().get());
    if next.map_or(true, |next| next > target) {
      if let Some(found) = descend(child, child_offset, target) {
        return Some(found);
      }
    }
    child_offset += child.len();
  }
  None
}
