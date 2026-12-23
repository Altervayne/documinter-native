/*
 * A table's lines as Typst. A preset is one `stroke:` value on the table plus, with a header, the header rule as a
 * `table.hline` closing `table.header(...)`, so the rule repeats exactly when the header does. A partial stroke
 * dictionary always carries `rest: none`: without it Typst folds the dictionary into its default 1 pt black grid.
 * Custom lines stroke nothing on the table: each horizontal edge is a `table.hline` written in the cell stream at its
 * boundary with `y` left automatic (so a line written inside a repeated range prints for every item), and each
 * vertical edge a stroke on the cells of its row. Where two lines meet on one boundary the one written later wins.
 *
 * A line color read from the data (`LinePaint`) recolors every printed line where it can be read, each line's own
 * color its fallback: the lines printed once for the table read where the table sits, the lines printed with each
 * item of its repeated rows read that item too. Where only the item can give it, the rows' preset lines move onto the
 * item's cells (`itemCellStroke`), the one place they print per item.
 *
 * The preview adds transparent probe strokes where the lines print none, so every column and row edge of every
 * table still shows in the click map; they never reach an export. A probe never goes on a row's top under Rows
 * (the lower cell's top stroke would win over the visible rule above it) and never as an explicit line (an
 * explicit line wins over a visible cell stroke).
 */

// -- Utils Imports --
import { typstRgb } from './documintStyle'
import { HEADER_RULE_STYLE, hasTableHeader, RULE_STYLE } from './model/tableLines'
import { TABLE_INK, TABLE_RULE } from './templateModule'

// -- Type Imports --
import type { BlockNode, TableEdgeRow, TableLineEdge, TableLines, TableLineStyle, TableLineWeight, TableRowBoundary } from './model/types'

// #########
// # TYPES #
// #########

/** How a table's lines are written, piece by piece, at the places the table writer asks for them. */
export interface TableLinesForm {
   /** The table's `stroke:` value. */
   stroke:       string
   /** Lines before the header, or before the first row without one: the table's top edge. */
   topLines:     string[]
   /** Lines closing the header's children: its rule or its bottom edge. Empty without a header. */
   headerLines:  string[]
   /** Lines under body row `row`, written after its cells; `inItem` when they print with each item. */
   linesUnder:   (row: number, inItem?: boolean) => string[]
   /** Lines between two printed items of the repeated range. */
   betweenLines: string[]
   /** A cell's own stroke, `(left: ...)` and / or `(right: ...)`, for a custom vertical edge; null for none. `inItem`
    *  for a cell printed with each item. */
   cellStroke:   (row: TableEdgeRow, column: number, inItem?: boolean) => string | null
   /** The stroke of each cell printed with an item, carrying the preset's lines in the item's color when only the
    *  item gives the line color; null otherwise. */
   itemCellStroke: string | null
}

/** A line color read from the data: each paint expression (a line's own color) turned into the color printed,
 *  for the lines printed once for the table and for those printed with each item. Null where it cannot be read. */
export interface LinePaint {
   table: ((paint: string) => string) | null
   item:  ((paint: string) => string) | null
}

// #############
// # CONSTANTS #
// #############

const WEIGHTS: Record<TableLineWeight, string> = { thin: '0.5pt', medium: '1pt', thick: '2pt' }

/** A stroke nothing sees: the preview's probes. */
export const PROBE_STROKE = 'rgb(0, 0, 0, 0)'

const NO_LINES: readonly string[] = []

// ###########
// # HELPERS #
// ###########

function paintOf(style: TableLineStyle): string {
   switch (style.color) {
      case 'rule':   return TABLE_RULE
      case 'text':   return TABLE_INK
      case 'accent': return 'accent'
      case 'custom': return typstRgb(style.hex ?? '#000000')
   }
}

/** A paint as it prints: through the line color read from the data, or as it is. */
type Recolor = ((paint: string) => string) | null

/** A line style as a Typst stroke: its thickness plus its paint, recolored when the line color is read from the
 *  data. */
export function lineStroke(style: TableLineStyle, recolor: Recolor = null): string {
   const paint = paintOf(style)
   return `${WEIGHTS[style.weight]} + ${recolor === null ? paint : recolor(paint)}`
}

function presetStroke(lines: TableLines | undefined, probes: boolean, recolor: Recolor): string {
   switch (lines) {
      case 'all':
         return lineStroke(RULE_STYLE, recolor)
      case undefined:
         return probes
            ? `(rest: none, left: ${PROBE_STROKE}, right: ${PROBE_STROKE}, bottom: ${lineStroke(RULE_STYLE, recolor)})`
            : `(rest: none, bottom: ${lineStroke(RULE_STYLE, recolor)})`
      default:
         return probes ? PROBE_STROKE : 'none'
   }
}

