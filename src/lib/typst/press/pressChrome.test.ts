import { describe, expect, it } from 'vitest'
import { buildPressFixture, INVOICE_FIELDS } from '../model/fixtures'
import { FIELD_CHIP_TEXT } from '../../inline'
import { choosableEntries, fieldPickerModel, findExactEntry, keyFromTypedName, matchRank } from './fieldPicker'
import { clipboardTextOf, contentFromPastedText } from './chipText'
import { fieldUses } from './fieldUses'
import { nodesHiddenInActiveSample } from './hiddenNodes'
import {
   arrayWithItemText, displayValueAt, firstValueAt, itemCountAt, missingValueCount, sampleForm, sampleRoot, stepsOfValuePath, tokensValueText,
   writableLocation,
} from './sampleValues'

describe('fieldPickerModel', () => {
   it('lists every printing field by full path, arrays shown but not choosable', () => {
      const model = fieldPickerModel(INVOICE_FIELDS, '', null, true)
      expect(model.entries.map(entry => entry.path)).toEqual([
         'invoice.number', 'invoice.issueDate', 'invoice.purchaseOrder', 'client.name', 'client.city', 'client.vatNumber',
         'items', 'total', 'payment.date', 'payment.amount',
      ])
      expect(model.entries.find(entry => entry.path === 'items')?.disabled).toBe(true)
      expect(model.newKey).toBeNull()
   })

   it('puts the row first inside a repeat: item keys, then the row number', () => {
      const model = fieldPickerModel(INVOICE_FIELDS, '', 'items', true)
      const rows = model.entries.filter(entry => entry.section === 'row')
      expect(rows.map(entry => entry.path)).toEqual(['items[].description', 'items[].quantity', 'items[].unitPrice', 'items[].amount', 'items[].#'])
      expect(rows[0].label).toBe('description')
   })

   it('filters by substring before letters in order, and offers a new field', () => {
      const model = fieldPickerModel(INVOICE_FIELDS, 'na', null, false)
      expect(model.entries[0].path).toBe('client.name')
      expect(model.newKey).toBe('na')
      expect(matchRank('client.name', 'cnm')).toBe(1)
      expect(matchRank('total', 'xyz')).toBe(0)
   })

   it('finds an exact name for the closing brace, never an array', () => {
      const model = fieldPickerModel(INVOICE_FIELDS, 'total', null, false)
      expect(findExactEntry(model.entries, 'total')?.path).toBe('total')
      expect(model.newKey).toBeNull()
      expect(findExactEntry(fieldPickerModel(INVOICE_FIELDS, 'items', null, false).entries, 'items')).toBeNull()
      expect(choosableEntries(model).every(entry => !entry.disabled)).toBe(true)
   })

   it('turns a typed name into a key', () => {
      expect(keyFromTypedName('due date!')).toBe('due_date')
      expect(keyFromTypedName('2nd')).toBe('nd')
   })
})

describe('chips through the clipboard', () => {
   it('copies a chip as {path} and pastes an exact match back as a chip', () => {
      expect(clipboardTextOf([{ text: 'Bill ' }, { text: FIELD_CHIP_TEXT, field: 'client.name' }])).toBe('Bill {client.name}')
      const pasted = contentFromPastedText('To {client.name} and {nope}', path => path === 'client.name')
      expect(pasted).toEqual([{ text: 'To ' }, { text: FIELD_CHIP_TEXT, field: 'client.name' }, { text: ' and {nope}' }])
   })
})

describe('sample values', () => {
   const press = buildPressFixture().press!

   it('reads the first item for an item field and formats in the document language', () => {
      const root = sampleRoot(press.samples[0].json)
      expect(firstValueAt(root, 'items[].description')).toBe('Label design')
      expect(displayValueAt(press, 'fr', 'total')).toBe('3\u202F700,00\u00A0\u20AC')
      expect(displayValueAt(press, 'en', 'invoice.issueDate')).toBe('14 September 2026')
   })

   it('counts items and missing required values', () => {
      expect(itemCountAt(press.samples[0].json, 'items')).toBe(2)
      expect(missingValueCount(press, '{"invoice":{},"client":{},"items":[],"total":1}')).toBeGreaterThan(0)
   })

   it('lays out the form in field order, arrays of objects as a grid', () => {
      const form = sampleForm(press, press.samples[0].json)
      expect(form[0]).toMatchObject({ kind: 'group', key: 'invoice' })
      const grid = form.find(entry => entry.kind === 'grid')
      expect(grid?.kind === 'grid' && grid.items.length).toBe(2)
      expect(grid?.kind === 'grid' && grid.columns.map(column => column.key)).toEqual(['description', 'quantity', 'unitPrice', 'amount'])
   })

   it('reads the steps of a problem path and writes values back as JSON text', () => {
      expect(stepsOfValuePath('items[3].qty')).toEqual(['items', 3, 'qty'])
      expect(tokensValueText(['1', 'x'], 'number')).toBe('[1,"x"]')
      expect(JSON.parse(arrayWithItemText([], [{ key: 'qty', type: 'number' }], '2026-09-25'))).toEqual([{ qty: 1234.5 }])
   })
})

describe('fieldUses', () => {
   it('counts nodes once and rules by target', () => {
      const document = buildPressFixture()
      expect(fieldUses(document, 'invoice.number').places).toEqual(['footer-text', 'title'])
      expect(fieldUses(document, 'payment').rules).toHaveLength(1)
      expect(fieldUses(document, 'items').places).toEqual(['items-table'])
   })
})

describe('writableLocation', () => {
   it('writes into an existing parent, or creates the first missing object', () => {
      expect(writableLocation({ client: {} }, ['client', 'name'], '"A"')).toEqual({ steps: ['client', 'name'], valueText: '"A"' })
      expect(writableLocation({}, ['client', 'address', 'city'], '"B"')).toEqual({ steps: ['client'], valueText: '{"address": {"city": "B"}}' })
      expect(writableLocation({ items: [] }, ['items', 2, 'qty'], '1')).toBeNull()
   })
})

describe('nodesHiddenInActiveSample', () => {
   it('lists a node whose visibility the active sample turns off', () => {
      const document = buildPressFixture()
      expect(nodesHiddenInActiveSample(document).has('paid')).toBe(false)
      const unpaid = { ...document, press: { ...document.press!, activeSample: 'short' } }
      expect(nodesHiddenInActiveSample(unpaid).has('paid')).toBe(true)
   })
})
