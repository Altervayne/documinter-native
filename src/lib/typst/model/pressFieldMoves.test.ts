import { describe, it, expect } from 'vitest'
import { fieldAt } from './dataPath'
import { buildPressFixture, LONG_SAMPLE_JSON, SHORT_SAMPLE_JSON, shownWhenPresent } from './fixtures'
import { findNode } from './nodeIndex'
import { addField } from './pressFieldOperations'
import { moveField, moveFieldProblem, planFieldMove, reparentField } from './pressFieldMoves'
import { reshapeSampleValues } from './sampleReshape'
import type { BlockNode, FlowNode, TypstDocument } from './types'

function node(document: TypstDocument, id: string): FlowNode {
   return findNode(document, id)!.node
}

function block(document: TypstDocument, id: string): BlockNode {
   return node(document, id) as BlockNode
}

function keysOf(document: TypstDocument, parentPath: string | null): string[] {
   const fields = parentPath === null ? document.press!.fields : fieldAt(document.press!.fields, parentPath)?.fields ?? []
   return fields.map(field => field.key)
}

function samplesOf(document: TypstDocument): { long: unknown; short: unknown } {
   const [long, short] = document.press!.samples
   return { long: JSON.parse(long.json), short: JSON.parse(short.json) }
}

// ###########
// # REORDER #
// ###########

describe('moving a field among its siblings', () => {
   it('reorders in one step and leaves the paths and the samples alone', () => {
      const document = buildPressFixture()
      const result = reparentField(document, 'client.vatNumber', 'client', 0)
      expect(keysOf(result.document, 'client')).toEqual(['vatNumber', 'name', 'city'])
      expect(result.touched).toEqual([])
      expect(result.document.press!.samples).toBe(document.press!.samples)
      expect(keysOf(reparentField(document, 'client.name', 'client', 3).document, 'client')).toEqual(['city', 'vatNumber', 'name'])
   })

   it('says a drop on either side of the field itself leaves it in place', () => {
      const document = buildPressFixture()
      expect(planFieldMove(document, 'client.city', 'client', 1).isNoop).toBe(true)
      expect(planFieldMove(document, 'client.city', 'client', 2).isNoop).toBe(true)
      expect(planFieldMove(document, 'client.city', 'client', 3)).toMatchObject({ isNoop: false, index: 2, newPath: 'client.city', problem: null })
      expect(reparentField(document, 'client.city', 'client', 2).document).toBe(document)
   })

   it('keeps moveField for a move by final index', () => {
      const document = moveField(buildPressFixture(), 'client.vatNumber', 0).document
      expect(keysOf(document, 'client')).toEqual(['vatNumber', 'name', 'city'])
      const untouched = buildPressFixture()
      expect(moveField(untouched, 'client.name', 0).document).toBe(untouched)
      expect(moveField(untouched, 'client.name', 3).document).toBe(untouched)
   })
})

// ####################
// # BETWEEN LEVELS   #
// ####################

describe('moving a field to another parent', () => {
   it('pulls a field out of an object: its chip follows and its value moves in every sample, the rest of the text kept', () => {
      const result = reparentField(buildPressFixture(), 'payment.date', null, 5)
      expect(keysOf(result.document, null)).toEqual(['invoice', 'client', 'items', 'total', 'payment', 'date'])
      expect(keysOf(result.document, 'payment')).toEqual(['amount'])
      expect(result.touched).toEqual(['paid'])
      expect(node(result.document, 'paid')).toMatchObject({ richText: [{}, { field: 'date' }], rules: shownWhenPresent('payment') })
      const [long, short] = result.document.press!.samples
      expect(long.json).toBe(LONG_SAMPLE_JSON.replace('{ "date": "2026-10-09", "amount": 3700 }\n}', '{ "amount": 3700 },\n  "date": "2026-10-09"\n}'))
      expect(short.json).toBe(SHORT_SAMPLE_JSON)
   })

   it('moves a field into an object, creating the object in a sample that lacks it', () => {
      const result = reparentField(buildPressFixture(), 'total', 'payment', 0)
      expect(keysOf(result.document, 'payment')).toEqual(['total', 'date', 'amount'])
      expect(block(result.document, 'items-table').richRows?.[1][2]).toEqual([{ text: expect.any(String), field: 'payment.total' }])
      const samples = samplesOf(result.document)
      expect(samples.long).toMatchObject({ payment: { date: '2026-10-09', amount: 3700, total: 3700 } })
      expect(samples.long).not.toHaveProperty('total')
      expect(samples.short).toMatchObject({ payment: { total: 162.5 } })
      expect(result.document.press!.samples[1].json.endsWith('"amount":162.5}], "payment": {"total": 162.5}}')).toBe(true)
   })

   it('carries an array with its repeat, its item chips and its row number', () => {
      const result = reparentField(buildPressFixture(), 'items', 'invoice', 3)
      const table = block(result.document, 'items-table')
      expect(table.rowBindings).toEqual([{ row: 0, repeat: 'invoice.items' }])
      expect(table.richRows?.[0].map(cell => cell[0].field)).toEqual(['invoice.items[].#', 'invoice.items[].description', 'invoice.items[].amount'])
      const samples = samplesOf(result.document)
      expect((samples.long as { invoice: { items: unknown[] } }).invoice.items).toHaveLength(2)
      expect(samples.long).not.toHaveProperty('items')
   })

   it('moves an unused field into an array: each item of every sample takes its value', () => {
      const result = reparentField(buildPressFixture(), 'invoice.purchaseOrder', 'items', 4)
      expect(planFieldMove(buildPressFixture(), 'invoice.purchaseOrder', 'items', 4)).toMatchObject({ newPath: 'items[].purchaseOrder', crossing: 'into', problem: null })
      expect(keysOf(result.document, 'items')).toEqual(['description', 'quantity', 'unitPrice', 'amount', 'purchaseOrder'])
      const samples = samplesOf(result.document) as { long: { invoice: object; items: object[] }; short: object }
      expect(samples.long.invoice).not.toHaveProperty('purchaseOrder')
      expect(samples.long.items.map(item => (item as { purchaseOrder?: string }).purchaseOrder)).toEqual(['PO-DA-2291', 'PO-DA-2291'])
      expect(result.document.press!.samples[1].json).toBe(SHORT_SAMPLE_JSON)
   })

   it('moves an unused field out of an array: each sample keeps its first item\'s value', () => {
      const result = reparentField(buildPressFixture(), 'items[].quantity', null, 4)
      expect(planFieldMove(buildPressFixture(), 'items[].quantity', null, 4)).toMatchObject({ newPath: 'quantity', crossing: 'out' })
      const samples = samplesOf(result.document) as { long: { items: object[]; quantity: number }; short: { items: object[]; quantity: number } }
      expect(samples.long.quantity).toBe(1)
      expect(samples.short.quantity).toBe(2.5)
      expect(samples.long.items.every(item => !('quantity' in item))).toBe(true)
   })
})

