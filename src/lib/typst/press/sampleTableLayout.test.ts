import { describe, it, expect } from 'vitest'
import {
   autoColumnWidth, canPin, CELL_PADDING, columnKindOf, columnWidths, displayOrder, DRAG_MAX, DRAG_MIN, drillColumnWidth,
   effectivePins, FIT_MAX, fitColumnWidth, FIXED_COLUMN_WIDTH, GRIP_WIDTH, NUMBER_MAX, NUMBER_MIN, PIN_ROOM, pinnedOffsets,
   PIN_SLOT, storedPins, tableWidth, TEXT_MAX, TEXT_MIN, withColumnWidth, withoutWidths, withPinToggled,
} from './sampleTableLayout'
import type { MeasureText, SampleTableColumn } from './sampleTableLayout'

// Header text is 6 px a character, cell text 5 px a character: round numbers, so every expectation reads off the constants.
const measure: MeasureText = (text, role) => text.length * (role === 'header' ? 6 : 5)
const HEADER_EXTRA = 33 + PIN_SLOT

const text = (key: string): SampleTableColumn => ({ key, kind: 'text' })
const number = (key: string): SampleTableColumn => ({ key, kind: 'number' })

// ##########
// # SIZING #
// ##########

describe('autoColumnWidth', () => {
   it('is the widest cell plus its padding when that stands between the bounds', () => {
      expect(autoColumnWidth(text('x'), ['abcdefghij', 'abc'], measure)).toBe(10 * 5 + CELL_PADDING)
   })

   it('counts the header with its icon and pin slot when it is wider than every cell', () => {
      expect(autoColumnWidth(text('description'), ['a'], measure)).toBe(11 * 6 + HEADER_EXTRA)
   })

   it('never goes under the minimum of the kind', () => {
      expect(autoColumnWidth(text('a'), ['b'], measure)).toBe(TEXT_MIN)
      expect(autoColumnWidth(number(''), ['1'], measure)).toBe(NUMBER_MIN)
      expect(autoColumnWidth(text('a'), [], measure)).toBe(TEXT_MIN)
   })

   it('never goes over the maximum of the kind', () => {
      expect(autoColumnWidth(text('a'), ['x'.repeat(40)], measure)).toBe(TEXT_MAX)
      expect(autoColumnWidth(number('a'), ['9'.repeat(30)], measure)).toBe(NUMBER_MAX)
   })

   it('measures the longest line of a cell with line breaks', () => {
      expect(autoColumnWidth(text('x'), ['ab\nabcdefghijklmnopqrstu\nabc'], measure)).toBe(21 * 5 + CELL_PADDING)
   })

   it('keeps one width for a fixed column, its header allowed to push it up to the text maximum', () => {
      const color: SampleTableColumn = { key: 'color', kind: 'fixed', fixedWidth: FIXED_COLUMN_WIDTH.color }
      expect(autoColumnWidth(color, ['#ff0000', '#00ff00'], measure)).toBe(130)
      expect(autoColumnWidth({ ...color, key: 'x'.repeat(60) }, [], measure)).toBe(TEXT_MAX)
   })

   it('leaves a text past the maximum unmeasured', () => {
      const measured: string[] = []
      const spy: MeasureText = (value, role) => {
         measured.push(value)
         return measure(value, role)
      }
      expect(autoColumnWidth(text('x'), ['y'.repeat(TEXT_MAX)], spy)).toBe(TEXT_MAX)
      expect(measured).toEqual(['x'])
   })

   it('is the same for a number and for a date, which share a kind', () => {
      expect(columnKindOf('number')).toBe('number')
      expect(columnKindOf('date')).toBe('number')
      expect(columnKindOf('string')).toBe('text')
      for (const type of ['boolean', 'color', 'image', 'array'] as const) expect(columnKindOf(type)).toBe('fixed')
   })
})

describe('fitColumnWidth', () => {
   it('goes past the auto maximum, up to the fit maximum', () => {
      const long = 'x'.repeat(60)
      expect(fitColumnWidth(text('a'), [long], measure)).toBe(60 * 5 + CELL_PADDING)
      expect(autoColumnWidth(text('a'), [long], measure)).toBe(TEXT_MAX)
      expect(fitColumnWidth(text('a'), ['x'.repeat(500)], measure)).toBe(FIT_MAX)
   })
})

