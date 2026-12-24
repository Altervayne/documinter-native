/*
 * What a pointer does on the map of a schema: moves the cards picked, takes a field into another card, draws a box
 * around cards to pick them, and pulls a new object out of a card. While one goes on, only the cards that move, their
 * lines and a few marks are written on the page; what it leads to is said once, when it is dropped.
 */

// -- React Imports --
import { useEffect, useRef, useState } from 'react'

// -- Utils Imports --
import { boxBetween, cardAt, cardsIn, edgePull, landingAt, snapCards } from '../lib/typst/schemas/mapGestures'
import { CARD_HEAD_HEIGHT, CARD_ROWS_PADDING, boxAround } from '../lib/typst/schemas/mapLayout'
import { startPointerDrag } from '../molecules/SchemaMapStage/pointerDrag'

// -- Type Imports --
import type { PointerEvent as PressEvent } from 'react'
import type { MoveRefusal } from '../lib/typst/schemas/mapGestures'
import type { MapBox, MapPoint } from '../lib/typst/schemas/mapLayout'
import type { ClientPoint, MapStage } from '../molecules/SchemaMapStage/mapStage'
import type { DragPoint } from '../molecules/SchemaMapStage/pointerDrag'

// #########
// # TYPES #
// #########

/** The drag under way, as the page shows it from its start to its end. */
export type MapDrag =
   | { kind: 'cards'; ids: readonly string[] }
   /** `refusals`: the cards the field may not go into, with why. */
   | { kind: 'field'; id: string; refusals: ReadonlyMap<string, MoveRefusal> }
   | { kind: 'grow'; cardId: string }
   | { kind: 'area' }

interface MapGestureActions {
   stage:         MapStage
   picked:        readonly string[]
   topId:         string | null
   /** Goes up when the draft was replaced: what is being dragged may be gone. */
   replaced:      number
   refusalsOf:    (fieldId: string) => ReadonlyMap<string, MoveRefusal>
   onStart:       () => void
   onPick:        (ids: readonly string[], topId?: string) => void
   onMoveCards:   (places: ReadonlyMap<string, MapPoint>) => void
   /** `index` counts the rows of the card as they stand, the field's own included. */
   onMoveField:   (fieldId: string, cardId: string, index: number) => void
   onRefuseField: (fieldId: string, refusal: MoveRefusal) => void
   onLeaveField:  (fieldId: string, at: MapPoint) => void
   onGrow:        (cardId: string, at: MapPoint) => void
}

interface MapGestures {
   drag:        MapDrag | null
   pressHead:   (event: PressEvent<HTMLElement>, cardId: string) => void
   pressRow:    (event: PressEvent<HTMLElement>, fieldId: string) => void
   pressGrow:   (event: PressEvent<HTMLElement>, cardId: string) => void
   /** True when the press began a box; the ground moves the view otherwise. */
   pressGround: (event: PressEvent<HTMLElement>) => boolean
}

interface DragSteps {
   onStart: () => void
   onMove:  (point: DragPoint) => void
   onDrop:  (point: DragPoint) => void
   onEnd:   () => void
}

// #########
// # MARKS #
// #########

/** Where the name of a new object is held by the pointer. */
const SEED_HOLD = { x: 40, y: 19 }
const CHIP_OFFSET = { x: 12, y: 8 }
/** The button a new object is pulled from hangs this far under its card. */
const GROW_REACH = 10
const LANDING_HEIGHT = 3

function findMark(stage: MapStage, name: string): HTMLElement | null {
   return stage.canvas()?.querySelector<HTMLElement>(`[data-map-mark="${name}"]`) ?? null
}

function drawMark(stage: MapStage, name: string, path: string): void {
   findMark(stage, name)?.setAttribute('d', path)
}

