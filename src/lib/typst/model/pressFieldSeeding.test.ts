import { describe, expect, it } from 'vitest'
import { blankTypstDocument } from './blank'
import { documentLanguageOf, setDocumentLanguage, withDocumentLanguage } from './documentLanguage'
import { buildPressFixture, sequentialIds } from './fixtures'
import { addSeededField, newFieldPath, readableKey, renameSeededField, seedSampleJson, seedValue, uniqueFieldKey, updateSeededField } from './pressFieldSeeding'
import { setSampleValue } from './pressSampleOperations'
import { readJsonObject } from './jsonText'
import { importSample, seededSampleJson, uniqueSampleName } from './pressSampleImport'
import type { DataField, TypstDocument } from './types'

const OPTIONS = { today: '2026-09-25', firstSample: { id: 'sample-1', name: 'Sample' }, language: 'en' }

function blank(): TypstDocument {
   return blankTypstDocument({ masterName: 'Page', newId: sequentialIds('n') })
}

function sampleValue(document: TypstDocument, sampleId: string): Record<string, unknown> {
   const json = document.press?.samples.find(sample => sample.id === sampleId)?.json ?? ''
   return readJsonObject(json)?.value ?? {}
}

describe('seed values', () => {
   it('makes a key readable', () => {
      expect(readableKey('vat_number')).toBe('Vat number')
      expect(readableKey('contact')).toBe('Contact')
   })

   it('shapes a value by the field type', () => {
      expect(seedValue({ key: 'contact', type: 'string' }, '2026-09-25')).toBe('Contact')
      expect(seedValue({ key: 'total', type: 'number' }, '2026-09-25')).toBe(1234.5)
      expect(seedValue({ key: 'due', type: 'date' }, '2026-09-25')).toBe('2026-09-25')
      expect(seedValue({ key: 'paid', type: 'boolean' }, '2026-09-25')).toBe(true)
      expect(seedValue({ key: 'items', type: 'array', itemType: 'object', fields: [] }, '2026-09-25')).toEqual([{}, {}, {}])
      expect(seedValue({ key: 'tags', type: 'array', itemType: 'string' }, '2026-09-25')).toEqual(['Tags 1', 'Tags 2', 'Tags 3'])
   })

   it('picks a free key', () => {
      const siblings: DataField[] = [{ key: 'field', type: 'string' }, { key: 'field_2', type: 'string' }]
      expect(uniqueFieldKey(siblings, 'field')).toBe('field_3')
      expect(uniqueFieldKey([], 'name')).toBe('name')
   })
})

describe('seedSampleJson', () => {
   it('writes into every item of an array and never over an existing value', () => {
      const json = '{"items":[{"qty":1},{"qty":2,"note":"kept"}]}'
      const seeded = seedSampleJson(json, [{ key: 'items', array: true }], 'note', '"Note"')
      expect(JSON.parse(seeded)).toEqual({ items: [{ qty: 1, note: 'Note' }, { qty: 2, note: 'kept' }] })
   })

   it('creates a missing parent object', () => {
      expect(JSON.parse(seedSampleJson('{}', [{ key: 'client', array: false }], 'name', '"Name"'))).toEqual({ client: { name: 'Name' } })
   })
})

describe('addSeededField', () => {
   it('starts a Press: the first sample, the value and the document language, in one step', () => {
      const result = addSeededField(blank(), null, 0, { key: 'client', type: 'string' }, OPTIONS)
      const press = result.document.press
      expect(press?.fields).toEqual([{ key: 'client', type: 'string' }])
      expect(press?.samples.map(sample => sample.id)).toEqual(['sample-1'])
      expect(press?.activeSample).toBe('sample-1')
      expect(sampleValue(result.document, 'sample-1')).toEqual({ client: 'Client' })
      expect(documentLanguageOf(result.document)).toBe('en')
   })

   it('gives the active sample the replaced text and every other sample the seed', () => {
      const document = buildPressFixture()
      const result = addSeededField(document, 'client', 3, { key: 'contact', type: 'string' }, { ...OPTIONS, activeValueText: '"Claire Vasseur"' })
      expect((sampleValue(result.document, 'long').client as Record<string, unknown>).contact).toBe('Claire Vasseur')
      expect((sampleValue(result.document, 'short').client as Record<string, unknown>).contact).toBe('Contact')
      expect(documentLanguageOf(result.document)).toBe('fr')
   })

   it('seeds the items of an array of objects and names the item path', () => {
      const document = buildPressFixture()
      const result = addSeededField(document, 'items', 4, { key: 'detail', type: 'string' }, OPTIONS)
      const items = sampleValue(result.document, 'long').items as Record<string, unknown>[]
      expect(items.every(item => item.detail === 'Detail')).toBe(true)
      expect(newFieldPath(result.document, 'items', 'detail')).toBe('items[].detail')
   })

   it('refuses a taken key and changes nothing', () => {
      const document = buildPressFixture()
      expect(addSeededField(document, null, 0, { key: 'total', type: 'number' }, OPTIONS).document).toBe(document)
   })
})

