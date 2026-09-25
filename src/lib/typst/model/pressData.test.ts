import { describe, it, expect } from 'vitest'
import { readJsonObject } from './jsonText'
import { buildPressFixture, INVOICE_FIELDS, LONG_SAMPLE_JSON, SHORT_SAMPLE_JSON } from './fixtures'
import { activeSampleJson, isIsoDate, isPresentValue, jsonSchema, resolveFields, unknownSampleKeys, validateSample, valueAtPath } from './pressData'
import { inferFields, mergeFields } from './pressInference'
import type { JsonObject } from './jsonText'
import type { ResolvedField } from './pressData'
import type { DataField, PressLayer } from './types'

const press = buildPressFixture().press!

function sampleObject(json: string): JsonObject {
   return readJsonObject(json)!.value
}

function requiredPaths(fields: readonly ResolvedField[], required: boolean): string[] {
   return fields.flatMap(resolved => [
      ...(resolved.required === required ? [resolved.path] : []),
      ...requiredPaths(resolved.fields ?? [], required),
   ])
}

// ########
// # DATA #
// ########

describe('sample data', () => {
   it('gives the active sample verbatim as the data file, an empty object without one', () => {
      expect(activeSampleJson(press)).toBe(LONG_SAMPLE_JSON)
      expect(activeSampleJson({ ...press, activeSample: undefined })).toBe('{}')
      expect(activeSampleJson(undefined)).toBe('{}')
   })

   it('counts a value as present unless missing, null, false, an empty string, an empty array or an empty object', () => {
      for (const value of [undefined, null, false, '', [], {}]) expect(isPresentValue(value)).toBe(false)
      for (const value of [0, true, 'x', [1], { a: null }]) expect(isPresentValue(value)).toBe(true)
   })

   it('reads a value from the root, never through an array', () => {
      const long = sampleObject(LONG_SAMPLE_JSON)
      expect(valueAtPath(long, 'payment.date')).toBe('2026-10-09')
      expect(valueAtPath(long, 'items[].amount')).toBeUndefined()
      expect(valueAtPath(sampleObject(SHORT_SAMPLE_JSON), 'payment.date')).toBeUndefined()
   })

   it('knows a calendar date', () => {
      expect(isIsoDate('2024-02-29')).toBe(true)
      expect(isIsoDate('2026-02-29')).toBe(false)
      expect(isIsoDate('2026-9-1')).toBe(false)
   })
})

// ############
// # REQUIRED #
// ############

describe('resolveFields', () => {
   it('requires what every sample holding the parent gives, the payment children inside the payment', () => {
      const resolved = resolveFields(press)
      expect(requiredPaths(resolved, false)).toEqual(['invoice.purchaseOrder', 'client.vatNumber', 'payment'])
      expect(requiredPaths(resolved, true)).toContain('payment.date')
      expect(requiredPaths(resolved, true)).toContain('items[].unitPrice')
   })

   it('keeps the typographer\'s flag, and requires a field no sample can speak for yet', () => {
      const fields: DataField[] = [
         { ...INVOICE_FIELDS[0], required: false },
         { key: 'reference', type: 'string' },
         { key: 'shipping', type: 'object', fields: [{ key: 'date', type: 'date' }] },
      ]
      const resolved = resolveFields({ ...press, fields })
      expect(resolved.map(field => field.required)).toEqual([false, false, false])
      expect(resolved[2].fields?.[0].required).toBe(true)
      expect(resolveFields({ fields: INVOICE_FIELDS, samples: [] }).every(resolved => resolved.required)).toBe(true)
   })
})

// ##########
// # SCHEMA #
// ##########

