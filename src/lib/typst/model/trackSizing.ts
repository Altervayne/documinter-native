/*
 * Column widths shared by grids and tables: the math of dragging the boundary between two columns, a grid's
 * column count, and a grid's or a table's widths set at once. A dragged share stays a share; any other dragged
 * column (auto, a length, a percentage) becomes a length in millimetres, since the drag gave it a width. A column
 * change never deletes content: the cells a grid loses hand their nodes to the last cell kept in their row.
 */

// -- Utils Imports --
import { tableAt, tableColumnCount } from './bindingOperations'
import { findNode } from './nodeIndex'
import { unchanged } from './pressLayer'
import { idsAreFresh, updateNodeById } from './treeUpdate'

// -- Type Imports --
import type { BlockNode, GridCell, GridNode, NodeId, OperationResult, TrackSize, TypstDocument } from './types'

// #############
// # CONSTANTS #
// #############

const MM_PER_PT = 25.4 / 72

// ###########
// # HELPERS #
// ###########

/** The value rounded to `decimals` places, as the nearest double to that decimal. */
function roundTo(value: number, decimals: number): number {
   const factor = 10 ** decimals
   return Math.round(value * factor) / factor
}

/** A track dragged from `oldWidthPt` to `widthPt`: a share scaled with its width, anything else a length. A lone
 *  share (the only one of its tracks) keeps its value: it takes whatever width is left anyway. */
function draggedTrack(track: TrackSize, oldWidthPt: number | null, widthPt: number, isLoneShare: boolean): TrackSize {
   if (track.kind === 'fr') {
      if (isLoneShare || oldWidthPt === null || oldWidthPt <= 0) return track
      return { kind: 'fr', value: roundTo(track.value * widthPt / oldWidthPt, 2) }
   }
   return { kind: 'length', length: { unit: 'mm', value: roundTo(widthPt * MM_PER_PT, 1) } }
}

/** Whether a track has a usable size: a positive share, percentage or length. */
export function isValidTrack(track: TrackSize): boolean {
   switch (track.kind) {
      case 'auto':    return true
      case 'fr':
      case 'percent': return Number.isFinite(track.value) && track.value > 0
      case 'length':  return Number.isFinite(track.length.value) && track.length.value > 0
   }
}

function isOneShare(track: TrackSize): boolean {
   return track.kind === 'fr' && track.value === 1
}

function emptyCell(newId: () => NodeId): GridCell {
   return { id: newId(), body: [{ kind: 'block', id: newId(), type: 'p', richText: [] }] }
}

/** The cells of a grid cut into its rows, `count` cells a row, the last row possibly shorter. */
function rowsOf(cells: readonly GridCell[], count: number): GridCell[][] {
   const rows: GridCell[][] = []
   for (let start = 0; start < cells.length; start += count) rows.push(cells.slice(start, start + count))
   return rows
}

function gridAt(document: TypstDocument, id: NodeId): GridNode | null {
   const node = findNode(document, id)?.node
   return node?.kind === 'grid' ? node : null
}

// ########
// # MATH #
// ########

/**
 * The tracks after the boundary between columns `index` and `index + 1` moves by `deltaPt` (positive widens the
 * left one), the total width kept. Two shares trade share and keep its sum. A column that is not a share becomes a
 * length at its dragged width, and a share beside it absorbs the difference. Two columns that are not shares both
 * become lengths keeping their sum. Neither column goes under `minWidthPt`. `widthsPt` are the widths the columns
 * resolved to on the page, null where the page cannot tell: only a lone share may be unknown (it needs no width),
 * else nothing changes. Tracks other than the two are returned as they are.
 */
