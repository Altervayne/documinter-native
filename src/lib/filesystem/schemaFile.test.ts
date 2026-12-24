import { describe, it, expect } from 'vitest'

import { PNG_KEY } from '../typst/model/fixtures'
import { SCHEMA_FILE_VERSION, parseSchemaFile, serializeSchemaFile } from './schemaFile'
import { invoiceSchema, TIMESTAMP } from './schemaTestSupport'
import { duplicateSchemaRecord, isSameSchemaName, newSchemaRecord, nextFreeSchemaName } from '../schemaRecord'
import { schemaIdsOf } from '../typst/schemas/fieldIds'
import { sequentialIds } from '../typst/model/fixtures'

function changed(change: (schema: Record<string, unknown>, file: Record<string, unknown>) => void): string {
   const file = JSON.parse(serializeSchemaFile(invoiceSchema())) as Record<string, unknown>
   change(file.schema as Record<string, unknown>, file)
   return JSON.stringify(file)
}

describe('the schema file', () => {
   it('round-trips everything a schema holds, field ids and a sample image included', () => {
      const schema = invoiceSchema({ skipped: { 'doc-1': 'revision-2' } })
      expect(parseSchemaFile(serializeSchemaFile(schema))).toEqual({ status: 'ok', schema })
   })

   it('round-trips an unnamed schema with no version', () => {
      const schema = newSchemaRecord('new', '', TIMESTAMP)
      expect(parseSchemaFile(serializeSchemaFile(schema))).toEqual({ status: 'ok', schema })
   })

   it('leaves out image bytes no image names', () => {
      const unused = 'f'.repeat(32)
      const schema = invoiceSchema()
      const text = serializeSchemaFile({ ...schema, assets: { ...schema.assets, [unused]: { src: 'data:image/png;base64,AAAA' } } })
      expect(text).toContain(PNG_KEY)
      expect(text).not.toContain(unused)
   })

   it.each([
      ['broken JSON', () => '{ "documinterSchema": tr'],
      ['another JSON file', () => '{ "name": "Invoice" }'],
      ['a newer format', () => changed((_schema, file) => { file.formatVersion = SCHEMA_FILE_VERSION + 1 })],
      ['a key this build does not know', () => changed(schema => { schema.color = 'red' })],
      ['a field without an id', () => changed(schema => { delete (schema.draft as Record<string, unknown>[])[0].schemaFieldId })],
      ['an id used twice', () => changed(schema => { (schema.draft as Record<string, unknown>[])[1].schemaFieldId = (schema.draft as Record<string, unknown>[])[0].schemaFieldId })],
      ['a field of an unknown type', () => changed(schema => { (schema.draft as Record<string, unknown>[])[0].type = 'money' })],
      ['a version without its revision', () => changed(schema => { schema.revision = null })],
      ['published fields at version 0', () => changed(schema => { Object.assign(schema, { version: 0, revision: null, savedOn: null }) })],
      ['an image without its bytes', () => changed(schema => { schema.assets = {} })],
      ['a card with no place', () => changed(schema => { schema.cards = { root: { x: 1 } } })],
      ['an unknown view', () => changed(schema => { schema.view = 'list' })],
   ])('refuses %s', (_case, text) => {
      expect(parseSchemaFile(text()).status).toBe('unreadable')
   })
})

describe('schema names', () => {
   it('compares them without case, accents and outer spaces, and never two empty ones', () => {
      expect(isSameSchemaName('Reçu', ' recu ')).toBe(true)
      expect(isSameSchemaName('Invoice', 'Invoices')).toBe(false)
      expect(isSameSchemaName('', ' ')).toBe(false)
   })

   it('numbers a taken name', () => {
      const taken = ['Invoice', 'Invoice 2']
      expect(nextFreeSchemaName('invoice', name => taken.some(other => isSameSchemaName(other, name)))).toBe('invoice 3')
   })
})

describe('duplicating a schema', () => {
   it('mints a schema id and field ids, keeps samples and card places, and has no version', () => {
      const source = invoiceSchema({ skipped: { 'doc-1': 'revision-2' } })
      const copy = duplicateSchemaRecord(source, 'Invoice copy', '2026-02-02T00:00:00.000Z', sequentialIds('new'))
      expect(copy.id).not.toBe(source.id)
      expect(copy).toMatchObject({ name: 'Invoice copy', version: 0, revision: null, savedOn: null, published: [], skipped: {}, view: 'written' })
      const sourceIds = schemaIdsOf(source.draft)
      const copyIds = schemaIdsOf(copy.draft)
      expect(copyIds.size).toBe(sourceIds.size)
      expect([...copyIds].some(id => sourceIds.has(id))).toBe(false)
      expect(copy.samples).toEqual(source.samples)
      expect(copy.assets).toEqual(source.assets)
      const clientId = copy.draft.find(field => field.key === 'client')!.schemaFieldId!
      expect(copy.cards).toEqual({ root: { x: 0, y: 12.5 }, [clientId]: { x: 320, y: -40 } })
      expect(copy.placed).toEqual([clientId])
      expect(copy.folded).toEqual([copy.draft.find(field => field.key === 'items')!.schemaFieldId])
      expect(parseSchemaFile(serializeSchemaFile(copy)).status).toBe('ok')
   })
})