describe('jsonSchema', () => {
   const schema = jsonSchema(press, 'Invoice') as Record<string, never>

   it('describes the data in standard JSON Schema words, with no app name', () => {
      expect(schema.$schema).toBe('https://json-schema.org/draft/2020-12/schema')
      expect(schema.title).toBe('Invoice')
      expect(schema.type).toBe('object')
      expect(schema.required).toEqual(['invoice', 'client', 'items', 'total'])
      expect(JSON.stringify(schema)).not.toMatch(/documint/i)
   })

   it('maps each type, lets an optional value be null and states the format in words', () => {
      const properties = schema.properties as Record<string, Record<string, never>>
      const invoice = properties.invoice.properties as Record<string, Record<string, unknown>>
      expect(invoice.number).toEqual({ title: 'Invoice number', type: 'string' })
      expect(invoice.issueDate).toEqual({ description: 'A calendar date, YYYY-MM-DD.', type: 'string', format: 'date' })
      expect(invoice.purchaseOrder).toEqual({ type: ['string', 'null'] })
      expect(properties.payment.type).toEqual(['object', 'null'])
      expect(properties.payment.required).toEqual(['date', 'amount'])
      const items = properties.items as Record<string, Record<string, Record<string, Record<string, unknown>>>>
      expect(items.type).toBe('array')
      expect(items.items.required).toEqual(['description', 'quantity', 'unitPrice', 'amount'])
      expect(items.items.properties.unitPrice.description).toBe('An amount, printed with 2 decimals.')
      expect(items.items.properties.amount.description).toBe('Quantity times unit price. Money in major units (EUR), printed with 2 decimals and the currency sign.')
   })
})

// ##############
// # VALIDATION #
// ##############

describe('validateSample', () => {
   it('passes both samples', () => {
      expect(validateSample(press, LONG_SAMPLE_JSON)).toEqual([])
      expect(validateSample(press, SHORT_SAMPLE_JSON)).toEqual([])
   })

   it('names each problem with its value path and its field path', () => {
      const bad = '{"invoice":{"number":12,"issueDate":"2026-02-30"},"client":{"name":"A"},'
         + '"items":[{"description":"x","quantity":"two","unitPrice":1,"amount":1},3],"total":null}'
      expect(validateSample(press, bad)).toEqual([
         { kind: 'type', path: 'invoice.number', fieldPath: 'invoice.number', expected: 'string', found: 'number', value: 12 },
         { kind: 'type', path: 'invoice.issueDate', fieldPath: 'invoice.issueDate', expected: 'date', found: 'string', value: '2026-02-30' },
         { kind: 'missing', path: 'client.city', fieldPath: 'client.city' },
         { kind: 'type', path: 'items[0].quantity', fieldPath: 'items[].quantity', expected: 'number', found: 'string', value: 'two' },
         { kind: 'type', path: 'items[1]', fieldPath: 'items', expected: 'object', found: 'number', value: 3 },
         { kind: 'type', path: 'total', fieldPath: 'total', expected: 'number', found: 'null', value: null },
      ])
   })

   it('checks each item of an array of plain values against its item type', () => {
      const tagged: PressLayer = { ...press, fields: [{ key: 'rates', type: 'array', itemType: 'number' }, { key: 'days', type: 'array', itemType: 'date' }] }
      expect(validateSample(tagged, '{"rates":[20,5.5],"days":["2026-10-14"]}')).toEqual([])
      expect(validateSample(tagged, '{"rates":[20,"5.5",null],"days":["2026-02-30"]}')).toEqual([
         { kind: 'type', path: 'rates[1]', fieldPath: 'rates', expected: 'number', found: 'string', value: '5.5' },
         { kind: 'type', path: 'rates[2]', fieldPath: 'rates', expected: 'number', found: 'null', value: null },
         { kind: 'type', path: 'days[0]', fieldPath: 'days', expected: 'date', found: 'string', value: '2026-02-30' },
      ])
   })

   it('gives an array of plain values its item type in the schema', () => {
      const tagged: PressLayer = { fields: [{ key: 'tags', type: 'array', itemType: 'string' }, { key: 'days', type: 'array', itemType: 'date' }], samples: [] }
      const properties = jsonSchema(tagged).properties as Record<string, unknown>
      expect(properties.tags).toEqual({ type: 'array', items: { type: 'string' } })
      expect(properties.days).toEqual({ description: 'A calendar date, YYYY-MM-DD.', type: 'array', items: { type: 'string', format: 'date' } })
   })

   it('reports text that is not JSON with its line, and a root that is not an object', () => {
      expect(validateSample(press, '{\n"a": }')).toEqual([{ kind: 'invalidJson', line: 2, column: 6 }])
      expect(validateSample(press, '[]')).toEqual([{ kind: 'notAnObject' }])
   })

   it('lists the keys no field declares, once each', () => {
      expect(unknownSampleKeys(press, SHORT_SAMPLE_JSON)).toEqual(['client.note'])
      expect(unknownSampleKeys(press, '{"items":[{"sku":1},{"sku":2}],"extra":true}')).toEqual(['items[].sku', 'extra'])
   })
})

