/*
 * Which text of a Typst document is typed on the page itself: a paragraph, a heading, a callout, a quote's passage
 * and source, the items of a list or a checklist, the title, and the header and body cells of a table (its repeated
 * rows aside), in the main flow outside a grid cell, a placed item or a Repeat; and a slot wherever it sits, in
 * content mode. The rest keeps its editor window: a click selects it, Enter opens the window. Framework free.
 */

// -- Utils Imports --
import { canEditContent } from './editPermissions'
import { findNode, walkDocument } from './model/nodeIndex'
import { rowBindingAt } from './model/pressScope'
import { isSlot } from './model/slotSetting'
import { geometryKeyOf } from './pageTextField'
import { leafFieldOf } from './textLeafTable'

// -- Type Imports --
import type { ListItem } from '../../types'
import type { CatalogDensity } from './blockKinds'
import type { FieldGeometry } from './compilePreview'
import type { CopyTrail } from './copyRegions'
import type { CanvasMode } from './editPermissions'
import type { TextFieldRef } from './model/textEdits'
import type { BlockNode, FlowNode, LeafType, NodeId, TypstDocument } from './model/types'

// #########
// # TYPES #
// #########

/** One text field the caret can stand in, with the copy of a repeat it first prints in (null outside one). */
export interface FieldStop {
   kind:     'field'
   nodeId:   NodeId
   field:    TextFieldRef
   copy:     CopyTrail | null
   isSlot:   boolean
   isInList: boolean
}

/** An image of the flow: the caret never enters it, an arrow selects it. */
export interface ImageStop {
   kind:   'image'
   nodeId: NodeId
}

export type ReadingStop = FieldStop | ImageStop

/** What a Tab leaves selected in the field it lands in. */
export type TabLanding = 'start' | 'select'

/** A header or body cell of a table. */
export function isCellField(field: TextFieldRef): boolean {
   return field.kind === 'tableHeader' || field.kind === 'tableCell'
}

// #############
// # CONSTANTS #
// #############

const TYPABLE_LEAF_TYPES: ReadonlySet<LeafType> = new Set<LeafType>(['p', 'h2', 'h3', 'h4', 'callout', 'quote', 'list', 'checklist', 'table'])

// Text inside one of these is typed in its window: a grid cell, a placed item and a Repeat's template.
const WINDOW_HOLDER_KINDS: ReadonlySet<string> = new Set(['grid', 'placed', 'repeat'])

// ###########
// # HELPERS #
// ###########

function itemIdsOf(items: readonly ListItem[]): string[] {
   return items.flatMap(item => [item.id, ...itemIdsOf(item.children)])
}

/** The text node (a leaf or the title) at `nodeId` when it is typed on the page in `mode`, else null. */
function typableLeaf(document: TypstDocument, nodeId: NodeId, mode: CanvasMode): FlowNode | null {
   if (mode !== 'content') return null
   const location = findNode(document, nodeId)
   if (location === null) return null
   const { node } = location
   const isText = node.kind === 'title' || (node.kind === 'block' && TYPABLE_LEAF_TYPES.has(node.type))
   if (!isText || !canEditContent(document, nodeId, mode)) return null
   if (isSlot(node)) return node
   if (location.region !== 'flow') return null
   const isHeld = location.ancestors.some(id => WINDOW_HOLDER_KINDS.has(findNode(document, id)?.node.kind ?? ''))
   return isHeld ? null : node
}

/** Where a field's first printing starts: its page, then the top of its first line, then its left edge. */
interface PrintingKey {
   page: number
   top:  number
   left: number
   copy: CopyTrail | null
}

const REGION_RANK: Readonly<Record<string, number>> = { header: 0, items: 1, footer: 2 }

function sameField(first: TextFieldRef, second: TextFieldRef): boolean {
   if (first.kind !== second.kind) return false
   switch (first.kind) {
      case 'listItem':    return second.kind === 'listItem' && first.itemId === second.itemId
      case 'tableHeader': return second.kind === 'tableHeader' && first.column === second.column
      case 'tableCell':   return second.kind === 'tableCell' && first.row === second.row && first.column === second.column
      default:            return true
   }
}

/** A table's printed cells in reading order: the header row unless it is turned off, then the body rows, a row range
 *  repeated over the data aside (its cells are the template of every copy). */
function tableFieldsOf(document: TypstDocument, table: BlockNode): TextFieldRef[] {
   const fields: TextFieldRef[] = []
   if (table.headerRow !== false) (table.richHeaders ?? []).forEach((_header, column) => fields.push({ kind: 'tableHeader', column }))
   const bindings = document.press === undefined ? undefined : table.rowBindings
   ;(table.richRows ?? []).forEach((row, rowIndex) => {
      if (rowBindingAt(bindings, rowIndex)?.repeat !== undefined) return
      row.forEach((_cell, column) => fields.push({ kind: 'tableCell', row: rowIndex, column }))
   })
   return fields
}