function placeMark(stage: MapStage, name: string, at: MapPoint | null): void {
   const mark = findMark(stage, name)
   if (mark === null) return
   mark.hidden = at === null
   if (at !== null) mark.style.transform = `translate(${at.x}px, ${at.y}px)`
}

function clearMarks(stage: MapStage): void {
   for (const name of ['aligns', 'gaps', 'area']) drawMark(stage, name, '')
   for (const name of ['landing', 'seed', 'chip']) placeMark(stage, name, null)
   aimAt(stage, null)
   for (const attribute of ['data-under-overview', 'data-under-zoom', 'data-under-tools']) stage.canvas()?.removeAttribute(attribute)
}

function aimAt(stage: MapStage, cardId: string | null): void {
   for (const id of stage.boxes().keys()) stage.card(id)?.toggleAttribute('data-aimed', id === cardId)
}

/** The room the tools in the corners take on the canvas, with a margin. */
const OVERVIEW_ROOM = { width: 200, height: 178 }
const ZOOM_ROOM = { width: 170, height: 56 }
const TOOLS_ROOM = { width: 130, height: 56 }

/** Keeps the overview in the corner the moving cards are not in; the tools they pass under fade. */
function clearCorners(stage: MapStage, moving: MapBox): void {
   const canvas = stage.canvas()
   const seen = stage.overview()?.seen
   if (canvas === null || seen === undefined) return
   const { width, height } = stage.size()
   const scale = stage.scale()
   const left = (moving.x - seen.x) * scale
   const right = left + moving.width * scale
   const top = (moving.y - seen.y) * scale
   const bottom = top + moving.height * scale
   const isUnder = (room: { width: number; height: number }, isRight: boolean): boolean => bottom > height - room.height && top < height
      && (isRight ? right > width - room.width && left < width : left < room.width && right > 0)
   const covers = { left: isUnder(OVERVIEW_ROOM, false), right: isUnder(OVERVIEW_ROOM, true) }
   const side = canvas.dataset.overviewSide === 'left' ? 'left' : 'right'
   if (covers[side]) canvas.dataset.overviewSide = side === 'left' ? 'right' : 'left'
   canvas.toggleAttribute('data-under-overview', covers.left && covers.right)
   canvas.toggleAttribute('data-under-zoom', isUnder(ZOOM_ROOM, true))
   canvas.toggleAttribute('data-under-tools', isUnder(TOOLS_ROOM, false))
}

function isOver(stage: MapStage, point: ClientPoint): boolean {
   const { x, y } = stage.toCanvas(point)
   const { width, height } = stage.size()
   return x >= 0 && y >= 0 && x <= width && y <= height
}

// #########
// # DRAGS #
// #########

/** Follows a press, with the view pulled along near the edges of the canvas. Returns the way to give it up. */
function follow(stage: MapStage, press: PointerEvent, { onStart, onMove, onDrop, onEnd }: DragSteps): () => void {
   let last: DragPoint | null = null
   let frame = 0
   function pull(): void {
      frame = requestAnimationFrame(pull)
      if (last === null) return
      const at = stage.toCanvas(last)
      const { width, height } = stage.size()
      const across = edgePull(at.x, width)
      const down = edgePull(at.y, height)
      if (across === 0 && down === 0) return
      stage.panBy(across, down)
      onMove(last)
   }
   return startPointerDrag(press, {
      onStart: () => {
         onStart()
         frame = requestAnimationFrame(pull)
      },
      onMove: point => {
         last = point
         onMove(point)
      },
      onDrop,
      onEnd: () => {
         cancelAnimationFrame(frame)
         stage.hold(null)
         clearMarks(stage)
         onEnd()
      },
   })
}

