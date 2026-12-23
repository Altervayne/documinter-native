/*
 * Where a table's cells and cell edges print on the pages, for the Custom lines mode. The preview probes every edge
 * of a table, so its region on each page carries the x of every column edge and the y of every row edge; each band
 * between two row edges is one printed row. The bands are matched to the model's rows in print order (the header on
 * each part it prints on, then the body, a repeated range once per item), the cell text the page drew on a band
 * setting it right where the expected order is off (items a rule filtered out). From that, every model edge maps to
 * the lines it prints (a repeated range's inner edges once per item, its top and bottom edges once, the table's
 * outer top and bottom edges on every part), and a point on the page maps to the cell or the edge under it.
 * Everything is in page points.
 */

// -- Type Imports --
import type { AtomBox } from './atomBoxes'
import type { ClickRegion } from './compilePreview'
import type { BlockNode, NodeId, TableEdgePosition, TableEdgeRow, TableRowBoundary } from './model/types'

// -- Utils Imports --
import { printsCaption } from './captionEmit'
import { tableColumnCount } from './model/bindingOperations'
import { hasTableHeader, repeatedRangeOf, tableBodyRowCount } from './model/tableLines'

// #########
// # TYPES #
// #########

/** What of a table's model the mode reads: its header, body rows, columns and repeated range. */
export interface TableLinesShape {
   hasHeader:     boolean
   headerRepeats: boolean
   bodyRows:      number
   columns:       number
   /** Body rows [start, end) printed once per item; null when no range repeats (or the document has no data). */
   range:         { start: number; end: number } | null
   /** Its box runs past its last line, to the end of its caption. Absent = none. */
   hasCaption?:   true
}

/** One printed row of a table part. */
export interface PrintedRow {
   top:    number
   bottom: number
   row:    TableEdgeRow
   /** The printed item a repeated row belongs to, from 0; null outside the repeated range. */
   item:   number | null
}

/** A table on one page: the x of each column edge (one more than the columns) and its printed rows. */
export interface TableLinesPart {
   page:    number
   columns: number[]
   rows:    PrintedRow[]
}

/** The page drew a cell's text here: the body row or header of the cell, and the middle of its text. */
export interface CellText {
   page:    number
   row:     TableEdgeRow
   centerY: number
}

/** One printed piece of an edge. `at` is its y (horizontal) or its x (vertical); `from` and `to` its extent. */
export interface EdgeSegment {
   page:       number
   horizontal: boolean
   at:         number
   from:       number
   to:         number
}

export interface EdgeHit {
   position: TableEdgePosition
   page:     number
   distance: number
}

/** A printed cell: its part's page, the index of its printed row there, its model row and column. */
export interface PrintedCell {
   page:     number
   rowIndex: number
   row:      TableEdgeRow
   column:   number
}

/** A rectangle of the model's cells, rows by rank (the header -1, then the body rows from 0). */
export interface CellRange {
   firstRow:    number
   lastRow:     number
   firstColumn: number
   lastColumn:  number
}

/** A range as it shows on one part: its box, and whether it runs on from the part before or after. */
export interface RangeBox {
   page:       number
   x:          number
   y:          number
   width:      number
   height:     number
   opensTop:    boolean
   opensBottom: boolean
}

export type BorderAction = 'all' | 'outside' | 'inside' | 'top' | 'bottom' | 'left' | 'right' | 'insideHorizontal' | 'insideVertical' | 'clear'

// #############
// # CONSTANTS #
// #############

// Two edges closer than this are one.
const SAME_EDGE_PT = 0.01

// A region's box takes its strokes whole, so its outer edges sit this far past the table's; a line nearer than this
// to the box edge is the table's outer edge.
const STROKE_SLACK_PT = 1.5

// ###########
// # HELPERS #
// ###########

export function distinctSorted(values: readonly number[]): number[] {
   const sorted = [...values].sort((first, second) => first - second)
   return sorted.filter((value, index) => index === 0 || value - sorted[index - 1] > SAME_EDGE_PT)
}

/** The row edges of a part: its drawn horizontal lines, with the box's top and bottom where no line is drawn; the
 *  room of a caption under the last line (`hasCaption`) is no row. */
export function rowEdgesOf(region: ClickRegion, hasCaption = false): number[] {
   const lines = distinctSorted(region.rowLines ?? [])
   const top = region.y
   const bottom = region.y + region.height
   const edges = [...lines]
   if (edges.length === 0 || edges[0] - top > STROKE_SLACK_PT) edges.unshift(top)
   if (!hasCaption && bottom - edges[edges.length - 1] > STROKE_SLACK_PT) edges.push(bottom)
   return edges
}

