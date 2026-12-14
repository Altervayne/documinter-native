/*
 * Which text of a Typst document is typed on the page itself: a paragraph, a heading, a callout, a quote's passage
 * and source, the items of a list or a checklist, the title, and the header and body cells of a table, wherever they
 * sit in the mode's reach (editPermissions.ts): the main flow, grid cells and placed items in content mode (a slot
 * always, a page item's text unless its frame is locked), and in template mode the page template's content, header
 * and footer text included. Text in a Repeat's template and the cells of a repeated table row are typed in any copy
 * and edit every copy. The rest keeps its editor window: a click selects it, Enter opens the window. Framework free.
 */

// -- Utils Imports --
import { sameCopy } from './copyRegions'
import { canEditContent } from './editPermissions'
import { findNode, walkDocument } from './model/nodeIndex'
import { rowBindingAt } from './model/pressScope'
import { holdsTemplate } from './model/repeatPlacement'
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
import type { BlockNode, FlowNode, GridNode, LeafType, NodeId, TypstDocument } from './model/types'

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
   /** Text of the page template (a band or a page item) rather than of the main flow. */
   isTemplate: boolean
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
   const location = findNode(document, nodeId)
   if (location === null) return null
   const { node } = location
   const isText = node.kind === 'title' || (node.kind === 'block' && TYPABLE_LEAF_TYPES.has(node.type))
   return isText && canEditContent(document, nodeId, mode) ? node : null
}

/** Where a printing of a field starts: its page, then the top of its first line, then its left edge; with its copy
 *  and which of the copy's printings it is. `cells` holds, for each grid around the field (outermost first), the top
 *  of its row and the left of its cell, read before `top` and `left`. */
interface PrintingKey {
   page:  number
   top:   number
   left:  number
   copy:  CopyTrail | null
   print: number
   cells: number[]
}

/** A grid cell around a node: the grid, the cell, the cell's row, and how much of a copy trail names the grid's own
 *  copy (the repeats around it, and the grid itself when it repeats its row). */
interface GridPlace {
   gridId:    NodeId
   cellId:    NodeId
   row:       number
   copyDepth: number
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

function fieldStop(node: FlowNode, field: TextFieldRef, isTemplate: boolean): FieldStop {
   return { kind: 'field', nodeId: node.id, field, copy: null, isSlot: isSlot(node), isInList: field.kind === 'listItem', isTemplate }
}

/** The row of each cell of a grid, by the cell's index: cells fill the rows left to right, a span taking its columns
 *  in the rows it covers. */
function gridRowsOf(grid: GridNode): number[] {
   const columns = Math.max(1, grid.columns.length)
   const taken = new Set<string>()
   const rows: number[] = []
   let slot = 0
   for (const cell of grid.cells) {
      while (taken.has(`${Math.floor(slot / columns)}:${slot % columns}`)) slot += 1
      const row = Math.floor(slot / columns)
      const column = slot % columns
      for (let down = 0; down < (cell.rowSpan ?? 1); down += 1) {
         for (let across = 0; across < Math.min(cell.colSpan ?? 1, columns - column); across += 1) taken.add(`${row + down}:${column + across}`)
      }
      rows.push(row)
   }
   return rows
}

/** The grid cells around each node held in one, outermost first. */
function gridPlacesOf(document: TypstDocument): Map<NodeId, GridPlace[]> {
   const cells = new Map<NodeId, GridPlace>()
   const places = new Map<NodeId, GridPlace[]>()
   walkDocument(document, ({ node, ancestors }) => {
      if (node.kind === 'grid') {
         const rows = gridRowsOf(node)
         const copyDepth = [...ancestors, node.id].filter(id => {
            const holder = findNode(document, id)?.node
            return holder !== undefined && holdsTemplate(holder)
         }).length
         node.cells.forEach((cell, index) => cells.set(cell.id, { gridId: node.id, cellId: cell.id, row: rows[index] ?? 0, copyDepth }))
      }
      const around = ancestors.flatMap(id => {
         const place = cells.get(id)
         return place === undefined ? [] : [place]
      })
      if (around.length > 0) places.set(node.id, around)
   })
   return places
}

/** Every printing of each field the compile placed, by node and field key, in page order. */
function printingKeys(pages: readonly FieldGeometry[], document: TypstDocument): Map<string, PrintingKey[]> {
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
         printed.push({ page: first.page, top: line?.top ?? 0, left: line?.clusters[0]?.[2] ?? 0, copy, print: printed.filter(key => sameCopy(key.copy, copy)).length, cells: [] })
      }
      keys.set(identity, printed)
   }
   levelCellRows(keys)
   levelGridRows(keys, gridPlacesOf(document))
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

