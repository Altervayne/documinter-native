import { describe, it, expect } from 'vitest'
import { FIELD_CHIP_TEXT, fieldChipRun } from '../../inline'
import { fieldAt } from './dataPath'
import { buildPressFixture, buildTypstFixture, LONG_SAMPLE_JSON, SHORT_SAMPLE_JSON, shownWhenPresent } from './fixtures'
import { findNode } from './nodeIndex'
import {
   addField, addInferredFields, fieldUsages, planInferredFields, removeField, renameField, renameFieldProblem, updateField,
} from './pressFieldOperations'
import { moveField } from './pressFieldMoves'
import { isRuleComplete } from './ruleChecks'
import { serializeTypstDocument } from './serialize'
import type { BlockNode, FlowNode, TypstDocument } from './types'

const E_ACUTE = String.fromCodePoint(0x00E9)

function node(document: TypstDocument, id: string): FlowNode {
   return findNode(document, id)!.node
}

function block(document: TypstDocument, id: string): BlockNode {
   return node(document, id) as BlockNode
}

/** The Press fixture with a quote whose source holds `source`, last in the flow. */
function withQuote(source: BlockNode['richAttribution']): TypstDocument {
   const document = buildPressFixture()
   const quote: BlockNode = { kind: 'block', id: 'quote', type: 'quote', richText: [{ text: 'Passage' }], richAttribution: source }
   return { ...document, flow: [...document.flow, quote] }
}

// ##########
// # ADDING #
// ##########

describe('addField', () => {
   it('declares a field before any sample exists, creating the Press', () => {
      const document = buildTypstFixture()
      const result = addField(document, null, 0, { key: 'reference', type: 'string', label: 'R' + E_ACUTE + 'f' + E_ACUTE + 'rence' })
      expect(result.touched).toEqual([])
      expect(result.document.press).toEqual({ fields: [{ key: 'reference', type: 'string', label: 'R\u00e9f\u00e9rence' }], samples: [] })
      expect(serializeTypstDocument(result.document).version).toBe(2)
   })

   it('adds under an object or an array at an index', () => {
      const document = buildPressFixture()
      const result = addField(document, 'items', 1, { key: 'detail', type: 'string' })
      expect(fieldAt(result.document.press!.fields, 'items')?.fields?.map(field => field.key)).toEqual(['description', 'detail', 'quantity', 'unitPrice', 'amount'])
   })

   it('refuses a taken key, a bad shape, a parent that holds no fields and an index out of range', () => {
      const document = buildPressFixture()
      expect(addField(document, 'client', 0, { key: 'name', type: 'string' }).document).toBe(document)
      expect(addField(document, null, 0, { key: 'due', type: 'date', format: 'money' }).document).toBe(document)
      expect(addField(document, null, 0, { key: 'bad key', type: 'string' }).document).toBe(document)
      expect(addField(document, 'total', 0, { key: 'x', type: 'string' }).document).toBe(document)
      expect(addField(document, null, 9, { key: 'x', type: 'string' }).document).toBe(document)
   })
})

// ############
// # UPDATING #
// ############

describe('updateField', () => {
   it('sets and clears properties', () => {
      let document = updateField(buildPressFixture(), 'total', { label: 'Total TTC', digits: 0 }).document
      expect(fieldAt(document.press!.fields, 'total')).toEqual({ key: 'total', type: 'number', label: 'Total TTC', format: 'money', currency: 'EUR', digits: 0 })
      document = updateField(document, 'total', { label: undefined, format: 'percent' }).document
      expect(fieldAt(document.press!.fields, 'total')).toEqual({ key: 'total', type: 'number', format: 'percent', digits: 0 })
   })

   it('drops what a new value type cannot print', () => {
      const document = updateField(buildPressFixture(), 'items[].amount', { type: 'string' }).document
      expect(fieldAt(document.press!.fields, 'items[].amount')).toEqual({ key: 'amount', type: 'string', note: 'Quantity times unit price.' })
   })

   it('applies a change of shape with its cascade, in one step', () => {
      const document = buildPressFixture()
      const result = updateField(document, 'client', { type: 'string' })
      expect(fieldAt(result.document.press!.fields, 'client')).toEqual({ key: 'client', type: 'string' })
      expect(result.touched).toEqual(['bill-to'])
      const unused = addField(document, null, 0, { key: 'notes', type: 'string' }).document
      expect(fieldAt(updateField(unused, 'notes', { type: 'array' }).document.press!.fields, 'notes')).toEqual({ key: 'notes', type: 'array', itemType: 'object', fields: [] })
   })

   it('changes the item type of an array of plain values freely, dropping a format it cannot print', () => {
      const tagged = addField(buildPressFixture(), null, 0, { key: 'rates', type: 'array', itemType: 'number', format: 'percent', digits: 1 }).document
      const texts = updateField(tagged, 'rates', { itemType: 'string' }).document
      expect(fieldAt(texts.press!.fields, 'rates')).toEqual({ key: 'rates', type: 'array', itemType: 'string' })
      const objects = updateField(tagged, 'rates', { itemType: 'object' }).document
      expect(fieldAt(objects.press!.fields, 'rates')).toEqual({ key: 'rates', type: 'array', itemType: 'object', fields: [] })
   })

   it('returns the input for a no-op or an invalid value', () => {
      const document = buildPressFixture()
      expect(updateField(document, 'total', { format: 'money' }).document).toBe(document)
      expect(updateField(document, 'total', { format: 'date' }).document).toBe(document)
      expect(updateField(document, 'total', { currency: 'euro' }).document).toBe(document)
      expect(updateField(document, 'ghost', { label: 'x' }).document).toBe(document)
   })
})

