import { describe, it, expect } from 'vitest'
import { FIELD_CHIP_TEXT } from '../../inline'
import { clearRowBinding, setColumnAlign, setRowBinding, setShowWhen } from './bindingOperations'
import { buildPressFixture } from './fixtures'
import { findNode } from './nodeIndex'
import { outOfScopeChipCount } from './pressScope'
import { appendTableColumn, appendTableRow, removeLastTableRow, removeTableColumn } from './tableShape'
import type { BlockNode, TypstDocument } from './types'

function table(document: TypstDocument): BlockNode {
   return findNode(document, 'items-table')!.node as BlockNode
}

/** The fixture with a third body row, so ranges have room. */
function threeRows(): TypstDocument {
   return appendTableRow(buildPressFixture(), 'items-table').document
}

// ##############
// # CONDITIONS #
// ##############

describe('setShowWhen', () => {
   it('sets, changes and clears a condition on any node but a break or a page number', () => {
      let document = setShowWhen(buildPressFixture(), 'bill-to', 'client.vatNumber').document
      expect(findNode(document, 'bill-to')?.node).toMatchObject({ showWhen: 'client.vatNumber' })
      document = setShowWhen(document, 'title', 'payment').document
      expect(findNode(document, 'title')?.node).toMatchObject({ kind: 'title', id: 'title', showWhen: 'payment' })
      const cleared = setShowWhen(document, 'paid', null)
      expect(cleared.touched).toEqual(['paid'])
      expect(findNode(cleared.document, 'paid')?.node).not.toHaveProperty('showWhen')
   })

   it('refuses an undeclared field, an item field and a no-op', () => {
      const document = buildPressFixture()
      expect(setShowWhen(document, 'bill-to', 'refund').document).toBe(document)
      expect(setShowWhen(document, 'bill-to', 'items[].amount').document).toBe(document)
      expect(setShowWhen(document, 'bill-to', 'items[].#').document).toBe(document)
      expect(setShowWhen(document, 'paid', 'payment').document).toBe(document)
      expect(setShowWhen(document, 'bill-to', null).document).toBe(document)
   })
})

// ################
// # ROW BINDINGS #
// ################

describe('setRowBinding', () => {
   it('binds a range, kept sorted, a condition read from the repeated item or the root', () => {
      let document = setRowBinding(threeRows(), 'items-table', { row: 2, showWhen: 'payment' }).document
      document = setRowBinding(document, 'items-table', { row: 0, rowCount: 2, repeat: 'items', showWhen: 'items[].description' }).document
      expect(table(document).rowBindings).toEqual([
         { row: 0, rowCount: 2, repeat: 'items', showWhen: 'items[].description' },
         { row: 2, showWhen: 'payment' },
      ])
   })

   it('refuses an overlap, a second repeat, a range past the last row and a path out of scope', () => {
      const document = threeRows()
      expect(setRowBinding(document, 'items-table', { row: 1, repeat: 'items' }).document).toBe(document)
      expect(setRowBinding(document, 'items-table', { row: 0, rowCount: 1, showWhen: 'total' }).touched).toEqual(['items-table'])
      expect(setRowBinding(document, 'items-table', { row: 2, rowCount: 2, showWhen: 'total' }).document).toBe(document)
      expect(setRowBinding(document, 'items-table', { row: 1, showWhen: 'items[].amount' }).document).toBe(document)
      expect(setRowBinding(document, 'items-table', { row: 1, repeat: 'client' }).document).toBe(document)
      expect(setRowBinding(document, 'items-table', { row: 1 }).document).toBe(document)
      expect(setRowBinding(document, 'bill-to', { row: 0, showWhen: 'total' }).document).toBe(document)
      expect(setRowBinding(document, 'items-table', { row: 0, repeat: 'items' }).document).toBe(document)
   })

   it('removes, in the same step, the item chips a row can no longer read', () => {
      const document = buildPressFixture()
      expect(outOfScopeChipCount(table(document), [{ row: 0, showWhen: 'total' }])).toBe(3)
      const result = setRowBinding(document, 'items-table', { row: 0, showWhen: 'total' })
      expect(table(result.document).richRows?.[0]).toEqual([[], [], []])
      expect(table(result.document).richRows?.[1][2]).toEqual([{ text: FIELD_CHIP_TEXT, field: 'total' }])
   })

   it('stops a repeat and its item chips in one step', () => {
      const result = clearRowBinding(buildPressFixture(), 'items-table', 0)
      expect(result.touched).toEqual(['items-table'])
      expect(table(result.document).rowBindings).toBeUndefined()
      expect(table(result.document).richRows?.[0]).toEqual([[], [], []])
      expect(clearRowBinding(result.document, 'items-table', 0).document).toBe(result.document)
   })
})

// #############
// # ALIGNMENT #
// #############

describe('setColumnAlign', () => {
   it('aligns one column and keeps no trailing left entries', () => {
      const document = setColumnAlign(buildPressFixture(), 'items-table', 0, 'center').document
      expect(table(document).columnAlign).toEqual(['center', 'left', 'right'])
      const back = setColumnAlign(setColumnAlign(document, 'items-table', 2, 'left').document, 'items-table', 0, 'left').document
      expect(table(back).columnAlign).toBeUndefined()
   })

   it('refuses a column the table does not have and a no-op', () => {
      const document = buildPressFixture()
      expect(setColumnAlign(document, 'items-table', 3, 'right').document).toBe(document)
      expect(setColumnAlign(document, 'items-table', 2, 'right').document).toBe(document)
      expect(setColumnAlign(document, 'bill-to', 0, 'right').document).toBe(document)
   })
})

// ###############
// # TABLE SHAPE #
// ###############

describe('table shape', () => {
   it('shortens a binding that loses its last row and drops one that loses its only row', () => {
      const ranged = setRowBinding(threeRows(), 'items-table', { row: 1, rowCount: 2, showWhen: 'total' }).document
      const shortened = removeLastTableRow(ranged, 'items-table').document
      expect(table(shortened).rowBindings).toEqual([{ row: 0, repeat: 'items' }, { row: 1, showWhen: 'total' }])
      const dropped = removeLastTableRow(shortened, 'items-table').document
      expect(table(dropped).rowBindings).toEqual([{ row: 0, repeat: 'items' }])
      expect(removeLastTableRow(dropped, 'items-table').document).toBe(dropped)
   })

   it('keeps the alignment of the other columns when one is removed', () => {
      let document = appendTableColumn(buildPressFixture(), 'items-table', [{ text: 'TVA' }]).document
      expect(table(document).richRows?.map(row => row.length)).toEqual([4, 4])
      document = removeTableColumn(document, 'items-table', 1).document
      expect(table(document).columnAlign).toEqual(['left', 'right'])
      expect(table(document).richHeaders?.map(header => header[0].text)).toEqual(['#', 'Montant', 'TVA'])
      document = removeTableColumn(document, 'items-table', 1).document
      expect(table(document).columnAlign).toBeUndefined()
   })
})