/** The fields in grid cells read row by row and cell by cell whatever the height of the text in each: each printing
 *  takes, for every grid around it, its row's topmost top and its cell's leftmost left on that page in that copy. */
function levelGridRows(keys: Map<string, PrintingKey[]>, places: ReadonlyMap<NodeId, GridPlace[]>): void {
   const rowTops = new Map<string, number>()
   const cellLefts = new Map<string, number>()
   const scopeOf = (place: GridPlace, key: PrintingKey): string => [key.page, key.copy?.slice(0, place.copyDepth).join('.') ?? ''].join('\u0000')
   const rowOf = (place: GridPlace, key: PrintingKey): string => [place.gridId, place.row, scopeOf(place, key)].join('\u0000')
   const cellOf = (place: GridPlace, key: PrintingKey): string => [place.cellId, scopeOf(place, key)].join('\u0000')
   const placesOf = (identity: string): GridPlace[] => places.get(identity.split('\u0000')[0]) ?? []
   for (const [identity, printed] of keys) {
      for (const key of printed) {
         for (const place of placesOf(identity)) {
            const row = rowOf(place, key)
            const cell = cellOf(place, key)
            rowTops.set(row, Math.min(rowTops.get(row) ?? key.top, key.top))
            cellLefts.set(cell, Math.min(cellLefts.get(cell) ?? key.left, key.left))
         }
      }
   }
   for (const [identity, printed] of keys) {
      const around = placesOf(identity)
      if (around.length === 0) continue
      keys.set(identity, printed.map(key => ({
         ...key,
         cells: around.flatMap(place => [rowTops.get(rowOf(place, key)) ?? key.top, cellLefts.get(cellOf(place, key)) ?? key.left]),
      })))
   }
}

function comparePrintings(first: PrintingKey, second: PrintingKey): number {
   if (first.page !== second.page) return first.page - second.page
   const firstPath = [...first.cells, first.top, first.left]
   const secondPath = [...second.cells, second.top, second.left]
   for (let index = 0; index < Math.min(firstPath.length, secondPath.length); index += 1) {
      const difference = firstPath[index] - secondPath[index]
      if (difference !== 0) return difference
   }
   return 0
}

/** The printings a stop is read at: every print of a repeated row's cell, else the first printing in each copy. */
function printingsOfStop(stop: FieldStop, keys: ReadonlyMap<string, PrintingKey[]>, document: TypstDocument): PrintingKey[] {
   const key = geometryKeyOf(document, stop.nodeId, stop.field)
   const printed = key === null ? [] : keys.get(`${stop.nodeId}\u0000${key}`) ?? []
   if (isRepeatedCell(document, stop.nodeId, stop.field)) return printed
   return printed.filter((candidate, index) => printed.findIndex(other => sameCopy(other.copy, candidate.copy)) === index)
}

/** The stops in the model's order: the template's fields by region and place, then the flow as it reads. With
 *  `templateId`, only the fields of that page template. */
function modelOrder(document: TypstDocument, mode: CanvasMode, templateId: NodeId | null): ReadingStop[] {
   const template: { stops: FieldStop[]; rank: number; dy: number; dx: number }[] = []
   const flow: ReadingStop[] = []
   walkDocument(document, ({ node, region, ancestors }) => {
      if (node.kind !== 'block' && node.kind !== 'title') return
      if (templateId !== null && (region === 'flow' || ancestors[0] !== templateId)) return
      const stops = typableFieldsOf(document, node.id, mode).map(field => fieldStop(node, field, region !== 'flow'))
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
      if (mode === 'content' && node.kind === 'block' && node.type === 'image' && !isHeld) flow.push({ kind: 'image', nodeId: node.id })
   })
   const placed = template
      .map((entry, index) => ({ entry, index }))
      .sort((first, second) => (first.entry.rank - second.entry.rank) || (first.entry.dy - second.entry.dy) || (first.entry.dx - second.entry.dx) || (first.index - second.index))
   return [...placed.flatMap(({ entry }) => entry.stops), ...flow]
}

/**
 * Every print of a field the caret can stand in in `mode`, and in content mode every image of the flow, in the order
 * a page reads: by the page and the top of each printing in `pages` (the shown compile's text geometry), so fields on
 * other pages, template slots and the copies of a repeat fall where they print, and a grid's cells read row by row. A
 * field the compile has not printed (an empty field) keeps its place in the model's order, after the stops of the one
 * before it. With `templateId`, only the fields of that page template (the one template mode edits).
 */
