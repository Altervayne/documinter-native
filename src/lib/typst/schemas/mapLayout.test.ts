import { describe, expect, it } from 'vitest'
import { ROOT_CARD_ID } from '../../schemaRecord'
import { boxAround, cardBoxes, linePath, mapCards } from './mapLayout'
import { list, object, text } from './schemaFixtures'
import type { DataField } from '../model/types'
import type { MapBox } from './mapLayout'

function areApart(first: MapBox, second: MapBox): boolean {
   return first.x + first.width <= second.x || second.x + second.width <= first.x || first.y + first.height <= second.y || second.y + second.height <= first.y
}

function expectNoOverlap(boxes: Map<string, MapBox>): void {
   const all = [...boxes]
   all.forEach(([id, box], index) => {
      for (const [otherId, other] of all.slice(index + 1)) expect(areApart(box, other), `${id} over ${otherId}`).toBe(true)
   })
}

function texts(prefix: string, count: number): DataField[] {
   return Array.from({ length: count }, (_, index) => text(`${prefix}${index}`))
}

const ONE = [text('name')]
const EIGHT = [text('number'), text('issued'), object('client', text('name'), text('email')), list('lines', text('label'), text('price'))]
/** 63 fields in nine groups, two of them nested. */
const SIXTY_THREE = [
   ...texts('root', 6),
   ...Array.from({ length: 6 }, (_, index) => object(`group${index}`, ...texts(`group${index}-`, 6))),
   list('lines', ...texts('lines-', 5), object('product', ...texts('product-', 4), object('maker', ...texts('maker-', 3)))),
]

function countOf(fields: readonly DataField[]): number {
   return fields.reduce((count, field) => count + 1 + countOf(field.fields ?? []), 0)
}

describe('the cards of a schema', () => {
   it('are the schema, its objects and its lists of objects, parents first', () => {
      expect(mapCards(EIGHT, []).map(card => [card.id, card.parentId, card.row])).toEqual([[ROOT_CARD_ID, null, 0], ['client', ROOT_CARD_ID, 2], ['lines', ROOT_CARD_ID, 3]])
   })

   it('hide what is under a folded card', () => {
      const fields = [object('outer', object('inner', text('name')))]
      expect(mapCards(fields, ['outer']).map(card => card.id)).toEqual([ROOT_CARD_ID, 'outer'])
   })

   it('give no card to a list that repeats the list around it', () => {
      const fields = [list('lines', { key: 'sub', type: 'array', itemType: 'object', recursive: true, schemaFieldId: 'sub' })]
      expect(mapCards(fields, []).map(card => card.id)).toEqual([ROOT_CARD_ID, 'lines'])
   })
})

describe('the layout', () => {
   it('covers nothing for 1, 8 and 63 fields', () => {
      expect(countOf(SIXTY_THREE)).toBe(63)
      for (const fields of [ONE, EIGHT, SIXTY_THREE]) {
         const cards = mapCards(fields, [])
         const boxes = cardBoxes(cards, {})
         expect(boxes.size).toBe(cards.length)
         expectNoOverlap(boxes)
      }
   })

   it('stands on both sides of the root once one column is too tall', () => {
      const boxes = [...cardBoxes(mapCards(SIXTY_THREE, []), {}).values()]
      expect(boxes.some(box => box.x < 0)).toBe(true)
      expect(boxes.some(box => box.x > 0)).toBe(true)
      expect([...cardBoxes(mapCards(EIGHT, []), {}).values()].every(box => box.x >= 0)).toBe(true)
   })

   it('keeps the places the writer chose and puts a new card beside its parent, over nothing', () => {
      const own = { [ROOT_CARD_ID]: { x: 10, y: 20 }, client: { x: 382, y: 20 } }
      const boxes = cardBoxes(mapCards(EIGHT, []), own)
      expect(boxes.get(ROOT_CARD_ID)).toMatchObject({ x: 10, y: 20 })
      expect(boxes.get('client')).toMatchObject({ x: 382, y: 20 })
      expect(boxes.get('lines')!.x).toBe(382)
      expectNoOverlap(boxes)
   })

   it('draws the line from the row to the head, on the side the card stands', () => {
      const [root, client] = [...cardBoxes(mapCards(EIGHT, []), {}).values()]
      expect(linePath(root, 2, client)).toBe(`M288 ${root.y + 38 + 5 + 27 * 2.5} C330 ${root.y + 110.5} ${client.x - 42} ${client.y + 19} ${client.x} ${client.y + 19}`)
      expect(linePath(client, 0, root).startsWith(`M${client.x} `)).toBe(true)
      expect(boxAround([root, client])).toMatchObject({ x: 0, width: client.x + client.width })
   })
})