function dragCards(stage: MapStage, press: PointerEvent, ids: readonly string[], steps: { onStart: () => void; onDrop: (places: ReadonlyMap<string, MapPoint>) => void; onEnd: () => void }): () => void {
   const from = stage.toWorld(press)
   const boxes = stage.boxes()
   const moving = new Map(ids.flatMap(id => (boxes.has(id) ? [[id, boxes.get(id)!] as const] : [])))
   const around = boxAround([...moving.values()])
   const others = [...boxes].filter(([id]) => !moving.has(id)).map(([, box]) => box)
   let places: ReadonlyMap<string, MapPoint> = new Map()
   return follow(stage, press, {
      onStart: steps.onStart,
      onMove: point => {
         const to = stage.toWorld(point)
         const shifted = { ...around, x: around.x + to.x - from.x, y: around.y + to.y - from.y }
         const snap = point.altKey ? { shift: { x: 0, y: 0 }, aligns: '', gaps: '' } : snapCards(shifted, others, stage.scale())
         const across = to.x - from.x + snap.shift.x
         const down = to.y - from.y + snap.shift.y
         places = new Map([...moving].map(([id, box]) => [id, { x: Math.round(box.x + across), y: Math.round(box.y + down) }]))
         stage.hold(places)
         drawMark(stage, 'aligns', snap.aligns)
         drawMark(stage, 'gaps', snap.gaps)
         clearCorners(stage, { ...around, x: around.x + across, y: around.y + down })
      },
      onDrop: () => steps.onDrop(places),
      onEnd: steps.onEnd,
   })
}

type FieldLanding = { kind: 'ground'; at: MapPoint } | { kind: 'refused'; refusal: MoveRefusal } | { kind: 'card'; cardId: string; index: number }

interface FieldSteps {
   topId:    string | null
   refusals: ReadonlyMap<string, MoveRefusal>
   onStart:  () => void
   onDrop:   (landing: FieldLanding) => void
   onEnd:    () => void
}

function dragField(stage: MapStage, press: PointerEvent, { topId, refusals, onStart, onDrop, onEnd }: FieldSteps): () => void {
   let landing: FieldLanding | null = null
   return follow(stage, press, {
      onStart,
      onMove: point => {
         const at = stage.toWorld(point)
         const onCanvas = stage.toCanvas(point)
         placeMark(stage, 'chip', { x: onCanvas.x + CHIP_OFFSET.x, y: onCanvas.y + CHIP_OFFSET.y })
         const isHere = isOver(stage, point)
         const cardId = isHere ? cardAt(stage.reaches(), at, topId) : null
         const box = cardId === null ? undefined : stage.boxes().get(cardId)
         const refusal = cardId === null ? undefined : refusals.get(cardId)
         aimAt(stage, cardId)
         if (cardId === null || box === undefined || refusal !== undefined) {
            landing = refusal !== undefined ? { kind: 'refused', refusal } : isHere ? { kind: 'ground', at } : null
            placeMark(stage, 'landing', null)
            return
         }
         const place = landingAt(stage.rows(cardId), at.y - box.y, CARD_HEAD_HEIGHT + CARD_ROWS_PADDING.top)
         landing = { kind: 'card', cardId, index: place.index }
         placeMark(stage, 'landing', { x: box.x + 6, y: box.y + Math.min(place.y, box.height) - LANDING_HEIGHT / 2 })
      },
      onDrop: () => { if (landing !== null) onDrop(landing) },
      onEnd,
   })
}

function dragArea(stage: MapStage, press: PointerEvent, steps: { onStart: () => void; onCover: (ids: readonly string[]) => void; onEnd: () => void }): () => void {
   const from = stage.toWorld(press)
   let covered = ''
   return follow(stage, press, {
      onStart: steps.onStart,
      onMove: point => {
         const area = boxBetween(from, stage.toWorld(point))
         drawMark(stage, 'area', `M${area.x} ${area.y}h${area.width}v${area.height}h${-area.width}z`)
         const ids = cardsIn(stage.boxes(), area)
         if (ids.join(' ') === covered) return
         covered = ids.join(' ')
         steps.onCover(ids)
      },
      onDrop: () => undefined,
      onEnd: steps.onEnd,
   })
}