export function resizeAdjacentTracks(
   tracks:     readonly TrackSize[],
   index:      number,
   deltaPt:    number,
   widthsPt:   readonly (number | null)[],
   minWidthPt: number = 0,
): TrackSize[] {
   if (!Number.isInteger(index) || index < 0 || index + 1 >= tracks.length || widthsPt.length !== tracks.length) return [...tracks]
   const shareCount = tracks.filter(track => track.kind === 'fr').length
   const isLoneShare = (track: TrackSize): boolean => track.kind === 'fr' && shareCount === 1
   const leftTrack = tracks[index]
   const rightTrack = tracks[index + 1]
   const left = widthsPt[index]
   const right = widthsPt[index + 1]
   if ((left === null && !isLoneShare(leftTrack)) || (right === null && !isLoneShare(rightTrack))) return [...tracks]
   const lowest = left === null ? -Infinity : Math.min(0, minWidthPt - left)
   const highest = right === null ? Infinity : Math.max(0, right - minWidthPt)
   const delta = Math.min(highest, Math.max(lowest, deltaPt))
   if (delta === 0 || !Number.isFinite(delta)) return [...tracks]
   const next = [...tracks]
   const dragged = draggedTrack(leftTrack, left, (left ?? 0) + delta, isLoneShare(leftTrack))
   next[index] = dragged
   next[index + 1] = draggedTrack(rightTrack, right, (right ?? 0) - delta, isLoneShare(rightTrack))
   // Two shares trade share: the right one takes what the rounded left one leaves of their sum, so the rounding never
   // moves the columns around them.
   if (leftTrack.kind === 'fr' && rightTrack.kind === 'fr' && dragged.kind === 'fr') {
      next[index + 1] = { kind: 'fr', value: roundTo(leftTrack.value + rightTrack.value - dragged.value, 2) }
   }
   return next
}

// ##############
// # OPERATIONS #
// ##############

/**
 * Sets a grid's column count. A new column is one share wide and each row gains an empty cell for it; a removed
 * column's cells hand their nodes to the last cell kept in their row. A grid holding a spanning cell is
 * refused: its rows are not a plain cut of its cells.
 */
export function setGridColumns(document: TypstDocument, gridId: NodeId, count: number, newId: () => NodeId): OperationResult {
   const grid = gridAt(document, gridId)
   if (grid === null || !Number.isInteger(count) || count < 1 || count === grid.columns.length) return unchanged(document)
   if (grid.cells.some(cell => (cell.colSpan ?? 1) > 1 || (cell.rowSpan ?? 1) > 1)) return unchanged(document)
   const current = Math.max(1, grid.columns.length)
   const rows = rowsOf(grid.cells, current)
   let cells: GridCell[]
   let columns: TrackSize[]
   if (count > current) {
      const added = rows.map(() => Array.from({ length: count - current }, () => emptyCell(newId)))
      // Checked as one grid holding only the new cells, so their own ids count too.
      if (!idsAreFresh(document, [{ ...grid, cells: added.flat() }], new Set([gridId]))) return unchanged(document)
      cells = rows.flatMap((row, index) => [...row, ...added[index]])
      columns = [...grid.columns, ...Array.from({ length: count - current }, (): TrackSize => ({ kind: 'fr', value: 1 }))]
   } else {
      cells = rows.flatMap(row => {
         if (row.length <= count) return row
         const kept = row.slice(0, count)
         const last = kept[count - 1]
         kept[count - 1] = { ...last, body: [...last.body, ...row.slice(count).flatMap(cell => cell.body)] }
         return kept
      })
      columns = grid.columns.slice(0, count)
   }
   const next: GridNode = { ...grid, columns, cells }
   return { document: updateNodeById(document, gridId, () => next), touched: [gridId] }
}

/** Sets every column width of a grid at once, one valid track per column. */
export function setGridColumnWidths(document: TypstDocument, gridId: NodeId, tracks: readonly TrackSize[]): OperationResult {
   const grid = gridAt(document, gridId)
   if (grid === null || tracks.length !== grid.columns.length || !tracks.every(isValidTrack)) return unchanged(document)
   if (JSON.stringify(tracks) === JSON.stringify(grid.columns)) return unchanged(document)
   const next: GridNode = { ...grid, columns: tracks.map(track => ({ ...track })) }
   return { document: updateNodeById(document, gridId, () => next), touched: [gridId] }
}

/** Sets every column width of a table at once, one valid track per column; all one share each is the default
 *  and is stored absent. */
export function setTableColumnWidths(document: TypstDocument, tableId: NodeId, tracks: readonly TrackSize[]): OperationResult {
   const table = tableAt(document, tableId)
   if (table === null || tracks.length !== tableColumnCount(table) || !tracks.every(isValidTrack)) return unchanged(document)
   const stored = tracks.every(isOneShare) ? undefined : tracks.map(track => ({ ...track }))
   if (JSON.stringify(stored) === JSON.stringify(table.columnWidths)) return unchanged(document)
   const { columnWidths: _previous, ...rest } = table
   const next: BlockNode = stored === undefined ? rest : { ...rest, columnWidths: stored }
   return { document: updateNodeById(document, tableId, () => next), touched: [tableId] }
}
