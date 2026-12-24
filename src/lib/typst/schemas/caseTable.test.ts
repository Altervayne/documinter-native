import { describe, expect, it } from 'vitest'

import { fitsType, presenceOf, readCell, caseAnswer, valuesIn, writeCase } from './caseTable'
import { draftRows } from './schemaDraft'
import { pressOf } from '../model/pressLayer'

import type { CaseCell, PrintCase } from './caseTable'
import type { DataField, TypstDocument } from '../model/types'

const print: PrintCase = (_field, value) => String(value)

const FIELDS: DataField[] = [
   { key: 'due', type: 'date', schemaFieldId: 'due' },
   { key: 'note', type: 'string', schemaFieldId: 'note' },
   { key: 'client', type: 'object', schemaFieldId: 'client', fields: [{ key: 'name', type: 'string', schemaFieldId: 'name' }] },
   { key: 'lines', type: 'array', itemType: 'object', schemaFieldId: 'lines', fields: [
      { key: 'label', type: 'string', schemaFieldId: 'label' },
      { key: 'price', type: 'number', schemaFieldId: 'price' },
      { key: 'parts', type: 'array', itemType: 'object', recursive: true, schemaFieldId: 'parts' },
   ] },
   { key: 'tags', type: 'array', itemType: 'string', schemaFieldId: 'tags' },
]

function documentOf(samples: object[]): TypstDocument {
   return { styles: { base: 'plain' }, masters: [], flow: [], assets: {}, press: { fields: FIELDS, samples: samples.map((sample, index) => ({ id: `s${index}`, name: `S${index}`, json: JSON.stringify(sample) })) } }
}

function cellOf(id: string, sample: object): CaseCell {
   const rows = new Map(draftRows({ document: documentOf([sample]), cards: {}, placed: [] }).map(row => [row.id, row]))
   return readCell(rows, rows.get(id)!, sample as never, print)
}

describe('presence', () => {
   it('counts a missing key, null, empty text and an empty list of values as empty', () => {
      for (const sample of [{}, { note: null }, { note: '' }]) expect(cellOf('note', sample)).toEqual({ kind: 'empty' })
      expect(cellOf('tags', { tags: [] })).toEqual({ kind: 'empty' })
      expect(cellOf('name', {})).toEqual({ kind: 'empty' })
      expect(cellOf('name', { client: null })).toEqual({ kind: 'empty' })
   })

   it('asks nothing of a sample for an object, or for a field of a list without items', () => {
      expect(cellOf('client', { client: {} })).toEqual({ kind: 'none' })
      expect(cellOf('label', { lines: [] })).toEqual({ kind: 'none' })
      expect(cellOf('label', { lines: [{}, {}] })).toEqual({ kind: 'empty' })
      expect(presenceOf([{ kind: 'none' }, { kind: 'empty' }, { kind: 'wrong', value: 'x' }, { kind: 'items', count: 0 }])).toEqual({ asked: 3, without: [1], wrong: 1 })
   })

   it('counts a field once, a misfit before a gap', () => {
      expect(caseAnswer([{ asked: 2, without: [0], wrong: 1 }, { asked: 2, without: [1], wrong: 0 }, { asked: 2, without: [], wrong: 0 }])).toEqual({ gaps: 1, misfits: 1 })
   })
})

describe('summaries', () => {
   it('counts the items of a list', () => {
      expect(cellOf('lines', {})).toEqual({ kind: 'items', count: 0 })
      expect(cellOf('lines', { lines: [{}, {}] })).toEqual({ kind: 'items', count: 2 })
   })

   it('gives numbers as a range, text as the longest, and says how many items are filled', () => {
      const lines = [{ label: 'Sign', price: 620 }, { label: 'Window lettering', price: 1.45 }, {}]
      expect(cellOf('price', { lines })).toMatchObject({ kind: 'value', text: '1.45', end: '620', isLongest: false, partial: { filled: 2, total: 3 } })
      expect(cellOf('label', { lines })).toMatchObject({ kind: 'value', text: 'Window lettering', isLongest: true })
      expect(cellOf('price', { lines: [{ price: 2 }, { price: 2 }] })).toMatchObject({ text: '2', end: null, partial: null })
   })

   it('reads the items a list repeats inside itself', () => {
      const sample = { lines: [{ price: 1, parts: [{ price: 9, parts: [{ price: 4 }] }] }, { price: 2 }] }
      expect(cellOf('price', sample)).toMatchObject({ text: '1', end: '9' })
      expect(cellOf('parts', sample)).toEqual({ kind: 'within', count: 2 })
   })
})

describe('misfits', () => {
   it('gives back a value the type does not hold, from any item', () => {
      expect(cellOf('due', { due: 'end of January' })).toEqual({ kind: 'wrong', value: 'end of January' })
      expect(cellOf('price', { lines: [{ price: 1 }, { price: 'free' }] })).toEqual({ kind: 'wrong', value: 'free' })
      expect(cellOf('tags', { tags: ['a', 3] })).toEqual({ kind: 'wrong', value: ['a', 3] })
      expect(fitsType('', 'number')).toBe(true)
      expect(fitsType('4821', 'number')).toBe(false)
   })
})

describe('writing a case', () => {
   const rowsOf = (document: TypstDocument) => new Map(draftRows({ document, cards: {}, placed: [] }).map(row => [row.id, row]))

   it('writes one sample and leaves the others byte for byte', () => {
      const document = documentOf([{ note: 'a' }, { note: 'b' }])
      const [first, second] = pressOf(document).samples
      const written = pressOf(writeCase(document, second, ['note'], '"c"')).samples
      expect(written[0]).toBe(first)
      expect(written[1].json).toBe('{"note":"c"}')
   })

   it('makes the objects missing on the way, and the sample that is not there', () => {
      const document = documentOf([])
      const written = writeCase(document, { id: 'new', name: 'First', json: '{}' }, ['client', 'name'], '"Ortel"')
      const [sample] = pressOf(written).samples
      expect(JSON.parse(sample.json)).toEqual({ client: { name: 'Ortel' } })
      const rows = rowsOf(written)
      expect(valuesIn(rows, rows.get('name')!, JSON.parse(sample.json)).values).toEqual(['Ortel'])
   })
})
