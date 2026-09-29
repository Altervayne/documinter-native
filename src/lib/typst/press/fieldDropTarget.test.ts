import { describe, it, expect } from 'vitest'
import { fieldDropSpot } from './fieldDropTarget'
import type { FieldRowBox } from './fieldDropTarget'

// An object "totals" holding "subtotal" and "paid_on", then "notes" at the top level, rows 28 px tall.
function rows(totalsCollapsed = false): FieldRowBox[] {
   const box = (path: string, parentPath: string | null, depth: number, index: number, at: number, extra: Partial<FieldRowBox> = {}): FieldRowBox => ({
      path, parentPath, depth, index, holdsFields: false, isCollapsed: false, childCount: 0, top: at * 28, rowBottom: at * 28 + 28, blockBottom: at * 28 + 28, ...extra,
   })
   const totals = box('totals', null, 0, 0, 0, { holdsFields: true, isCollapsed: totalsCollapsed, childCount: 2 })
   if (totalsCollapsed) return [totals, box('notes', null, 0, 1, 1)]
   return [totals, box('totals.subtotal', 'totals', 1, 0, 1), box('totals.paid_on', 'totals', 1, 1, 2), box('notes', null, 0, 1, 3)]
}

describe('fieldDropSpot', () => {
   it('after an object\'s last field, stays inside over the names and steps out moved left', () => {
      const y = 3 * 28 + 2
      expect(fieldDropSpot(rows(), 'notes', 150, y)).toMatchObject({ kind: 'gap', parentPath: 'totals', index: 2, depth: 1, lineY: 84 })
      expect(fieldDropSpot(rows(), 'notes', 20, y)).toMatchObject({ kind: 'gap', parentPath: null, index: 1, depth: 0 })
   })

   it('drops into an object over the middle half of its row, and into the gaps over its top and bottom quarters', () => {
      expect(fieldDropSpot(rows(true), 'notes', 150, 14)).toMatchObject({ kind: 'into', parentPath: 'totals', index: 2 })
      expect(fieldDropSpot(rows(true), 'notes', 150, 3)).toMatchObject({ kind: 'gap', parentPath: null, index: 0 })
      expect(fieldDropSpot(rows(true), 'notes', 150, 25)).toMatchObject({ kind: 'gap', parentPath: null, index: 1, depth: 0 })
   })

   it('never offers the dragged object as its own drop target, and reads the gap past the last row', () => {
      expect(fieldDropSpot(rows(true), 'totals', 150, 14)?.kind).toBe('gap')
      expect(fieldDropSpot(rows(), 'totals.subtotal', 150, 500)).toMatchObject({ kind: 'gap', parentPath: null, index: 2, lineY: 112 })
      expect(fieldDropSpot([], 'notes', 0, 0)).toBeNull()
   })
})
