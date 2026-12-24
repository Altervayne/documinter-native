/*
 * What an edit does to the places of the cards. Until a card is moved or an edit is made on the map, a schema holds no
 * place and its cards stand where the layout puts them. From then on every card on screen has a place, a new one
 * stands beside its parent, and the cards under one that grew give way, save those the writer placed.
 */

// -- Utils Imports --
import { ROOT_CARD_ID } from '../../schemaRecord'
import { schemaIdsOf } from './fieldIds'
import { CARD_GAP, cardBoxes, cardHeight, layOutCards, mapCards } from './mapLayout'
import { appendRow, draftFieldsOf, moveRow } from './schemaDraft'

// -- Type Imports --
import type { SchemaRecord } from '../../schemaRecord'
import type { MapBox, MapCard, MapPoint } from './mapLayout'
import type { SchemaDraft } from './schemaDraft'

/** What the cards depend on beside the draft. */
export type MapSettings = Pick<SchemaRecord, 'folded' | 'published'>

type Places = Record<string, MapPoint>

function draftCards(draft: SchemaDraft, { folded, published }: MapSettings): MapCard[] {
   return mapCards(draftFieldsOf(draft), folded, published)
}

function placesOf(boxes: ReadonlyMap<string, MapBox>): Places {
   return Object.fromEntries([...boxes].map(([id, { x, y }]) => [id, { x, y }]))
}

function hasPlaces(draft: SchemaDraft): boolean {
   return Object.hasOwn(draft.cards, ROOT_CARD_ID)
}

function isSamePlaces(first: Places, second: Places): boolean {
   const ids = Object.keys(first)
   return ids.length === Object.keys(second).length && ids.every(id => Object.hasOwn(second, id) && first[id].x === second[id].x && first[id].y === second[id].y)
}

/** The boxes once the card `id` has grown from `heightBefore`: those under it that the writer never placed go down, and
 *  so on down the column, around the ones that stay. */
export function giveWay(boxes: ReadonlyMap<string, MapBox>, placed: readonly string[], id: string, heightBefore: number): Map<string, MapBox> {
   const next = new Map(boxes)
   const grown = boxes.get(id)
   if (grown === undefined) return next
   const isOver = (box: MapBox): boolean => box.x < grown.x + grown.width && box.x + box.width > grown.x
   const inColumn = [...boxes].filter(([otherId, box]) => otherId !== id && isOver(box)).sort(([, first], [, second]) => first.y - second.y)
   const staying = inColumn.filter(([otherId]) => placed.includes(otherId)).map(([, box]) => box)
   const below = inColumn.filter(([otherId, box]) => !placed.includes(otherId) && box.y >= grown.y + heightBefore - 1)
   let floor = grown.y + grown.height + CARD_GAP.down
   for (const [otherId, box] of below) {
      if (box.y >= floor) break
      for (const other of staying) if (other.y < floor + box.height && other.y + other.height > floor) floor = other.y + other.height + CARD_GAP.down
      next.set(otherId, { ...box, y: Math.round(floor) })
      floor += box.height + CARD_GAP.down
   }
   return next
}

/** The draft with a place for every card on screen, where it stands now. */
export function pinCards(draft: SchemaDraft, settings: MapSettings): SchemaDraft {
   const cards = { ...draft.cards, ...placesOf(cardBoxes(draftCards(draft, settings), draft.cards)) }
   return isSamePlaces(cards, draft.cards) ? draft : { ...draft, cards }
}

/** An edited draft whose cards have made room for each other. Without a place in it the layout still does it all. */
export function settleCards(before: SchemaDraft, next: SchemaDraft, settings: MapSettings): SchemaDraft {
   if (!hasPlaces(next)) return next
   // Fields read into a schema that held none are laid out whole.
   if (draftFieldsOf(before).length === 0 && next.placed.length === 0) return { ...next, cards: {} }
   const heights = new Map(draftCards(before, settings).map(card => [card.id, cardHeight(card)]))
   const cards = draftCards(next, settings)
   let boxes = cardBoxes(cards, next.cards)
   for (const { id } of cards) {
      const heightBefore = heights.get(id)
      if (heightBefore !== undefined && boxes.get(id)!.height > heightBefore) boxes = giveWay(boxes, next.placed, id, heightBefore)
   }
   const ids = new Set([ROOT_CARD_ID, ...schemaIdsOf(draftFieldsOf(next))])
   const places = Object.fromEntries(Object.entries({ ...next.cards, ...placesOf(boxes) }).filter(([id]) => ids.has(id)))
   const placed = next.placed.filter(id => ids.has(id))
   const isSame = isSamePlaces(places, next.cards) && placed.length === next.placed.length
   return isSame ? next : { ...next, cards: places, placed }
}

/** Cards put where the writer left them. Left where they were, they change nothing. */
export function placeCards(draft: SchemaDraft, places: ReadonlyMap<string, MapPoint>): SchemaDraft {
   if ([...places].every(([id, { x, y }]) => draft.cards[id]?.x === x && draft.cards[id].y === y)) return draft
   return { ...draft, cards: { ...draft.cards, ...Object.fromEntries(places) }, placed: [...new Set([...draft.placed, ...places.keys()])] }
}

/** Every card laid out again, none counting as placed. */
export function tidyCards(draft: SchemaDraft, settings: MapSettings): SchemaDraft {
   const cards = Object.fromEntries(layOutCards(draftCards(draft, settings)))
   return isSamePlaces(cards, draft.cards) && draft.placed.length === 0 ? draft : { ...draft, cards, placed: [] }
}

export interface NewCard {
   /** The id and the name the object takes, both the caller's. */
   id:       string
   key:      string
   /** The card it hangs from. */
   parentId: string | null
   /** Beside its parent without one. */
   at:       MapPoint | null
}

/** A new object at the end of a card, on a card of its own. */
export function growCard(draft: SchemaDraft, { id, key, parentId, at }: NewCard): SchemaDraft {
   const added = appendRow(draft, parentId, { key, type: 'object', schemaFieldId: id, fields: [] })
   return added === draft || at === null ? added : placeCards(added, new Map([[id, at]]))
}

/** A field moved into a new object, on a card of its own. */
export function moveToNewCard(draft: SchemaDraft, fieldId: string, card: NewCard): SchemaDraft {
   const grown = growCard(draft, card)
   const moved = grown === draft ? draft : moveRow(grown, fieldId, card.id, 0)
   return moved === grown ? draft : moved
}