describe('columnWidths', () => {
   const columns = [text('name'), number('area'), text('note')]
   const cells = { name: ['Atelier Pli', 'Studio Grain'], area: ['12', '40'], note: ['short'] }

   it('sizes each column from its cells and its header', () => {
      const widths = columnWidths(columns, cells, undefined, measure)
      expect(widths).toEqual({
         name: Math.max(TEXT_MIN, 'Studio Grain'.length * 5 + CELL_PADDING, 4 * 6 + HEADER_EXTRA),
         area: Math.max(NUMBER_MIN, 4 * 6 + HEADER_EXTRA),
         note: Math.max(TEXT_MIN, 5 * 5 + CELL_PADDING, 4 * 6 + HEADER_EXTRA),
      })
   })

   it('takes a width set by hand over the content, kept in the drag range', () => {
      const widths = columnWidths(columns, cells, { widths: { name: 300, area: 5, note: 9000 } }, measure)
      expect(widths).toEqual({ name: 300, area: DRAG_MIN, note: DRAG_MAX })
   })

   it('ignores a stored width that is not a number and a width for a column the table lacks', () => {
      const widths = columnWidths(columns, cells, { widths: { name: Number.NaN, gone: 200 } }, measure)
      expect(widths.name).toBe(columnWidths(columns, cells, undefined, measure).name)
      expect(Object.keys(widths)).toEqual(['name', 'area', 'note'])
   })

   it('measures each distinct value once over 300 rows of 9 columns', () => {
      const keys = ['name', 'city', 'stand', 'hall', 'area', 'note', 'offer', 'phone', 'site']
      const manyColumns = keys.map(key => key === 'area' ? number(key) : text(key))
      const rows = Array.from({ length: 300 }, (_unused, index) => keys.map(key => `${key}-${index % 40}`))
      const manyCells = Object.fromEntries(keys.map((key, column) => [key, rows.map(row => row[column])]))
      const calls: string[] = []
      const counting: MeasureText = (value, role) => {
         calls.push(`${role}:${value}`)
         return measure(value, role)
      }
      columnWidths(manyColumns, manyCells, undefined, counting)
      const distinctCells = new Set(rows.flat()).size
      expect(calls.length).toBe(distinctCells + keys.length)
      expect(new Set(calls).size).toBe(calls.length)
   })

   it('measures a value two columns share once', () => {
      const calls: string[] = []
      const counting: MeasureText = (value, role) => {
         calls.push(`${role}:${value}`)
         return measure(value, role)
      }
      columnWidths([text('a'), text('b')], { a: ['same'], b: ['same'] }, undefined, counting)
      expect(calls.filter(call => call === 'cell:same')).toHaveLength(1)
   })
})

describe('drillColumnWidth', () => {
   it('is the widest label with the chevron button and the cell padding', () => {
      expect(drillColumnWidth('12 items', measure)).toBe(8 * 5 + 24 + CELL_PADDING)
   })
})

describe('tableWidth', () => {
   it('adds the grip and the remove column to the columns', () => {
      expect(tableWidth(['a', 'b'], { a: 100, b: 80 })).toBe(100 + 80 + GRIP_WIDTH + 26)
   })
})

// ########
// # PINS #
// ########

