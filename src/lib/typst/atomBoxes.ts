/*
 * Where the bound values print on the pages. Each chip's printing call is sent to the compiler as an atom row
 * of the node table (its source bytes, from the source map's atom segments), and the compiler boxes every run of
 * glyphs such a call prints: one box per repeated item, one per line of a wrapped value. The atom's id carries
 * the node, the text field and the chip's offset, so a box finds its chip in the document again. The text of a
 * range carrying rules is sent the same way, piece by piece, so the page can outline it while its block is
 * selected. Atom boxes are chrome for the page (the dotted underline under data, the outline of a ruled range);
 * they never select or place anything.
 */

// -- Utils Imports --
import { chipAt } from './model/ruleSites'
import { findNode } from './model/nodeIndex'

// -- Type Imports --
import type { InlineContent, ListItem } from '../../types'
import type { ClickRegion } from './compilePreview'
import type { LeafField, NodeTableEntry, SourceMap } from './sourceMap'
import type { TextRangeId } from './model/ruleTypes'
import type { TextFieldRef } from './model/textEdits'
import type { DataPath, FlowNode, NodeId, TypstDocument } from './model/types'

// #########
// # TYPES #
// #########

/** One printed piece of a bound value on one page, in Typst points, with the trail of the repeat's copy it printed
 *  in when it did. */
export interface AtomBox {
   nodeId: NodeId
   field:  LeafField
   /** The chip's UTF-16 offset in its text. */
   offset: number
   page:   number
   x:      number
   y:      number
   width:  number
   height: number
   copy?:  number[]
}

/** One printed piece of a range of text carrying rules, on one page, in Typst points, with the trail of the repeat's
 *  copy it printed in when it did. */
export interface RangeBox {
   nodeId: NodeId
   range:  TextRangeId
   page:   number
   x:      number
   y:      number
   width:  number
   height: number
   copy?:  number[]
}

// #############
// # CONSTANTS #
// #############

// A character no node id holds, so an atom id never reads as a node's.
const SEPARATOR = '\u0001'
const ATOM_PREFIX = `${SEPARATOR}atom${SEPARATOR}`
const RANGE_PREFIX = `${SEPARATOR}range${SEPARATOR}`

// ###########
// # WRITING #
// ###########

/** One atom row per chip that prints something where it sits. */
export function atomTable(map: SourceMap): NodeTableEntry[] {
   const rows: NodeTableEntry[] = []
   for (const leaf of map.leaves) {
      for (const segment of leaf.segments) {
         if (segment.kind !== 'atom' || segment.sourceEnd <= segment.sourceStart) continue
         rows.push({
            id:    `${ATOM_PREFIX}${leaf.nodeId}${SEPARATOR}${JSON.stringify(leaf.field)}${SEPARATOR}${segment.modelStart}`,
            file:  leaf.file,
            start: segment.sourceStart,
            end:   segment.sourceEnd,
            atom:  true,
         })
      }
   }
   return rows
}

/** The model spans of each text range in a rich text, [start, end) in UTF-16 units, in text order. */
function rangeSpans(content: InlineContent): { range: TextRangeId; start: number; end: number }[] {
   const spans: { range: TextRangeId; start: number; end: number }[] = []
   let offset = 0
   for (const run of content) {
      const end = offset + run.text.length
      if (run.range !== undefined) {
         const last = spans[spans.length - 1]
         if (last !== undefined && last.range === run.range && last.end === offset) last.end = end
         else spans.push({ range: run.range, start: offset, end })
      }
      offset = end
   }
   return spans
}

/** One atom row per piece of source text of each range of text in a leaf's body or a quote's source (the chips inside
 *  a range keep their own rows), so the compiler boxes the glyphs the range prints. */
