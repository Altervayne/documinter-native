/*
 * The canvas a map is drawn on: its view (pan and zoom) and where each card stands. Both are written straight into the
 * page, as a transform on the world and one on each card, so nothing is drawn again while the writer pans, zooms or
 * drags. Cards are read back from the page for their height and the middle of their rows. A stage outlives the
 * elements it is drawn in: put on the page again, it shows the same view.
 */

// -- Utils Imports --
import { invertViewTransform, zoomViewToward } from '../../lib/diagram/edit'
import { CARD_HEAD_HEIGHT, LOOP_WIDTH, boxAround, cardHeight, cardLine, loopLine } from '../../lib/typst/schemas/mapLayout'
import { giveWay } from '../../lib/typst/schemas/mapPlaces'
import { mapLoops, readCard } from './cardReading'

// -- Type Imports --
import type { ViewTransform } from '../../lib/diagram/edit'
import type { CardRow } from '../../lib/typst/schemas/mapGestures'
import type { MapBox, MapCard, MapPoint } from '../../lib/typst/schemas/mapLayout'
import type { CardReading, MapLoop } from './cardReading'

// #########
// # TYPES #
// #########

/** What is drawn: the cards with the boxes the schema gives them, and those the writer placed. */
export interface StageScene {
   cards:  readonly MapCard[]
   boxes:  ReadonlyMap<string, MapBox>
   placed: readonly string[]
}

export interface OverviewData {
   content:   MapBox
   /** What the canvas shows of it. */
   seen:      MapBox
   boxes:     ReadonlyMap<string, MapBox>
   isAllSeen: boolean
}

/** A point of the page, as a pointer event gives it. */
export type ClientPoint = Pick<PointerEvent, 'clientX' | 'clientY'>

export interface MapStage {
   subscribe:    (listener: () => void) => () => void
   /** Puts the stage on its elements. Returns the way to take it off them. */
   mount:        (canvas: HTMLElement, world: HTMLElement) => () => void
   canvas:       () => HTMLElement | null
   card:         (id: string) => HTMLElement | null
   /** Draws the cards in their places, read from the page again. */
   arrange:      (scene: StageScene) => void
   /** Cards shown elsewhere while they are dragged; null puts them back. */
   hold:         (places: ReadonlyMap<string, MapPoint> | null) => void
   /** Where each card stands, without what is open over the cards below. */
   boxes:        () => ReadonlyMap<string, MapBox>
   /** The same, what is open included. */
   reaches:      () => ReadonlyMap<string, MapBox>
   rows:         (id: string) => readonly CardRow[]
   scale:        () => number
   overview:     () => OverviewData | null
   size:         () => { width: number; height: number }
   toCanvas:     (point: ClientPoint) => MapPoint
   toWorld:      (point: ClientPoint) => MapPoint
   panBy:        (across: number, down: number) => void
   /** Brings a point of the world to the middle of the canvas. */
   centreOn:     (point: MapPoint) => void
   /** The point of the canvas under `at`, its middle by default, stays where it is. */
   zoomTo:       (scale: number, at?: MapPoint) => void
   fit:          () => void
   /** Pans no more than it takes for an element to be in full view. */
   reveal:       (element: Element) => void
}

// #############
// # CONSTANTS #
// #############

export const ZOOM = { least: 0.25, most: 2, button: 1.25, wheel: 1.1 }
const FIT_PADDING = { across: 36, down: 36 }
const REVEAL_MARGIN = 16
const GLIDE_MS = 220
/** Below this, values cannot be read and are left out. */
const FAR_SCALE = 0.62

// ###########
// # HELPERS #
// ###########

function isInside(inner: MapBox, outer: MapBox): boolean {
   return inner.x >= outer.x - 1 && inner.y >= outer.y - 1 && inner.x + inner.width <= outer.x + outer.width + 1 && inner.y + inner.height <= outer.y + outer.height + 1
}

/** How far to move a side for what lies between two edges to be in view; the low edge wins when it is too large. */
function shiftIntoView(from: number, to: number, low: number, high: number): number {
   if (from < low) return low - from
   return to > high ? Math.max(low - from, high - to) : 0
}

// #########
// # STAGE #
// #########

