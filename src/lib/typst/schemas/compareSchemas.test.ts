import { describe, expect, it } from 'vitest'

import { renameField, updateField } from '../model/pressFieldOperations'
import { compareSchemas } from './compareSchemas'
import { schemaDifferences } from './schemaDifferences'
import { following, linkTo, list, object, text } from './schemaFixtures'

import type { DataField } from '../model/types'

function kinds(before: DataField[], after: DataField[]): string[] {
   return compareSchemas(before, after).map(change => `${change.kind} ${change.before?.path ?? '-'} > ${change.after?.path ?? '-'}`)
}

describe('comparing two versions of a schema', () => {
   it('finds nothing between equal fields, whatever their order', () => {
      const fields = [text('a'), object('o', text('b'), text('c'))]
      expect(kinds(fields, [object('o', text('c'), text('b')), text('a')])).toEqual([])
   })

   it('tells every kind of change apart, in reading order', () => {
      const before = [text('gone'), text('name'), text('kind'), text('noted'), object('box', text('inside'))]
      const after = [text('name', 'title'), text('kind', 'kind', { type: 'number' }), text('noted', 'noted', { note: 'Why' }), object('box'), text('inside'), text('fresh')]
      expect(kinds(before, after)).toEqual([
         'added - > fresh', 'renamed name > title', 'moved box.inside > inside', 'retyped kind > kind', 'settings noted > noted', 'removed gone > -',
      ])
   })

   it('gives a field renamed and moved two changes', () => {
      expect(kinds([object('o', text('a'))], [object('o'), text('a', 'b')])).toEqual(['renamed o.a > b', 'moved o.a > b'])
   })

   it('says a field follows its parent, and does not move with it', () => {
      expect(kinds([object('o', object('p', text('a')))], [object('o'), object('p', text('a'))])).toEqual(['moved o.p > p'])
   })

   it('does not count settings a new type cannot carry', () => {
      const date = text('d', 'd', { type: 'date', format: 'shortDate' })
      expect(kinds([date], [text('d')])).toEqual(['retyped d > d'])
      expect(kinds([date], [text('d', 'd', { label: 'Day' })])).toEqual(['retyped d > d', 'settings d > d'])
   })

   it('reads the recursive flag as part of the type', () => {
      const child: DataField = { key: 'sub', type: 'array', itemType: 'object', schemaFieldId: 'sub', recursive: true }
      expect(kinds([list('l', { ...child, recursive: undefined, fields: [] })], [list('l', child)])).toEqual(['retyped l[].sub > l[].sub'])
   })
})

describe('where a document differs from the version it took', () => {
   const base = [text('a'), text('b'), object('o', text('c'))]

   it('counts names, places and types, and nothing else', () => {
      const document = following(base)
      expect(schemaDifferences(document)).toEqual([])
      const renamed = renameField(document, 'a', 'mine').document
      const retyped = updateField(renamed, 'b', { type: 'number', label: 'B' }).document
      expect(schemaDifferences(retyped).map(({ fieldId, kind }) => [fieldId, kind])).toEqual([['a', 'renamed'], ['b', 'retyped']])
      expect(schemaDifferences(updateField(document, 'a', { label: 'A' }).document)).toEqual([])
   })

   it('leaves out its own fields and those it no longer holds', () => {
      const document = following([text('a')])
      expect(schemaDifferences({ ...document, press: { ...document.press!, fields: [{ key: 'own', type: 'string' }], schema: linkTo(base) } })).toEqual([])
      expect(schemaDifferences({ ...document, press: undefined })).toEqual([])
   })
})