export function readingOrder(document: TypstDocument, pages: readonly FieldGeometry[], mode: CanvasMode = 'content', templateId: NodeId | null = null): ReadingStop[] {
   const model = modelOrder(document, mode, templateId)
   if (pages.length === 0) return model
   const keys = printingKeys(pages, document)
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

/** The stops of `fields` a Tab visits. In template mode: every one. Focused: the slots and the text of the flow, not
 *  the fixed text of page items. Standard and Pro: the slots only, a list slot at its first item, and every cell of
 *  the table `within` (the one the caret is in) in the caret's copy. */
function tabStopsOf(fields: readonly FieldStop[], level: CatalogDensity, mode: CanvasMode, within?: StopPlace): FieldStop[] {
   if (mode === 'template') return [...fields]
   if (level === 'focused') return fields.filter(stop => stop.isSlot || !stop.isTemplate)
   const isFirstOfList = (stop: FieldStop, index: number): boolean => {
      const previous = fields[index - 1]
      return !(previous?.nodeId === stop.nodeId && sameCopy(previous.copy, stop.copy))
   }
   const isWithin = (stop: FieldStop): boolean => within !== undefined && stop.nodeId === within.nodeId && sameCopy(stop.copy, within.copy ?? null) && isCellField(stop.field)
   return fields.filter((stop, index) => (stop.isSlot && (!stop.isInList || isFirstOfList(stop, index))) || isWithin(stop))
}

/** The fields a Tab visits at a level in a mode, in reading order (`tabStopsOf`); `templateId` as `readingOrder`. */
export function tabOrder(
   document: TypstDocument, level: CatalogDensity, pages: readonly FieldGeometry[], within?: StopPlace, mode: CanvasMode = 'content', templateId: NodeId | null = null,
): FieldStop[] {
   return tabStopsOf(readingOrder(document, pages, mode, templateId).filter(isFieldStop), level, mode, within)
}

/** The index of the stop the caret stands at: the stop of its copy and print, else the field's first stop. */
export function stopIndexOf(stops: readonly ReadingStop[], place: StopPlace): number {
   const isField = (stop: ReadingStop): stop is FieldStop => stop.kind === 'field' && stop.nodeId === place.nodeId && sameField(stop.field, place.field)
   const exact = stops.findIndex(stop => isField(stop) && sameCopy(stop.copy, place.copy ?? null) && stop.print === place.print)
   return exact !== -1 ? exact : stops.findIndex(isField)
}

/**
 * Where Tab (or Shift+Tab, `step` -1) goes from a field, wrapping at the ends; null when Tab does nothing there. In
 * content mode at Standard and Pro that is a paragraph, a heading, a callout, a quote that is no slot and any list
 * item (a list item's Tab indents it, outside this order). A cell always has a Tab: the next cell in row order, then
 * the field after the table. From a field Tab does not visit (the fixed text of a page item in Focused), it goes to
 * the next stop after it in reading order. `templateId` as `readingOrder`.
 */
export function tabTarget(
   document: TypstDocument, level: CatalogDensity, pages: readonly FieldGeometry[], from: StopPlace, step: 1 | -1,
   mode: CanvasMode = 'content', templateId: NodeId | null = null,
): FieldStop | null {
   const node = findNode(document, from.nodeId)?.node
   if (node === undefined || node.kind !== 'block') return null
   const isCell = isCellField(from.field)
   if (mode === 'content' && level !== 'focused' && !isCell && (!isSlot(node) || from.field.kind === 'listItem')) return null
   const fields = readingOrder(document, pages, mode, templateId).filter(isFieldStop)
   const order = tabStopsOf(fields, level, mode, isCell ? from : undefined)
   if (order.length === 0) return null
   const index = stopIndexOf(order, from)
   if (index !== -1) return order[(index + step + order.length) % order.length]
   const at = stopIndexOf(fields, from)
   if (at === -1) return null
   const visited = new Set(order)
   for (let distance = 1; distance <= fields.length; distance += 1) {
      const stop = fields[(at + step * distance + fields.length * distance) % fields.length]
      if (visited.has(stop)) return stop
   }
   return null
}

/** A slot or a cell lands with its text selected, any other field with the caret at its start. */
export function tabLanding(stop: FieldStop): TabLanding {
   return stop.isSlot || isCellField(stop.field) ? 'select' : 'start'
}
