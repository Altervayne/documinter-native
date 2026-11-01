/*
 * The column widths and pins of one Sample data table: each column sized from its committed cells unless the writer set
 * its width, the layout remembered in the document by the array field's path (PressLayer.sampleTables). A drag shows its
 * width here as it moves and writes once, on release; a write is a view choice, never an undo step. The pins follow the
 * width of the table's scroller: a pinned block that no longer fits is stored but drawn unpinned.
 */

// -- React Imports --
import { useEffect, useState } from 'react'

// -- Context Imports --
import { useLang } from '../contexts/LangContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'

// -- Lib Imports --
import { measureTextWidth } from '../lib/textWidth'
import { isJsonObject } from '../lib/typst/model/jsonText'
import { setSampleTableLayout } from '../lib/typst/model/pressSampleOperations'
import { itemCountLabel } from '../lib/typst/press/dataLabels'
import { rawValueText } from '../lib/typst/press/sampleValues'
import {
   FIXED_COLUMN_WIDTH, canPin, columnKindOf, columnWidths, displayOrder, drillColumnWidth, effectivePins, fitColumnWidth, pinnedOffsets,
   storedPins, tableWidth, withColumnWidth, withPinToggled, withoutWidths,
} from '../lib/typst/press/sampleTableLayout'

// -- Type Imports --
import type { JsonValue } from '../lib/typst/model/jsonText'
import type { DataField, DataPath, SampleTableLayout, TypstDocument } from '../lib/typst/model/types'
import type { MeasureText, SampleTableColumn } from '../lib/typst/press/sampleTableLayout'

// #########
// # TYPES #
// #########

export interface SampleTableSizing {
   /** The columns left to right: the plain fields, then the drills. */
   columnKeys: string[]
   widths:     Record<string, number>
   /** The whole table, row grip and remove column included. */
   width:      number
   /** A drag in progress: the column shows `width` until it is committed or cancelled. */
   preview:    (key: string, width: number) => void
   commit:     (key: string, width: number) => void
   cancel:     () => void
   /** Sets the column to the width its content asks for and returns that width. */
   fit:        (key: string) => number
   /** Every width back to automatic; the rest of the layout stays. */
   fitAll:     () => void
   /** The columns left to right as drawn: the pinned ones first. */
   order:      string[]
   /** The columns drawn pinned, in field order; none while the pins are suspended. */
   pinned:     string[]
   /** The pins as stored, drawn or not. */
   stored:     string[]
   /** Pins are stored but the table is too narrow to draw them. */
   suspended:  boolean
   /** The sticky left offset of each pinned column. */
   offsets:    Record<string, number>
   /** The column whose pin just changed, for a one-time flash. */
   moved:      string | null
   isPinnable: (key: string) => boolean
   togglePin:  (key: string) => void
}

const MOVED_FLASH_MS = 1300

// ###########
// # MEASURE #
// ###########

let gridFonts: { header: string; cell: string } | null = null

/** The fonts of a header key and of a cell, read from the app's font tokens once. */
function fontsOfGrid(): { header: string; cell: string } {
   if (gridFonts !== null) return gridFonts
   const style = typeof document === 'undefined' ? null : getComputedStyle(document.documentElement)
   const sans = style?.getPropertyValue('--font-sans').trim() || 'sans-serif'
   const mono = style?.getPropertyValue('--font-mono').trim() || 'monospace'
   gridFonts = { header: `500 10.5px ${mono}`, cell: `11.5px ${sans}` }
   return gridFonts
}

const measureGridText: MeasureText = (text, role) => {
   const fonts = fontsOfGrid()
   return measureTextWidth(text, role === 'header' ? fonts.header : fonts.cell)
}

/** A cell's committed text, as its column measures it. */
function cellText(value: JsonValue | undefined): string {
   return typeof value === 'string' ? value : rawValueText(value) ?? ''
}

// ########
// # HOOK #
// ########