/** The stroke a cell printed with an item takes for the preset's lines in the item's color: every side under All,
 *  the bottom under Rows, none for the presets that draw no line in a body row. */
function presetItemStroke(lines: TableLines | undefined, recolor: (paint: string) => string): string | null {
   if (lines === 'all') return lineStroke(RULE_STYLE, recolor)
   return lines === undefined ? `(bottom: ${lineStroke(RULE_STYLE, recolor)})` : null
}

/** The `table.hline` calls drawing a boundary's edges, one per run of neighbouring columns sharing a style. `offset`
 *  columns of the table come before the model's own (a tree's keep column): a partial line's ends move past them, a
 *  line from the left edge still starts there. */
function hlines(edges: readonly TableLineEdge[], columnCount: number, recolor: Recolor, offset: number): string[] {
   const byColumn = new Map<number, TableLineStyle>()
   for (const edge of edges) if (edge.axis === 'horizontal' && edge.column < columnCount) byColumn.set(edge.column, edge)
   const written: string[] = []
   let column = 0
   while (column < columnCount) {
      const style = byColumn.get(column)
      if (style === undefined) {
         column += 1
         continue
      }
      const stroke = lineStroke(style, recolor)
      let end = column + 1
      while (end < columnCount && byColumn.get(end) !== undefined && lineStroke(byColumn.get(end) as TableLineStyle, recolor) === stroke) end += 1
      const settings = [
         ...(column === 0 ? [] : [`start: ${column + offset}`]),
         ...(end === columnCount ? [] : [`end: ${end + offset}`]),
         `stroke: ${stroke}`,
      ]
      written.push(`table.hline(${settings.join(', ')})`)
      column = end
   }
   return written
}

// ##############
// # PUBLIC API #
// ##############

/** Whether a table's lines print in a color the template module binds: the line colors or the accent. */
export function namesLineColor(table: BlockNode): boolean {
   switch (table.lines) {
      case 'none':   return false
      case 'header': return hasTableHeader(table)
      case 'custom': return (table.lineEdges ?? []).some(edge => edge.color !== 'custom')
      default:       return true
   }
}

/** How a table with `columnCount` columns writes its lines. `probes` adds the preview's transparent strokes;
 *  `paint` recolors the lines from the data where it can be read; `offset` is how many columns the table writes
 *  before the model's own. Cell strokes ride on their cells and take no offset. */
export function tableLinesForm(
   lines:       TableLines | undefined,
   edges:       readonly TableLineEdge[] | undefined,
   columnCount: number,
   hasHeader:   boolean,
   probes:      boolean,
   paint:       LinePaint = { table: null, item: null },
   offset = 0,
): TableLinesForm {
   const stroke = presetStroke(lines, probes, paint.table)
   const atItem = (inItem: boolean | undefined): Recolor => (inItem === true ? paint.item : paint.table)
   if (lines !== 'custom') {
      const headerRule = hasHeader && lines !== 'none' ? [`table.hline(stroke: ${lineStroke(HEADER_RULE_STYLE, paint.table)})`] : []
      const itemCellStroke = paint.table === null && paint.item !== null ? presetItemStroke(lines, paint.item) : null
      return { stroke, topLines: [], headerLines: headerRule, linesUnder: () => [...NO_LINES], betweenLines: [], cellStroke: () => null, itemCellStroke }
   }
   const onLine = (line: TableRowBoundary, recolor: Recolor): string[] => hlines((edges ?? []).filter(edge => edge.axis === 'horizontal' && edge.line === line), columnCount, recolor, offset)
   const verticals = new Map<string, TableLineStyle>()
   for (const edge of edges ?? []) if (edge.axis === 'vertical') verticals.set(`${edge.row}:${edge.boundary}`, edge)
   return {
      stroke,
      topLines:     onLine('top', paint.table),
      headerLines:  hasHeader ? onLine('head', paint.table) : [],
      linesUnder:   (row, inItem) => onLine(row + 1, atItem(inItem)),
      betweenLines: onLine('between', paint.item),
      cellStroke:   (row, column, inItem) => {
         const recolor = atItem(inItem)
         const left = verticals.get(`${row}:${column}`)
         const right = column === columnCount - 1 ? verticals.get(`${row}:${columnCount}`) : undefined
         const sides = [
            ...(left === undefined ? [] : [`left: ${lineStroke(left, recolor)}`]),
            ...(right === undefined ? [] : [`right: ${lineStroke(right, recolor)}`]),
         ]
         return sides.length === 0 ? null : `(${sides.join(', ')})`
      },
      itemCellStroke: null,
   }
}
