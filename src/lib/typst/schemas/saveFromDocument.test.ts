import { describe, expect, it } from 'vitest'

import { newSchemaRecord } from '../../schemaRecord'
import { blankTypstDocument } from '../model/blank'
import { sequentialIds } from '../model/fixtures'
import { withPress } from '../model/pressLayer'
import { linkToSaved, saveCaseOf } from './saveFromDocument'
import { savedSchemaRecord } from './savedSchemaRecord'
import { schemaLineState } from './schemaLineState'
import type { SchemaRecord } from '../../schemaRecord'
import type { DataField, TypstDocument } from '../model/types'

const NOW = '2026-12-24T10:00:00.000Z'
const newId = sequentialIds('id')
const NO_ANSWERS: ReadonlySet<string> = new Set()

const text = (key: string, schemaFieldId?: string): DataField => ({ key, type: 'string', ...(schemaFieldId === undefined ? {} : { schemaFieldId }) })

function documentOf(fields: DataField[], samples: { id: string; name: string; json: string }[] = []): TypstDocument {
   const blank = blankTypstDocument({ masterName: 'Page', newId: sequentialIds('n') })
   return withPress(blank, { fields, samples, ...(samples.length === 0 ? {} : { activeSample: samples[0].id }) })
}

function schemaOf(fields: DataField[], over: Partial<SchemaRecord> = {}): SchemaRecord {
   return { ...newSchemaRecord('schema-1', 'Invoice', NOW), version: 1, revision: 'r1', savedOn: NOW, published: fields, draft: fields, ...over }
}

/** A document saved as the schema and following it. */
function follower(schema: SchemaRecord): TypstDocument {
   return linkToSaved(documentOf(schema.published.map(({ schemaFieldId: _id, ...field }) => field)), schema)
}

const published = [text('number', 'a'), text('client', 'b')]
const caseOf = (document: TypstDocument, name: string, schemas: SchemaRecord[], sameIds = NO_ANSWERS) => saveCaseOf(document, name, schemas, sameIds, newId)

describe('saveCaseOf', () => {
   it('makes a new schema for a free name, with ids of its own', () => {
      const found = caseOf(follower(schemaOf(published)), 'Deposit', [schemaOf(published)])
      expect(found.kind).toBe('new')
      expect(found.fields.map(field => field.schemaFieldId)).not.toContain('a')
      expect(found.fields.every(field => field.schemaFieldId !== undefined)).toBe(true)
   })

   it('saves nothing under no name, or under a schema without a version', () => {
      expect(caseOf(documentOf([text('x')]), ' ', []).kind).toBe('unnamed')
      expect(caseOf(documentOf([text('x')]), 'invoice', [schemaOf([], { version: 0, revision: null })]).kind).toBe('unversioned')
   })

   it('matches a document that does not follow by path', () => {
      const found = caseOf(documentOf([text('number'), text('note')]), 'Invoice', [schemaOf(published)])
      expect(found.kind).toBe('matched')
      expect(found.fields[0].schemaFieldId).toBe('a')
      expect(found.changes.map(change => change.kind)).toEqual(['added', 'removed'])
      expect(found.pairs).toHaveLength(1)
   })

   it('gives the added field the removed id once answered to be it', () => {
      const found = caseOf(documentOf([text('number'), text('note')]), 'Invoice', [schemaOf(published)], new Set(['b']))
      expect(found.fields[1].schemaFieldId).toBe('b')
      expect(found.changes.map(change => change.kind)).toEqual(['renamed'])
   })

   it('reads a rename by id in the followed schema', () => {
      const document = follower(schemaOf(published))
      const renamed = withPress(document, { ...document.press!, fields: [document.press!.fields[0], { ...document.press!.fields[1], key: 'customer' }] })
      const found = caseOf(renamed, 'Invoice', [schemaOf(published)])
      expect(found.kind).toBe('next')
      expect(found.changes.map(change => change.kind)).toEqual(['renamed'])
   })

   it('has nothing to save when the fields are the version\'s', () => {
      expect(caseOf(follower(schemaOf(published)), 'Invoice', [schemaOf(published)]).kind).toBe('nothing')
      expect(caseOf(documentOf([text('client'), text('number')]), 'Invoice', [schemaOf(published)]).kind).toBe('nothing')
   })

   it('stops when the document is behind, by revision', () => {
      const newer = schemaOf(published, { revision: 'r2' })
      expect(caseOf(follower(schemaOf(published)), 'Invoice', [newer]).kind).toBe('behind')
   })

   it('stops when the schema has an unsaved draft', () => {
      const drafted = schemaOf(published, { draft: [...published, text('due', 'c')] })
      expect(caseOf(follower(schemaOf(published)), 'Invoice', [drafted]).kind).toBe('drafted')
      expect(caseOf(documentOf([text('number')]), 'Invoice', [drafted]).kind).toBe('drafted')
   })
})