// ##############
// # PUBLIC API #
// ##############

/** The fields of a node typed on the page, in reading order; none when the node is not typed on the page. A list's
 *  items come depth first, as they print. */
export function typableFieldsOf(document: TypstDocument, nodeId: NodeId, mode: CanvasMode): TextFieldRef[] {
   const leaf = typableLeaf(document, nodeId, mode)
   if (leaf === null) return []
   if (leaf.kind === 'title') return [{ kind: 'title' }]
   if (leaf.kind !== 'block') return []
   if (leaf.type === 'table') return tableFieldsOf(document, leaf)
   if (leaf.type === 'list' || leaf.type === 'checklist') return itemIdsOf(leaf.items ?? []).map(itemId => ({ kind: 'listItem', itemId }))
   if (leaf.type === 'quote') return [{ kind: 'richText' }, { kind: 'attribution' }]
   return [{ kind: 'richText' }]
}

export function isTypableNode(document: TypstDocument, nodeId: NodeId, mode: CanvasMode): boolean {
   return typableFieldsOf(document, nodeId, mode).length > 0
}

export function isTypableField(document: TypstDocument, nodeId: NodeId, field: TextFieldRef, mode: CanvasMode): boolean {
   return typableFieldsOf(document, nodeId, mode).some(candidate => sameField(candidate, field))
}

/** The field the end of a node's printed text belongs to, where typing into the selected node starts: a list's last
 *  item, a quote's source when it has one, else its passage. Null when the node is not typed on the page, or is a
 *  list with no item. */
export function endFieldOf(document: TypstDocument, nodeId: NodeId, mode: CanvasMode): TextFieldRef | null {
   const fields = typableFieldsOf(document, nodeId, mode)
   const node = findNode(document, nodeId)?.node
   if (node?.kind === 'block' && node.type === 'quote' && (node.richAttribution ?? []).every(run => run.text === '')) return fields[0] ?? null
   return fields.at(-1) ?? null
}

/** The field Enter starts typing in when it lands at the field's start: a table's first cell. Null for any other node,
 *  where Enter types at the end of `endFieldOf`. */
export function startFieldOf(document: TypstDocument, nodeId: NodeId, mode: CanvasMode): TextFieldRef | null {
   const node = findNode(document, nodeId)?.node
   if (node?.kind !== 'block' || node.type !== 'table') return null
   return typableFieldsOf(document, nodeId, mode)[0] ?? null
}

// ##################
// # READING ORDER #
// ##################

function fieldStop(node: FlowNode, field: TextFieldRef): FieldStop {
   return { kind: 'field', nodeId: node.id, field, copy: null, isSlot: isSlot(node), isInList: field.kind === 'listItem' }
}

function printingKeyOf(stop: FieldStop, first: ReadonlyMap<string, PrintingKey>, document: TypstDocument): PrintingKey | null {
   const key = geometryKeyOf(document, stop.nodeId, stop.field)
   return key === null ? null : first.get(`${stop.nodeId}\u0000${key}`) ?? null
}

/** The first printing of each field the compile placed, by node and field key. */
function firstPrintings(pages: readonly FieldGeometry[]): Map<string, PrintingKey> {
   const first = new Map<string, PrintingKey>()
   for (const geometry of pages) {
      const line = geometry.lines[0]
      const candidate: PrintingKey = { page: geometry.page, top: line?.top ?? 0, left: line?.clusters[0]?.[2] ?? 0, copy: geometry.copy ?? null }
      const identity = `${geometry.node}\u0000${geometry.field}`
      const current = first.get(identity)
      if (current === undefined || comparePrintings(candidate, current) < 0) first.set(identity, candidate)
   }
   levelCellRows(first)
   return first
}

/** A table's cells of one row on one page take the row's topmost first line, so the cells of a row read left to right
 *  whatever their own line heights. */
function levelCellRows(first: Map<string, PrintingKey>): void {
   const tops = new Map<string, number>()
   const rowOf = (identity: string, key: PrintingKey): string | null => {
      const [node, field] = identity.split('\u0000')
      const leaf = leafFieldOf(field)
      return leaf?.kind === 'cell' ? `${node}\u0000${leaf.header}\u0000${leaf.row}\u0000${key.page}` : null
   }
   for (const [identity, key] of first) {
      const row = rowOf(identity, key)
      if (row !== null) tops.set(row, Math.min(tops.get(row) ?? key.top, key.top))
   }
   for (const [identity, key] of first) {
      const row = rowOf(identity, key)
      if (row !== null) first.set(identity, { ...key, top: tops.get(row) ?? key.top })
   }
}

function comparePrintings(first: PrintingKey, second: PrintingKey): number {
   return (first.page - second.page) || (first.top - second.top) || (first.left - second.left)
}