/** The body rows in print order, a repeated range once per item. */
function expectedBody(shape: TableLinesShape, itemCount: number): { row: number; item: number | null }[] {
   const expected: { row: number; item: number | null }[] = []
   let row = 0
   while (row < shape.bodyRows) {
      const range = shape.range
      if (range !== null && row === range.start) {
         for (let item = 0; item < itemCount; item += 1) {
            for (let template = range.start; template < range.end; template += 1) expected.push({ row: template, item })
         }
         row = range.end
      } else {
         expected.push({ row, item: null })
         row += 1
      }
   }
   return expected
}

function rowRank(row: TableEdgeRow): number {
   return row === 'header' ? -1 : row
}

function rowOfRank(rank: number): TableEdgeRow {
   return rank < 0 ? 'header' : rank
}

function isRangeRow(shape: TableLinesShape, row: TableEdgeRow): boolean {
   return shape.range !== null && row !== 'header' && row >= shape.range.start && row < shape.range.end
}

/** The printed body row after row `index` of part `partIndex`, on the same part or the next one. */
function nextBodyRow(parts: readonly TableLinesPart[], partIndex: number, index: number): PrintedRow | null {
   const same = parts[partIndex].rows[index + 1]
   if (same !== undefined) return same
   return parts[partIndex + 1]?.rows.find(row => row.row !== 'header') ?? null
}

/** The model line under printed row `index` of part `partIndex`. */
function lineUnder(parts: readonly TableLinesPart[], shape: TableLinesShape, partIndex: number, index: number): TableRowBoundary {
   const printed = parts[partIndex].rows[index]
   if (printed.row === 'header') return 'head'
   const range = shape.range
   if (range !== null && printed.item !== null && printed.row === range.end - 1) {
      const next = nextBodyRow(parts, partIndex, index)
      return next !== null && next.item !== null && next.item !== printed.item ? 'between' : range.end
   }
   return printed.row + 1
}

function columnAt(columns: readonly number[], x: number): number {
   for (let column = 0; column < columns.length - 2; column += 1) if (x < columns[column + 1]) return column
   return columns.length - 2
}

// ##############
// # PUBLIC API #
// ##############

/** The shape the mode reads off a table. A range repeats only in a document with data. */
export function tableLinesShapeOf(table: BlockNode, hasData: boolean): TableLinesShape {
   const range = hasData ? repeatedRangeOf(table) : null
   return {
      hasHeader:     hasTableHeader(table),
      headerRepeats: table.headerRepeat !== false,
      bodyRows:      tableBodyRowCount(table),
      columns:       tableColumnCount(table),
      range:         range === null ? null : { start: range.row, end: range.row + (range.rowCount ?? 1) },
      ...(printsCaption(table) ? { hasCaption: true } : {}),
   }
}

/** Where the page drew the text of a table's cells: the boxes of the values printed in them. */
export function cellTextsOf(atomBoxes: readonly AtomBox[], tableId: NodeId): CellText[] {
   const texts: CellText[] = []
   for (const box of atomBoxes) {
      if (box.nodeId !== tableId || box.field.kind !== 'cell') continue
      texts.push({ page: box.page, row: box.field.header ? 'header' : box.field.row, centerY: box.y + box.height / 2 })
   }
   return texts
}

/**
 * The parts of a table on the pages, from its regions (one per page, in any order), the cell text the page drew,
 * and how many items the repeated range prints when the text does not tell. A part whose column edges the page
 * does not give (a compile still trailing a new column) is left out.
 */
export function tableLinesParts(shape: TableLinesShape, regions: readonly ClickRegion[], texts: readonly CellText[], itemCount: number): TableLinesPart[] {
   const expected = expectedBody(shape, itemCount)
   let pointer = 0
   const parts: TableLinesPart[] = []
   const sorted = [...regions].sort((first, second) => first.page - second.page)
   sorted.forEach((region, partIndex) => {
      const columns = distinctSorted(region.columnLines ?? [])
      if (columns.length !== shape.columns + 1) return
      const edges = rowEdgesOf(region, shape.hasCaption)
      const rows: PrintedRow[] = []
      for (let band = 0; band < edges.length - 1; band += 1) {
         const top = edges[band]
         const bottom = edges[band + 1]
         const here = texts.filter(text => text.page === region.page && text.centerY > top && text.centerY < bottom)
         const isHeader = here.some(text => text.row === 'header')
            || (here.length === 0 && band === 0 && shape.hasHeader && (partIndex === 0 || shape.headerRepeats))
         if (isHeader) {
            rows.push({ top, bottom, row: 'header', item: null })
            continue
         }
         const drawn = here.find(text => text.row !== 'header')?.row
         if (typeof drawn === 'number') {
            const found = expected.findIndex((entry, index) => index >= pointer && entry.row === drawn)
            if (found !== -1) pointer = found
         }
         const entry = expected[pointer] ?? { row: typeof drawn === 'number' ? drawn : Math.max(0, shape.bodyRows - 1), item: null }
         rows.push({ top, bottom, row: typeof drawn === 'number' ? drawn : entry.row, item: typeof drawn === 'number' && drawn !== entry.row ? null : entry.item })
         pointer += 1
      }
      parts.push({ page: region.page, columns, rows })
   })
   return parts
}