describe('linkToSaved', () => {
   it('follows the version, ids by path, and keeps what was edited since', () => {
      const saved = schemaOf(published)
      const linked = linkToSaved(documentOf([text('number'), text('client'), text('later')]), saved)
      expect(linked.press!.fields.map(field => field.schemaFieldId)).toEqual(['a', 'b', undefined])
      expect(linked.press!.schema).toMatchObject({ id: 'schema-1', revision: 'r1', version: 1, base: published })
   })
})

describe('savedSchemaRecord', () => {
   const sample = { id: 's1', name: 'First', json: '{"client": "Lumen"}' }
   const saved = (record: SchemaRecord, fields: DataField[], samplesFrom: TypstDocument | null) =>
      savedSchemaRecord(record, { fields, samplesFrom, revision: 'r2', now: NOW, newId })

   it('leaves the samples out unless asked', () => {
      const document = documentOf([text('client')], [sample])
      expect(saved(newSchemaRecord('s', 'New', NOW), [text('client', 'b')], null).samples).toEqual([])
      const sampled = saved(newSchemaRecord('s', 'New', NOW), [text('client', 'b')], document)
      expect(sampled.samples).toEqual([sample])
      expect(sampled.activeSample).toBe('s1')
      expect(sampled).toMatchObject({ version: 1, revision: 'r2' })
   })

   it('carries the schema\'s samples through a rename and adds the document\'s beside them', () => {
      const record = schemaOf(published, { samples: [sample] })
      const fields = [text('number', 'a'), text('customer', 'b')]
      const next = saved(record, fields, documentOf([text('customer')], [{ id: 's1', name: 'First', json: '{"customer": "Ferrand"}' }]))
      expect(JSON.parse(next.samples[0].json)).toEqual({ customer: 'Lumen' })
      expect(next.samples.map(entry => entry.name)).toEqual(['First', 'First 2'])
      expect(new Set(next.samples.map(entry => entry.id)).size).toBe(2)
   })

   it('keeps both images when a path holds other bytes on each side', () => {
      const image = (asset: string) => ({ path: 'samples/logo.png', asset })
      const record = schemaOf(published, { images: [image('one')], assets: { one: { src: 'data:image/png;base64,AA==' } } })
      const document = documentOf([text('client')], [{ id: 's9', name: 'Other', json: '{"client": "x"}' }])
      const withImage = { ...document, assets: { two: { src: 'data:image/png;base64,AQ==' } }, press: { ...document.press!, images: [image('two')] } }
      const next = saved(record, published, withImage)
      expect(next.images?.map(entry => entry.path)).toEqual(['samples/logo.png', 'samples/logo-2.png'])
      expect(Object.keys(next.assets ?? {}).sort()).toEqual(['one', 'two'])
   })
})

describe('schemaLineState', () => {
   const schema = schemaOf(published)
   const document = follower(schema)

   it('says nothing for a document that follows nothing', () => {
      expect(schemaLineState(documentOf([text('x')]), schema, 'doc')).toBeNull()
   })

   it('counts the differences from the version taken: none, one, several', () => {
      const counted = (fields: DataField[]): number => {
         const state = schemaLineState(withPress(document, { ...document.press!, fields }), schema, 'doc')
         return state?.kind === 'current' ? state.differences.length : -1
      }
      const [number, client] = document.press!.fields
      expect(counted([number, client])).toBe(0)
      expect(counted([number, { ...client, key: 'customer' }])).toBe(1)
      expect(counted([{ ...number, type: 'number' }, { ...client, key: 'customer' }])).toBe(2)
   })

   it('is behind by revision, and quiet about a version skipped for this document', () => {
      const newer = { ...schema, revision: 'r2', version: 2, skipped: { doc: 'r2' } }
      expect(schemaLineState(document, newer, 'other')).toEqual({ kind: 'newer' })
      expect(schemaLineState(document, newer, null)).toEqual({ kind: 'newer' })
      expect(schemaLineState(document, newer, 'doc')).toEqual({ kind: 'skipped', version: 2 })
   })
})