// ############
// # RENAMING #
// ############

describe('renameField', () => {
   it('rewrites every chip under the field and the key in every sample, only the key bytes, in one step', () => {
      const result = renameField(buildPressFixture(), 'client', 'customer')
      expect(result.touched).toEqual(['bill-to'])
      expect(block(result.document, 'bill-to').richText?.filter(run => run.field).map(run => run.field)).toEqual(['customer.name', 'customer.city'])
      const [long, short] = result.document.press!.samples
      expect(long.json).toBe(LONG_SAMPLE_JSON.replace('"client"', '"customer"'))
      expect(short.json).toBe(SHORT_SAMPLE_JSON.replace('"client"', '"customer"'))
      expect(fieldAt(result.document.press!.fields, 'customer.city')).not.toBeNull()
   })

   it('rewrites a chip in a quote\'s source', () => {
      const result = renameField(withQuote([{ text: 'By ' }, fieldChipRun('client.name')]), 'client', 'customer')
      expect(result.touched).toContain('quote')
      expect(block(result.document, 'quote').richAttribution).toEqual([{ text: 'By ' }, fieldChipRun('customer.name')])
   })

   it('carries an array rename into its item chips, its row number and its repeat', () => {
      const result = renameField(buildPressFixture(), 'items', 'lines')
      const table = block(result.document, 'items-table')
      expect(table.rowBindings).toEqual([{ row: 0, repeat: 'lines' }])
      expect(table.richRows?.[0].map(cell => cell[0].field)).toEqual(['lines[].#', 'lines[].description', 'lines[].amount'])
      expect(result.document.press!.samples[0].json).toContain('"lines": [')
   })

   it('carries an item key rename into every item of every sample', () => {
      const result = renameField(buildPressFixture(), 'items[].amount', 'total')
      expect(block(result.document, 'items-table').richRows?.[0][2]).toEqual([{ text: FIELD_CHIP_TEXT, field: 'items[].total' }])
      expect(block(result.document, 'items-table').richRows?.[1][2]).toEqual([{ text: FIELD_CHIP_TEXT, field: 'total' }])
      expect(result.document.press!.samples[0].json.match(/"total"/g)).toHaveLength(3)
   })

   it('rewrites a condition and the chips under it, masters and the title included', () => {
      const withFooterChip = renameField(buildPressFixture(), 'invoice', 'bill')
      expect(withFooterChip.touched).toEqual(['footer-text', 'title'])
      expect(node(withFooterChip.document, 'title')).toMatchObject({ richText: [{}, { field: 'bill.number' }] })
      const result = renameField(buildPressFixture(), 'payment', 'settlement')
      expect(node(result.document, 'paid')).toMatchObject({ rules: shownWhenPresent('settlement'), richText: [{}, { field: 'settlement.date' }] })
   })

   it('names why a key cannot be taken, and refuses it', () => {
      const document = buildPressFixture()
      expect(renameFieldProblem(document, 'client.city', 'name')).toBe('takenKey')
      expect(renameFieldProblem(document, 'client.city', 'town hall')).toBe('invalidKey')
      expect(renameFieldProblem(document, 'client.city', 'note')).toBe('sampleConflict')
      expect(renameFieldProblem(document, 'client.phone', 'mobile')).toBe('missingField')
      expect(renameFieldProblem(document, 'client.city', 'town')).toBeNull()
      expect(renameField(document, 'client.city', 'note').document).toBe(document)
      expect(renameField(document, 'client.city', 'city').document).toBe(document)
   })
})

