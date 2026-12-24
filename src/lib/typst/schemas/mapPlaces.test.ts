import { describe, expect, it } from 'vitest'
import { newSchemaRecord } from '../../schemaRecord'
import { cardBoxes, mapCards } from './mapLayout'
import { giveWay, growCard, moveToNewCard, pinCards, placeCards, settleCards, tidyCards } from './mapPlaces'
import { addPlainRow, draftFieldsOf, draftOf, removeRow } from './schemaDraft'
import { list, object, text } from './schemaFixtures'
import type { DataField } from '../model/types'
import type { MapBox } from './mapLayout'
import type { SchemaDraft } from './schemaDraft'

const SETTINGS = { folded: [], published: [] }

function draftWith(...fields: DataField[]): SchemaDraft {
   return draftOf({ ...newSchemaRecord('schema', 'Invoice', '2026-01-01'), draft: fields })
}

const invoice = (): SchemaDraft => draftWith(text('number'), object('client', text('name')), object('seller', text('siret')), list('lines', text('label')))

const card = (x: number, y: number, height: number): MapBox => ({ x, y, width: 288, height })

describe('giveWay', () => {
   it('sends the cards under a grown one down, each as far as it has to go', () => {
      const boxes = giveWay(new Map([['grown', card(0, 0, 160)], ['near', card(0, 130, 100)], ['next', card(20, 260, 100)], ['far', card(0, 900, 100)], ['beside', card(400, 130, 100)]]), [], 'grown', 100)
      expect([...boxes].map(([id, { y }]) => [id, y])).toEqual([['grown', 0], ['near', 190], ['next', 320], ['far', 900], ['beside', 130]])
   })

   it('leaves a placed card where it is and goes past it', () => {
      const boxes = giveWay(new Map([['grown', card(0, 0, 160)], ['near', card(0, 130, 100)], ['kept', card(0, 280, 100)]]), ['kept'], 'grown', 100)
      expect(boxes.get('kept')!.y).toBe(280)
      expect(boxes.get('near')!.y).toBe(410)
   })
})

describe('settleCards', () => {
   it('writes no place while the layout does it all', () => {
      const before = invoice()
      expect(settleCards(before, removeRow(before, 'number'), SETTINGS).cards).toEqual({})
   })

   it('places a new card beside its parent and forgets the one that is gone', () => {
      const before = placeCards(pinCards(invoice(), SETTINGS), new Map([['client', { x: 500, y: 40 }]]))
      const grown = settleCards(before, growCard(before, { id: 'bank', key: 'bank', parentId: 'client', at: null }), SETTINGS)
      expect(grown.cards.bank.x).toBe(500 + 288 + 84)
      expect(grown.placed).toEqual(['client'])
      const gone = settleCards(grown, removeRow(grown, 'client'), SETTINGS)
      expect(Object.keys(gone.cards).sort()).toEqual(['lines', 'root', 'seller'])
      expect(gone.placed).toEqual([])
   })

   it('makes room when a card grows, except before a card placed by hand', () => {
      const fields = [object('client', ...Array.from({ length: 4 }, (_, index) => text(`name${index}`))), object('seller', text('siret'))]
      const before = pinCards(draftWith(...fields), SETTINGS)
      const client = draftFieldsOf(before)[0]
      const longer = { ...before, document: { ...before.document, press: { ...before.document.press!, fields: [{ ...client, fields: [...client.fields!, text('phone')] }, fields[1]] } } }
      expect(settleCards(before, longer, SETTINGS).cards.seller.y).toBe(before.cards.seller.y + 27)
      const held = { ...before, placed: ['seller'] }
      expect(settleCards(held, { ...longer, placed: held.placed }, SETTINGS).cards.seller).toEqual(before.cards.seller)
   })

   it('lays out whole what is read into an empty schema', () => {
      const blank = pinCards(draftWith(), SETTINGS)
      expect(settleCards(blank, { ...invoice(), cards: blank.cards }, SETTINGS).cards).toEqual({})
   })

   it('returns the draft itself when no card has to move', () => {
      const pinned = pinCards(invoice(), SETTINGS)
      expect(settleCards(pinned, pinned, SETTINGS)).toBe(pinned)
      const added = addPlainRow(pinned, 'due', 'due')
      expect(settleCards(pinned, added, SETTINGS)).toBe(added)
   })
})

describe('the cards of a draft', () => {
   it('are pinned where the layout has them', () => {
      const draft = invoice()
      const pinned = pinCards(draft, SETTINGS)
      const boxes = cardBoxes(mapCards(draftFieldsOf(draft), []), {})
      expect(Object.keys(pinned.cards).sort()).toEqual(['client', 'lines', 'root', 'seller'])
      expect(pinned.cards.lines).toEqual({ x: boxes.get('lines')!.x, y: boxes.get('lines')!.y })
      expect(pinCards(pinned, SETTINGS)).toBe(pinned)
   })

   it('are laid out again by a tidy, and none counts as placed', () => {
      const pinned = pinCards(invoice(), SETTINGS)
      const moved = placeCards(pinned, new Map([['client', { x: -900, y: 12 }]]))
      expect(moved.placed).toEqual(['client'])
      expect(placeCards(pinned, new Map([['client', pinned.cards.client]]))).toBe(pinned)
      expect(tidyCards(moved, SETTINGS)).toMatchObject({ cards: pinned.cards, placed: [] })
      expect(tidyCards(pinned, SETTINGS)).toBe(pinned)
   })

   it('take a field into a new object where it was dropped', () => {
      const pinned = pinCards(invoice(), SETTINGS)
      const moved = moveToNewCard(pinned, 'name', { id: 'bank', key: 'bank', parentId: 'client', at: { x: 700, y: 60 } })
      expect(draftFieldsOf(moved)[1].fields).toMatchObject([{ key: 'bank', type: 'object', fields: [{ key: 'name' }] }])
      expect(moved.cards.bank).toEqual({ x: 700, y: 60 })
      expect(moveToNewCard(pinned, 'nobody', { id: 'bank', key: 'bank', parentId: 'client', at: null })).toBe(pinned)
   })
})
