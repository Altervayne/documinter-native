/*
 * What a pointer over the map means: the card and the place among its rows a field would land on, why it may not, the
 * cards a box takes, and what a moving card snaps to. Pure, in the units of the map: the scale turns a distance on
 * screen into one of them.
 */

// -- Utils Imports --
import { computeSpacingSnaps } from '../../diagram/align'
import { computeAlignmentSnaps } from '../../diagram/edit'
import { ROOT_CARD_ID } from '../../schemaRecord'
import { planRowMove } from './schemaDraft'

// -- Type Imports --
import type { MoveFieldProblem } from '../model/pressFieldMoves'
import type { DataPath } from '../model/types'
import type { MapBox, MapCard, MapPoint } from './mapLayout'
import type { SchemaDraft } from './schemaDraft'

/** A row as it stands in its card, under the card's own top. */
export interface CardRow {
   id:     string
   top:    number
   height: number
}

export interface MoveRefusal {
   problem:    MoveFieldProblem
   path:       DataPath
   parentPath: DataPath | null
}

export interface CardSnap {
   shift:  MapPoint
   /** SVG paths: the lines the cards share, and the gaps that are now equal. */
   aligns: string
   gaps:   string
}

/** How near a line has to be, in pixels on screen. */
export const SNAP_PIXELS = 7
/** A line of alignment runs this far past the cards it joins. */
const GUIDE_OVERSHOOT = 12
/** Half the length of the bars that close a gap. */
const GAP_BAR = 6

export function parentIdOf(cardId: string): string | null {
   return cardId === ROOT_CARD_ID ? null : cardId
}

/** Why the field may not go into each of the cards that refuse it, by card. */
export function moveRefusals(draft: SchemaDraft, fieldId: string, cards: readonly MapCard[]): Map<string, MoveRefusal> {
   const refusals = new Map<string, MoveRefusal>()
   for (const { id, fields } of cards) {
      const plan = planRowMove(draft, fieldId, parentIdOf(id), fields.length)
      if (plan !== null && plan.problem !== null) refusals.set(id, { problem: plan.problem, path: plan.path, parentPath: plan.parentPath })
   }
   return refusals
}

/** The card under a point: the one drawn on top, else the last drawn. */
export function cardAt(boxes: ReadonlyMap<string, MapBox>, point: MapPoint, topId: string | null): string | null {
   const under = [...boxes].filter(([, box]) => point.x >= box.x && point.x <= box.x + box.width && point.y >= box.y && point.y <= box.y + box.height).map(([id]) => id)
   return topId !== null && under.includes(topId) ? topId : under.at(-1) ?? null
}

/** Before which row a field lands, `y` counted under the card's top, and where the mark of the landing goes. */
export function landingAt(rows: readonly CardRow[], y: number, emptyTop: number): { index: number; y: number } {
   const next = rows.findIndex(row => y < row.top + row.height / 2)
   if (next !== -1) return { index: next, y: rows[next].top }
   const last = rows.at(-1)
   return { index: rows.length, y: last === undefined ? emptyTop : last.top + last.height }
}

/** The box between two corners, whichever way it was drawn. */
export function boxBetween(first: MapPoint, second: MapPoint): MapBox {
   return { x: Math.min(first.x, second.x), y: Math.min(first.y, second.y), width: Math.abs(first.x - second.x), height: Math.abs(first.y - second.y) }
}

/** The cards a box touches. */
export function cardsIn(boxes: ReadonlyMap<string, MapBox>, area: MapBox): string[] {
   return [...boxes].filter(([, box]) => box.x <= area.x + area.width && box.x + box.width >= area.x && box.y <= area.y + area.height && box.y + box.height >= area.y).map(([id]) => id)
}

/** What moving cards, taken as one box, snap to: the edges and middles of the others first, else a gap equal to one
 *  that is there. */
export function snapCards(moving: MapBox, others: readonly MapBox[], scale: number): CardSnap {
   const near = SNAP_PIXELS / scale
   const aligned = computeAlignmentSnaps(moving, [...others], near)
   const spaced = computeSpacingSnaps(moving, [...others], near)
   const x = aligned.snapX ?? spaced.snapX ?? moving.x
   const y = aligned.snapY ?? spaced.snapY ?? moving.y
   const aligns = aligned.guides.map(({ orientation, position, from, to }) => (orientation === 'vertical'
      ? `M${position} ${from - GUIDE_OVERSHOOT}V${to + GUIDE_OVERSHOOT}`
      : `M${from - GUIDE_OVERSHOOT} ${position}H${to + GUIDE_OVERSHOOT}`))
   const gaps = spaced.spacingBadges
      .filter(({ orientation }) => (orientation === 'horizontal' ? aligned.snapX : aligned.snapY) === undefined)
      .flatMap(({ orientation, segments }) => segments.map(({ start, end, cross }) => (orientation === 'horizontal'
         ? `M${start} ${cross}H${end}M${start} ${cross - GAP_BAR}v${GAP_BAR * 2}M${end} ${cross - GAP_BAR}v${GAP_BAR * 2}`
         : `M${cross} ${start}V${end}M${cross - GAP_BAR} ${start}h${GAP_BAR * 2}M${cross - GAP_BAR} ${end}h${GAP_BAR * 2}`)))
   return { shift: { x: x - moving.x, y: y - moving.y }, aligns: aligns.join(''), gaps: gaps.join('') }
}

/** How close to the edge of the canvas a drag pulls the view along, and the most it moves it in a frame. */
const PULL_ZONE = 32
const LARGEST_PULL = 12

/** How far a drag at `at` pulls the view along one side of the canvas in a frame. */
export function edgePull(at: number, size: number): number {
   if (at < PULL_ZONE) return Math.min(LARGEST_PULL, (PULL_ZONE - at) / 3)
   if (at > size - PULL_ZONE) return -Math.min(LARGEST_PULL, (at - size + PULL_ZONE) / 3)
   return 0
}