// ############
// # REMOVING #
// ############

describe('removeField', () => {
   it('counts the places a field is used, what sits under it included', () => {
      expect(fieldUsages(buildPressFixture(), 'items').map(usage => [usage.nodeId, usage.kind, usage.path])).toEqual([
         ['items-table', 'chip', 'items[].#'], ['items-table', 'chip', 'items[].description'], ['items-table', 'chip', 'items[].amount'],
         ['items-table', 'repeat', 'items'],
      ])
   })

   it('removes the field and its chips in one step, keeps its rule flagged incomplete, and keeps the sample data', () => {
      const document = buildPressFixture()
      const result = removeField(document, 'payment')
      expect(result.touched).toEqual(['paid'])
      expect(node(result.document, 'paid')).toEqual({ kind: 'block', id: 'paid', type: 'callout', style: 'valid', richText: [{ text: 'Pay\u00e9 le ' }], rules: shownWhenPresent('payment') })
      expect(fieldAt(result.document.press!.fields, 'payment')).toBeNull()
      expect(result.document.press!.samples).toBe(document.press!.samples)
      const rule = shownWhenPresent('payment').visibility!
      expect(isRuleComplete(document.press!.fields, rule, { array: null, numbered: true })).toBe(true)
      expect(isRuleComplete(result.document.press!.fields, rule, { array: null, numbered: true })).toBe(false)
   })

   it('counts and removes a chip in a quote\'s source, and drops a source left empty', () => {
      const shared = withQuote([{ text: 'By ' }, fieldChipRun('client.name')])
      expect(fieldUsages(shared, 'client.name').map(usage => usage.nodeId)).toContain('quote')
      expect(block(removeField(shared, 'client.name').document, 'quote').richAttribution).toEqual([{ text: 'By ' }])
      const alone = removeField(withQuote([fieldChipRun('client.name')]), 'client.name')
      expect(alone.touched).toContain('quote')
      expect(block(alone.document, 'quote')).not.toHaveProperty('richAttribution')
   })

   it('removes an array with its repeat and every chip reading its items', () => {
      const table = block(removeField(buildPressFixture(), 'items').document, 'items-table')
      expect(table.rowBindings).toBeUndefined()
      expect(table.richRows?.[0]).toEqual([[], [], []])
      expect(table.columnAlign).toEqual(['left', 'left', 'right'])
   })

   it('drops an emptied Press, so the document writes as version 1 again', () => {
      const withField = addField(buildTypstFixture(), null, 0, { key: 'reference', type: 'string' }).document
      const removed = removeField(withField, 'reference').document
      expect(removed.press).toBeUndefined()
      expect(serializeTypstDocument(removed).version).toBe(1)
      expect(removeField(withField, 'ghost').document).toBe(withField)
   })
})

// ##########
// # MOVING #
// ##########

describe('moveField', () => {
   it('reorders a field among its siblings', () => {
      const document = moveField(buildPressFixture(), 'client.vatNumber', 0).document
      expect(fieldAt(document.press!.fields, 'client')?.fields?.map(field => field.key)).toEqual(['vatNumber', 'name', 'city'])
      const unchanged = buildPressFixture()
      expect(moveField(unchanged, 'client.name', 0).document).toBe(unchanged)
      expect(moveField(unchanged, 'client.name', 3).document).toBe(unchanged)
   })
})

// #############
// # INFERENCE #
// #############

describe('addInferredFields', () => {
   it('adds the keys the samples hold that are not fields yet, and leaves the others as they are', () => {
      const document = buildPressFixture()
      expect(planInferredFields(document).merge.added).toEqual(['client.note'])
      const result = addInferredFields(document)
      expect(fieldAt(result.document.press!.fields, 'client.note')).toEqual({ key: 'note', type: 'string' })
      expect(result.document.press!.fields[0]).toBe(document.press!.fields[0])
      expect(addInferredFields(result.document).document).toBe(result.document)
      expect(addInferredFields(document, ['long']).document).toBe(document)
   })
})
