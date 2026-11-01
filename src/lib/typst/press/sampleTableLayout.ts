/*
 * The sizing and pinning rules of the Sample data window's tables, with no DOM: the text measurer is injected.
 * A column is as wide as its widest committed cell or its header, between a minimum and a maximum its type sets;
 * a width the writer set wins. Pinned columns sit left of the others in field order behind the row grip, and
 * the pinned block may take at most PIN_ROOM of the table width, or the pins are suspended (drawn unpinned, kept).
 * The stored layout is PressLayer.sampleTables (model/sampleTables.ts).
 */

// -- Utils Imports --
import { COLUMN_WIDTH_MAX, COLUMN_WIDTH_MIN } from '../model/sampleTables'

// -- Type Imports --
import type { DataFieldType, SampleTableLayout } from '../model/types'

// #############
// # CONSTANTS #
// #############

export const DRAG_MIN = COLUMN_WIDTH_MIN
export const DRAG_MAX = COLUMN_WIDTH_MAX
/** A double-click fits a column to its content up to this width. */
export const FIT_MAX = 480

export const TEXT_MIN = 64
export const TEXT_MAX = 200
export const NUMBER_MIN = 56
export const NUMBER_MAX = 120

/** The row grip and the remove column at the two ends of a table. */
export const GRIP_WIDTH = 26
export const REMOVE_WIDTH = 26

/** A header around its key: cell padding, the type icon and its gap, then the pin button's slot (button and gap). */
export const HEADER_ICON_ALLOWANCE = 33
export const PIN_SLOT = 20
const HEADER_EXTRA = HEADER_ICON_ALLOWANCE + PIN_SLOT

/** A cell around its text: padding on both sides and the hairline. */
export const CELL_PADDING = 17

/** The share of the table width the pinned block (grip included) may take. */
export const PIN_ROOM = 0.6

/** A glyph is never narrower than this at the cell font, so a text with more characters than `max / this` is past its max
 *  without being measured. */
const NARROWEST_GLYPH = 3

/** The chevron, its gap and the button padding around a drill column's "N items" label. */
const DRILL_CHROME = 24

/** The auto width of the columns whose cell is not text, by field type. A token field (an array of plain values) takes
 *  the `array` entry. */
export const FIXED_COLUMN_WIDTH: Partial<Record<DataFieldType, number>> = { boolean: 64, color: 130, image: 180, array: 160 }

// #########
// # TYPES #
// #########

/** How a column's width follows its content: text and numbers measure their cells, anything else has one width. */
export type ColumnKind = 'text' | 'number' | 'fixed'

export interface SampleTableColumn {
   key:         string
   kind:        ColumnKind
   /** The width of a fixed column (FIXED_COLUMN_WIDTH, or drillColumnWidth for a drill). */
   fixedWidth?: number
}

/** The width in pixels of `text` on one line, in the font of a header key or of a cell. */
export type MeasureText = (text: string, role: 'header' | 'cell') => number

// ##########
// # SIZING #
// ##########

/** Numbers and dates measure their raw text; strings are text; every other cell has a fixed width. */
export function columnKindOf(type: DataFieldType): ColumnKind {
   if (type === 'string') return 'text'
   return type === 'number' || type === 'date' ? 'number' : 'fixed'
}

/** The width of a drill column holding "3 items" style labels, the widest one given. */
export function drillColumnWidth(widestLabel: string, measure: MeasureText): number {
   return Math.ceil(measure(widestLabel, 'cell')) + DRILL_CHROME + CELL_PADDING
}

function clamp(value: number, low: number, high: number): number {
   return Math.max(low, Math.min(high, value))
}

function headerWidth(column: SampleTableColumn, measure: MeasureText): number {
   return Math.ceil(measure(column.key, 'header')) + HEADER_EXTRA
}

/** The width the content asks for, stopping once it passes `cap` (the caller clamps to it anyway). Each distinct value is
 *  measured once; a line too long to be narrower than the cap is not measured at all. */
function contentWidth(column: SampleTableColumn, cells: readonly string[], measure: MeasureText, cap: number): number {
   const header = headerWidth(column, measure)
   if (column.kind === 'fixed') return Math.max(column.fixedWidth ?? TEXT_MIN, Math.min(header, TEXT_MAX))
   const longestLine = Math.ceil(cap / NARROWEST_GLYPH)
   const seen = new Set<string>()
   let widest = header
   for (const text of cells) {
      if (seen.has(text)) continue
      seen.add(text)
      for (const line of text.split('\n')) {
         if (line.length > longestLine) return cap
         widest = Math.max(widest, Math.ceil(measure(line, 'cell')) + CELL_PADDING)
      }
      if (widest >= cap) return widest
   }
   return widest
}

/** The width a column takes with no width set by hand: its content, between the minimum and maximum of its kind. */
export function autoColumnWidth(column: SampleTableColumn, cells: readonly string[], measure: MeasureText): number {
   if (column.kind === 'fixed') return contentWidth(column, cells, measure, DRAG_MAX)
   const [low, high] = column.kind === 'number' ? [NUMBER_MIN, NUMBER_MAX] : [TEXT_MIN, TEXT_MAX]
   return clamp(contentWidth(column, cells, measure, high), low, high)
}

