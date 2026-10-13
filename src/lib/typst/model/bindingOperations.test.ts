import { describe, it, expect } from 'vitest'
import { FIELD_CHIP_TEXT } from '../../inline'
import { clearRowBinding, setColumnAlign, setRowBinding, setTableHeaderRepeat, setTableHeaderRow } from './bindingOperations'
import { buildPressFixture, compare, shownWhenPresent, styleRule, visibility } from './fixtures'
import { findNode } from './nodeIndex'
import { parseTypstDocument } from './parse'
import { serializeTypstDocument } from './serialize'
import { hasTableHeader } from './tableLines'
import { outOfScopeChipCount } from './pressScope'
import { appendTableColumn, appendTableRow, removeLastTableRow, removeTableColumn } from './tableShape'
import { updateNodeById } from './treeUpdate'
import type { BlockNode, TrackSize, TypstDocument } from './types'

function table(document: TypstDocument): BlockNode {
   return findNode(document, 'items-table')!.node as BlockNode
}

/** The fixture with a third body row, so ranges have room. */
function threeRows(): TypstDocument {
   return appendTableRow(buildPressFixture(), 'items-table').document
}

// ################
// # ROW BINDINGS #
// ################

describe('setRowBinding', () => {
   it('binds a range, kept sorted, its rules reading the repeated item or the root', () => {
      const perItem = visibility('showWhen', compare('items[].description', 'present'))
      let document = setRowBinding(threeRows(), 'items-table', { row: 2, rules: shownWhenPresent('payment') }).document
      document = setRowBinding(document, 'items-table', { row: 0, rowCount: 2, repeat: 'items', rules: perItem }).document
      expect(table(document).rowBindings).toEqual([
         { row: 0, rowCount: 2, repeat: 'items', rules: perItem },
         { row: 2, rules: shownWhenPresent('payment') },
      ])
   })

   it('refuses an overlap, a second repeat, a range past the last row and a rule that is not complete there', () => {
      const document = threeRows()
      const total = shownWhenPresent('total')
      expect(setRowBinding(document, 'items-table', { row: 1, repeat: 'items' }).document).toBe(document)
      expect(setRowBinding(document, 'items-table', { row: 0, rowCount: 1, rules: total }).touched).toEqual(['items-table'])
      expect(setRowBinding(document, 'items-table', { row: 2, rowCount: 2, rules: total }).document).toBe(document)
      expect(setRowBinding(document, 'items-table', { row: 1, rules: shownWhenPresent('items[].amount') }).document).toBe(document)
      expect(setRowBinding(document, 'items-table', { row: 1, repeat: 'client' }).document).toBe(document)
      expect(setRowBinding(document, 'items-table', { row: 1 }).document).toBe(document)
      expect(setRowBinding(document, 'bill-to', { row: 0, rules: total }).document).toBe(document)
      expect(setRowBinding(document, 'items-table', { row: 0, repeat: 'items' }).document).toBe(document)
      // The row number does not exist yet while the items that print are picked.
      expect(setRowBinding(document, 'items-table', { row: 0, repeat: 'items', rules: visibility('hideWhen', compare('items[].#', 'equals', 1)) }).document).toBe(document)
      expect(setRowBinding(document, 'items-table', { row: 0, repeat: 'items', rules: { styles: [styleRule(compare('items[].#', 'equals', 1), { bold: true })] } }).touched).toEqual(['items-table'])
   })

   it('keeps the rules of a binding whose repeat changes, even when they stop fitting', () => {
      const perItem = { styles: [styleRule(compare('items[].amount', 'greater', 100), { bold: true })] }
      const bound = setRowBinding(threeRows(), 'items-table', { row: 0, repeat: 'items', rules: perItem }).document
      const stopped = setRowBinding(bound, 'items-table', { row: 0, rules: perItem }).document
      expect(table(stopped).rowBindings).toEqual([{ row: 0, rules: perItem }])
   })

   it('removes, in the same step, the item chips a row can no longer read', () => {
      const document = buildPressFixture()
      expect(outOfScopeChipCount(table(document), [{ row: 0, rules: shownWhenPresent('total') }])).toBe(3)
      const result = setRowBinding(document, 'items-table', { row: 0, rules: shownWhenPresent('total') })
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

// ##############
// # HEADER ROW #
// ##############

describe('setTableHeaderRow', () => {
   it('turns the header row off keeping its cells, lines and repeat, and back on to the very same table', () => {
      const withLines = updateNodeById(buildPressFixture(), 'items-table', node => ({ ...node, lines: 'all' }) as BlockNode)
      const onceOnly = setTableHeaderRepeat(withLines, 'items-table', false).document
      const off = setTableHeaderRow(onceOnly, 'items-table', false)
      expect(off.touched).toEqual(['items-table'])
      expect(table(off.document).headerRow).toBe(false)
      expect(hasTableHeader(table(off.document))).toBe(false)
      expect(table(off.document).richHeaders).toEqual(table(onceOnly).richHeaders)
      expect(table(off.document).headerRepeat).toBe(false)
      expect(table(off.document).lines).toBe('all')
      expect(setTableHeaderRow(off.document, 'items-table', false).document).toBe(off.document)
      const on = setTableHeaderRow(off.document, 'items-table', true).document
      expect(table(on)).toEqual(table(onceOnly))
      expect(setTableHeaderRow(on, 'items-table', true).document).toBe(on)
   })

   it('gives a table that never had header cells empty ones, one per column', () => {
      const headerless = updateNodeById(buildPressFixture(), 'items-table', node => ({ ...node, richHeaders: [] }) as BlockNode)
      expect(setTableHeaderRow(headerless, 'items-table', false).document).toBe(headerless)
      const on = setTableHeaderRow(headerless, 'items-table', true).document
      expect(table(on).richHeaders).toEqual([[], [], []])
      expect(hasTableHeader(table(on))).toBe(true)
   })

   it('saves and reads back a table with its header row off', () => {
      const off = setTableHeaderRow(buildPressFixture(), 'items-table', false).document
      const read = parseTypstDocument(JSON.parse(JSON.stringify(serializeTypstDocument(off))))
      expect(read.status === 'ok' && table(read.document).headerRow).toBe(false)
      const stored = JSON.parse(JSON.stringify(serializeTypstDocument(off)))
      stored.flow = [{ kind: 'block', id: 'p', type: 'p', richText: [], headerRow: false }]
      expect(parseTypstDocument(stored)).toMatchObject({ status: 'malformed', path: 'typst.flow[0].headerRow' })
   })
})

// ###############
// # TABLE SHAPE #
// ###############

describe('table shape', () => {
   it('shortens a binding that loses its last row and drops one that loses its only row', () => {
      const ranged = setRowBinding(threeRows(), 'items-table', { row: 1, rowCount: 2, rules: shownWhenPresent('total') }).document
      const shortened = removeLastTableRow(ranged, 'items-table').document
      expect(table(shortened).rowBindings).toEqual([{ row: 0, repeat: 'items' }, { row: 1, rules: shownWhenPresent('total') }])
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

   it('keeps the column widths in step: a new column gets an equal share, a removed one takes its width along', () => {
      const plain = appendTableColumn(buildPressFixture(), 'items-table', [{ text: 'TVA' }]).document
      expect(table(plain).columnWidths).toBeUndefined()
      const widths: TrackSize[] = [{ kind: 'auto' }, { kind: 'fr', value: 2 }, { kind: 'percent', value: 20 }]
      const sized = updateNodeById(buildPressFixture(), 'items-table', node => (node.kind === 'block' ? { ...node, columnWidths: widths } : node))
      let document = appendTableColumn(sized, 'items-table', [{ text: 'TVA' }]).document
      expect(table(document).columnWidths).toEqual([{ kind: 'auto' }, { kind: 'fr', value: 2 }, { kind: 'percent', value: 20 }, { kind: 'fr', value: 1 }])
      document = removeTableColumn(document, 'items-table', 1).document
      expect(table(document).columnWidths).toEqual([{ kind: 'auto' }, { kind: 'percent', value: 20 }, { kind: 'fr', value: 1 }])
   })
})

// ################
// # PRUNED CHIPS #
// ################

describe('item chips a row binding change removes', () => {
   /** The fixture with a second root array, so the repeated row can switch to it. */
   function twoArrays(): TypstDocument {
      const press = buildPressFixture()
      const fields = [...(press.press?.fields ?? []), { key: 'papers', type: 'array' as const, itemType: 'object' as const, fields: [{ key: 'name', type: 'string' as const }] }]
      return { ...press, press: press.press === undefined ? undefined : { ...press.press, fields } }
   }

   it('are counted in the same result when the row switches to another array, and none is counted otherwise', () => {
      const switched = setRowBinding(twoArrays(), 'items-table', { row: 0, repeat: 'papers' })
      expect(switched.pruned).toBe(3)
      expect(table(switched.document).richRows?.[0].flat().filter(run => run.field !== undefined)).toEqual([])
      expect(setRowBinding(twoArrays(), 'items-table', { row: 1, rules: shownWhenPresent('total') }).pruned).toBeUndefined()
   })

   it('are counted when the repeat stops', () => {
      const stopped = clearRowBinding(buildPressFixture(), 'items-table', 0)
      expect(stopped.pruned).toBe(3)
      expect(clearRowBinding(stopped.document, 'items-table', 0).pruned).toBeUndefined()
   })
})
