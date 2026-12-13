/*
 * The node and leaf tables of a preview compile as a patch of the tables sent last. A keystroke moves every byte
 * range after it, so the native side moves the ranges of each spliced file itself, by the splice's bytes, and the
 * patch carries only the rows that move does not predict: a row whose text changed (the edited field's model
 * offsets), or a range the edit cut into. The move here is the one the native side makes (typst_preview_session.rs
 * `ByteEdit`), so a row left out is one both sides agree on.
 */

// -- Type Imports --
import type { NodeTableEntry } from './sourceMap'
import type { LeafTableEntry } from './textLeafTable'
import type { TextSplice } from './sourceSplice'

// #############
// # CONSTANTS #
// #############

/** Past this share of the rows a patch is no smaller than the tables, which then go in full. */
const MAX_PATCHED_SHARE = 0.5

// #########
// # TYPES #
// #########

/** A splice in UTF-8 bytes of the text it applies to: `start..end` replaced by `inserted` bytes. */
export interface ByteEdit {
   start:    number
   end:      number
   inserted: number
}

/** The tables a compile reads: the node table (atom rows included) and the leaf table. */
export interface PreviewTables {
   nodes:  readonly NodeTableEntry[]
   leaves: readonly LeafTableEntry[]
}

/** What a request carries in place of the tables: the rows that differ from the moved ones, by index, and the row
 *  counts, against the tables of version `base`. */
export interface TablePatch {
   base:      number
   nodes:     [number, NodeTableEntry][]
   nodeCount: number
   leaves:    [number, LeafTableEntry][]
   leafCount: number
}

// ###########
// # HELPERS #
// ###########

function isHighSurrogate(unit: number): boolean {
   return unit >= 0xd800 && unit <= 0xdbff
}

/** The UTF-8 length of the UTF-16 units `from..to` of a text, a surrogate pair counting four bytes. */
export function utf8Length(text: string, from: number, to: number): number {
   let bytes = 0
   for (let index = from; index < to; index += 1) {
      const unit = text.charCodeAt(index)
      if (unit < 0x80) bytes += 1
      else if (unit < 0x800) bytes += 2
      else if (isHighSurrogate(unit) && index + 1 < to) {
         bytes += 4
         index += 1
      } else bytes += 3
   }
   return bytes
}

/** The byte edit a splice makes on the text it applies to. */
export function byteEditOf(previous: string, splice: TextSplice): ByteEdit {
   const start = utf8Length(previous, 0, splice.start)
   const end = start + utf8Length(previous, splice.start, splice.end)
   return { start, end, inserted: utf8Length(splice.insert, 0, splice.insert.length) }
}

/** Where an edit moves the first byte of a range: before the edit it stays, at or after its end it moves with the
 *  text, inside the replaced bytes it has no place. */
export function moveStart(edit: ByteEdit, offset: number): number | null {
   if (offset <= edit.start) return offset
   if (offset >= edit.end) return offset + edit.inserted - (edit.end - edit.start)
   return null
}

/** Where an edit moves the end of a range: an end at the start of a replacement stays before it, an end at an
 *  insertion grows with it. */
export function moveEnd(edit: ByteEdit, offset: number): number | null {
   if (offset < edit.start || (offset === edit.start && edit.start !== edit.end)) return offset
   if (offset >= edit.end) return offset + edit.inserted - (edit.end - edit.start)
   return null
}

function isSameNode(moved: NodeTableEntry, start: number | null, end: number | null, next: NodeTableEntry): boolean {
   return start === next.start && end === next.end && moved.id === next.id && moved.file === next.file &&
      moved.anchor === next.anchor && Boolean(moved.atom) === Boolean(next.atom) &&
      Boolean(moved.measuresOverflow) === Boolean(next.measuresOverflow) && Boolean(moved.repeat) === Boolean(next.repeat)
}

/** Whether moving a node row by its file's edit gives the next row. */
function nodeMovesInto(previous: NodeTableEntry, next: NodeTableEntry, edits: ReadonlyMap<string, ByteEdit>): boolean {
   const edit = edits.get(previous.file)
   if (edit === undefined) return isSameNode(previous, previous.start, previous.end, next)
   return isSameNode(previous, moveStart(edit, previous.start), moveEnd(edit, previous.end), next)
}

/** Whether moving a leaf's segments by its file's edit gives the next leaf: each source range moves, each model
 *  range stays. */
function leafMovesInto(previous: LeafTableEntry, next: LeafTableEntry, edits: ReadonlyMap<string, ByteEdit>): boolean {
   if (previous.node !== next.node || previous.field !== next.field || previous.file !== next.file) return false
   if (previous.segments.length !== next.segments.length) return false
   const edit = edits.get(previous.file)
   return previous.segments.every((segment, index) => {
      const [start, end, modelStart, modelEnd, kind] = segment
      const [nextStart, nextEnd, nextModelStart, nextModelEnd, nextKind] = next.segments[index]
      const movedStart = edit === undefined ? start : moveStart(edit, start)
      const movedEnd = edit === undefined ? end : moveEnd(edit, end)
      return movedStart === nextStart && movedEnd === nextEnd && modelStart === nextModelStart && modelEnd === nextModelEnd && kind === nextKind
   })
}

/** The rows of `next` that moving the row of `previous` at the same index does not give, with their index. */
function changedRows<Row>(previous: readonly Row[], next: readonly Row[], movesInto: (previous: Row, next: Row) => boolean): [number, Row][] {
   const rows: [number, Row][] = []
   next.forEach((row, index) => {
      if (!movesInto(previous[index], row)) rows.push([index, row])
   })
   return rows
}

// ##############
// # PUBLIC API #
// ##############

/** The patch turning the tables of version `base` into `next`, the files' edits moving their ranges; null when the
 *  tables should go in full: a row count changed, or the patch would hold most of the rows. */
export function tablePatch(base: number, previous: PreviewTables, next: PreviewTables, edits: ReadonlyMap<string, ByteEdit>): TablePatch | null {
   if (previous.nodes.length !== next.nodes.length || previous.leaves.length !== next.leaves.length) return null
   const nodes = changedRows(previous.nodes, next.nodes, (row, nextRow) => nodeMovesInto(row, nextRow, edits))
   const leaves = changedRows(previous.leaves, next.leaves, (row, nextRow) => leafMovesInto(row, nextRow, edits))
   const rows = next.nodes.length + next.leaves.length
   if (nodes.length + leaves.length > rows * MAX_PATCHED_SHARE) return null
   return { base, nodes, nodeCount: next.nodes.length, leaves, leafCount: next.leaves.length }
}