// #############
// # INFERENCE #
// #############

describe('inferFields', () => {
   it('reads objects, arrays, numbers and dates across the samples, keys in first-seen order', () => {
      const { fields, skipped, conflicts } = inferFields([sampleObject(LONG_SAMPLE_JSON), sampleObject(SHORT_SAMPLE_JSON)])
      expect(skipped).toEqual([])
      expect(conflicts).toEqual([])
      expect(fields.map(field => [field.key, field.type])).toEqual([
         ['invoice', 'object'], ['client', 'object'], ['items', 'array'], ['total', 'number'], ['payment', 'object'],
      ])
      expect(fields[0].fields).toEqual([
         { key: 'number', type: 'string' }, { key: 'issueDate', type: 'date' }, { key: 'purchaseOrder', type: 'string' },
      ])
      expect(fields[1].fields?.map(field => field.key)).toEqual(['name', 'city', 'vatNumber', 'note'])
      expect(fields[2].fields?.map(field => field.type)).toEqual(['string', 'number', 'number', 'number'])
   })

   it('skips keys a path cannot hold and arrays mixing item types, and reports a type disagreement', () => {
      const result = inferFields([
         { 'bad key': 1, tags: ['a'], x: 1, when: '2026-01-01', empty: [], nothing: null, mixed: [1, 'a'] },
         { x: 'one', when: 'soon', tags: [] },
      ])
      expect(result.skipped).toEqual(['bad key', 'mixed'])
      expect(result.conflicts).toEqual(['x'])
      expect(result.fields).toEqual([
         { key: 'tags', type: 'array', itemType: 'string' }, { key: 'x', type: 'number' }, { key: 'when', type: 'string' },
         { key: 'empty', type: 'array', itemType: 'object', fields: [] }, { key: 'nothing', type: 'string' },
      ])
   })

   it('reads an array of plain values as an array of one item type, dates among strings as strings', () => {
      const { fields } = inferFields([
         { rates: [20, 5.5], flags: [true, false], days: ['2026-10-14', '2026-10-31'], codes: ['2026-10-14', 'FR'] },
         { rates: [], days: ['2026-11-01'] },
      ])
      expect(fields).toEqual([
         { key: 'rates', type: 'array', itemType: 'number' },
         { key: 'flags', type: 'array', itemType: 'boolean' },
         { key: 'days', type: 'array', itemType: 'date' },
         { key: 'codes', type: 'array', itemType: 'string' },
      ])
   })
})

describe('mergeFields', () => {
   const inferred = inferFields([sampleObject(LONG_SAMPLE_JSON), sampleObject(SHORT_SAMPLE_JSON)]).fields

   it('appends new keys at their level and never rewrites a typographer\'s field', () => {
      const merge = mergeFields(INVOICE_FIELDS, inferred)
      expect(merge.added).toEqual(['client.note'])
      expect(merge.fields[1].fields?.map(field => field.key)).toEqual(['name', 'city', 'vatNumber', 'note'])
      expect(merge.fields[0]).toBe(INVOICE_FIELDS[0])
      expect(merge.fields[2]).toBe(INVOICE_FIELDS[2])
   })

   it('keeps a field whose type disagrees and returns the list itself when nothing is new', () => {
      const edited: DataField[] = [...INVOICE_FIELDS.slice(0, 3), { key: 'total', type: 'string', label: 'Total' }, INVOICE_FIELDS[4]]
      const withNote: PressLayer = { ...press, fields: mergeFields(edited, inferred).fields }
      const merge = mergeFields(withNote.fields, inferred)
      expect(merge.conflicts).toEqual(['total'])
      expect(merge.fields).toBe(withNote.fields)
   })
})