/** `padding` is kept clear on each side when the whole map is shown. */
export function createMapStage(padding = FIT_PADDING): MapStage {
   const listeners = new Set<() => void>()
   let canvas: HTMLElement | null = null
   let world: HTMLElement | null = null
   let size = { width: 0, height: 0 }
   let view: ViewTransform = { scale: 1, translateX: 0, translateY: 0 }
   let isFitted = false
   let scene: StageScene = { cards: [], boxes: new Map(), placed: [] }
   let loops: MapLoop[] = []
   let readings = new Map<string, CardReading>()
   let settled = new Map<string, MapBox>()
   let held: ReadonlyMap<string, MapPoint> | null = null
   let overview: OverviewData | null = null
   let glideTimer: ReturnType<typeof setTimeout> | undefined

   // =========
   // = VIEW  =
   // =========

   function contentBox(): MapBox {
      const looped = new Set(loops.map(({ target }) => target))
      return boxAround([...settled].map(([id, box]) => (looped.has(id) ? { ...box, width: box.width + LOOP_WIDTH } : box)))
   }

   function publish(): void {
      if (settled.size > 0 && size.width > 0) {
         const content = contentBox()
         const seen = { x: -view.translateX / view.scale, y: -view.translateY / view.scale, width: size.width / view.scale, height: size.height / view.scale }
         overview = { content, seen, boxes: settled, isAllSeen: isInside(content, seen) }
      }
      for (const listener of [...listeners]) listener()
   }

   function drawView(): void {
      if (world === null) return
      world.style.transform = `translate(${Math.round(view.translateX)}px, ${Math.round(view.translateY)}px) scale(${view.scale})`
      world.style.setProperty('--map-scale', String(view.scale))
      world.toggleAttribute('data-far', view.scale < FAR_SCALE)
   }

   function setView(next: ViewTransform): void {
      view = next
      drawView()
      publish()
   }

   function fit(): void {
      if (settled.size === 0 || size.width === 0) return
      isFitted = true
      setView(fittedView())
   }

   function fittedView(): ViewTransform {
      const content = contentBox()
      const across = (size.width - padding.across * 2) / content.width
      const down = (size.height - padding.down * 2) / content.height
      const scale = Math.max(ZOOM.least, Math.min(1, across, down))
      return {
         scale,
         translateX: size.width / 2 - scale * (content.x + content.width / 2),
         translateY: size.height / 2 - scale * (content.y + content.height / 2),
      }
   }

   function toCanvas({ clientX, clientY }: ClientPoint): MapPoint {
      const rect = canvas?.getBoundingClientRect()
      return { x: clientX - (rect?.left ?? 0), y: clientY - (rect?.top ?? 0) }
   }

   function zoomTo(scale: number, at: MapPoint = { x: size.width / 2, y: size.height / 2 }): void {
      setView(zoomViewToward(view, at, Math.min(ZOOM.most, Math.max(ZOOM.least, scale))))
   }

   function reveal(element: Element): void {
      if (canvas === null || world === null) return
      // The browser may have scrolled to an element that took the focus.
      canvas.scrollLeft = 0
      canvas.scrollTop = 0
      const outer = canvas.getBoundingClientRect()
      const inner = element.getBoundingClientRect()
      const across = shiftIntoView(inner.left, inner.right, outer.left + REVEAL_MARGIN, outer.right - REVEAL_MARGIN)
      const down = shiftIntoView(inner.top, inner.bottom, outer.top + REVEAL_MARGIN, outer.bottom - REVEAL_MARGIN)
      if (across === 0 && down === 0) return
      const gliding = world
      gliding.toggleAttribute('data-gliding', true)
      clearTimeout(glideTimer)
      glideTimer = setTimeout(() => gliding.toggleAttribute('data-gliding', false), GLIDE_MS)
      setView({ ...view, translateX: view.translateX + across, translateY: view.translateY + down })
   }

   // =========
   // = CARDS =
   // =========

   function boxOf(id: string): MapBox | undefined {
      const box = settled.get(id)
      const place = held?.get(id)
      return box === undefined || place === undefined ? box : { ...box, ...place }
   }

   function rowMiddle(cardId: string, rowId: string): number {
      const row = readings.get(cardId)?.rows.find(({ id }) => id === rowId)
      return row === undefined ? CARD_HEAD_HEIGHT / 2 : row.top + row.height / 2
   }

   /** The cards and the lines that touch them; all without `ids`. */
   function drawCards(ids?: ReadonlySet<string>): void {
      if (world === null) return
      for (const [id, { element }] of readings) {
         const box = boxOf(id)
         if (box !== undefined && ids?.has(id) !== false) element.style.transform = `translate(${box.x}px, ${box.y}px)`
      }
      for (const line of world.querySelectorAll<SVGGElement>('[data-map-line]')) {
         const card = scene.cards.find(({ id }) => id === line.dataset.mapLine)
         const from = card === undefined || card.parentId === null ? undefined : boxOf(card.parentId)
         const to = card === undefined ? undefined : boxOf(card.id)
         if (card === undefined || card.parentId === null || from === undefined || to === undefined) continue
         if (ids !== undefined && !ids.has(card.id) && !ids.has(card.parentId)) continue
         const { path, x, y } = cardLine(from, rowMiddle(card.parentId, card.id), to)
         line.querySelector('path')?.setAttribute('d', path)
         line.querySelector('circle')?.setAttribute('transform', `translate(${x} ${y})`)
      }
      for (const loop of world.querySelectorAll<SVGGElement>('[data-map-loop]')) {
         const repeat = loops.find(({ id }) => id === loop.dataset.mapLoop)
         const from = repeat === undefined ? undefined : boxOf(repeat.cardId)
         const to = repeat === undefined ? undefined : boxOf(repeat.target)
         if (repeat === undefined || from === undefined || to === undefined) continue
         const { path, arrow, x, y } = loopLine(from, rowMiddle(repeat.cardId, repeat.id), to)
         loop.querySelector('[data-part="line"]')?.setAttribute('d', path)
         loop.querySelector('[data-part="arrow"]')?.setAttribute('d', arrow)
         loop.querySelector('[data-part="sign"]')?.setAttribute('transform', `translate(${x} ${y})`)
      }
   }

   function readCards(): void {
      if (world === null) return
      readings = new Map([...world.querySelectorAll<HTMLElement>('[data-map-card]')].map(element => [element.dataset.mapCard ?? '', readCard(element)]))
      settled = new Map([...scene.boxes].map(([id, box]) => {
         const reading = readings.get(id)
         return [id, reading === undefined || reading.height === 0 ? box : { ...box, width: reading.width, height: reading.height }]
      }))
      // A card that shows more than its rows, such as a note under one of them, moves those below for as long.
      for (const card of scene.cards) {
         const height = cardHeight(card)
         if ((settled.get(card.id)?.height ?? 0) > height) settled = giveWay(settled, scene.placed, card.id, height)
      }
   }

   function refresh(): void {
      if (canvas === null) return
      size = { width: canvas.clientWidth, height: canvas.clientHeight }
      readCards()
      drawCards()
      if (isFitted) publish()
      else fit()
   }

   function arrange(next: StageScene): void {
      scene = next
      loops = mapLoops(next.cards)
      refresh()
   }

   function mount(nextCanvas: HTMLElement, nextWorld: HTMLElement): () => void {
      canvas = nextCanvas
      world = nextWorld
      drawView()
      const observer = new ResizeObserver(refresh)
      observer.observe(nextCanvas)
      return () => {
         observer.disconnect()
         clearTimeout(glideTimer)
         held = null
         canvas = null
         world = null
      }
   }

   return {
      subscribe: listener => {
         listeners.add(listener)
         return () => listeners.delete(listener)
      },
      mount,
      arrange,
      canvas: () => canvas,
      card: id => readings.get(id)?.element ?? null,
      hold: places => {
         const moved = new Set([...(held?.keys() ?? []), ...(places?.keys() ?? [])])
         held = places
         drawCards(moved)
      },
      boxes: () => settled,
      reaches: () => new Map([...settled].map(([id, box]) => [id, { ...box, height: Math.max(box.height, readings.get(id)?.reach ?? 0) }])),
      rows: id => readings.get(id)?.rows ?? [],
      scale: () => view.scale,
      overview: () => overview,
      size: () => size,
      toCanvas,
      toWorld: point => invertViewTransform(toCanvas(point), view),
      panBy: (across, down) => setView({ ...view, translateX: view.translateX + across, translateY: view.translateY + down }),
      centreOn: ({ x, y }) => setView({ ...view, translateX: size.width / 2 - x * view.scale, translateY: size.height / 2 - y * view.scale }),
      zoomTo,
      fit,
      reveal,
   }
}
