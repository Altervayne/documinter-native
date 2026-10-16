/*
 * What the page says about a table printing a tree, never printed (repeatChrome.ts draws its bracket and its tag).
 * Picked in a line, the table rings the cell clicked and shows a dashed linked ring on the same cell of every other
 * line at every level, on the pages compiled so far. While the table (or the Sample data window) is open, a row a hide
 * rule keeps off the page has a dashed hairline where it would have printed and a pill at the table's right edge naming
 * it: it has no number, the rows after it count on. While the table is selected, an amber line marks where the indent
 * stops growing, on the pages holding a line at the cap or below. A cell's box is its column between the column edges
 * the page drew and its row between the row edges; a table that draws neither is ringed whole, line by line.
 *
 * What is true of the tree (which lines print, their depth, the hidden rows) is read from the twin, and where each
 * line sits from the compile's boxes. Everything is in page points.
 */

// -- Utils Imports --
import { regionKey, sameCopy } from '../copyRegions'
import { tableColumnCount } from '../model/bindingOperations'
import { findNode, walkDocument } from '../model/nodeIndex'
import { repeatedRangeOf } from '../model/tableLines'
import { TREE_INDENT_DEPTH_CAP, treeIndentColumn } from '../model/treeBinding'
import { distinctSorted, rowEdgesOf } from '../tableLinesGeometry'
import { hiddenTreeCues, isTreeHolder, treePrintedLines } from './repeatChrome'

// -- Type Imports --
import type { AtomBox } from '../atomBoxes'
import type { ClickRegion } from '../compilePreview'
import type { CopyTrail } from '../copyRegions'
import type { BlockNode, NodeId, TypstDocument } from '../model/types'

// #########
// # TYPES #
// #########

export interface TreeBox {
   x:      number
   y:      number
   width:  number
   height: number
}

/** The same cell as the picked one, in another line. */
export interface LinkedCell {
   key: string
   box: TreeBox
}

/** Where rows a hide rule keeps off the page would have printed: a hairline across the table at `y`, the pills at its
 *  right edge, one per row. */
export interface HiddenRowMark {
   key:   string
   x:     number
   y:     number
   width: number
   rows:  { name: string; subItems: number }[]
}

/** The amber line where the indent stops growing, and its tag at the right end of the indented column. */
export interface IndentCapMark {
   x:        number
   top:      number
   bottom:   number
   tagRight: number
   tagY:     number
   /** The level it stops growing at. */
   level:    number
}

export interface PageTreeChrome {
   /** The cell picked, or its whole line where the page does not give the cell's edges. */
   picked: TreeBox | null
   linked: LinkedCell[]
   hidden: HiddenRowMark[]
   cap:    IndentCapMark | null
}

export interface TreeChromeInput {
   document:     TypstDocument
   clickMap:     readonly ClickRegion[]
   atomBoxes:    readonly AtomBox[]
   selectedId:   NodeId | null
   selectedCopy: CopyTrail | null
   /** The column of the cell clicked, null when the selection was made off the page. */
   column:       number | null
   /** The Sample data window is open: the hidden rows show for every tree table, not only the selected one. */
   isWindowOpen: boolean
}

/** Where the pills of a hidden-row mark sit, in screen pixels: `left` of the group's left edge, or, when `isInside`,
 *  of its right edge (the pills end on the table's right edge, over its last column). The group takes at most
 *  `maxWidth`; its pills shorten their names to fit. */
export interface HiddenPillPlacement {
   left:     number
   isInside: boolean
   maxWidth: number
}

// #############
// # CONSTANTS #
// #############

// The pills sit this far right of the table's edge, and stay this far from the page's edge.
export const HIDDEN_PILL_OFFSET_PX = 8
const HIDDEN_PILL_EDGE_GAP_PX = 4
// A pill's width: its icon, padding and border, then its name in the chip font, up to the stylesheet's cap; pills in a
// row are this far apart.
const HIDDEN_PILL_FRAME_PX = 31
const HIDDEN_PILL_CHARACTER_PX = 6.3
const HIDDEN_PILL_MAX_PX = 190
const HIDDEN_PILL_GAP_PX = 4

// The cap line sits this far left of the text it marks, and runs this far past the first and last line at the cap.
const CAP_LINE_GAP_PT = 2
const CAP_LINE_REACH_PT = 3

const NO_CHROME: PageTreeChrome = { picked: null, linked: [], hidden: [], cap: null }

// ###########
// # HELPERS #
// ###########

