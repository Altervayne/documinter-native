import { describe, expect, it } from 'vitest'

import { newSchemaRecord } from '../../schemaRecord'
import { firstChoice, pickerChoices } from './pickerChoices'
import { list, object, text } from './schemaFixtures'
import { markWords, searchSchemas, searchWords } from './searchSchemas'

import type { SchemaRecord } from '../../schemaRecord'
import type { DataField } from '../model/types'
import type { SchemaFollower } from './schemaLibrary'
import type { SchemaAnswer } from './searchSchemas'

function schema(name: string, published: DataField[], more: Partial<SchemaRecord> = {}): SchemaRecord {
   return { ...newSchemaRecord(name.toLowerCase(), name, '2026-12-01T00:00:00.000Z'), version: 1, revision: `${name}-1`, published, draft: published, ...more }
}
function follower(title: string): SchemaFollower {
   return { id: title, title, kind: 'document', version: 1, revision: 'one', uses: {} }
}

const invoice = schema('Invoice', [
   text('number', 'number', { note: 'Given by the accounts' }),
   text('issued', 'issued', { type: 'date', label: 'Date of issue' }),
   object('client', text('name'), text('vat', 'vatNumber')),
   list('lines', text('work')),
], { samples: [{ id: 'one', name: 'Usual', json: JSON.stringify({ client: { name: 'Brasserie Lumi\u00e8re' }, lines: [{ work: 'Menu' }, { work: 'Window' }], logo: 'data:image/png;base64,brasero' }) }] })
const statement = schema('Statement', [text('number'), object('client', text('name')), text('vat', 'vat')])
const quote = schema('Works quote', [text('client'), text('total', 'total', { type: 'number', format: 'percent' })])
const draft: SchemaRecord = { ...newSchemaRecord('delivery', 'Delivery note', '2026-12-01T00:00:00.000Z'), draft: [text('number')] }

const followers = new Map([['works quote', [follower('Quote D-208'), follower('Quote D-209')]], ['invoice', [follower('December')]]])
const typeWords = ({ type, format }: DataField): string[] => [type, ...(format === undefined ? [] : [format])]
const choices = (mine: DataField[] | null = null) => pickerChoices([draft, invoice, statement, quote], followers, mine, typeWords)

function found(query: string): { name: string; answer: SchemaAnswer }[] {
   return searchSchemas(choices(), query).map(({ schema: { name }, answer }) => ({ name, answer }))
}
const names = (query: string): string[] => found(query).map(({ name }) => name)

describe('the order of the schemas', () => {
   it('never offers a schema without a saved version, and puts the most used first with nothing to compare', () => {
      expect(names('')).toEqual(['Works quote', 'Invoice', 'Statement'])
   })

   it('puts the best fit first, against the size of both sides', () => {
      const mine: DataField[] = [{ key: 'number', type: 'string' }, { key: 'client', type: 'object', fields: [{ key: 'name', type: 'string' }] }]
      const ranked = searchSchemas(choices(mine), '')
      expect(ranked.map(({ schema: { name } }) => name)).toEqual(['Statement', 'Invoice', 'Works quote'])
      expect([...ranked[0].hereIds!]).toEqual(['number', 'client', 'name'])
   })

   it('shows first the best that can still be taken', () => {
      const results = choices()
      expect(firstChoice(results, 'invoice')?.schema.id).toBe('statement')
      expect(firstChoice(results.slice(0, 1), 'invoice')?.schema.id).toBe('invoice')
   })
})

describe('the search', () => {
   it('asks for every word, folds accents and case, and says the field', () => {
      expect(names('brasserie lumiere')).toEqual(['Invoice'])
      expect(names('brasserie barcode')).toEqual([])
      expect(found('LUMI\u00c8RE')[0].answer.reasons).toEqual([expect.objectContaining({ by: 'value', path: 'client.name', text: 'Brasserie Lumi\u00e8re' })])
   })

   it('puts names first, then one field with every word, then words found apart', () => {
      // "client" and "vat" sit in one path of Invoice and in two fields of Statement.
      expect(names('client vat')).toEqual(['Invoice', 'Statement'])
      const [first, second] = found('client vat')
      expect(first.answer).toMatchObject({ hits: ['vat'], closeness: 1, reasons: [{ by: 'path', path: 'client.vatNumber', more: 0 }] })
      expect(second.answer).toMatchObject({ closeness: 2, reasons: [{ path: 'client', more: 1 }, { path: 'vat', more: 0 }] })
      expect(names('quote')[0]).toBe('Works quote')
      expect(found('quote')[0].answer).toMatchObject({ closeness: 0, reasons: [] })
   })

   it('finds labels, notes, types from three letters, and the documents using a schema', () => {
      expect(found('date of issue')[0].answer.reasons[0]).toMatchObject({ by: 'label', text: 'Date of issue' })
      expect(found('accounts')[0].answer.reasons[0]).toMatchObject({ by: 'note', path: 'number' })
      expect(found('perc')[0].answer.reasons[0]).toMatchObject({ by: 'type', path: 'total' })
      expect(names('pe')).toEqual([])
      expect(found('december')[0].answer.reasons).toEqual([{ by: 'document', title: 'December', more: 0 }])
      expect(found('d-20')[0].answer.reasons).toEqual([{ by: 'document', title: 'Quote D-208', more: 1 }])
   })

   it('reads a list path with or without its marks, and no embedded image', () => {
      expect(names('lines.work')).toEqual(['Invoice'])
      expect(names('lines[].work')).toEqual(['Invoice'])
      expect(names('window')).toEqual(['Invoice'])
      expect(names('brasero')).toEqual([])
   })
})

describe('markWords', () => {
   it('marks each word where it stands in the text as written', () => {
      expect(markWords('client.vatNumber', searchWords('VAT client'))).toEqual([{ text: 'client', isFound: true }, { text: '.', isFound: false }, { text: 'vat', isFound: true }, { text: 'Number', isFound: false }])
      expect(markWords('\u0130\u00e9t\u00e9', searchWords('ete'))).toEqual([{ text: '\u0130', isFound: false }, { text: '\u00e9t\u00e9', isFound: true }])
   })
})
