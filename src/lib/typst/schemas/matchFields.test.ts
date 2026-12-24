import { describe, expect, it } from 'vitest'

import { matchFields, matchFit, takeSchema } from './matchFields'
import { planUpdate } from './planUpdate'
import { following, idsByPath, list, object, text, versionOf } from './schemaFixtures'

import type { DataField } from '../model/types'

function own(field: DataField): DataField {
   const { schemaFieldId: _id, ...rest } = field
   return field.fields === undefined ? rest : { ...rest, fields: field.fields.map(own) }
}

function kinds(mine: DataField[], theirs: DataField[]): Record<string, string> {
   return Object.fromEntries(matchFields(mine, theirs).rows.map(row => [row.path, row.kind]))
}

const THEIRS = [text('number'), object('client', text('name'), text('city')), text('total', 'total', { type: 'number' }), list('lines', text('label'))]

describe('matching a document with a schema', () => {
   it('gives a field both have the schema\'s id and changes nothing else', () => {
      const mine: DataField[] = [{ key: 'total', type: 'number', format: 'money', currency: 'EUR' }, { key: 'number', type: 'string', label: 'Mine' }]
      const { fields } = matchFields(mine, [text('number'), text('total', 'total', { type: 'number', label: 'Theirs' })])
      expect(fields).toEqual([{ ...mine[0], schemaFieldId: 'total' }, { ...mine[1], schemaFieldId: 'number' }])
   })

   it('tells what happens to each field', () => {
      const mine: DataField[] = [
         { key: 'number', type: 'string' }, { key: 'total', type: 'string' }, { key: 'project', type: 'string' },
         { key: 'client', type: 'object', fields: [{ key: 'name', type: 'string' }, { key: 'vat', type: 'string' }] },
      ]
      expect(kinds(mine, THEIRS)).toEqual({
         number: 'same', total: 'kept', project: 'own', client: 'same', 'client.name': 'same', 'client.vat': 'own', 'client.city': 'added',
         lines: 'added', 'lines[].label': 'added',
      })
      const { fields } = matchFields(mine, THEIRS)
      expect(idsByPath(fields)).toEqual({
         number: 'number', total: 'total', project: undefined, client: 'client', 'client.name': 'name', 'client.city': 'city', 'client.vat': undefined,
         lines: 'lines', 'lines[].label': 'label',
      })
      expect(fields.find(field => field.key === 'total')?.type).toBe('string')
   })

   it('leaves out a field whose parent has another type here', () => {
      const mine: DataField[] = [{ key: 'client', type: 'string' }, { key: 'lines', type: 'object', fields: [{ key: 'label', type: 'string' }] }]
      const { rows, fields } = matchFields(mine, THEIRS)
      expect(rows.filter(row => row.kind === 'leftOut').map(row => row.path)).toEqual(['client.name', 'client.city', 'lines[].label'])
      expect(idsByPath(fields)).toEqual({ client: 'client', lines: 'lines', 'lines.label': undefined, number: 'number', total: 'total' })
      expect(kinds(mine, THEIRS)['lines.label']).toBe('own')
   })

   it('drops the ids of a schema followed before, its fields staying', () => {
      const { fields } = matchFields([text('old-number', 'number'), text('old-extra', 'extra')], [text('number')])
      expect(idsByPath(fields)).toEqual({ number: 'number', extra: undefined })
   })

   it('measures the fit against the size of both', () => {
      const mine = THEIRS.map(own)
      expect(matchFit(matchFields(mine, THEIRS))).toBe(1)
      expect(matchFit(matchFields([], THEIRS))).toBe(0)
      expect(matchFit(matchFields([], []))).toBe(0)
      expect(matchFit(matchFields(mine, [text('number')]))).toBeCloseTo(2 / 8)
      // One left out counts in the schema's size and not among the shared.
      expect(matchFit(matchFields([{ key: 'client', type: 'string' }], [THEIRS[1]]))).toBe(0)
   })

   it('writes the link with what it draws, samples untouched, and leaves nothing to update', () => {
      const document = following([text('x', 'number')], { number: 'A-1' })
      const taken = takeSchema(document, { ...versionOf(THEIRS), id: 'other', name: 'Other' })
      expect(taken.press!.schema).toMatchObject({ id: 'other', revision: 'revision-2', base: THEIRS })
      expect(taken.press!.fields).toEqual(matchFields(document.press!.fields, THEIRS).fields)
      expect(taken.press!.samples).toEqual(document.press!.samples)
      expect(planUpdate(taken, { ...versionOf(THEIRS), id: 'other' }).rows).toEqual([])
   })
})
