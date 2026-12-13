/*
 * The source map of an emitted Typst bundle: which bytes of which file each model node produced, and for each
 * text leaf how its source bytes line up with the model text. Source offsets are UTF-8 bytes (what Typst spans
 * and diagnostics count in), model offsets are UTF-16 code units (what the model strings count in); the two only
 * meet here and in the source writer. Resolution walks from a (file, byte) the compiler reports back to a node,
 * a line inside it, or a model offset inside a leaf.
 */

// -- Utils Imports --
import { utf8LengthOfCodePoint } from './sourceWriter'

// #########
// # TYPES #
// #########

/** How one piece of a leaf's source relates to its model text. `text` bytes are the model characters verbatim;
 *  `escape` is the source of one model character (a backslash escape, a replaced unpaired surrogate, or nothing
 *  for a stray object replacement character, which never prints); `linebreak` is the ` \ ` of one model newline
 *  (two model units for CRLF); `atom` is the call printing one bound value, standing for its one model unit
 *  (no bytes when it prints nothing where it sits), so any byte of it resolves to the chip as a whole; `blank` is the
 *  hidden glyph the preview prints in an empty field, standing for no model unit, so the field still has a line to
 *  put the caret on; `syntax` belongs to no character. */
export type SegmentKind = 'text' | 'escape' | 'linebreak' | 'atom' | 'blank' | 'syntax'

/** One contiguous piece of a leaf's source. `modelStart === modelEnd` for syntax. */
export interface LeafSegment {
   sourceStart: number
   sourceEnd:   number
   modelStart:  number
   modelEnd:    number
   kind:        SegmentKind
}

/** Which text of a node a leaf holds: a block's body, a quote's source, a table cell, or a list item by its index
 *  path. */
export type LeafField =
   | { kind: 'body' }
   | { kind: 'attribution' }
   | { kind: 'cell'; row: number; column: number; header: boolean }
   | { kind: 'item'; path: readonly number[] }

/** One text leaf: its node, its field, the file it sits in, its flattened model text, and its segments, which
 *  are contiguous, sorted and cover the leaf's whole source range. */
export interface LeafMap {
   nodeId:    string
   field:     LeafField
   file:      string
   modelText: string
   segments:  LeafSegment[]
}

/** The bytes one model node produced in one file. A node emitting a side file has one span in the file that
 *  names it and one covering the side file. `parent` indexes the enclosing span in the same file, -1 at a file's
 *  top level. `anchor` is the label on the box that stands for the node (a quarantine stub, an empty node, a
 *  placed item's outer box); `measuresOverflow` asks how far the content of that box runs past it; `repeat` marks
 *  a Repeat or a repeated grid row, whose copies carry the labels `rep-<id>-<index>` in the preview. */
export interface NodeSpan {
   nodeId:           string
   kind:             string
   file:             string
   start:            number
   end:              number
   /** 1-based line where the node's source begins, so a compiler line reads relative to the node. */
   contentStartLine: number
   parent:           number
   anchor?:          string
   measuresOverflow?: true
   repeat?:          true
}

/** Bytes owned by no node: `template` for the preamble and show rules, `document` for the title, its fields and
 *  the section headings. */
export interface OwnerSpan {
   owner: 'template' | 'document'
   file:  string
   start: number
   end:   number
}

/** Every node span in pre-order per file (a parent before its children), every leaf, every owned range. */
export interface SourceMap {
   nodes:  NodeSpan[]
   leaves: LeafMap[]
   owners: OwnerSpan[]
}

/** One row of the node table the native compiler receives: model-agnostic ids and file byte ranges. */
export interface NodeTableEntry {
   id:      string
   file:    string
   start:   number
   end:     number
   anchor?: string
   /** The call printing one bound value, boxed piece by piece rather than as a node (atomBoxes.ts). */
   atom?:   boolean
   /** The anchor's box has a fixed height the compiler measures the content against (a placed item's frame). */
   measuresOverflow?: true
   /** The node prints its template once per item, each copy labeled `rep-<id>-<index>` in the preview. */
   repeat?:  true
}

// ##############
// # RESOLUTION #
// ##############

/** The node table for the compiler, one row per node span. */
export function nodeTable(map: SourceMap): NodeTableEntry[] {
   return map.nodes.map(span => ({
      id: span.nodeId, file: span.file, start: span.start, end: span.end,
      ...(span.anchor === undefined ? {} : { anchor: span.anchor }),
      ...(span.measuresOverflow === undefined ? {} : { measuresOverflow: span.measuresOverflow }),
      ...(span.repeat === undefined ? {} : { repeat: span.repeat }),
   }))
}

/** The innermost node span holding a byte of a file, or null outside every node. An empty grid cell's span is
 *  passed over for its grid's: the cell is boxed on the page but is no node of the model. */
export function innermostNodeSpan(map: SourceMap, file: string, byte: number): NodeSpan | null {
   let innermost: NodeSpan | null = null
   for (const span of map.nodes) {
      if (span.kind === 'cell' || span.file !== file || byte < span.start || byte >= span.end) continue
      if (innermost === null || span.end - span.start < innermost.end - innermost.start) innermost = span
   }
   return innermost
}

/** Who owns a byte outside every node, or null. */
export function ownerAt(map: SourceMap, file: string, byte: number): OwnerSpan['owner'] | null {
   return map.owners.find(owned => owned.file === file && byte >= owned.start && byte < owned.end)?.owner ?? null
}

/** The leaf of a node holding a byte of a file, or null. */
export function leafAt(map: SourceMap, nodeId: string, file: string, byte: number): LeafMap | null {
   return map.leaves.find(leaf => {
      if (leaf.nodeId !== nodeId || leaf.file !== file || leaf.segments.length === 0) return false
      return byte >= leaf.segments[0].sourceStart && byte < leaf.segments[leaf.segments.length - 1].sourceEnd
   }) ?? null
}

/** The model offset (UTF-16) a source byte of a leaf stands for, or null on syntax. Inside a text segment the
 *  model code points are walked until their UTF-8 length reaches the byte; an escape or a line break stands for
 *  the model character it replaces. */
export function modelOffsetAt(leaf: LeafMap, byte: number): number | null {
   const segment = leaf.segments.find(candidate => byte >= candidate.sourceStart && byte < candidate.sourceEnd)
   if (segment === undefined || segment.kind === 'syntax') return null
   if (segment.kind !== 'text') return segment.modelStart
   let consumed = segment.sourceStart
   let model = segment.modelStart
   while (model < segment.modelEnd) {
      const codePoint = leaf.modelText.codePointAt(model) ?? 0
      const width = utf8LengthOfCodePoint(codePoint)
      if (consumed + width > byte) return model
      consumed += width
      model += codePoint > 0xFFFF ? 2 : 1
   }
   return model
}

/** The node a compiler diagnostic points into and its 1-based line counted from the node's start, or nulls
 *  when it sits outside every node. */
export function locateInSourceMap(
   map:  SourceMap,
   file: string | null | undefined,
   byte: number | null | undefined,
   line: number | null | undefined,
): { blockId: string | null; blockLine: number | null } {
   if (file === null || file === undefined || byte === null || byte === undefined) return { blockId: null, blockLine: null }
   // An empty range at a node's very end (an unclosed delimiter at the end of a side file) belongs to that node.
   const span = innermostNodeSpan(map, file, byte) ?? (byte > 0 ? innermostNodeSpan(map, file, byte - 1) : null)
   if (span === null) return { blockId: null, blockLine: null }
   const blockLine = line === null || line === undefined ? null : Math.max(1, line - span.contentStartLine + 1)
   return { blockId: span.nodeId, blockLine }
}