/** The stops in the model's order: the template's slots by region and place, then the flow as it reads. */
function modelOrder(document: TypstDocument): ReadingStop[] {
   const template: { stops: FieldStop[]; rank: number; dy: number; dx: number }[] = []
   const flow: ReadingStop[] = []
   walkDocument(document, ({ node, region, ancestors }) => {
      if (node.kind !== 'block' && node.kind !== 'title') return
      const stops = typableFieldsOf(document, node.id, 'content').map(field => fieldStop(node, field))
      if (region !== 'flow') {
         if (stops.length === 0) return
         const holder = ancestors.map(id => findNode(document, id)?.node).findLast(candidate => candidate?.kind === 'placed')
         template.push({ stops, rank: REGION_RANK[region] ?? 1, dy: holder?.kind === 'placed' ? holder.dy.value : 0, dx: holder?.kind === 'placed' ? holder.dx.value : 0 })
         return
      }
      if (stops.length > 0) {
         flow.push(...stops)
         return
      }
      const isHeld = ancestors.some(id => WINDOW_HOLDER_KINDS.has(findNode(document, id)?.node.kind ?? ''))
      if (node.kind === 'block' && node.type === 'image' && !isHeld) flow.push({ kind: 'image', nodeId: node.id })
   })
   const placed = template
      .map((entry, index) => ({ entry, index }))
      .sort((first, second) => (first.entry.rank - second.entry.rank) || (first.entry.dy - second.entry.dy) || (first.entry.dx - second.entry.dx) || (first.index - second.index))
   return [...placed.flatMap(({ entry }) => entry.stops), ...flow]
}

/**
 * Every field the caret can stand in, and every image of the flow, in the order a page reads: by the page and the top
 * of each field's first printing in `pages` (the shown compile's text geometry), so fields on other pages and
 * template slots fall where they print. A stop the compile has not printed (an empty field) keeps its place in the
 * model's order, after the stop before it.
 */
export function readingOrder(document: TypstDocument, pages: readonly FieldGeometry[]): ReadingStop[] {
   const model = modelOrder(document)
   if (pages.length === 0) return model
   const first = firstPrintings(pages)
   const keys = new Map<ReadingStop, PrintingKey>()
   for (const stop of model) {
      const key = stop.kind === 'field' ? printingKeyOf(stop, first, document) : null
      if (key !== null) keys.set(stop, key)
   }
   const ordered = model.flatMap(stop => { const key = keys.get(stop); return key === undefined ? [] : [{ stop, key }] })
      .sort((first, second) => comparePrintings(first.key, second.key))
   const result = ordered.map(entry => entry.stop)
   model.forEach((stop, index) => {
      if (keys.has(stop)) return
      result.splice(index === 0 ? 0 : result.indexOf(model[index - 1]) + 1, 0, stop)
   })
   return result.map(stop => {
      const key = keys.get(stop)
      return stop.kind === 'field' && key !== undefined ? { ...stop, copy: key.copy } : stop
   })
}

function isFieldStop(stop: ReadingStop): stop is FieldStop {
   return stop.kind === 'field'
}

/** The fields a Tab visits at a level, in order. Focused: every typable field, images skipped. Standard and Pro: the
 *  slots only, a list slot at its first item, and every cell of the table `within` (the one the caret is in). */
export function tabOrder(document: TypstDocument, level: CatalogDensity, pages: readonly FieldGeometry[], within?: NodeId): FieldStop[] {
   const fields = readingOrder(document, pages).filter(isFieldStop)
   if (level === 'focused') return fields
   return fields.filter((stop, index) => (stop.isSlot && !(stop.isInList && fields[index - 1]?.nodeId === stop.nodeId)) || (within !== undefined && stop.nodeId === within && isCellField(stop.field)))
}

/**
 * Where Tab (or Shift+Tab, `step` -1) goes from a field, wrapping at the ends; null when Tab does nothing there. In
 * Standard and Pro that is a paragraph, a heading, a callout, a quote that is no slot and any list item: Tab keeps
 * its own meaning in a list, which 5b gives (an indent), and nothing until then. A cell always has a Tab: the next cell
 * in row order, then the field after the table.
 */
export function tabTarget(
   document: TypstDocument, level: CatalogDensity, pages: readonly FieldGeometry[], from: { nodeId: NodeId; field: TextFieldRef }, step: 1 | -1,
): FieldStop | null {
   const node = findNode(document, from.nodeId)?.node
   if (node === undefined || node.kind !== 'block') return null
   const isCell = isCellField(from.field)
   if (level !== 'focused' && !isCell && (!isSlot(node) || from.field.kind === 'listItem')) return null
   const order = tabOrder(document, level, pages, isCell ? from.nodeId : undefined)
   const index = order.findIndex(stop => stop.nodeId === from.nodeId && sameField(stop.field, from.field))
   if (index === -1) return null
   return order[(index + step + order.length) % order.length]
}

/** A slot or a cell lands with its text selected, any other field with the caret at its start. */
export function tabLanding(stop: FieldStop): TabLanding {
   return stop.isSlot || isCellField(stop.field) ? 'select' : 'start'
}