/** `scroller` is the table's scrolling box: its width is the room the pinned block is measured against. */
export function useSampleTableLayout(
   fieldPath: DataPath,
   columns:   readonly DataField[],
   drills:    readonly DataField[],
   items:     readonly JsonValue[],
   scroller:  HTMLElement | null,
): SampleTableSizing {
   const { t } = useLang()
   const editing = useTypstEditing()
   const [dragged, setDragged] = useState<{ key: string; width: number } | null>(null)
   const [availableWidth, setAvailableWidth] = useState(0)
   const [moved, setMoved] = useState<string | null>(null)
   const layout = editing.document.press?.sampleTables?.[fieldPath]

   const drillLabels = new Set<string>()
   for (const item of items) {
      for (const drill of drills) {
         const value = isJsonObject(item) ? item[drill.key] : undefined
         drillLabels.add(itemCountLabel(Array.isArray(value) ? value.length : 0, t))
      }
   }
   const drillWidth = Math.max(0, ...Array.from(drillLabels, label => drillColumnWidth(label, measureGridText)))
   const tableColumns: SampleTableColumn[] = [
      ...columns.map(column => ({ key: column.key, kind: columnKindOf(column.type), fixedWidth: FIXED_COLUMN_WIDTH[column.type] })),
      ...drills.map(drill => ({ key: drill.key, kind: 'fixed' as const, fixedWidth: drillWidth })),
   ]
   const cellsByKey: Record<string, string[]> = {}
   for (const column of columns) {
      cellsByKey[column.key] = items.map(item => cellText(isJsonObject(item) ? item[column.key] : undefined))
   }
   const shownLayout = dragged === null ? layout : withColumnWidth(layout, dragged.key, dragged.width)
   const widths = columnWidths(tableColumns, cellsByKey, shownLayout, measureGridText)
   const columnKeys = tableColumns.map(column => column.key)
   const stored = storedPins(layout, columnKeys)
   const pinned = effectivePins(layout, columnKeys, widths, availableWidth)
   const order = displayOrder(columnKeys, pinned)

   useEffect(() => {
      if (moved === null) return
      const timer = setTimeout(() => setMoved(null), MOVED_FLASH_MS)
      return () => clearTimeout(timer)
   }, [moved])

   useEffect(() => {
      if (scroller === null) return
      if (typeof ResizeObserver === 'undefined') return
      const observer = new ResizeObserver(() => setAvailableWidth(scroller.clientWidth))
      observer.observe(scroller)
      return () => observer.disconnect()
   }, [scroller])

   // The layout is rebuilt from the freshest document inside the write, so two writes in a row never undo each other.
   function write(change: (current: SampleTableLayout | undefined) => SampleTableLayout): void {
      editing.applyView((document: TypstDocument) => setSampleTableLayout(document, fieldPath, change(document.press?.sampleTables?.[fieldPath])))
   }

   function fit(key: string): number {
      const column = tableColumns.find(candidate => candidate.key === key)
      if (column === undefined) return widths[key] ?? 0
      const fitted = fitColumnWidth(column, cellsByKey[key] ?? [], measureGridText)
      write(current => withColumnWidth(current, key, fitted))
      return fitted
   }

   function isPinnable(key: string): boolean {
      return canPin(layout, columnKeys, widths, key, availableWidth)
   }

   // An open cell commits as it loses the focus; a button press does not always move the focus, so it is taken here.
   function togglePin(key: string): void {
      if (!isPinnable(key)) return
      const active = document.activeElement
      if (active instanceof HTMLElement && active.matches('textarea, input') && active.closest('[data-sample-grid-scroll]') !== null) active.blur()
      write(current => withPinToggled(current, key, columnKeys))
      setMoved(key)
   }

   return {
      columnKeys,
      widths,
      width:   tableWidth(columnKeys, widths),
      preview: (key, width) => setDragged({ key, width }),
      commit:  (key, width) => {
         setDragged(null)
         write(current => withColumnWidth(current, key, width))
      },
      cancel:  () => setDragged(null),
      fit,
      fitAll:  () => write(withoutWidths),
      order,
      pinned,
      stored,
      suspended: stored.length > 0 && pinned.length === 0,
      offsets: pinnedOffsets(order, pinned, widths),
      moved,
      isPinnable,
      togglePin,
   }
}
