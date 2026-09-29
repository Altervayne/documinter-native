/*
 * Where a field row dragged in the Data panel lands, read from the rows' live boxes. Between two rows the drop
 * joins the level the pointer's horizontal position asks for, within what the gap allows, as outliners do: over
 * the names it stays at the deepest level, moved left past a level's indent it steps out. The middle half of an
 * object's (or an array of objects') row drops the field into it, as its last field; the quarters above and below
 * are the gaps on either side.
 */

// -- Type Imports --
import type { DataPath } from '../model/types'

// #############
// # CONSTANTS #
// #############

/** The left gutter of a field row, holding its grip. */
export const FIELD_ROW_GUTTER_PX = 16

/** How far each level steps in. */
export const FIELD_ROW_INDENT_PX = 20

// #########
// # TYPES #
// #########

/** A visible field row and its box, in one vertical frame with the pointer. */
export interface FieldRowBox {
   path:        DataPath
   parentPath:  DataPath | null
   depth:       number
   /** Its place among its siblings. */
   index:       number
   holdsFields: boolean
   isCollapsed: boolean
   childCount:  number
   top:         number
   rowBottom:   number
   /** The bottom of the row with the settings opened under it. */
   blockBottom: number
}

export type FieldDropSpot =
   /** Between rows: `index` among the children of `parentPath`, drawn as a line at `lineY`, `depth` levels in. */
   | { kind: 'gap'; parentPath: DataPath | null; index: number; depth: number; lineY: number }
   /** Into the object or array of objects of row `row`, as its last field. */
   | { kind: 'into'; parentPath: DataPath; index: number; row: FieldRowBox }

// ###########
// # HELPERS #
// ###########

function ancestorAtDepth(row: FieldRowBox, depth: number, byPath: ReadonlyMap<DataPath, FieldRowBox>): FieldRowBox {
   let current = row
   while (current.depth > depth && current.parentPath !== null) {
      const parent = byPath.get(current.parentPath)
      if (parent === undefined) break
      current = parent
   }
   return current
}

function gapSpot(above: FieldRowBox | null, below: FieldRowBox | null, wantedDepth: number, byPath: ReadonlyMap<DataPath, FieldRowBox>): FieldDropSpot {
   const minDepth = below?.depth ?? 0
   const maxDepth = above === null ? 0 : above.holdsFields && !above.isCollapsed ? above.depth + 1 : above.depth
   const depth = Math.max(minDepth, Math.min(maxDepth, wantedDepth))
   const lineY = below?.top ?? above?.blockBottom ?? 0
   if (above === null) return { kind: 'gap', parentPath: null, index: 0, depth, lineY }
   if (depth === above.depth + 1) return { kind: 'gap', parentPath: above.path, index: 0, depth, lineY }
   const sibling = ancestorAtDepth(above, depth, byPath)
   return { kind: 'gap', parentPath: sibling.parentPath, index: sibling.index + 1, depth: sibling.depth, lineY }
}

// ##########
// # PUBLIC #
// ##########

/** The drop under the pointer for the row `source`, or null with no row. `pointerX` is measured from the
 *  rows' left edge; `pointerY` shares the rows' frame. */
export function fieldDropSpot(rows: readonly FieldRowBox[], source: DataPath, pointerX: number, pointerY: number): FieldDropSpot | null {
   if (rows.length === 0) return null
   const byPath = new Map(rows.map(row => [row.path, row]))
   const wantedDepth = Math.floor((pointerX - FIELD_ROW_GUTTER_PX) / FIELD_ROW_INDENT_PX)
   for (let index = 0; index < rows.length; index += 1) {
      const row = rows[index]
      // Above this row and past the previous one's block: the gap between them.
      if (pointerY < row.top) return gapSpot(rows[index - 1] ?? null, row, wantedDepth, byPath)
      if (pointerY >= row.blockBottom) continue
      const inRow = pointerY < row.rowBottom
      const relative = (pointerY - row.top) / Math.max(1, row.rowBottom - row.top)
      if (row.holdsFields && inRow && relative >= 0.25 && relative <= 0.75 && row.path !== source) {
         return { kind: 'into', parentPath: row.path, index: row.childCount, row }
      }
      if (inRow && relative < 0.5) return gapSpot(rows[index - 1] ?? null, row, wantedDepth, byPath)
      return gapSpot(row, rows[index + 1] ?? null, wantedDepth, byPath)
   }
   return gapSpot(rows[rows.length - 1], null, wantedDepth, byPath)
}