function dragSeed(stage: MapStage, press: PointerEvent, cardId: string, steps: { onStart: () => void; onDrop: (at: MapPoint) => void; onEnd: () => void }): () => void {
   const box = stage.boxes().get(cardId)
   return follow(stage, press, {
      onStart: steps.onStart,
      onMove: point => {
         const at = stage.toWorld(point)
         placeMark(stage, 'seed', { x: at.x - SEED_HOLD.x, y: at.y - SEED_HOLD.y })
         if (box !== undefined) drawMark(stage, 'gaps', `M${box.x + box.width / 2} ${box.y + box.height + GROW_REACH}L${at.x} ${at.y - SEED_HOLD.y}`)
      },
      onDrop: point => {
         const at = stage.toWorld(point)
         if (isOver(stage, point) && cardAt(stage.reaches(), at, null) !== cardId) steps.onDrop({ x: Math.round(at.x - SEED_HOLD.x), y: Math.round(at.y - SEED_HOLD.y) })
      },
      onEnd: steps.onEnd,
   })
}

// ########
// # HOOK #
// ########

/** A press on a control inside a card is that control's own. */
function isOwnPress(event: PressEvent<HTMLElement>): boolean {
   return event.button === 0 && (event.target as Element).closest('input, [data-map-control]') === null
}

export function useMapGestures({ stage, picked, topId, replaced, refusalsOf, onStart, onPick, onMoveCards, onMoveField, onRefuseField, onLeaveField, onGrow }: MapGestureActions): MapGestures {
   const [drag, setDrag] = useState<MapDrag | null>(null)
   const giveUpRef = useRef<(() => void) | null>(null)
   useEffect(() => () => giveUpRef.current?.(), [replaced])

   const start = (next: MapDrag): void => {
      setDrag(next)
      onStart()
   }
   const onEnd = (): void => setDrag(null)

   function pressHead(event: PressEvent<HTMLElement>, cardId: string): void {
      if (!isOwnPress(event)) return
      const isPicked = picked.includes(cardId)
      const ids = isPicked || event.shiftKey ? [...new Set([...picked, cardId])] : [cardId]
      if (!isPicked && !event.shiftKey) onPick(ids, cardId)
      giveUpRef.current = dragCards(stage, event.nativeEvent, ids, {
         onStart: () => {
            onPick(ids, cardId)
            start({ kind: 'cards', ids })
         },
         onDrop: onMoveCards,
         onEnd,
      })
   }

   function pressRow(event: PressEvent<HTMLElement>, fieldId: string): void {
      if (!isOwnPress(event)) return
      const refusals = refusalsOf(fieldId)
      giveUpRef.current = dragField(stage, event.nativeEvent, {
         topId, refusals, onEnd,
         onStart: () => start({ kind: 'field', id: fieldId, refusals }),
         onDrop: landing => {
            if (landing.kind === 'ground') onLeaveField(fieldId, landing.at)
            else if (landing.kind === 'refused') onRefuseField(fieldId, landing.refusal)
            else onMoveField(fieldId, landing.cardId, landing.index)
         },
      })
   }

   function pressGrow(event: PressEvent<HTMLElement>, cardId: string): void {
      if (event.button !== 0) return
      giveUpRef.current = dragSeed(stage, event.nativeEvent, cardId, { onStart: () => start({ kind: 'grow', cardId }), onDrop: at => onGrow(cardId, at), onEnd })
   }

   function pressGround(event: PressEvent<HTMLElement>): boolean {
      if (!event.shiftKey) return false
      giveUpRef.current = dragArea(stage, event.nativeEvent, {
         onStart: () => start({ kind: 'area' }),
         onCover: ids => onPick([...new Set([...picked, ...ids])]),
         onEnd,
      })
      return true
   }

   return { drag, pressHead, pressRow, pressGrow, pressGround }
}
