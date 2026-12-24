import { describe, expect, it } from 'vitest'

import { declareMissingFields } from '../clipboard/fields'
import { buildNodesPayload, parseNodesText, serializeNodesPayload } from '../clipboard/payload'
import { typstDocumentSource } from '../emitDocument'
import { cloneTypstWithFreshIds } from '../model/clone'
import { buildPressFixture, sequentialIds } from '../model/fixtures'
import { parsePressLayer, parseTypstDocument } from '../model/parse'
import { jsonSchema } from '../model/pressData'
import { moveField, reparentField } from '../model/pressFieldMoves'
import { addInferredFields, removeField, renameField, updateField } from '../model/pressFieldOperations'
import { removeSample } from '../model/pressSampleOperations'
import { serializeField, serializeTypstDocument } from '../model/serialize'
import { captureTypstTemplate, instantiateTypstTemplate, readTypstTemplateBody, storedTypstTemplateBody } from '../templateLibrary/typstTemplate'
import { schemaIdsOf } from './fieldIds'
import { buildFollowingFixture, idsByPath, linkTo, withPathIds } from './schemaFixtures'

import type { DataField, TypstDocument } from '../model/types'
import type { TypstTemplateStart } from '../templateLibrary/typstTemplate'

const ENVELOPE = { title: 'Invoice', docTheme: 'light', docAccent: '#336699' } as const

function reread(document: TypstDocument) {
   const result = parseTypstDocument(JSON.parse(JSON.stringify(serializeTypstDocument(document))))
   if (result.status !== 'ok') throw new Error(result.status === 'malformed' ? `${result.path}: ${result.reason}` : result.status)
   return result
}

function pressProblem(press: unknown): string | null {
   const result = parsePressLayer(press)
   return result.status === 'malformed' ? result.path : null
}

function template(document: TypstDocument, startsWith: TypstTemplateStart) {
   return captureTypstTemplate({
      name: 'Invoice', source: { typst: document, docTheme: 'light', docAccent: '#336699' }, startsWith, thumbnail: null, id: 'template',
      createdAt: 1, now: 2, newId: sequentialIds('template'),
   })
}

// ########
// # FILE #
// ########

describe('the schema link in a file', () => {
   it('round-trips the link and the ids', () => {
      const document = buildFollowingFixture()
      expect(reread(document)).toEqual({ status: 'ok', document, notices: [] })
   })

   it('writes a document that follows no schema with neither key', () => {
      const text = JSON.stringify(serializeTypstDocument(buildPressFixture()))
      expect(text).not.toMatch(/schema/i)
      expect(JSON.stringify(serializeTypstDocument(reread(buildPressFixture()).document))).toBe(text)
   })

   it('refuses a link that is not whole', () => {
      const press = { fields: [], samples: [], schema: linkTo([]) }
      expect(pressProblem(press)).toBeNull()
      expect(pressProblem({ ...press, schema: { ...press.schema, version: 0 } })).toBe('press.schema.version')
      expect(pressProblem({ ...press, schema: { ...press.schema, revision: '' } })).toBe('press.schema.revision')
      expect(pressProblem({ ...press, schema: { ...press.schema, base: [{ key: 'a', type: 'string', schemaFieldId: ' ' }] } })).toBe('press.schema.base[0].schemaFieldId')
      expect(pressProblem({ ...press, schema: { ...press.schema, date: 'today' } })).toBe('press.schema.date')
   })

   it('removes an id without a link, the second use of one, and one the base does not hold', () => {
      const a: DataField = { key: 'a', type: 'string', schemaFieldId: 'one' }
      const loose = { ...buildPressFixture(), press: { fields: [a], samples: [] } }
      // Written without a link, no id reaches the file; one a hand-made file holds is removed on read.
      const payload = JSON.parse(JSON.stringify(serializeTypstDocument(loose)))
      payload.press.fields = [a]
      const read = parseTypstDocument(payload)
      expect(read.status === 'ok' && read.document.press!.fields).toEqual([{ key: 'a', type: 'string' }])
      expect(read.status === 'ok' && read.notices).toContainEqual({ kind: 'schemaFieldIdCleared', path: 'a', id: 'one' })

      const fields: DataField[] = [a, { key: 'b', type: 'object', schemaFieldId: 'gone', fields: [{ key: 'c', type: 'string', schemaFieldId: 'one' }] }]
      const linked = reread({ ...loose, press: { fields, samples: [], schema: linkTo([a, { key: 'z', type: 'date', schemaFieldId: 'one' }]) } })
      expect(idsByPath(linked.document.press!.fields)).toEqual({ a: 'one', b: undefined, 'b.c': undefined })
      expect(idsByPath(linked.document.press!.schema!.base)).toEqual({ a: 'one', z: undefined })
      expect(linked.notices.filter(notice => notice.kind.startsWith('schema'))).toEqual([
         { kind: 'schemaBaseIdCleared', path: 'z', id: 'one' },
         { kind: 'schemaFieldIdCleared', path: 'b', id: 'gone' },
         { kind: 'schemaFieldIdCleared', path: 'b.c', id: 'one' },
      ])
   })
})

