/*
 * The lines of a table: the four presets, the custom edge list, and the edits on both. A custom edge sits on the
 * model's cell grid (the header, the body rows, a repeated range's template rows once), so it follows its rows and
 * columns whatever prints; a repeated range's edges are resolved to printed lines by the emitter. Custom starts
 * from the edges the current preset prints, so nothing on the page moves when it is picked, and a preset picked
 * over custom lines replaces them, telling the caller whether any were lost. The edge list is kept in one canonical
 * order, one edge per position, so equal lines always serialize alike.
 */

// -- Utils Imports --
import { tableAt, tableColumnCount } from './bindingOperations'
import { unchanged } from './pressLayer'
import { updateNodeById } from './treeUpdate'

// -- Type Imports --
import type {
   BlockNode, NodeId, OperationResult, TableEdgePosition, TableEdgeRow, TableLineEdge, TableLineStyle, TableRowBinding,
   TableRowBoundary, TypstDocument,
} from './types'

// #########
// # TYPES #
// #########

export type TableLinesPreset = 'all' | 'rows' | 'header' | 'none'

/** What the Lines field shows: a preset (an absent value reads as Rows) or Custom. */
export type TableLinesChoice = TableLinesPreset | 'custom'

export interface TableLinesChange {
   result:    OperationResult
   /** A preset replaced custom lines that printed otherwise. */
   lostLines: boolean
}

// #############
// # CONSTANTS #
// #############

export const TABLE_LINES_CHOICES: readonly TableLinesChoice[] = ['all', 'rows', 'header', 'none', 'custom']

/** The rule a preset draws under each row and around each cell. */
export const RULE_STYLE: TableLineStyle = { weight: 'thin', color: 'rule' }

/** The rule a preset draws under the header. */
export const HEADER_RULE_STYLE: TableLineStyle = { weight: 'medium', color: 'text' }

// Between items sorts after every numbered boundary.
const BETWEEN_RANK = Number.MAX_SAFE_INTEGER

// ###########
// # HELPERS #
// ###########

function lineRank(line: TableRowBoundary): number {
   if (line === 'top') return 0
   if (line === 'head') return 1
   if (line === 'between') return BETWEEN_RANK
   return line + 1
}

function rowRank(row: TableEdgeRow): number {
   return row === 'header' ? -1 : row
}

function compareEdges(first: TableEdgePosition, second: TableEdgePosition): number {
   if (first.axis !== second.axis) return first.axis === 'horizontal' ? -1 : 1
   if (first.axis === 'horizontal' && second.axis === 'horizontal') {
      return lineRank(first.line) - lineRank(second.line) || first.column - second.column
   }
   if (first.axis === 'vertical' && second.axis === 'vertical') {
      return rowRank(first.row) - rowRank(second.row) || first.boundary - second.boundary
   }
   return 0
}

function edge(position: TableEdgePosition, style: TableLineStyle): TableLineEdge {
   return { ...positionOf(position), ...styleOf(style) }
}

function replaceTable(document: TypstDocument, current: BlockNode, next: BlockNode): OperationResult {
   return { document: updateNodeById(document, current.id, () => next), touched: [current.id] }
}

/** The table with its custom edges replaced, canonical (none: the key removed). */
function withLineEdges(table: BlockNode, edges: readonly TableLineEdge[]): BlockNode {
   const { lineEdges: _previous, ...rest } = table
   const canonical = canonicalEdges(edges)
   return canonical.length === 0 ? rest : { ...rest, lineEdges: canonical }
}

function columnsOf(table: BlockNode): number[] {
   return Array.from({ length: tableColumnCount(table) }, (_unused, column) => column)
}

// ##############
// # PUBLIC API #
// ##############

/** Whether the table prints a header row: it has header cells and the row is not turned off. */
export function hasTableHeader(table: BlockNode): boolean {
   return (table.richHeaders?.length ?? 0) > 0 && table.headerRow !== false
}

