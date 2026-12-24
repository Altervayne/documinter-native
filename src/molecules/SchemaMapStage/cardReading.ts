/*
 * The cards of a map as they are drawn: what kind each is, the lists that repeat another one, and the sizes the page
 * gave them.
 */

// -- Utils Imports --
import { ROOT_CARD_ID } from '../../lib/schemaRecord'

// -- Type Imports --
import type { CardRow } from '../../lib/typst/schemas/mapGestures'
import type { MapCard } from '../../lib/typst/schemas/mapLayout'

/** A list that repeats the one around it: the row it is, the card the row is in and the card it goes back to. */
export interface MapLoop {
   id:     string
   cardId: string
   target: string
}

export interface CardReading {
   element: HTMLElement
   width:   number
   height:  number
   /** With what is open in it. */
   reach:   number
   rows:    CardRow[]
}

/** What a card is, for its colors. */
export function cardKind({ id, field }: MapCard): 'root' | 'object' | 'list' {
   if (id === ROOT_CARD_ID) return 'root'
   return field?.type === 'array' ? 'list' : 'object'
}

/** The lists that repeat one around them, among the cards on screen. */
export function mapLoops(cards: readonly MapCard[]): MapLoop[] {
   const byId = new Map(cards.map(card => [card.id, card]))
   return cards.flatMap(card => (card.isFolded ? [] : card.fields).flatMap(field => {
      if (field.recursive !== true || field.schemaFieldId === undefined) return []
      let around: MapCard | undefined = card
      while (around !== undefined && around.field?.type !== 'array') around = around.parentId === null ? undefined : byId.get(around.parentId)
      return around === undefined ? [] : [{ id: field.schemaFieldId, cardId: card.id, target: around.id }]
   }))
}

/** The top of an element under the card's own. */
function topIn(card: HTMLElement, element: HTMLElement): number {
   let top = 0
   for (let node: Element | null = element; node instanceof HTMLElement && node !== card; node = node.offsetParent) top += node.offsetTop
   return top
}

/** Read as the page has it: its rows, and its height with and without what is open over the cards below. */
export function readCard(element: HTMLElement): CardReading {
   const rows = [...element.querySelectorAll<HTMLElement>('[data-map-row]')].map(row => ({ id: row.dataset.mapRow ?? '', top: topIn(element, row), height: row.offsetHeight }))
   const open = [...element.querySelectorAll<HTMLElement>('[data-map-open]')].reduce((height, part) => height + part.offsetHeight, 0)
   const reach = element.offsetHeight
   return { element, width: element.offsetWidth, height: reach - open, reach, rows }
}