describe('a value still at its seed follows the field', () => {
   function withNewField(): TypstDocument {
      return addSeededField(blank(), null, 0, { key: 'field', type: 'string' }, OPTIONS).document
   }

   it('gives a retyped field the new type seed: "Field" never stays in a number', () => {
      const result = updateSeededField(withNewField(), 'field', { type: 'number' }, OPTIONS.today)
      expect(sampleValue(result.document, 'sample-1')).toEqual({ field: 1234.5 })
   })

   it('gives a renamed field the new key seed, then the type seed', () => {
      const renamed = renameSeededField(withNewField(), 'field', 'discount', OPTIONS.today).document
      expect(sampleValue(renamed, 'sample-1')).toEqual({ discount: 'Discount' })
      const retyped = updateSeededField(renamed, 'discount', { type: 'date' }, OPTIONS.today).document
      expect(sampleValue(retyped, 'sample-1')).toEqual({ discount: '2026-09-25' })
   })

   it('leaves a value the developer typed alone', () => {
      const typed = setSampleValue(withNewField(), 'sample-1', ['field'], '"ACME"').document
      const renamed = renameSeededField(typed, 'field', 'client', OPTIONS.today).document
      expect(sampleValue(renamed, 'sample-1')).toEqual({ client: 'ACME' })
      const retyped = updateSeededField(renamed, 'client', { type: 'number' }, OPTIONS.today).document
      expect(sampleValue(retyped, 'sample-1')).toEqual({ client: 'ACME' })
   })

   it('reseeds every item of an array of objects', () => {
      const document = addSeededField(buildPressFixture(), 'items', 4, { key: 'detail', type: 'string' }, OPTIONS).document
      const result = updateSeededField(document, 'items[].detail', { type: 'boolean' }, OPTIONS.today)
      const items = sampleValue(result.document, 'long').items as Record<string, unknown>[]
      expect(items.every(item => item.detail === true)).toBe(true)
   })
})

describe('document language', () => {
   it('sets the language and keeps one already set', () => {
      const document = blank()
      expect(documentLanguageOf(setDocumentLanguage(document, 'fr').document)).toBe('fr')
      expect(setDocumentLanguage(document, 'fr').document.styles.base).toBe('plain')
      expect(documentLanguageOf(withDocumentLanguage(buildPressFixture(), 'en'))).toBe('fr')
   })
})

describe('new samples', () => {
   it('shapes a blank sample by the fields', () => {
      const json = seededSampleJson([
         { key: 'client', type: 'object', fields: [{ key: 'name', type: 'string' }] },
         { key: 'items', type: 'array', itemType: 'object', fields: [{ key: 'qty', type: 'number' }] },
      ], '2026-09-25')
      expect(JSON.parse(json)).toEqual({ client: { name: 'Name' }, items: [{ qty: 1234.5 }, { qty: 1234.5 }, { qty: 1234.5 }] })
   })

   it('reads a file into a document with no fields, fields and language included', () => {
      const result = importSample(blank(), { id: 'file', name: 'invoice', json: '{"total": 12, "client": {"name": "A"}}' }, true, 'fr')
      expect(result.document.press?.fields.map(field => field.key)).toEqual(['total', 'client'])
      expect(result.document.press?.activeSample).toBe('file')
      expect(documentLanguageOf(result.document)).toBe('fr')
   })

   it('refuses a file that is not a JSON object and names a new sample apart', () => {
      const document = buildPressFixture()
      expect(importSample(document, { id: 'x', name: 'x', json: '[1]' }, false, 'en').document).toBe(document)
      expect(uniqueSampleName(document, 'Two pages')).toBe('Two pages 2')
   })
})