export function tableBodyRowCount(table: BlockNode): number {
   return table.richRows?.length ?? 0
}

/** The table's range of body rows that repeats over an array, or null. */
export function repeatedRangeOf(table: BlockNode): TableRowBinding | null {
   return table.rowBindings?.find(binding => binding.repeat !== undefined) ?? null
}

export function tableLinesChoice(table: BlockNode): TableLinesChoice {
   return table.lines ?? 'rows'
}

/** A position as one comparable string: `h:<line>:<column>` or `v:<boundary>:<row>`. */
export function edgePositionKey(position: TableEdgePosition): string {
   return position.axis === 'horizontal' ? `h:${position.line}:${position.column}` : `v:${position.boundary}:${position.row}`
}

/** An edge's position alone. */
export function positionOf(position: TableEdgePosition): TableEdgePosition {
   return position.axis === 'horizontal'
      ? { axis: 'horizontal', line: position.line, column: position.column }
      : { axis: 'vertical', boundary: position.boundary, row: position.row }
}

export function sameLineStyle(first: TableLineStyle, second: TableLineStyle): boolean {
   return first.weight === second.weight && first.color === second.color && (first.color !== 'custom' || first.hex?.toLowerCase() === second.hex?.toLowerCase())
}

/** The style an edge draws with, its position left out. */
export function styleOf(style: TableLineStyle): TableLineStyle {
   return style.color === 'custom' && style.hex !== undefined ? { weight: style.weight, color: 'custom', hex: style.hex } : { weight: style.weight, color: style.color }
}

/** The edges sorted into canonical order, one per position: the later of two on one position wins. */
export function canonicalEdges(edges: readonly TableLineEdge[]): TableLineEdge[] {
   const byPosition = new Map<string, TableLineEdge>()
   for (const entry of edges) byPosition.set(edgePositionKey(entry), edge(entry, entry))
   return [...byPosition.values()].sort(compareEdges)
}

/** Whether two edge lists draw the same lines. */
export function sameEdges(first: readonly TableLineEdge[], second: readonly TableLineEdge[]): boolean {
   const firstSorted = canonicalEdges(first)
   const secondSorted = canonicalEdges(second)
   return firstSorted.length === secondSorted.length && firstSorted.every((entry, index) => {
      const other = secondSorted[index]
      return edgePositionKey(entry) === edgePositionKey(other) && sameLineStyle(entry, other)
   })
}

/** Whether two versions of a table print the same lines. */
export function sameTableLines(first: BlockNode, second: BlockNode): boolean {
   return tableLinesChoice(first) === tableLinesChoice(second) && sameEdges(first.lineEdges ?? [], second.lineEdges ?? [])
}

/** Whether a position lies on the table's cell grid as it is now. Positions naming a header or a repeat the table
 *  does not have still lie on it: they print nothing. */
export function isEdgeOnTable(table: BlockNode, position: TableEdgePosition): boolean {
   const columns = tableColumnCount(table)
   const rows = tableBodyRowCount(table)
   if (position.axis === 'horizontal') {
      const { line, column } = position
      const isLine = typeof line !== 'number' || (Number.isInteger(line) && line >= 1 && line <= rows)
      return isLine && Number.isInteger(column) && column >= 0 && column < columns
   }
   const { boundary, row } = position
   const isRow = row === 'header' || (Number.isInteger(row) && row >= 0 && row < rows)
   return isRow && Number.isInteger(boundary) && boundary >= 0 && boundary <= columns
}

