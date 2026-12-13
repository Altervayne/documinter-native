/*
 * Which text of a Typst document is typed on the page itself: a paragraph, a heading, a callout, a quote's passage
 * and source, the items of a list or a checklist, the title, and the header and body cells of a table, in the main
 * flow outside a grid cell or a placed item; and a slot wherever it sits, in content mode. Text in a Repeat's
 * template and the cells of a repeated table row are typed in any copy and edit every copy. The rest keeps its editor
 * window: a click selects it, Enter opens the window. Framework free.
 */

// -- Utils Imports --
import { sameCopy } from './copyRegions'
import { canEditContent } from './editPermissions'
import { findNode, walkDocument } from './model/nodeIndex'
import { rowBindingAt } from './model/pressScope'
import { isSlot } from './model/slotSetting'
import { geometryKeyOf } from './pageTextField'
import { printingsIn } from './textGeometry'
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

/** One print of a text field the caret can stand in: the copy of a repeat it prints in (null outside one) and, for a
 *  cell of a repeated table row, which of the copy's prints it is. */
export interface FieldStop {
   kind:     'field'
   nodeId:   NodeId
   field:    TextFieldRef
   copy:     CopyTrail | null
   print?:   number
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

// Text inside one of these is typed in its window: a grid cell and a placed item.
const WINDOW_HOLDER_KINDS: ReadonlySet<string> = new Set(['grid', 'placed'])

// An image inside one of these is no reading stop: an arrow passes it.
const IMAGE_HOLDER_KINDS: ReadonlySet<string> = new Set(['grid', 'placed', 'repeat'])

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

/** Where a printing of a field starts: its page, then the top of its first line, then its left edge; with its copy
 *  and which of the copy's printings it is. */
interface PrintingKey {
   page:  number
   top:   number
   left:  number
   copy:  CopyTrail | null
   print: number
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

/** A table's printed cells in reading order: the header row unless it is turned off, then the body rows. */
function tableFieldsOf(table: BlockNode): TextFieldRef[] {
   const fields: TextFieldRef[] = []
   if (table.headerRow !== false) (table.richHeaders ?? []).forEach((_header, column) => fields.push({ kind: 'tableHeader', column }))
   ;(table.richRows ?? []).forEach((row, rowIndex) => row.forEach((_cell, column) => fields.push({ kind: 'tableCell', row: rowIndex, column })))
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
   if (leaf.type === 'table') return tableFieldsOf(leaf)
   if (leaf.type === 'list' || leaf.type === 'checklist') return itemIdsOf(leaf.items ?? []).map(itemId => ({ kind: 'listItem', itemId }))
   if (leaf.type === 'quote') return [{ kind: 'richText' }, { kind: 'attribution' }]
   return [{ kind: 'richText' }]
}

/** A body cell of a row range repeated over the data: one template cell printed once per item. */
export function isRepeatedCell(document: TypstDocument, nodeId: NodeId, field: TextFieldRef): boolean {
   if (field.kind !== 'tableCell' || document.press === undefined) return false
   const node = findNode(document, nodeId)?.node
   return node?.kind === 'block' && node.type === 'table' && rowBindingAt(node.rowBindings, field.row)?.repeat !== undefined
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

/** Every printing of each field the compile placed, by node and field key, in page order. */
function printingKeys(pages: readonly FieldGeometry[]): Map<string, PrintingKey[]> {
   const groups = new Map<string, FieldGeometry[]>()
   for (const geometry of pages) {
      const identity = `${geometry.node}\u0000${geometry.field}`
      const group = groups.get(identity)
      if (group === undefined) groups.set(identity, [geometry])
      else group.push(geometry)
   }
   const keys = new Map<string, PrintingKey[]>()
   for (const [identity, entries] of groups) {
      const printed: PrintingKey[] = []
      for (const printing of printingsIn(entries)) {
         const first = printing[0]
         const line = first.lines[0]
         const copy = first.copy ?? null
         printed.push({ page: first.page, top: line?.top ?? 0, left: line?.clusters[0]?.[2] ?? 0, copy, print: printed.filter(key => sameCopy(key.copy, copy)).length })
      }
      keys.set(identity, printed)
   }
   levelCellRows(keys)
   return keys
}

/** A table's cells of one row in one print on one page take the row's topmost first line, so the cells of a row read
 *  left to right whatever their own line heights. */
function levelCellRows(keys: Map<string, PrintingKey[]>): void {
   const tops = new Map<string, number>()
   const rowOf = (identity: string, key: PrintingKey): string | null => {
      const [node, field] = identity.split('\u0000')
      const leaf = leafFieldOf(field)
      return leaf?.kind === 'cell' ? [node, leaf.header, leaf.row, key.page, key.copy?.join('.') ?? '', key.print].join('\u0000') : null
   }
   for (const [identity, printed] of keys) {
      for (const key of printed) {
         const row = rowOf(identity, key)
         if (row !== null) tops.set(row, Math.min(tops.get(row) ?? key.top, key.top))
      }
   }
   for (const [identity, printed] of keys) {
      keys.set(identity, printed.map(key => {
         const row = rowOf(identity, key)
         return row === null ? key : { ...key, top: tops.get(row) ?? key.top }
      }))
   }
}

function comparePrintings(first: PrintingKey, second: PrintingKey): number {
   return (first.page - second.page) || (first.top - second.top) || (first.left - second.left)
}

/** The printings a stop is read at: every print of a repeated row's cell, else the first printing in each copy. */
function printingsOfStop(stop: FieldStop, keys: ReadonlyMap<string, PrintingKey[]>, document: TypstDocument): PrintingKey[] {
   const key = geometryKeyOf(document, stop.nodeId, stop.field)
   const printed = key === null ? [] : keys.get(`${stop.nodeId}\u0000${key}`) ?? []
   if (isRepeatedCell(document, stop.nodeId, stop.field)) return printed
   return printed.filter((candidate, index) => printed.findIndex(other => sameCopy(other.copy, candidate.copy)) === index)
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
      const isHeld = ancestors.some(id => IMAGE_HOLDER_KINDS.has(findNode(document, id)?.node.kind ?? ''))
      if (node.kind === 'block' && node.type === 'image' && !isHeld) flow.push({ kind: 'image', nodeId: node.id })
   })
   const placed = template
      .map((entry, index) => ({ entry, index }))
      .sort((first, second) => (first.entry.rank - second.entry.rank) || (first.entry.dy - second.entry.dy) || (first.entry.dx - second.entry.dx) || (first.index - second.index))
   return [...placed.flatMap(({ entry }) => entry.stops), ...flow]
}

/**
 * Every print of a field the caret can stand in, and every image of the flow, in the order a page reads: by the page
 * and the top of each printing in `pages` (the shown compile's text geometry), so fields on other pages, template
 * slots and the copies of a repeat fall where they print. A field the compile has not printed (an empty field) keeps
 * its place in the model's order, after the stops of the one before it.
 */
export function readingOrder(document: TypstDocument, pages: readonly FieldGeometry[]): ReadingStop[] {
   const model = modelOrder(document)
   if (pages.length === 0) return model
   const keys = printingKeys(pages)
   const printed = model.flatMap((stop, index) => {
      if (stop.kind !== 'field') return []
      const isRepeated = isRepeatedCell(document, stop.nodeId, stop.field)
      return printingsOfStop(stop, keys, document).map(key => ({
         index, key, stop: { ...stop, copy: key.copy, ...(isRepeated ? { print: key.print } : {}) },
      }))
   }).sort((first, second) => comparePrintings(first.key, second.key))
   const result: { index: number; stop: ReadingStop }[] = printed.map(({ index, stop }) => ({ index, stop }))
   const isPrinted = new Set(printed.map(entry => entry.index))
   model.forEach((stop, index) => {
      if (isPrinted.has(index)) return
      const after = index === 0 ? -1 : result.findLastIndex(entry => entry.index === index - 1)
      result.splice(after + 1, 0, { index, stop })
   })
   return result.map(entry => entry.stop)
}

function isFieldStop(stop: ReadingStop): stop is FieldStop {
   return stop.kind === 'field'
}

/** Where the caret stands, as Tab and the arrows find it among the stops. */
export interface StopPlace {
   nodeId: NodeId
   field:  TextFieldRef
   copy?:  CopyTrail | null
   print?: number
}

/** The fields a Tab visits at a level, in order. Focused: every typable field, images skipped. Standard and Pro: the
 *  slots only, a list slot at its first item, and every cell of the table `within` (the one the caret is in) in the
 *  caret's copy. */
export function tabOrder(document: TypstDocument, level: CatalogDensity, pages: readonly FieldGeometry[], within?: StopPlace): FieldStop[] {
   const fields = readingOrder(document, pages).filter(isFieldStop)
   if (level === 'focused') return fields
   const isFirstOfList = (stop: FieldStop, index: number): boolean => {
      const previous = fields[index - 1]
      return !(previous?.nodeId === stop.nodeId && sameCopy(previous.copy, stop.copy))
   }
   const isWithin = (stop: FieldStop): boolean => within !== undefined && stop.nodeId === within.nodeId && sameCopy(stop.copy, within.copy ?? null) && isCellField(stop.field)
   return fields.filter((stop, index) => (stop.isSlot && (!stop.isInList || isFirstOfList(stop, index))) || isWithin(stop))
}

/** The index of the stop the caret stands at: the stop of its copy and print, else the field's first stop. */
export function stopIndexOf(stops: readonly ReadingStop[], place: StopPlace): number {
   const isField = (stop: ReadingStop): stop is FieldStop => stop.kind === 'field' && stop.nodeId === place.nodeId && sameField(stop.field, place.field)
   const exact = stops.findIndex(stop => isField(stop) && sameCopy(stop.copy, place.copy ?? null) && stop.print === place.print)
   return exact !== -1 ? exact : stops.findIndex(isField)
}

/**
 * Where Tab (or Shift+Tab, `step` -1) goes from a field, wrapping at the ends; null when Tab does nothing there. In
 * Standard and Pro that is a paragraph, a heading, a callout, a quote that is no slot and any list item: Tab keeps
 * its own meaning in a list, which 5b gives (an indent), and nothing until then. A cell always has a Tab: the next cell
 * in row order, then the field after the table.
 */
export function tabTarget(
   document: TypstDocument, level: CatalogDensity, pages: readonly FieldGeometry[], from: StopPlace, step: 1 | -1,
): FieldStop | null {
   const node = findNode(document, from.nodeId)?.node
   if (node === undefined || node.kind !== 'block') return null
   const isCell = isCellField(from.field)
   if (level !== 'focused' && !isCell && (!isSlot(node) || from.field.kind === 'listItem')) return null
   const order = tabOrder(document, level, pages, isCell ? from : undefined)
   const index = stopIndexOf(order, from)
   if (index === -1) return null
   return order[(index + step + order.length) % order.length]
}

/** A slot or a cell lands with its text selected, any other field with the caret at its start. */
export function tabLanding(stop: FieldStop): TabLanding {
   return stop.isSlot || isCellField(stop.field) ? 'select' : 'start'
}