// ##############
// # OPERATIONS #
// ##############

describe('field operations on a document that follows a schema', () => {
   const document = buildFollowingFixture()

   it('keep the id through a rename, a move and a change of type or settings', () => {
      expect(idsByPath(renameField(document, 'client.name', 'fullName').document.press!.fields)['client.fullName']).toBe('id:client.name')
      expect(idsByPath(reparentField(document, 'client.name', null, 0).document.press!.fields).name).toBe('id:client.name')
      expect(idsByPath(moveField(document, 'client.name', 2).document.press!.fields)['client.name']).toBe('id:client.name')
      expect(idsByPath(updateField(document, 'total', { type: 'string', label: 'Total' }).document.press!.fields).total).toBe('id:total')
      expect(idsByPath(updateField(document, 'payment', { type: 'array' }).document.press!.fields)['payment[].date']).toBe('id:payment.date')
   })

   it('give a field read from a sample no id', () => {
      const ids = idsByPath(addInferredFields(document).document.press!.fields)
      expect(ids['client.note']).toBeUndefined()
      expect('client.note' in ids).toBe(true)
      expect(ids['client.name']).toBe('id:client.name')
   })

   it('drop the link with the last field and sample', () => {
      let next = document
      for (const sample of document.press!.samples) next = removeSample(next, sample.id).document
      expect(next.press?.schema).toBeDefined()
      for (const field of document.press!.fields) next = removeField(next, field.key).document
      expect(next.press).toBeUndefined()
   })
})

// ##########
// # COPIES #
// ##########

describe('copies of a document that follows a schema', () => {
   const document = buildFollowingFixture()

   it('strip the ids from copied nodes, and again on paste', () => {
      const payload = buildNodesPayload(document, 'bill-to')!
      expect(payload.fields.length).toBeGreaterThan(0)
      expect(serializeNodesPayload(payload)).not.toMatch(/schema/i)
      const read = parseNodesText(serializeNodesPayload({ ...payload, fields: withPathIds(payload.fields) }))
      expect(read.status === 'ok' && schemaIdsOf(read.payload.fields).size).toBe(0)
      const pasted = declareMissingFields({ ...document, press: undefined }, withPathIds(payload.fields)).document
      expect(schemaIdsOf(pasted.press!.fields).size).toBe(0)
   })

   it('keep both in a duplicate and in a template saved with its text', () => {
      expect(cloneTypstWithFreshIds(document, sequentialIds('copy')).press).toEqual(document.press)
      const saved = template(document, 'pageTemplateAndText')
      const read = readTypstTemplateBody(JSON.parse(JSON.stringify(storedTypstTemplateBody(saved))))
      expect(read?.typst.press).toEqual(document.press)
      expect(instantiateTypstTemplate(saved, sequentialIds('made')).typst.press).toEqual(document.press)
   })

   it('keep the link and its whole base in a template saved without its text', () => {
      const press = template(document, 'pageTemplate').typst.press!
      expect(idsByPath(press.fields)).toEqual({ invoice: 'id:invoice', 'invoice.number': 'id:invoice.number' })
      expect(press.schema).toEqual(document.press!.schema)
   })

   it('hold no id in a field serialized for anything but a file', () => {
      const [field] = document.press!.fields
      expect(JSON.stringify(serializeField(field))).not.toContain('schemaFieldId')
      expect(serializeField(field, { withSchemaIds: true })).toEqual(field)
   })
})

// ##########
// # EXPORT #
// ##########

describe('exports of a document that follows a schema', () => {
   it('are those of the document following none', () => {
      const plain = buildPressFixture()
      const document = buildFollowingFixture()
      expect(jsonSchema(document.press!, 'Invoice')).toEqual(jsonSchema(plain.press!, 'Invoice'))
      expect(typstDocumentSource(document, ENVELOPE)).toBe(typstDocumentSource(plain, ENVELOPE))
   })
})