/** The edges a preset prints on the table, each in the style it prints in: Custom's starting point. */
export function presetEdges(table: BlockNode, preset: TableLinesPreset): TableLineEdge[] {
   if (preset === 'none') return []
   const columns = columnsOf(table)
   const rows = tableBodyRowCount(table)
   const header = hasTableHeader(table)
   const edges: TableLineEdge[] = []
   const horizontal = (line: TableRowBoundary, style: TableLineStyle): void => {
      for (const column of columns) edges.push(edge({ axis: 'horizontal', line, column }, style))
   }
   if (header) horizontal('head', HEADER_RULE_STYLE)
   if (preset === 'header') return edges
   if (preset === 'all') horizontal('top', RULE_STYLE)
   for (let line = 1; line <= rows; line += 1) horizontal(line, RULE_STYLE)
   if (repeatedRangeOf(table) !== null) horizontal('between', RULE_STYLE)
   if (preset === 'all') {
      const edgeRows: TableEdgeRow[] = [...(header ? ['header' as const] : []), ...Array.from({ length: rows }, (_unused, row) => row)]
      for (const row of edgeRows) {
         for (let boundary = 0; boundary <= columns.length; boundary += 1) edges.push(edge({ axis: 'vertical', boundary, row }, RULE_STYLE))
      }
   }
   return canonicalEdges(edges)
}

/** The edges the table prints now: its custom edges, or its preset's. */
export function printedEdges(table: BlockNode): TableLineEdge[] {
   const choice = tableLinesChoice(table)
   return choice === 'custom' ? table.lineEdges ?? [] : presetEdges(table, choice)
}

/** Picks the table's lines. Custom starts from the edges the table prints now (picked again, it changes nothing);
 *  a preset drops the custom edges. One undo step. */
export function setTableLines(document: TypstDocument, tableId: NodeId, choice: TableLinesChoice): TableLinesChange {
   const table = tableAt(document, tableId)
   const current = table === null ? null : tableLinesChoice(table)
   if (table === null || current === choice) return { result: unchanged(document), lostLines: false }
   const { lines: _lines, lineEdges: _edges, ...rest } = table
   if (choice === 'custom') {
      return { result: replaceTable(document, table, withLineEdges({ ...rest, lines: 'custom' }, printedEdges(table))), lostLines: false }
   }
   const next: BlockNode = choice === 'rows' ? rest : { ...rest, lines: choice }
   const lostLines = current === 'custom' && !sameEdges(table.lineEdges ?? [], presetEdges(table, choice))
   return { result: replaceTable(document, table, next), lostLines }
}

/** Removes the edges at `remove`, then draws `set`, on a table with custom lines. Positions off the table are
 *  left out. One undo step. */
export function editTableLineEdges(
   document: TypstDocument,
   tableId:  NodeId,
   set:      readonly TableLineEdge[],
   remove:   readonly TableEdgePosition[] = [],
): OperationResult {
   const table = tableAt(document, tableId)
   if (table === null || table.lines !== 'custom') return unchanged(document)
   const removed = new Set(remove.map(edgePositionKey))
   const kept = (table.lineEdges ?? []).filter(entry => !removed.has(edgePositionKey(entry)))
   const next = [...kept, ...set.filter(entry => isEdgeOnTable(table, entry))]
   if (sameEdges(next, table.lineEdges ?? [])) return unchanged(document)
   return replaceTable(document, table, withLineEdges(table, next))
}

// ==== Shape edits ====

/** The lines of a table that just gained body row `at` (its row count already counts it). The new row takes the
 *  lines of the row above it (of the row below it when it is the first): its vertical edges, and that row's bottom
 *  edge as its own bottom edge. A new last row keeps the table's bottom edge at the bottom and takes, between it and
 *  the row above, the line above that row when that line is between two body rows. */