export function rangeAtomTable(map: SourceMap, document: TypstDocument): NodeTableEntry[] {
   const rows: NodeTableEntry[] = []
   for (const leaf of map.leaves) {
      if (leaf.field.kind !== 'body' && leaf.field.kind !== 'attribution') continue
      const node = findNode(document, leaf.nodeId)?.node
      const content = node === undefined ? null : leafContent(node, leaf.field)
      if (content === null) continue
      for (const span of rangeSpans(content)) {
         for (const segment of leaf.segments) {
            if (segment.kind === 'atom' || segment.kind === 'blank' || segment.kind === 'syntax' || segment.sourceEnd <= segment.sourceStart) continue
            if (segment.modelStart < span.start || segment.modelEnd > span.end) continue
            rows.push({ id: `${RANGE_PREFIX}${leaf.nodeId}${SEPARATOR}${span.range}`, file: leaf.file, start: segment.sourceStart, end: segment.sourceEnd, atom: true })
         }
      }
   }
   return rows
}

// ###########
// # READING #
// ###########

function copyOf(region: ClickRegion): { copy?: number[] } {
   return region.copy === undefined ? {} : { copy: region.copy }
}

function atomBoxOf(region: ClickRegion): AtomBox | null {
   const [nodeId, fieldText, offsetText] = region.id.slice(ATOM_PREFIX.length).split(SEPARATOR)
   try {
      const field = JSON.parse(fieldText) as LeafField
      const offset = Number(offsetText)
      if (nodeId === undefined || !Number.isInteger(offset)) return null
      return { nodeId, field, offset, page: region.page, x: region.x, y: region.y, width: region.width, height: region.height, ...copyOf(region) }
   } catch {
      // A label this build did not write is not an atom box.
      return null
   }
}

/** The compiler's boxes told apart: the nodes' (the click map), the bound values' and the ranges of text's. */
export function splitAtomBoxes(regions: readonly ClickRegion[]): { clickMap: ClickRegion[]; atomBoxes: AtomBox[]; rangeBoxes: RangeBox[] } {
   const clickMap: ClickRegion[] = []
   const atomBoxes: AtomBox[] = []
   const rangeBoxes: RangeBox[] = []
   for (const region of regions) {
      if (region.id.startsWith(RANGE_PREFIX)) {
         const [nodeId, range] = region.id.slice(RANGE_PREFIX.length).split(SEPARATOR)
         if (nodeId !== undefined && range !== undefined) rangeBoxes.push({ nodeId, range, page: region.page, x: region.x, y: region.y, width: region.width, height: region.height, ...copyOf(region) })
         continue
      }
      if (!region.id.startsWith(ATOM_PREFIX)) {
         clickMap.push(region)
         continue
      }
      const box = atomBoxOf(region)
      if (box !== null) atomBoxes.push(box)
   }
   return { clickMap, atomBoxes, rangeBoxes }
}

function itemAt(items: readonly ListItem[], path: readonly number[]): ListItem | null {
   let level = items
   let found: ListItem | null = null
   for (const index of path) {
      found = level[index] ?? null
      if (found === null) return null
      level = found.children
   }
   return found
}

function leafContent(node: FlowNode, field: LeafField): InlineContent | null {
   if (node.kind === 'title') return field.kind === 'body' ? node.richText : null
   if (node.kind !== 'block') return null
   switch (field.kind) {
      case 'body': return node.richText ?? null
      case 'attribution': return node.richAttribution ?? null
      case 'cell': return (field.header ? node.richHeaders?.[field.column] : node.richRows?.[field.row]?.[field.column]) ?? null
      case 'item': return itemAt(node.items ?? [], field.path)?.richText ?? null
   }
}

/** The text field a compiled leaf stands for in its node, or null for a list item (no chip rule is placed there). */
export function textFieldOf(node: FlowNode, field: LeafField): TextFieldRef | null {
   switch (field.kind) {
      case 'body': return node.kind === 'title' ? { kind: 'title' } : { kind: 'richText' }
      case 'attribution': return { kind: 'attribution' }
      case 'cell': return field.header ? { kind: 'tableHeader', column: field.column } : { kind: 'tableCell', row: field.row, column: field.column }
      case 'item': return null
   }
}

/** The path of the chip a box prints, read from the document as it is now, or null when that chip is gone. */
export function chipPathOfBox(document: TypstDocument, box: AtomBox): DataPath | null {
   const node = findNode(document, box.nodeId)?.node
   if (node === undefined) return null
   const content = leafContent(node, box.field)
   return content === null ? null : chipAt(content, box.offset)?.field ?? null
}
