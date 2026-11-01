/*
 * The remembered layout of the Sample data window's tables, kept in the Press by the path of the array field
 * (PressLayer.sampleTables). A layout is never stored empty, and the record is dropped from the Press when it holds
 * no table. The carry helpers keep the record in step with a rename or a delete of the field a table or a column
 * names, in the same step as the field itself.
 */

// -- Utils Imports --
import { isPathAtOrUnder, parentOf, replacePathPrefix } from './dataPath'

// -- Type Imports --
import type { DataPath, PressLayer, SampleTableLayout } from './types'

type Tables = Record<DataPath, SampleTableLayout>

/** The narrowest and widest a column is stored at: the range of a drag in the window. */
export const COLUMN_WIDTH_MIN = 48
export const COLUMN_WIDTH_MAX = 600

/** The layout without its empty parts, or null when nothing is left. An empty `pinned` list is kept: it says
 *  the writer unpinned every column. */
export function tidiedLayout(layout: SampleTableLayout): SampleTableLayout | null {
   const tidy: SampleTableLayout = {}
   if (layout.widths !== undefined && Object.keys(layout.widths).length > 0) tidy.widths = layout.widths
   if (layout.pinned !== undefined) tidy.pinned = layout.pinned
   return tidy.widths === undefined && tidy.pinned === undefined ? null : tidy
}

/** The Press carrying `tables`, or without the record when it holds no table. */
export function withTables(press: PressLayer, tables: Tables | undefined): PressLayer {
   if (tables !== undefined && Object.keys(tables).length > 0) return { ...press, sampleTables: tables }
   if (press.sampleTables === undefined) return press
   const { sampleTables: _dropped, ...rest } = press
   return rest
}

function mapTables(tables: Tables | undefined, change: (path: DataPath, layout: SampleTableLayout) => [DataPath, SampleTableLayout] | null): Tables | undefined {
   if (tables === undefined) return undefined
   const next: Tables = {}
   for (const [path, layout] of Object.entries(tables)) {
      const entry = change(path, layout)
      if (entry !== null) next[entry[0]] = entry[1]
   }
   return next
}

function layoutWithoutColumn(layout: SampleTableLayout, key: string): SampleTableLayout | null {
   const next: SampleTableLayout = {}
   if (layout.widths !== undefined) {
      const { [key]: _dropped, ...widths } = layout.widths
      next.widths = widths
   }
   if (layout.pinned !== undefined) next.pinned = layout.pinned.filter(pinnedKey => pinnedKey !== key)
   return tidiedLayout(next)
}

function layoutWithRenamedColumn(layout: SampleTableLayout, from: string, to: string): SampleTableLayout {
   const next: SampleTableLayout = {}
   if (layout.widths !== undefined) {
      next.widths = Object.fromEntries(Object.entries(layout.widths).map(([key, width]) => [key === from ? to : key, width]))
   }
   if (layout.pinned !== undefined) next.pinned = layout.pinned.map(key => key === from ? to : key)
   return next
}

/** The table path a column of `fieldPath` belongs to, or null when the field is not a column (it has no array above). */
function tableOfColumn(fieldPath: DataPath): DataPath | null {
   const parent = parentOf(fieldPath)
   return parent !== null && parent.isArray ? parent.path : null
}

/** The record after the field at `path` takes the path `newPath` (same parent, new key): the tables of the field
 *  and of the arrays under it follow, and so does its column in the table of the array above. */
export function tablesAfterRename(tables: Tables | undefined, path: DataPath, newPath: DataPath, key: string, newKey: string): Tables | undefined {
   const owner = tableOfColumn(path)
   return mapTables(tables, (tablePath, layout) => {
      const renamedLayout = tablePath === owner ? layoutWithRenamedColumn(layout, key, newKey) : layout
      return [replacePathPrefix(tablePath, path, newPath), renamedLayout]
   })
}

/** The record after the field at `path` is deleted: its tables and those of the arrays under it go, and so does its
 *  column in the table of the array above. */
export function tablesAfterRemoval(tables: Tables | undefined, path: DataPath, key: string): Tables | undefined {
   const owner = tableOfColumn(path)
   return mapTables(tables, (tablePath, layout) => {
      if (isPathAtOrUnder(tablePath, path)) return null
      if (tablePath !== owner) return [tablePath, layout]
      const kept = layoutWithoutColumn(layout, key)
      return kept === null ? null : [tablePath, kept]
   })
}
