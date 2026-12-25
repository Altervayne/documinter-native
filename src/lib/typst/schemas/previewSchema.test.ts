import { describe, expect, it } from 'vitest'

import { cardHeight } from './mapLayout'
import { matchFields } from './matchFields'
import { nextPreviewRow, previewSchema } from './previewSchema'
import { list, object, text } from './schemaFixtures'

import type { DataField } from '../model/types'
import type { FieldMatchKind } from './matchFields'
import type { SchemaPreview } from './previewSchema'

const unplaced = { cards: {}, placed: [] }
const own = (key: string, more: Partial<DataField> = {}): DataField => ({ key, type: 'string', ...more })

function preview(mine: DataField[], theirs: DataField[]): SchemaPreview {
   return previewSchema(matchFields(mine, theirs), { published: theirs, ...unplaced })
}
function kinds({ rows }: SchemaPreview): Record<string, FieldMatchKind | null> {
   return Object.fromEntries(rows.map(row => [row.path, row.kind]))
}

describe('previewSchema', () => {
   it('gives each field its kind and counts what the button will add', () => {
      const shown = preview(
         [own('number'), own('issued'), own('deposit'), own('client', { type: 'object', fields: [own('name')] })],
         [text('number'), text('issued', 'issued', { type: 'date' }), text('due'), object('client', text('name'), text('vat'))],
      )
      expect(kinds(shown)).toEqual({ number: 'same', issued: 'kept', due: 'added', deposit: 'own', client: 'same', 'client.name': 'same', 'client.vat': 'added' })
      expect(shown.counts).toEqual({ same: 3, kept: 1, added: 2, own: 1, leftOut: 0 })
      expect(shown.rows.find(row => row.path === 'issued')).toMatchObject({ field: { type: 'string' }, theirs: { type: 'date' } })
   })

   it('hangs the fields left out under the one that keeps its type, and does not count them as added', () => {
      const shown = preview([own('client')], [object('client', text('name'), object('address', text('street')))])
      expect(shown.counts).toEqual({ same: 0, kept: 1, added: 0, own: 0, leftOut: 3 })
      expect([...shown.leftOutIds]).toEqual(['client'])
      const card = shown.cards.find(({ id }) => id === 'client')
      expect(card?.fields.map(field => field.key)).toEqual(['name', 'address'])
      // The row itself still shows the document's type.
      expect(shown.rows.find(row => row.path === 'client')?.field.type).toBe('string')
      expect(shown.rows.find(row => row.path === 'client.address.street')?.kind).toBe('leftOut')
   })

   it('shows the fields left out beside the document\'s own when an object meets a list', () => {
      const shown = preview([own('lines', { type: 'object', fields: [own('name')] })], [list('lines', text('name', 'name'))])
      expect(kinds(shown)).toEqual({ lines: 'kept', 'lines.name': 'own', 'lines[].name': 'leftOut' })
      expect(shown.leftOutIds.size).toBe(0)
      expect(shown.cards.find(({ id }) => id === 'lines')?.fields).toHaveLength(2)
   })

   it('is the schema alone when nothing is compared', () => {
      const published = [text('number'), list('lines', text('name'))]
      const shown = previewSchema(null, { published, ...unplaced })
      expect(shown.rows.every(row => row.kind === null)).toBe(true)
      expect(shown.cards.map(({ id }) => id)).toEqual(['root', 'lines'])
   })

   it('moves the cards under one that grew by the document\'s own fields', () => {
      const theirs = [object('first', text('a')), object('second', text('b'))]
      const cards = { root: { x: 0, y: 0 }, first: { x: 400, y: 0 }, second: { x: 400, y: 110 } }
      const mine = [own('first', { type: 'object', fields: [own('one'), own('two'), own('three'), own('four')] })]
      const shown = previewSchema(matchFields(mine, theirs), { published: theirs, cards, placed: [] })
      const first = shown.cards.find(({ id }) => id === 'first')!
      expect(shown.boxes.get('first')).toMatchObject({ x: 400, y: 0 })
      expect(shown.boxes.get('second')!.y).toBeGreaterThanOrEqual(cardHeight(first))
   })
})

describe('nextPreviewRow', () => {
   const { rows } = preview([], [text('number'), object('client', text('name')), text('total')])
   const go = (from: string | null, key: Parameters<typeof nextPreviewRow>[2]): string | undefined => nextPreviewRow(rows, from, key)?.id

   it('starts on the first field, walks a level, and goes into a field and out of it', () => {
      expect(go(null, 'ArrowUp')).toBe('number')
      expect(go('number', 'ArrowDown')).toBe('client')
      expect(go('client', 'ArrowDown')).toBe('total')
      expect(go('client', 'ArrowRight')).toBe('name')
      expect(go('name', 'ArrowLeft')).toBe('client')
      expect(go('total', 'ArrowDown')).toBe('total')
      expect(go('number', 'ArrowRight')).toBe('number')
   })
})