// ############
// # REFUSALS #
// ############

describe('moveFieldProblem', () => {
   it('refuses an object into itself or into one of its own fields', () => {
      const nested = addField(buildPressFixture(), 'client', 3, { key: 'address', type: 'object', fields: [] }).document
      expect(moveFieldProblem(nested, 'client', 'client', 0)).toEqual({ kind: 'self' })
      expect(moveFieldProblem(nested, 'client', 'client.address', 0)).toEqual({ kind: 'self' })
      expect(moveFieldProblem(nested, 'client.city', 'client.address', 0)).toBeNull()
   })

   it('refuses a key already taken at the target, before a crossing', () => {
      expect(moveFieldProblem(buildPressFixture(), 'payment.amount', 'items', 0)).toEqual({ kind: 'takenKey' })
   })

   it('refuses a key a sample already holds at the target', () => {
      const document = addField(buildPressFixture(), 'invoice', 3, { key: 'note', type: 'string' }).document
      expect(moveFieldProblem(document, 'invoice.note', 'client', 0)).toEqual({ kind: 'sampleConflict' })
      expect(reparentField(document, 'invoice.note', 'client', 0).document).toBe(document)
   })

   it('refuses to cross an array\'s item scope while anything reads the field, naming what does', () => {
      const into = moveFieldProblem(buildPressFixture(), 'total', 'items', 0)
      expect(into).toMatchObject({ kind: 'itemScope', crossing: 'into', array: 'items' })
      expect(into?.kind === 'itemScope' && into.uses.map(usage => [usage.kind, usage.path])).toEqual([['chip', 'total']])
      const out = moveFieldProblem(buildPressFixture(), 'items[].description', null, 0)
      expect(out).toMatchObject({ kind: 'itemScope', crossing: 'out', array: 'items' })
      const document = buildPressFixture()
      expect(reparentField(document, 'total', 'items', 0).document).toBe(document)
   })

   it('refuses a target that holds no fields, an index out of range, and a missing field', () => {
      const document = buildPressFixture()
      expect(moveFieldProblem(document, 'client.city', 'total', 0)).toEqual({ kind: 'invalidTarget' })
      expect(moveFieldProblem(document, 'client.city', 'invoice', 9)).toEqual({ kind: 'invalidTarget' })
      expect(moveFieldProblem(document, 'client.phone', null, 0)).toEqual({ kind: 'missingField' })
   })
})

// ###########
// # SAMPLES #
// ###########

describe('reshapeSampleValues', () => {
   it('wraps an object, keeps a first item, or clears, in every item a path steps into', () => {
      const text = '{"a": {"x": 1}, "list": [{"b": [{"y": 1}, {"y": 2}]}, {"b": []}]}'
      expect(reshapeSampleValues(text, [], 'a', 'wrap')).toBe('{"a": [{"x": 1}], "list": [{"b": [{"y": 1}, {"y": 2}]}, {"b": []}]}')
      expect(reshapeSampleValues(text, [{ key: 'list', array: true }], 'b', 'firstItem')).toBe('{"a": {"x": 1}, "list": [{"b": {"y": 1}}, {}]}')
      expect(reshapeSampleValues(text, [{ key: 'list', array: true }], 'b', 'clear')).toBe('{"a": {"x": 1}, "list": [{}, {}]}')
      expect(reshapeSampleValues(text, [], 'list', 'wrap')).toBe(text)
   })
})