/** The width a double-click on the column's edge sets: its content up to FIT_MAX, never under the drag minimum. */
export function fitColumnWidth(column: SampleTableColumn, cells: readonly string[], measure: MeasureText): number {
   return clamp(contentWidth(column, cells, measure, FIT_MAX), DRAG_MIN, FIT_MAX)
}

/** Every column's width by key: the one set by hand (kept in the drag range), else the one its content asks for.
 *  `cellsByKey` holds the committed texts of each column. */
export function columnWidths(
   columns:    readonly SampleTableColumn[],
   cellsByKey: Readonly<Record<string, readonly string[]>>,
   layout:     SampleTableLayout | undefined,
   measure:    MeasureText,
): Record<string, number> {
   const measured = new Map<string, number>()
   const cached: MeasureText = (text, role) => {
      const memo = `${role}:${text}`
      let width = measured.get(memo)
      if (width === undefined) {
         width = measure(text, role)
         measured.set(memo, width)
      }
      return width
   }
   const widths: Record<string, number> = {}
   for (const column of columns) {
      const manual = layout?.widths?.[column.key]
      widths[column.key] = manual !== undefined && Number.isFinite(manual)
         ? clamp(Math.round(manual), DRAG_MIN, DRAG_MAX)
         : autoColumnWidth(column, cellsByKey[column.key] ?? [], cached)
   }
   return widths
}

/** The width of the whole table: the grip, the columns and the remove column. */
export function tableWidth(columnKeys: readonly string[], widths: Readonly<Record<string, number>>): number {
   return columnKeys.reduce((sum, key) => sum + (widths[key] ?? 0), GRIP_WIDTH + REMOVE_WIDTH)
}

// ########
// # PINS #
// ########

/** The pinned columns as stored, in field order: the first column when the layout holds no choice, and only columns
 *  the table has. */
export function storedPins(layout: SampleTableLayout | undefined, columnKeys: readonly string[]): string[] {
   const chosen = new Set(layout?.pinned ?? columnKeys.slice(0, 1))
   return columnKeys.filter(key => chosen.has(key))
}

function pinnedBlockWidth(pins: readonly string[], widths: Readonly<Record<string, number>>): number {
   return pins.reduce((sum, key) => sum + (widths[key] ?? 0), GRIP_WIDTH)
}

/** The columns drawn pinned: the stored pins, or none while the block (grip included) takes more than PIN_ROOM of
 *  `availableWidth`. A width of 0 is not measured yet and suspends nothing. */
export function effectivePins(
   layout:         SampleTableLayout | undefined,
   columnKeys:     readonly string[],
   widths:         Readonly<Record<string, number>>,
   availableWidth: number,
): string[] {
   const pins = storedPins(layout, columnKeys)
   if (availableWidth <= 0) return pins
   return pinnedBlockWidth(pins, widths) > PIN_ROOM * availableWidth ? [] : pins
}

/** Whether the column's pin button works: an unpin always, a pin while the block with the new column stays within
 *  PIN_ROOM of `availableWidth`. */
export function canPin(
   layout:         SampleTableLayout | undefined,
   columnKeys:     readonly string[],
   widths:         Readonly<Record<string, number>>,
   key:            string,
   availableWidth: number,
): boolean {
   const pins = storedPins(layout, columnKeys)
   if (pins.includes(key) || availableWidth <= 0) return true
   return pinnedBlockWidth(pins, widths) + (widths[key] ?? 0) <= PIN_ROOM * availableWidth
}

/** The columns left to right: the pinned ones in field order, then the rest in field order. */
export function displayOrder(columnKeys: readonly string[], pins: readonly string[]): string[] {
   const pinned = new Set(pins)
   return [...columnKeys.filter(key => pinned.has(key)), ...columnKeys.filter(key => !pinned.has(key))]
}

/** The sticky left offset of each pinned column: the grip, then the columns before it in the block. */
export function pinnedOffsets(order: readonly string[], pins: readonly string[], widths: Readonly<Record<string, number>>): Record<string, number> {
   const offsets: Record<string, number> = {}
   let left = GRIP_WIDTH
   for (const key of order) {
      if (!pins.includes(key)) continue
      offsets[key] = left
      left += widths[key] ?? 0
   }
   return offsets
}

// ###########
// # CHANGES #
// ###########

/** The layout with one column set to `width`, kept in the drag range. */
export function withColumnWidth(layout: SampleTableLayout | undefined, key: string, width: number): SampleTableLayout {
   if (!Number.isFinite(width)) return layout ?? {}
   return { ...layout, widths: { ...layout?.widths, [key]: clamp(Math.round(width), DRAG_MIN, DRAG_MAX) } }
}

/** The layout with every width back to automatic; the pins stay (Fit columns). */
export function withoutWidths(layout: SampleTableLayout | undefined): SampleTableLayout {
   if (layout === undefined) return {}
   const { widths: _dropped, ...rest } = layout
   return rest
}

/** The layout with the column pinned, or unpinned when it is. The first toggle writes the default (the first column)
 *  out as an explicit list; pins are stored in field order. */
export function withPinToggled(layout: SampleTableLayout | undefined, key: string, columnKeys: readonly string[]): SampleTableLayout {
   const pins = new Set(storedPins(layout, columnKeys))
   if (!pins.delete(key)) pins.add(key)
   return { ...layout, pinned: columnKeys.filter(columnKey => pins.has(columnKey)) }
}