/** A table's column edges on a page, when the page drew every column's. */
function columnEdgesOf(table: ClickRegion, columnCount: number): number[] | null {
   const edges = distinctSorted(table.columnLines ?? [])
   return edges.length === columnCount + 1 ? edges : null
}

/** The row `line` sits in, between the row edges the page drew; the line's own box where it drew none. */
function rowBandOf(table: ClickRegion, line: ClickRegion): { top: number; bottom: number } {
   if ((table.rowLines?.length ?? 0) >= 2) {
      const centre = line.y + line.height / 2
      const edges = rowEdgesOf(table)
      for (let index = 0; index < edges.length - 1; index += 1) {
         if (centre >= edges[index] && centre < edges[index + 1]) return { top: edges[index], bottom: edges[index + 1] }
      }
   }
   return { top: line.y, bottom: line.y + line.height }
}

function cellBoxOf(table: ClickRegion, line: ClickRegion, column: number | null, columnCount: number): TreeBox {
   const band = rowBandOf(table, line)
   const edges = column === null ? null : columnEdgesOf(table, columnCount)
   const left = edges === null || column === null ? table.x : edges[column]
   const right = edges === null || column === null ? table.x + table.width : edges[column + 1]
   return { x: left, y: band.top, width: right - left, height: band.bottom - band.top }
}

/** The lines of a tree table in the click map, each trail once (an open row printed again on a later page is the same
 *  line), earliest page and highest first. */
function linesOf(clickMap: readonly ClickRegion[], tableId: NodeId): ClickRegion[] {
   const found = clickMap.filter(region => region.id === tableId && region.copy !== undefined)
      .sort((first, second) => first.page - second.page || first.y - second.y)
   const seen = new Set<string>()
   return found.filter(region => {
      const key = region.copy?.join('.') ?? ''
      if (seen.has(key)) return false
      seen.add(key)
      return true
   })
}

function chromeOn(pages: Map<number, PageTreeChrome>, page: number): PageTreeChrome {
   let chrome = pages.get(page)
   if (chrome === undefined) {
      chrome = { picked: null, linked: [], hidden: [], cap: null }
      pages.set(page, chrome)
   }
   return chrome
}

/** The column of a table at page x, when the page drew every column's edges there; null when it did not. */
export function treeColumnAt(clickMap: readonly ClickRegion[], document: TypstDocument, tableId: NodeId, page: number, x: number): number | null {
   const node = findNode(document, tableId)?.node
   const table = clickMap.find(region => region.id === tableId && region.page === page && region.copy === undefined)
   if (node === undefined || node.kind !== 'block' || table === undefined) return null
   const count = tableColumnCount(node)
   const edges = columnEdgesOf(table, count)
   if (edges === null) return null
   for (let column = 0; column < count - 1; column += 1) if (x < edges[column + 1]) return column
   return count - 1
}

// ##############
// # PUBLIC API #
// ##############

/** Each page's tree chrome, for the selected table and, with the Sample data window open, for every table printing a
 *  tree. A table inside a Repeat's template has none: the twin does not read it. */
