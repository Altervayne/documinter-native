/*
 * Where the cards of a schema stand on its map: one card for the schema and one for each object and list of objects,
 * beside the card its field sits in. Pure, with the sizes counted from the rows, so a map can be placed and drawn small
 * without being shown. The writer's own places win; a card without one goes beside its parent, over nothing.
 */

// -- Utils Imports --
import { ROOT_CARD_ID } from '../../schemaRecord'
import { holdsFields } from '../model/pressFields'

// -- Type Imports --
import type { DataField } from '../model/types'

// #########
// # TYPES #
// #########

export interface MapPoint {
   x: number
   y: number
}

export interface MapBox extends MapPoint {
   width:  number
   height: number
}

export interface MapCard {
   /** The schema field id, ROOT_CARD_ID for the schema itself. */
   id:       string
   /** Null on the schema's own card. */
   parentId: string | null
   field:    DataField | null
   /** The row of the parent card the card hangs from. */
   row:      number
   fields:   readonly DataField[]
   isFolded: boolean
}

// #############
// # CONSTANTS #
// #############

export const CARD_WIDTH = 288
export const CARD_GAP = { across: 84, down: 30 }
export const CARD_HEAD_HEIGHT = 38
export const CARD_ROW_HEIGHT = 27
/** Above the first row, then under the last one. */
export const CARD_ROWS_PADDING = { top: 5, bottom: 7 }

/** The cards of the root stand on both of its sides once one column of them would be taller than this. */
const TALLEST_COLUMN = 900
/** Kept clear around a card that looks for a free place. */
const CLEARANCE = { across: 16, down: 20 }

// #########
// # CARDS #
// #########

/** The cards on screen, parents first. A folded card keeps its head and hides its rows and the cards under it. */
export function mapCards(fields: readonly DataField[], folded: readonly string[]): MapCard[] {
   const cards: MapCard[] = [{ id: ROOT_CARD_ID, parentId: null, field: null, row: 0, fields, isFolded: false }]
   function visit(level: readonly DataField[], parentId: string): void {
      level.forEach((field, row) => {
         const id = field.schemaFieldId
         if (id === undefined || !holdsFields(field) || field.recursive === true) return
         const isFolded = folded.includes(id)
         cards.push({ id, parentId, field, row, fields: field.fields ?? [], isFolded })
         if (!isFolded) visit(field.fields ?? [], id)
      })
   }
   visit(fields, ROOT_CARD_ID)
   return cards
}

export function cardHeight(card: MapCard): number {
   if (card.isFolded) return CARD_HEAD_HEIGHT
   return CARD_HEAD_HEIGHT + CARD_ROWS_PADDING.top + CARD_ROWS_PADDING.bottom + CARD_ROW_HEIGHT * Math.max(1, card.fields.length)
}

/** The top of a row under the card's own top. */
export function cardRowTop(row: number): number {
   return CARD_HEAD_HEIGHT + CARD_ROWS_PADDING.top + CARD_ROW_HEIGHT * row
}

// ##########
// # PLACES #
// ##########

/** Every card laid out: children beside their parent in the order of its fields, the root's on both of its sides once
 *  one column would be too tall. */
