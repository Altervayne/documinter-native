// -- Lib Imports --
import { isJsonObject } from '../../lib/typst/model/jsonText'
import { gridColumnsOf } from '../../lib/typst/press/sampleValues'

// -- Type Imports --
import type { CSSProperties } from 'react'
import type { SampleTableSizing } from '../../hooks/useSampleTableLayout'
import type { JsonStep, JsonValue } from '../../lib/typst/model/jsonText'
import type { DataField } from '../../lib/typst/model/types'
import type { SampleFormEntry } from '../../lib/typst/press/sampleValues'

/** An array of objects as the form lays it out: one row per item, one column per plain field. */
export type GridEntry = Extract<SampleFormEntry, { kind: 'grid' }>

// A column's minimum width by type: a color holds its swatch and hex, an image its picture and path.
export const COLUMN_MIN_WIDTH: Partial<Record<DataField['type'], string>> = { number: 'min-w-[64px]', color: 'min-w-[130px]', image: 'min-w-[180px]' }

/** The fields of an item that hold more items of another shape: arrays of objects the grid has no cell for, which it
 *  opens under the item instead ("3 items"). A recursive field is the outline's, not a drill. */
export function drillColumnsOf(field: Pick<DataField, 'fields'>): DataField[] {
   return (field.fields ?? []).filter(child => child.type === 'array' && child.itemType === 'object' && child.recursive !== true)
}

/** The grid of an item's own array: the field's items as a grid of the same kind, wherever the item sits. */
export function drillEntry(parent: GridEntry, itemSteps: readonly JsonStep[], child: DataField, item: JsonValue | undefined): GridEntry {
   const value = isJsonObject(item) ? item[child.key] : undefined
   return {
      kind: 'grid', field: child, fieldPath: `${parent.fieldPath}[].${child.key}`, steps: [...itemSteps, child.key],
      columns: gridColumnsOf(child), items: Array.isArray(value) ? value : [], depth: parent.depth + 1,
   }
}

/** The class and sticky offset of a header or body cell of a column: pinned columns stick, the last one closes the block,
 *  and a column whose pin just changed flashes. */
export function columnCellProps(
   sizing: Pick<SampleTableSizing, 'pinned' | 'offsets' | 'moved'>,
   key: string,
   extraClass = '',
): { className: string; style: CSSProperties | undefined } {
   const isPinned = sizing.pinned.includes(key)
   const isEdge = isPinned && sizing.pinned[sizing.pinned.length - 1] === key
   const className = [extraClass, isPinned && 'is-pinned', isEdge && 'is-edge', sizing.moved === key && 'is-moved'].filter(Boolean).join(' ')
   return { className, style: isPinned ? { left: sizing.offsets[key] } : undefined }
}

/** The class of the row-number cell: it sticks left, and closes the sticky block when no column is pinned. */
export function gripClassName(sizing: Pick<SampleTableSizing, 'pinned'>): string {
   return sizing.pinned.length === 0 ? 'sample-grid-grip is-edge' : 'sample-grid-grip'
}