export function treeChromeByPage(input: TreeChromeInput): ReadonlyMap<number, PageTreeChrome> {
   const { document, clickMap, atomBoxes, selectedId, selectedCopy, column, isWindowOpen } = input
   const pages = new Map<number, PageTreeChrome>()
   const tables: BlockNode[] = []
   walkDocument(document, ({ node }) => {
      if (node.kind === 'block' && node.type === 'table' && (node.id === selectedId || isWindowOpen) && isTreeHolder(document, node.id)) tables.push(node)
   })
   for (const table of tables) {
      const count = tableColumnCount(table)
      const wholeByPage = new Map<number, ClickRegion>()
      for (const region of clickMap) if (region.id === table.id && region.copy === undefined) wholeByPage.set(region.page, region)
      const lines = linesOf(clickMap, table.id)
      const isSelected = table.id === selectedId

      if (isSelected && selectedCopy !== null) {
         let isPickedDrawn = false
         for (const line of lines) {
            const whole = wholeByPage.get(line.page)
            if (whole === undefined) continue
            const box = cellBoxOf(whole, line, column, count)
            if (sameCopy(line.copy, selectedCopy)) {
               if (!isPickedDrawn) chromeOn(pages, line.page).picked = box
               isPickedDrawn = true
            } else {
               chromeOn(pages, line.page).linked.push({ key: regionKey(line), box })
            }
         }
      }

      const cues = hiddenTreeCues(document, table.id)
      const printed = treePrintedLines(document, table.id) ?? []
      const placeAt = new Map<string, HiddenRowMark>()
      for (const cue of cues) {
         const anchorTrail = cue.after ?? printed[0]?.trail ?? null
         const anchor = anchorTrail === null ? undefined : lines.find(line => sameCopy(line.copy, anchorTrail))
         const whole = anchor === undefined ? undefined : wholeByPage.get(anchor.page)
         if (anchor === undefined || whole === undefined) continue
         const band = rowBandOf(whole, anchor)
         const y = cue.after === null ? band.top : band.bottom
         const key = `${table.id}@${anchor.page}:${y.toFixed(2)}`
         const mark = placeAt.get(key) ?? { key, x: whole.x, y, width: whole.width, rows: [] }
         mark.rows.push({ name: cue.name, subItems: cue.subItems })
         if (!placeAt.has(key)) {
            placeAt.set(key, mark)
            chromeOn(pages, anchor.page).hidden.push(mark)
         }
      }

      const binding = repeatedRangeOf(table)
      if (isSelected && binding !== null) {
         const indentColumn = treeIndentColumn(binding, table.richRows ?? [], count)
         const deep = new Set(printed.filter(line => line.depth >= TREE_INDENT_DEPTH_CAP).map(line => line.trail.join('.')))
         const deepByPage = new Map<number, ClickRegion[]>()
         if (deep.size > 0) {
            for (const line of lines) if (deep.has(line.copy?.join('.') ?? '')) deepByPage.set(line.page, [...(deepByPage.get(line.page) ?? []), line])
         }
         for (const [page, deepLines] of deepByPage) {
            const whole = wholeByPage.get(page)
            const first = deepLines[0]
            const text = atomBoxes.find(box => box.nodeId === table.id && box.page === page && box.field.kind === 'cell' && !box.field.header
               && box.field.column === indentColumn && sameCopy(box.copy, first.copy))
            if (whole === undefined || text === undefined) continue
            const edges = columnEdgesOf(whole, count)
            chromeOn(pages, page).cap = {
               x:        text.x - CAP_LINE_GAP_PT,
               top:      Math.min(...deepLines.map(line => line.y)) - CAP_LINE_REACH_PT,
               bottom:   Math.max(...deepLines.map(line => line.y + line.height)) + CAP_LINE_REACH_PT,
               tagRight: edges === null ? whole.x + whole.width : edges[indentColumn + 1],
               tagY:     first.y + first.height / 2,
               level:    TREE_INDENT_DEPTH_CAP + 1,
            }
         }
      }
   }
   return pages
}

/** The width, in screen pixels, the pills of a hidden-row mark take side by side (the stylesheet sets the real one;
 *  this is what the page is held to). */
export function hiddenPillGroupWidth(mark: HiddenRowMark): number {
   const widths = mark.rows.map(row => Math.min(HIDDEN_PILL_MAX_PX, HIDDEN_PILL_FRAME_PX + HIDDEN_PILL_CHARACTER_PX * row.name.length))
   return widths.reduce((sum, width) => sum + width, 0) + HIDDEN_PILL_GAP_PX * Math.max(0, widths.length - 1)
}

/** Where the pills of a hidden-row mark go on a page `pageWidthPt` wide drawn at `scale`: right of the table when the
 *  margin has room for all of them, else ending on the table's right edge, so they never run off the page. */
export function hiddenPillPlacement(mark: HiddenRowMark, pageWidthPt: number, scale: number): HiddenPillPlacement {
   const tableRight = (mark.x + mark.width) * scale
   const isOutside = tableRight + HIDDEN_PILL_OFFSET_PX + hiddenPillGroupWidth(mark) + HIDDEN_PILL_EDGE_GAP_PX <= pageWidthPt * scale
   if (isOutside) return { left: tableRight + HIDDEN_PILL_OFFSET_PX, isInside: false, maxWidth: pageWidthPt * scale - tableRight - HIDDEN_PILL_OFFSET_PX - HIDDEN_PILL_EDGE_GAP_PX }
   return { left: tableRight - HIDDEN_PILL_OFFSET_PX, isInside: true, maxWidth: Math.max(0, mark.width * scale - 2 * HIDDEN_PILL_OFFSET_PX) }
}

/** One page's tree chrome out of treeChromeByPage, nothing when the page has none. */
export function treeChromeOn(chrome: ReadonlyMap<number, PageTreeChrome>, page: number): PageTreeChrome {
   return chrome.get(page) ?? NO_CHROME
}