describe('pins', () => {
   const keys = ['name', 'city', 'stand', 'area', 'note']
   const widths = { name: 100, city: 100, stand: 70, area: 60, note: 200 }

   it('pins the first column when the layout holds no choice', () => {
      expect(storedPins(undefined, keys)).toEqual(['name'])
      expect(storedPins({ widths: { name: 80 } }, keys)).toEqual(['name'])
      expect(storedPins(undefined, [])).toEqual([])
   })

   it('reads an empty list as no pin, and keeps stored pins in field order, columns the table lacks left out', () => {
      expect(storedPins({ pinned: [] }, keys)).toEqual([])
      expect(storedPins({ pinned: ['stand', 'gone', 'city'] }, keys)).toEqual(['city', 'stand'])
   })

   it('lists the pinned columns first, each group in field order', () => {
      expect(displayOrder(keys, ['stand', 'name'])).toEqual(['name', 'stand', 'city', 'area', 'note'])
      expect(displayOrder(keys, [])).toEqual(keys)
   })

   it('places the pinned columns after the grip, one after the other', () => {
      const order = displayOrder(keys, ['name', 'stand'])
      expect(pinnedOffsets(order, ['name', 'stand'], widths)).toEqual({ name: GRIP_WIDTH, stand: GRIP_WIDTH + 100 })
   })

   it('allows a pin while the block with the new column stays within the room', () => {
      const room = 500
      const limit = PIN_ROOM * room
      expect(GRIP_WIDTH + 100 + 70).toBeLessThanOrEqual(limit)
      expect(canPin(undefined, keys, widths, 'stand', room)).toBe(true)
      expect(GRIP_WIDTH + 100 + 200).toBeGreaterThan(limit)
      expect(canPin(undefined, keys, widths, 'note', room)).toBe(false)
   })

   it('allows the block to take exactly the room, and no more', () => {
      expect(canPin({ pinned: [] }, keys, { ...widths, name: 334 }, 'name', 600)).toBe(true)
      expect(canPin({ pinned: [] }, keys, { ...widths, name: 335 }, 'name', 600)).toBe(false)
   })

   it('always allows an unpin', () => {
      expect(canPin({ pinned: ['note'] }, keys, widths, 'note', 100)).toBe(true)
   })

   it('suspends every pin when the stored block does not fit, and brings them back when the room returns', () => {
      const layout = { pinned: ['name', 'city'] }
      expect(effectivePins(layout, keys, widths, 1000)).toEqual(['name', 'city'])
      expect(effectivePins(layout, keys, widths, 300)).toEqual([])
      expect(effectivePins(layout, keys, widths, 1000)).toEqual(['name', 'city'])
      expect(storedPins(layout, keys)).toEqual(['name', 'city'])
   })

   it('suspends the default pin of a wide first column in a narrow window', () => {
      expect(effectivePins(undefined, keys, { ...widths, name: 200 }, 300)).toEqual([])
      expect(effectivePins(undefined, keys, { ...widths, name: 200 }, 600)).toEqual(['name'])
   })

   it('suspends nothing while the width is not measured', () => {
      expect(effectivePins(undefined, keys, widths, 0)).toEqual(['name'])
      expect(canPin(undefined, keys, widths, 'note', 0)).toBe(true)
   })

   it('writes the default out as an explicit list on the first toggle', () => {
      expect(withPinToggled(undefined, 'stand', keys)).toEqual({ pinned: ['name', 'stand'] })
      expect(withPinToggled(undefined, 'name', keys)).toEqual({ pinned: [] })
   })

   it('keeps the pins in field order and the widths untouched', () => {
      const layout = { widths: { note: 300 }, pinned: ['stand'] }
      expect(withPinToggled(layout, 'name', keys)).toEqual({ widths: { note: 300 }, pinned: ['name', 'stand'] })
      expect(withPinToggled({ pinned: ['name', 'stand'] }, 'name', keys)).toEqual({ pinned: ['stand'] })
   })

   it('does not pin a column the table lacks', () => {
      expect(withPinToggled({ pinned: [] }, 'gone', keys)).toEqual({ pinned: [] })
   })
})

// ###########
// # CHANGES #
// ###########

describe('width changes', () => {
   it('sets one width, rounded and kept in the drag range, the others and the pins untouched', () => {
      const layout = { widths: { a: 100 }, pinned: ['a'] }
      expect(withColumnWidth(layout, 'b', 180.6)).toEqual({ widths: { a: 100, b: 181 }, pinned: ['a'] })
      expect(withColumnWidth(undefined, 'b', 10)).toEqual({ widths: { b: DRAG_MIN } })
      expect(withColumnWidth(undefined, 'b', 5000)).toEqual({ widths: { b: DRAG_MAX } })
      expect(withColumnWidth(layout, 'b', Number.NaN)).toBe(layout)
   })

   it('does not change the layout it is given', () => {
      const layout = { widths: { a: 100 } }
      withColumnWidth(layout, 'a', 200)
      expect(layout).toEqual({ widths: { a: 100 } })
   })

   it('drops every width and keeps the pins (Fit columns)', () => {
      expect(withoutWidths({ widths: { a: 100 }, pinned: ['a'] })).toEqual({ pinned: ['a'] })
      expect(withoutWidths({ pinned: [] })).toEqual({ pinned: [] })
      expect(withoutWidths(undefined)).toEqual({})
   })
})