export function linesWithRowInserted(table: BlockNode, at: number): BlockNode {
   const edges = table.lineEdges
   const before = tableBodyRowCount(table) - 1
   if (edges === undefined || before < 1 || !Number.isInteger(at) || at < 0 || at > before) return table
   const source = at === 0 ? 0 : at - 1
   // The line under the new row copies this one: the source row's bottom edge.
   const copiedLine = at === 0 ? 1 : at
   const isAppended = at === before
   const takesTop = isAppended && at - 1 >= 1
   const next: TableLineEdge[] = []
   for (const entry of edges) {
      if (entry.axis === 'vertical') {
         next.push(typeof entry.row === 'number' && entry.row >= at ? { ...entry, row: entry.row + 1 } : entry)
      } else if (typeof entry.line === 'number' && entry.line > (at === 0 ? 0 : at)) {
         next.push({ ...entry, line: entry.line + 1 })
      } else if (!(takesTop && entry.line === at)) {
         next.push(entry)
      }
   }
   for (const entry of edges) {
      if (entry.axis === 'vertical' && entry.row === source) next.push({ ...entry, row: at })
      if (entry.axis === 'horizontal' && entry.line === copiedLine) next.push({ ...entry, line: at + 1 })
      if (takesTop && entry.axis === 'horizontal' && entry.line === at - 1) next.push({ ...entry, line: at })
   }
   return withLineEdges(table, next)
}

/** The lines of a table that just lost body row `removed`: its bottom edge and its vertical edges go with it, and
 *  the edges below it move up a row. */
export function linesWithRowRemoved(table: BlockNode, removed: number): BlockNode {
   const edges = table.lineEdges
   if (edges === undefined) return table
   const next: TableLineEdge[] = []
   for (const entry of edges) {
      if (entry.axis === 'vertical') {
         if (entry.row === removed) continue
         next.push(typeof entry.row === 'number' && entry.row > removed ? { ...entry, row: entry.row - 1 } : entry)
      } else if (typeof entry.line !== 'number' || entry.line <= removed) {
         next.push(entry)
      } else if (entry.line > removed + 1) {
         next.push({ ...entry, line: entry.line - 1 })
      }
   }
   return withLineEdges(table, next)
}

/** The lines of a table that just gained column `at` (its column count already counts it), as a row does: the new
 *  column takes the lines of the column left of it (of the column right of it when it is the first), that column's
 *  right edge as its own right edge, and a new last column keeps the table's right edge at the right. */
export function linesWithColumnInserted(table: BlockNode, at: number): BlockNode {
   const edges = table.lineEdges
   const before = tableColumnCount(table) - 1
   if (edges === undefined || before < 1 || !Number.isInteger(at) || at < 0 || at > before) return table
   const source = at === 0 ? 0 : at - 1
   const copiedBoundary = at === 0 ? 1 : at
   const isAppended = at === before
   const takesLeft = isAppended && at - 1 >= 1
   const next: TableLineEdge[] = []
   for (const entry of edges) {
      if (entry.axis === 'horizontal') {
         next.push(entry.column >= at ? { ...entry, column: entry.column + 1 } : entry)
      } else if (entry.boundary > (at === 0 ? 0 : at)) {
         next.push({ ...entry, boundary: entry.boundary + 1 })
      } else if (!(takesLeft && entry.boundary === at)) {
         next.push(entry)
      }
   }
   for (const entry of edges) {
      if (entry.axis === 'horizontal' && entry.column === source) next.push({ ...entry, column: at })
      if (entry.axis === 'vertical' && entry.boundary === copiedBoundary) next.push({ ...entry, boundary: at + 1 })
      if (takesLeft && entry.axis === 'vertical' && entry.boundary === at - 1) next.push({ ...entry, boundary: at })
   }
   return withLineEdges(table, next)
}

/** The lines of a table that just lost column `removed`: its horizontal edges go, and of its two vertical
 *  boundaries the one inside the table goes (the left one, or the right one for the first column), so the table's
 *  outer edges stay. */
export function linesWithColumnRemoved(table: BlockNode, removed: number): BlockNode {
   const edges = table.lineEdges
   if (edges === undefined) return table
   const dropped = removed === 0 ? 1 : removed
   const next: TableLineEdge[] = []
   for (const entry of edges) {
      if (entry.axis === 'horizontal') {
         if (entry.column !== removed) next.push(entry.column > removed ? { ...entry, column: entry.column - 1 } : entry)
      } else if (entry.boundary !== dropped) {
         next.push(entry.boundary > dropped ? { ...entry, boundary: entry.boundary - 1 } : entry)
      }
   }
   return withLineEdges(table, next)
}