export function layOutCards(cards: readonly MapCard[]): Map<string, MapPoint> {
   const places = new Map<string, MapPoint>()
   const heights = new Map(cards.map(card => [card.id, cardHeight(card)]))
   const childrenOf = (id: string): string[] => cards.filter(card => card.parentId === id).map(card => card.id)
   const treeHeight = (id: string): number => Math.max(heights.get(id) ?? 0, columnHeight(childrenOf(id)))
   function columnHeight(ids: readonly string[]): number {
      return ids.reduce((sum, id) => sum + treeHeight(id), 0) + Math.max(0, ids.length - 1) * CARD_GAP.down
   }
   const step = CARD_WIDTH + CARD_GAP.across

   function placeColumn(ids: readonly string[], x: number, middle: number, side: 1 | -1): void {
      let top = middle - columnHeight(ids) / 2
      for (const id of ids) {
         const height = treeHeight(id)
         places.set(id, { x, y: Math.round(top + (height - (heights.get(id) ?? 0)) / 2) })
         placeColumn(childrenOf(id), x + side * step, top + height / 2, side)
         top += height + CARD_GAP.down
      }
   }

   const children = childrenOf(ROOT_CARD_ID)
   const middle = (heights.get(ROOT_CARD_ID) ?? 0) / 2
   const tallerSide = (split: number): number => Math.max(columnHeight(children.slice(0, split)), columnHeight(children.slice(split)))
   const split = columnHeight(children) <= TALLEST_COLUMN ? 0 : children.reduce((best, _id, index) => (tallerSide(index) < tallerSide(best) ? index : best), 0)
   places.set(ROOT_CARD_ID, { x: 0, y: 0 })
   placeColumn(children.slice(0, split), -step, middle, -1)
   placeColumn(children.slice(split), step, middle, 1)
   return places
}

/** A free place beside a card, level with it or as little below as it takes to cover nothing. */
export function placeBeside(parent: MapBox, height: number, taken: readonly MapBox[]): MapPoint {
   const x = parent.x + parent.width + CARD_GAP.across
   let y = parent.y
   const isCovered = (box: MapBox): boolean =>
      x < box.x + box.width + CLEARANCE.across && x + CARD_WIDTH > box.x - CLEARANCE.across &&
      y < box.y + box.height + CLEARANCE.down && y + height > box.y - CLEARANCE.down
   for (let hit = taken.find(isCovered); hit !== undefined; hit = taken.find(isCovered)) y = hit.y + hit.height + CARD_GAP.down
   return { x: Math.round(x), y: Math.round(y) }
}

/** The box of every card: where the writer left it, beside its parent for a card without a place, or laid out when the
 *  schema holds no place at all. */
export function cardBoxes(cards: readonly MapCard[], own: Readonly<Record<string, MapPoint>>): Map<string, MapBox> {
   const boxes = new Map<string, MapBox>()
   const place = (card: MapCard, at: MapPoint): void => {
      boxes.set(card.id, { x: at.x, y: at.y, width: CARD_WIDTH, height: cardHeight(card) })
   }
   if (!Object.hasOwn(own, ROOT_CARD_ID)) {
      const places = layOutCards(cards)
      for (const card of cards) place(card, places.get(card.id)!)
      return boxes
   }
   for (const card of cards) if (Object.hasOwn(own, card.id)) place(card, own[card.id])
   for (const card of cards) {
      if (boxes.has(card.id)) continue
      place(card, placeBeside(boxes.get(card.parentId!)!, cardHeight(card), [...boxes.values()]))
   }
   return boxes
}

// ###########
// # OUTLINE #
// ###########

export function boxAround(boxes: readonly MapBox[]): MapBox {
   const x = Math.min(...boxes.map(box => box.x))
   const y = Math.min(...boxes.map(box => box.y))
   return {
      x, y,
      width:  Math.max(...boxes.map(box => box.x + box.width)) - x,
      height: Math.max(...boxes.map(box => box.y + box.height)) - y,
   }
}

// A line leaves its row and reaches its card flat, this far at the least.
const LEAST_BEND = 28

/** The line from the row a card hangs from to the head of the card, as an SVG path. */
export function linePath(parent: MapBox, row: number, child: MapBox): string {
   const isRight = child.x + child.width / 2 >= parent.x + parent.width / 2
   const from = { x: isRight ? parent.x + parent.width : parent.x, y: parent.y + cardRowTop(row) + CARD_ROW_HEIGHT / 2 }
   const to = { x: isRight ? child.x : child.x + child.width, y: child.y + CARD_HEAD_HEIGHT / 2 }
   const bend = Math.max(LEAST_BEND, Math.abs(to.x - from.x) / 2) * (isRight ? 1 : -1)
   return `M${from.x} ${from.y} C${from.x + bend} ${from.y} ${to.x - bend} ${to.y} ${to.x} ${to.y}`
}
