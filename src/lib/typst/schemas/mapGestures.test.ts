import { describe, expect, it } from 'vitest'
import { newSchemaRecord } from '../../schemaRecord'
import { boxBetween, cardAt, cardsIn, edgePull, landingAt, moveRefusals, snapCards } from './mapGestures'
import { mapCards } from './mapLayout'
import { draftFieldsOf, draftOf } from './schemaDraft'
import { list, object, text } from './schemaFixtures'
import type { DataField, DataSample } from '../model/types'
import type { MapBox } from './mapLayout'
import type { SchemaDraft } from './schemaDraft'

const box = (x: number, y: number): MapBox => ({ x, y, width: 288, height: 100 })

function draftWith(fields: DataField[], samples: DataSample[] = []): SchemaDraft {
   return draftOf({ ...newSchemaRecord('schema', 'Invoice', '2026-01-01'), draft: fields, samples })
}

function refusalsOf(draft: SchemaDraft, id: string): Record<string, string> {
   const cards = mapCards(draftFieldsOf(draft), [])
   return Object.fromEntries([...moveRefusals(draft, id, cards)].map(([card, { problem }]) => [card, problem.kind]))
}

describe('moveRefusals', () => {
   const fields = [text('name'), object('client', { ...text('clientName'), key: 'name' }, object('address', text('city'))), list('lines', text('label'))]

   it('refuses a card that already has a field of the name', () => {
      expect(refusalsOf(draftWith(fields), 'name')).toEqual({ client: 'takenKey' })
      expect(refusalsOf(draftWith(fields), 'clientName')).toEqual({ root: 'takenKey' })
   })

   it('refuses an object its own card and the cards under it', () => {
      expect(refusalsOf(draftWith(fields), 'client')).toEqual({ client: 'self', address: 'self' })
   })

   it('refuses a card a sample holds something else for', () => {
      const sample = { id: 'sample', name: 'Lumen', json: '{ "client": { "label": "x" } }' }
      const draft = draftWith([text('label'), object('client', text('name'))], [sample])
      expect(refusalsOf(draft, 'label')).toEqual({ client: 'sampleConflict' })
   })

   it('lets a field into every other card, its own included', () => {
      expect(refusalsOf(draftWith(fields), 'label')).toEqual({})
   })
})

describe('what is under a pointer', () => {
   const boxes = new Map([['first', box(0, 0)], ['second', box(200, 50)]])

   it('is the card drawn over the others', () => {
      expect(cardAt(boxes, { x: 250, y: 60 }, null)).toBe('second')
      expect(cardAt(boxes, { x: 250, y: 60 }, 'first')).toBe('first')
      expect(cardAt(boxes, { x: 100, y: 60 }, 'second')).toBe('first')
      expect(cardAt(boxes, { x: 900, y: 60 }, null)).toBeNull()
   })

   it('is a place between two rows, or after the last', () => {
      const rows = [{ id: 'name', top: 43, height: 27 }, { id: 'open', top: 70, height: 200 }]
      expect(landingAt(rows, 50, 43)).toEqual({ index: 0, y: 43 })
      expect(landingAt(rows, 100, 43)).toEqual({ index: 1, y: 70 })
      expect(landingAt(rows, 260, 43)).toEqual({ index: 2, y: 270 })
      expect(landingAt([], 60, 43)).toEqual({ index: 0, y: 43 })
   })

   it('is every card a box touches, drawn from any corner', () => {
      expect(cardsIn(boxes, boxBetween({ x: 500, y: 200 }, { x: 480, y: 140 }))).toEqual(['second'])
      expect(cardsIn(boxes, boxBetween({ x: -10, y: -10 }, { x: 210, y: 60 }))).toEqual(['first', 'second'])
      expect(cardsIn(boxes, boxBetween({ x: 0, y: 300 }, { x: 10, y: 310 }))).toEqual([])
   })
})

describe('snapCards', () => {
   it.each([[0.5, 14], [1, 7], [2, 3.5]])('joins an edge within seven pixels on screen at a scale of %d', (scale, reach) => {
      const others = [box(0, 0)]
      expect(snapCards(box(reach - 0.5, 400), others, scale)).toMatchObject({ shift: { x: -(reach - 0.5), y: 0 } })
      expect(snapCards(box(reach + 0.5, 400), others, scale)).toMatchObject({ shift: { x: 0, y: 0 }, aligns: '' })
   })

   it('draws the line it joined past both cards', () => {
      expect(snapCards(box(3, 400), [box(0, 0)], 1).aligns).toContain('M0 -12V512')
   })

   it('makes a gap equal to one that is there', () => {
      const snap = snapCards({ ...box(0, 0), x: 703, y: 30 }, [{ ...box(0, 0), height: 160 }, { ...box(351, 7), height: 140 }], 1)
      expect(snap.shift.x).toBe(-1)
      expect(snap.gaps).not.toBe('')
   })
})

describe('edgePull', () => {
   it('pulls near an edge only, harder nearer to it', () => {
      expect(edgePull(400, 800)).toBe(0)
      expect(edgePull(29, 800)).toBe(1)
      expect(edgePull(-500, 800)).toBe(12)
      expect(edgePull(790, 800)).toBeLessThan(0)
   })
})
