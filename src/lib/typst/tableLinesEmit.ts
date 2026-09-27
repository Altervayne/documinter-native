/*
 * A table's lines as Typst. A preset is one `stroke:` value on the table plus, with a header, the header rule as a
 * `table.hline` closing `table.header(...)`, so the rule repeats exactly when the header does. A partial stroke
 * dictionary always carries `rest: none`: without it Typst folds the dictionary into its default 1 pt black grid.
 * Custom lines stroke nothing on the table: each horizontal edge is a `table.hline` written in the cell stream at its
 * boundary with `y` left automatic (so a line written inside a repeated range prints for every item), and each
 * vertical edge a stroke on the cells of its row. Where two lines meet on one boundary the one written later wins.
 *
 * The preview adds transparent probe strokes where the lines print none, so every column and row edge of every
 * table still shows in the click map; they never reach an export. A probe never goes on a row's top under Rows
 * (the lower cell's top stroke would win over the visible rule above it) and never as an explicit line (an
 * explicit line wins over a visible cell stroke).
 */

// -- Utils Imports --
import { typstRgb } from './documintStyle'
import { HEADER_RULE_STYLE, RULE_STYLE } from './model/tableLines'
import { TABLE_INK, TABLE_RULE } from './templateModule'

// -- Type Imports --
import type { TableEdgeRow, TableLineEdge, TableLines, TableLineStyle, TableLineWeight, TableRowBoundary } from './model/types'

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
   /** Lines under body row `row`, written after its cells. */
   linesUnder:   (row: number) => string[]
   /** Lines between two printed items of the repeated range. */
   betweenLines: string[]
   /** A cell's own stroke, `(left: ...)` and / or `(right: ...)`, for a custom vertical edge; null for none. */
   cellStroke:   (row: TableEdgeRow, column: number) => string | null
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

/** A line style as a Typst stroke: its thickness plus its paint. */
export function lineStroke(style: TableLineStyle): string {
   return `${WEIGHTS[style.weight]} + ${paintOf(style)}`
}

function presetStroke(lines: TableLines | undefined, probes: boolean): string {
   switch (lines) {
      case 'all':
         return lineStroke(RULE_STYLE)
      case undefined:
         return probes
            ? `(rest: none, left: ${PROBE_STROKE}, right: ${PROBE_STROKE}, bottom: ${lineStroke(RULE_STYLE)})`
            : `(rest: none, bottom: ${lineStroke(RULE_STYLE)})`
      default:
         return probes ? PROBE_STROKE : 'none'
   }
}

/** The `table.hline` calls drawing a boundary's edges, one per run of neighbouring columns sharing a style. */
function hlines(edges: readonly TableLineEdge[], columnCount: number): string[] {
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
      const stroke = lineStroke(style)
      let end = column + 1
      while (end < columnCount && byColumn.get(end) !== undefined && lineStroke(byColumn.get(end) as TableLineStyle) === stroke) end += 1
      const settings = [
         ...(column === 0 ? [] : [`start: ${column}`]),
         ...(end === columnCount ? [] : [`end: ${end}`]),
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

/** How a table with `columnCount` columns writes its lines. `probes` adds the preview's transparent strokes. */
export function tableLinesForm(
   lines:       TableLines | undefined,
   edges:       readonly TableLineEdge[] | undefined,
   columnCount: number,
   hasHeader:   boolean,
   probes:      boolean,
): TableLinesForm {
   const stroke = presetStroke(lines, probes)
   if (lines !== 'custom') {
      const headerRule = hasHeader && lines !== 'none' ? [`table.hline(stroke: ${lineStroke(HEADER_RULE_STYLE)})`] : []
      return { stroke, topLines: [], headerLines: headerRule, linesUnder: () => [...NO_LINES], betweenLines: [], cellStroke: () => null }
   }
   const onLine = (line: TableRowBoundary): string[] => hlines((edges ?? []).filter(edge => edge.axis === 'horizontal' && edge.line === line), columnCount)
   const verticals = new Map<string, TableLineStyle>()
   for (const edge of edges ?? []) if (edge.axis === 'vertical') verticals.set(`${edge.row}:${edge.boundary}`, edge)
   return {
      stroke,
      topLines:     onLine('top'),
      headerLines:  hasHeader ? onLine('head') : [],
      linesUnder:   row => onLine(row + 1),
      betweenLines: onLine('between'),
      cellStroke:   (row, column) => {
         const left = verticals.get(`${row}:${column}`)
         const right = column === columnCount - 1 ? verticals.get(`${row}:${columnCount}`) : undefined
         const sides = [
            ...(left === undefined ? [] : [`left: ${lineStroke(left)}`]),
            ...(right === undefined ? [] : [`right: ${lineStroke(right)}`]),
         ]
         return sides.length === 0 ? null : `(${sides.join(', ')})`
      },
   }
}
