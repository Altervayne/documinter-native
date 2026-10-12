/*
 * The words of the Custom lines mode: the chip naming a range of cells, the chip saying what a pen or eraser click
 * sets, and the name of each Lines choice, in the interface language.
 */

// -- Type Imports --
import type { T } from '../i18n'
import type { TableLinesChoice } from './model/tableLines'
import type { TableEdgePosition } from './model/types'
import type { CellRange, TableLinesShape } from './tableLinesGeometry'

// -- Utils Imports --
import { displayedRowNumber } from './press/dataLabels'
import { rangeRepeats, rangeRows } from './tableLinesGeometry'

export function tableLinesChoiceLabel(choice: TableLinesChoice, t: T): string {
   switch (choice) {
      case 'all':    return t.typstTableLinesAll
      case 'rows':   return t.typstTableLinesRows
      case 'header': return t.typstTableLinesHeader
      case 'none':   return t.typstTableLinesNone
      case 'custom': return t.typstTableLinesCustom
   }
}

/** A data row as a person counts it: from 1, the header row never counted. */
function shownRow(row: number): string {
   return String(displayedRowNumber(row))
}

/** "Qty to Amount, every item (18)": the range's columns by name, then its rows, the header named apart. */
export function rangeLabel(shape: TableLinesShape, range: CellRange, columnNames: readonly string[], itemCount: number, t: T): string {
   const first = columnNames[range.firstColumn] ?? ''
   const last = columnNames[range.lastColumn] ?? ''
   const columns = range.firstColumn === range.lastColumn ? first : t.typstLinesColumnSpan.replace('{from}', () => first).replace('{to}', () => last)
   const rows = rangeRows(range)
   const hasHeader = rows[0] === 'header'
   const body = rows.filter((row): row is number => row !== 'header')
   const count = String(itemCount)
   const allRepeat = body.length > 0 && rangeRepeats(shape, range) && body.every(row => shape.range !== null && row >= shape.range.start && row < shape.range.end)
   let template: string
   if (body.length === 0) template = t.typstLinesRangeHeader
   else if (allRepeat) template = hasHeader ? t.typstLinesRangeHeaderItems : t.typstLinesRangeItems
   else if (body.length === 1) template = (hasHeader ? t.typstLinesRangeHeaderRow : t.typstLinesRangeRow).replace('{row}', shownRow(body[0]))
   else {
      template = (hasHeader ? t.typstLinesRangeHeaderRows : t.typstLinesRangeRows)
         .replace('{first}', shownRow(body[0]))
         .replace('{last}', shownRow(body[body.length - 1]))
   }
   return template.replace('{columns}', () => columns).replace('{count}', count)
}

/** What a click on an edge sets, with the number of lines it prints on the pages (`printed`). `breaks` says the
 *  table runs over more than one page, where its bottom edge closes every part. */
export function edgeLabel(shape: TableLinesShape, position: TableEdgePosition, printed: number, breaks: boolean, t: T): string {
   const count = String(printed)
   const repeats = shape.headerRepeats
   if (position.axis === 'vertical') {
      if (position.row === 'header') return repeats && breaks ? t.typstLinesEdgeHeaderRowRepeats : t.typstLinesEdgeHeaderRow
      const range = shape.range
      if (range !== null && position.row >= range.start && position.row < range.end) return t.typstLinesEdgeEveryItem.replace('{count}', count)
      return t.typstLinesEdgeRow.replace('{row}', shownRow(position.row))
   }
   const { line } = position
   if (line === 'between') return t.typstLinesEdgeBetween.replace('{count}', count)
   if (line === 'top') {
      if (!shape.hasHeader) return t.typstLinesEdgeAboveRow.replace('{row}', '1')
      return repeats && breaks ? t.typstLinesEdgeAboveHeaderRepeats : t.typstLinesEdgeAboveHeader
   }
   if (line === 'head') return repeats && breaks ? t.typstLinesEdgeUnderHeaderRepeats : t.typstLinesEdgeUnderHeader
   const range = shape.range
   if (range !== null && line === range.end) return line === shape.bodyRows && breaks ? t.typstLinesEdgeUnderLastBreaks : t.typstLinesEdgeUnderLast
   if (range !== null && line > range.start && line < range.end) return t.typstLinesEdgeEveryItem.replace('{count}', count)
   return t.typstLinesEdgeUnderRow.replace('{row}', shownRow(line - 1))
}