/** Every line an edge prints on the parts. */
export function edgeSegments(parts: readonly TableLinesPart[], shape: TableLinesShape, position: TableEdgePosition): EdgeSegment[] {
   const segments: EdgeSegment[] = []
   parts.forEach((part, partIndex) => {
      if (position.axis === 'vertical') {
         const x = part.columns[position.boundary]
         if (x === undefined) return
         for (const printed of part.rows) {
            if (printed.row === position.row) segments.push({ page: part.page, horizontal: false, at: x, from: printed.top, to: printed.bottom })
         }
         return
      }
      const from = part.columns[position.column]
      const to = part.columns[position.column + 1]
      if (from === undefined || to === undefined || part.rows.length === 0) return
      const ys: number[] = []
      if (position.line === 'top') ys.push(part.rows[0].top)
      part.rows.forEach((printed, index) => {
         if (lineUnder(parts, shape, partIndex, index) === position.line) ys.push(printed.bottom)
      })
      // The table's bottom edge closes every part.
      if (position.line === shape.bodyRows) ys.push(part.rows[part.rows.length - 1].bottom)
      for (const y of distinctSorted(ys)) segments.push({ page: part.page, horizontal: true, at: y, from, to })
   })
   return segments
}

/** The edge nearest a point on `page` within `reach`, with the model position every printed copy of it shares. */
export function edgeAt(parts: readonly TableLinesPart[], shape: TableLinesShape, page: number, x: number, y: number, reach: number): EdgeHit | null {
   const partIndex = parts.findIndex(part => part.page === page)
   const part = parts[partIndex]
   if (part === undefined || part.rows.length === 0) return null
   const left = part.columns[0]
   const right = part.columns[part.columns.length - 1]
   const top = part.rows[0].top
   const bottom = part.rows[part.rows.length - 1].bottom
   if (x < left - reach || x > right + reach || y < top - reach || y > bottom + reach) return null
   let best: EdgeHit | null = null
   const consider = (distance: number, position: TableEdgePosition): void => {
      if (distance <= reach && (best === null || distance < best.distance)) best = { position, page, distance }
   }
   if (x >= left && x <= right) {
      const column = columnAt(part.columns, x)
      consider(Math.abs(y - top), { axis: 'horizontal', line: 'top', column })
      part.rows.forEach((printed, index) => {
         consider(Math.abs(y - printed.bottom), { axis: 'horizontal', line: lineUnder(parts, shape, partIndex, index), column })
      })
   }
   if (y >= top && y <= bottom) {
      const printed = part.rows.find(candidate => y <= candidate.bottom) ?? part.rows[part.rows.length - 1]
      part.columns.forEach((edgeX, boundary) => consider(Math.abs(x - edgeX), { axis: 'vertical', boundary, row: printed.row }))
   }
   return best
}

/** The printed cell under a point on `page`; `clamp` takes the nearest cell for a point off the table. */
export function cellAt(parts: readonly TableLinesPart[], page: number, x: number, y: number, clamp: boolean): PrintedCell | null {
   const part = parts.find(candidate => candidate.page === page)
   if (part === undefined || part.rows.length === 0) return null
   const left = part.columns[0]
   const right = part.columns[part.columns.length - 1]
   const top = part.rows[0].top
   const bottom = part.rows[part.rows.length - 1].bottom
   if (!clamp && (x < left || x > right || y < top || y > bottom)) return null
   const clampedX = Math.min(right, Math.max(left, x))
   const clampedY = Math.min(bottom, Math.max(top, y))
   let rowIndex = part.rows.findIndex(printed => clampedY <= printed.bottom)
   if (rowIndex === -1) rowIndex = part.rows.length - 1
   return { page, rowIndex, row: part.rows[rowIndex].row, column: columnAt(part.columns, clampedX) }
}

/** The range spanning two cells, in model rows and columns. */
export function rangeFrom(anchor: PrintedCell, current: PrintedCell): CellRange {
   return {
      firstRow:    Math.min(rowRank(anchor.row), rowRank(current.row)),
      lastRow:     Math.max(rowRank(anchor.row), rowRank(current.row)),
      firstColumn: Math.min(anchor.column, current.column),
      lastColumn:  Math.max(anchor.column, current.column),
   }
}

