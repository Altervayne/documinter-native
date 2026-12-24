import { describe, expect, it } from 'vitest'
import { invoiceSchema } from '../../filesystem/schemaTestSupport'
import { newSchemaRecord } from '../../schemaRecord'
import { fieldAt } from '../model/dataPath'
import { addLine, applyLine, draftFieldsOf, draftOf, draftRows, moveRow, pathOfField, planRowMove, putBack, recordWithDraft, removedRows, removeRow, withSampleFields } from './schemaDraft'
import { idsByPath, list, object, pathsOf, text } from './schemaFixtures'
import { lineText, readLine } from './writtenNotation'
import type { SchemaRecord } from '../../schemaRecord'
import type { DataField } from '../model/types'
import type { SchemaDraft } from './schemaDraft'
import type { LineSettings } from './writtenNotation'

const NOW = '2026-01-01T00:00:00.000Z'

function schemaOf(fields: DataField[], ...samples: object[]): SchemaRecord {
   return { ...newSchemaRecord('one', 'One', NOW), draft: fields, samples: samples.map((sample, index) => ({ id: `sample-${index}`, name: 'Sample', json: JSON.stringify(sample) })), activeSample: samples.length === 0 ? undefined : 'sample-0' }
}

function read(line: string, listAround: string | null = null): LineSettings {
   const reading = readLine(line, { takenNames: new Set(), listAround })
   if (reading.status !== 'read') throw new Error(line)
   return reading.settings
}

/** The draft after the line of a field was rewritten. */
function rewritten(draft: SchemaDraft, id: string, line: string): SchemaDraft | null {
   const row = draftRows(draft).find(candidate => candidate.id === id)!
   const before = read(lineText(row.field, { depth: row.depth, isOptional: !row.isRequired, listAround: row.listAround }), row.listAround)
   return applyLine(draft, id, before, read(line, row.listAround))
}

function fieldOf(draft: SchemaDraft, id: string): DataField {
   return fieldAt(draftFieldsOf(draft), pathOfField(draftFieldsOf(draft), id)!)!
}

function sampleOf(draft: SchemaDraft): unknown {
   return JSON.parse(draft.document.press!.samples[0].json)
}

describe('a schema opened as a draft', () => {
   it('goes back into its record unchanged', () => {
      const record = invoiceSchema()
      expect(recordWithDraft(record, draftOf(record))).toEqual(record)
      const empty = newSchemaRecord('one', '', NOW)
      expect(recordWithDraft(empty, draftOf(empty))).toEqual(empty)
   })
})

describe('a line of the draft', () => {
   const start = draftOf(schemaOf([text('number'), object('client', text('name')), list('lines', text('label'))], { number: 'A1', client: { name: 'Ann' }, lines: [{ label: 'x' }, { label: 'y' }] }))

   it('renames the field, its samples and nothing else, under the same id', () => {
      const next = rewritten(start, 'client', 'customer  object')!
      expect(idsByPath(draftFieldsOf(next))).toEqual({ number: 'number', customer: 'client', 'customer.name': 'name', lines: 'lines', 'lines[].label': 'label' })
      expect(sampleOf(next)).toEqual({ number: 'A1', customer: { name: 'Ann' }, lines: [{ label: 'x' }, { label: 'y' }] })
   })

   it('is refused under a name a sample already holds', () => {
      const leftOver = removeRow(start, 'number')
      expect(rewritten(leftOver, 'client', 'number  object')).toBeNull()
   })

   it('writes whether a value may be missing only where the samples say otherwise', () => {
      expect(fieldOf(rewritten(start, 'number', 'number  string  # note')!, 'number').required).toBeUndefined()
      expect(fieldOf(rewritten(start, 'number', 'number?  string')!, 'number').required).toBe(false)
      const once = rewritten(start, 'number', 'number?  string')!
      expect(fieldOf(rewritten(once, 'number', 'number  string')!, 'number').required).toBe(true)
   })

   it('is a new field that says what it was written as', () => {
      const optional = addLine(start, 'client', 1, 'email', read('email?  string'))
      expect(fieldOf(optional, 'email')).toEqual({ key: 'email', type: 'string', schemaFieldId: 'email' })
      // The samples lack it, so without its mark it has to say it is required.
      const required = addLine(start, 'client', 1, 'email', read('email  string'))
      expect(fieldOf(required, 'email').required).toBe(true)
      const nested = addLine(start, 'lines', 1, 'sub', read('sub[]?  same as lines', 'lines'))
      expect(fieldOf(nested, 'sub')).toMatchObject({ type: 'array', itemType: 'object', recursive: true, schemaFieldId: 'sub' })
      expect(draftRows(nested).find(row => row.id === 'sub')).toMatchObject({ depth: 1, listAround: 'lines' })
   })

   it('moves with its samples and keeps its id', () => {
      const next = moveRow(start, 'number', 'client', 1)
      expect(pathOfField(draftFieldsOf(next), 'number')).toBe('client.number')
      expect(sampleOf(next)).toMatchObject({ client: { name: 'Ann', number: 'A1' } })
      expect(planRowMove(start, 'client', 'client', 0)?.problem).toEqual({ kind: 'self' })
      expect(moveRow(start, 'client', 'client', 0)).toBe(start)
   })
})

describe('a field gone since the saved version', () => {
   const published = [text('one'), text('two'), text('three'), object('group', text('a'), text('b'), object('inner', text('c')))]

   it('stands after its old neighbour, while the field it sat in is there', () => {
      let draft = draftOf(schemaOf(published))
      draft = removeRow(removeRow(draft, 'two'), 'a')
      expect(removedRows(published, draftFieldsOf(draft)).map(row => [row.field.schemaFieldId, row.parentId, row.index])).toEqual([['two', null, 1], ['a', 'group', 0]])
      expect(removedRows(published, draftFieldsOf(removeRow(draft, 'group'))).map(row => row.field.schemaFieldId)).toEqual(['two', 'group'])
   })

   it('comes back where it was, with the fields that did not go elsewhere', () => {
      const moved = moveRow(draftOf(schemaOf(published)), 'b', null, 0)
      const gone = removeRow(moved, 'group')
      const back = putBack(gone, 'group', published)
      expect(pathsOf(draftFieldsOf(back))).toEqual(['b', 'one', 'two', 'three', 'group', 'group.a', 'group.inner', 'group.inner.c'])
      expect(idsByPath(draftFieldsOf(back))['group.inner.c']).toBe('c')
      expect(putBack(back, 'group', published)).toBe(back)
   })

   it('takes a number when its name was given away', () => {
      const gone = removeRow(draftOf(schemaOf(published)), 'two')
      const taken = addLine(gone, null, 0, 'new', read('two  number'))
      expect(pathOfField(draftFieldsOf(putBack(taken, 'two', published)), 'two')).toBe('two_2')
   })
})

describe('the fields read from a sample', () => {
   it('come each with an id of their own', () => {
      let count = 0
      const draft = withSampleFields(draftOf(schemaOf([])), { id: 'first', name: 'First', json: '{ "total": 3, "client": { "name": "Ann" } }' }, () => `new-${++count}`)
      expect(pathsOf(draftFieldsOf(draft))).toEqual(['total', 'client', 'client.name'])
      expect(new Set(Object.values(idsByPath(draftFieldsOf(draft)))).size).toBe(3)
      expect(Object.values(idsByPath(draftFieldsOf(draft))).every(id => id?.startsWith('new-'))).toBe(true)
      expect(draft.document.press!.activeSample).toBe('first')
      expect(withSampleFields(draft, { id: 'second', name: 'Second', json: '[1]' }, () => '')).toBe(draft)
   })
})