export function sameRange(first: CellRange | null, second: CellRange | null): boolean {
   return first === second || (first !== null && second !== null && first.firstRow === second.firstRow && first.lastRow === second.lastRow
      && first.firstColumn === second.firstColumn && first.lastColumn === second.lastColumn)
}

/** The model rows of a range, top down. */
export function rangeRows(range: CellRange): TableEdgeRow[] {
   return Array.from({ length: range.lastRow - range.firstRow + 1 }, (_unused, index) => rowOfRank(range.firstRow + index))
}

/** Whether a range touches the repeated range, and so covers every printed item. */
export function rangeRepeats(shape: TableLinesShape, range: CellRange): boolean {
   return rangeRows(range).some(row => isRangeRow(shape, row))
}

/** A range's box on each part: from its first printed row there to its last, every item of a repeated row
 *  included. */
export function rangeBoxes(parts: readonly TableLinesPart[], range: CellRange): RangeBox[] {
   const inRange = (printed: PrintedRow): boolean => rowRank(printed.row) >= range.firstRow && rowRank(printed.row) <= range.lastRow
   const shown = parts.map(part => part.rows.filter(inRange))
   const boxes: RangeBox[] = []
   parts.forEach((part, partIndex) => {
      const rows = shown[partIndex]
      const left = part.columns[range.firstColumn]
      const right = part.columns[range.lastColumn + 1]
      if (rows.length === 0 || left === undefined || right === undefined) return
      const top = rows[0].top
      const bottom = rows[rows.length - 1].bottom
      const isFirstBodyRow = rows[0].row !== 'header' && shown.slice(0, partIndex).some(earlier => earlier.some(printed => printed.row !== 'header'))
      boxes.push({
         page:        part.page,
         x:           left,
         y:           top,
         width:       right - left,
         height:      bottom - top,
         opensTop:    isFirstBodyRow,
         opensBottom: shown.slice(partIndex + 1).some(later => later.some(printed => printed.row !== 'header')),
      })
   })
   return boxes
}

/**
 * The edges a border action sets on a range, read as Excel reads a selection of all the printed rows: Top is the
 * edge above the range's first row, Bottom the one under its last, Inside horizontal every edge between two of its
 * rows (between items, when the range holds the whole repeated range), Left, Right and Inside vertical run along
 * every row of it. Clear names every edge of the range.
 */
export function rangeEdges(shape: TableLinesShape, range: CellRange, action: BorderAction): TableEdgePosition[] {
   const rows = rangeRows(range)
   const columns = Array.from({ length: range.lastColumn - range.firstColumn + 1 }, (_unused, index) => range.firstColumn + index)
   const horizontal = (line: TableRowBoundary): TableEdgePosition[] => columns.map(column => ({ axis: 'horizontal', line, column }))
   const vertical = (boundary: number): TableEdgePosition[] => rows.map(row => ({ axis: 'vertical', boundary, row }))
   const lineAbove = (row: TableEdgeRow): TableRowBoundary => {
      if (row === 'header') return 'top'
      if (row === 0) return shape.hasHeader ? 'head' : 'top'
      return row
   }
   const lineBelow = (row: TableEdgeRow): TableRowBoundary => (row === 'header' ? 'head' : row + 1)
   const top = horizontal(lineAbove(rows[0]))
   const bottom = horizontal(lineBelow(rows[rows.length - 1]))
   const left = vertical(range.firstColumn)
   const right = vertical(range.lastColumn + 1)
   const insideHorizontal = rows.slice(0, -1).flatMap(row => horizontal(lineBelow(row)))
   const holdsRange = shape.range !== null && range.firstRow <= shape.range.start && range.lastRow >= shape.range.end - 1
   if (holdsRange) insideHorizontal.push(...horizontal('between'))
   const insideVertical = columns.slice(1).flatMap(vertical)
   const outside = [...top, ...bottom, ...left, ...right]
   const inside = [...insideHorizontal, ...insideVertical]
   switch (action) {
      case 'all':
      case 'clear':            return [...outside, ...inside]
      case 'outside':          return outside
      case 'inside':           return inside
      case 'top':              return top
      case 'bottom':           return bottom
      case 'left':             return left
      case 'right':            return right
      case 'insideHorizontal': return insideHorizontal
      case 'insideVertical':   return insideVertical
   }
}

/** The number of items the parts print. */
export function printedItemCount(parts: readonly TableLinesPart[]): number {
   const items = new Set<number>()
   for (const part of parts) for (const printed of part.rows) if (printed.item !== null) items.add(printed.item)
   return items.size
}
