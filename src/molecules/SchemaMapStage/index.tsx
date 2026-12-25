/*
 * The map of a schema: its cards, the lines between them, and the ways to look around. It draws what it is given and
 * changes nothing of it. The wheel pans, Ctrl and the wheel zooms toward the pointer; the middle button, Space or the
 * ground itself drags the view.
 */

// -- React Imports --
import { useEffect, useEffectEvent, useLayoutEffect, useRef } from 'react'

// -- Utils Imports --
import { clsx } from '../../lib/clsx'
import { isOverlayOpen } from '../../lib/overlayOpen'
import { isTypingTarget } from '../../lib/typingTarget'
import { startPointerDrag } from './pointerDrag'
import { stageKey } from './stageKeys'
import { ZOOM } from './mapStage'

// -- Component Imports --
import { StageLines } from './StageLines'
import { StageOverview } from './StageOverview'
import { StageZoom } from './StageZoom'

// -- Type Imports --
import type { PointerEvent, ReactNode } from 'react'
import type { MapCard } from '../../lib/typst/schemas/mapLayout'
import type { MapStage, StageScene } from './mapStage'

// -- Style Imports --
import './schemaMapStage.css'

interface SchemaMapStageProps {
   stage:          MapStage
   scene:          StageScene
   /** How many places print what hangs from each card, by its id; null draws every line alike. */
   uses:           ReadonlyMap<string, number> | null
   label:          string
   renderCard:     (card: MapCard) => ReactNode
   /** Drawn over the cards, in the units of the map. */
   marks?:         ReactNode
   /** Over the canvas, at the bottom left. */
   tools?:         ReactNode
   /** Over the canvas, in its own units. */
   children?:      ReactNode
   className?:     string
   /** Only to look at: a list whose rows are its options, dragged from its cards too, with no zoom or small map over it.
    *  `activeId` is the element id of the row looked at. */
   reading?:       { activeId: string | undefined }
   lineClassOf?:   (cardId: string) => string | undefined
   /** A press on the ground. True when it was taken: the view then stays. */
   onGroundPress?: (event: PointerEvent<HTMLElement>) => boolean
   onGroundClick?: () => void
   /** Before the canvas reads a key itself; it leaves a prevented one alone. */
   onKey?:         (event: KeyboardEvent) => void
}

/** A trackpad pinch comes as small steps of the wheel, a notch of a mouse as one large. */
const NOTCH = 40
const PINCH_RATE = 0.01

function wheelZoom({ deltaY }: WheelEvent): number {
   if (Math.abs(deltaY) < NOTCH) return Math.exp(-deltaY * PINCH_RATE)
   return deltaY < 0 ? ZOOM.wheel : 1 / ZOOM.wheel
}

export function SchemaMapStage({ stage, scene, uses, label, renderCard, marks, tools, children, className, reading, lineClassOf, onGroundPress, onGroundClick, onKey }: SchemaMapStageProps) {
   const canvasRef = useRef<HTMLDivElement>(null)
   const worldRef = useRef<HTMLDivElement>(null)
   const { cards } = scene

   useLayoutEffect(() => {
      if (canvasRef.current === null || worldRef.current === null) return
      return stage.mount(canvasRef.current, worldRef.current)
   }, [stage])
   // After every drawing: a row more, a note or an open field changes the height of a card.
   useLayoutEffect(() => { stage.arrange(scene) })

   function pan(event: PointerEvent<HTMLElement>): void {
      const canvas = event.currentTarget
      let last = { x: event.clientX, y: event.clientY }
      startPointerDrag(event.nativeEvent, {
         onStart: () => canvas.toggleAttribute('data-panning', true),
         onMove: ({ clientX, clientY }) => {
            stage.panBy(clientX - last.x, clientY - last.y)
            last = { x: clientX, y: clientY }
         },
         onEnd: () => canvas.toggleAttribute('data-panning', false),
      })
   }

   function pressAnywhere(event: PointerEvent<HTMLElement>): void {
      const isSpaceDrag = event.button === 0 && event.currentTarget.hasAttribute('data-space')
      if ((event.button !== 1 && !isSpaceDrag) || (event.target as Element).closest('[data-map-tools]') !== null) return
      event.preventDefault()
      event.stopPropagation()
      if (isSpaceDrag) event.currentTarget.setAttribute('data-space', 'used')
      pan(event)
   }

   function pressGround(event: PointerEvent<HTMLElement>): void {
      if (event.button !== 0 || (event.target as Element).closest(reading === undefined ? '[data-map-card], [data-map-tools]' : '[data-map-tools]') !== null) return
      if (onGroundPress?.(event) !== true) pan(event)
   }

   const handleWheel = useEffectEvent((event: WheelEvent) => {
      if ((event.target as Element).closest('[data-map-tools]') !== null) return
      event.preventDefault()
      if (event.ctrlKey || event.metaKey) stage.zoomTo(stage.scale() * wheelZoom(event), stage.toCanvas(event))
      else if (event.shiftKey && event.deltaX === 0) stage.panBy(-event.deltaY, 0)
      else stage.panBy(-event.deltaX, -event.deltaY)
   })
   const handleKey = useEffectEvent((event: KeyboardEvent, canvas: HTMLElement) => {
      const isHere = event.target === document.body ? !isOverlayOpen(document) : canvas.contains(event.target as Node)
      if (!isHere || event.defaultPrevented || isTypingTarget(event.target)) return
      onKey?.(event)
      if (!event.defaultPrevented) stageKey(stage, event)
   })
   useEffect(() => {
      const canvas = canvasRef.current
      if (canvas === null) return
      const listening = new AbortController()
      const { signal } = listening
      canvas.addEventListener('wheel', event => handleWheel(event), { signal, passive: false })
      document.addEventListener('keydown', event => handleKey(event, canvas), { signal })
      document.addEventListener('keyup', event => {
         if (event.code !== 'Space') return
         // Space held to drag the view presses nothing when it is let go.
         if (canvas.getAttribute('data-space') === 'used') event.preventDefault()
         canvas.removeAttribute('data-space')
      }, { signal, capture: true })
      window.addEventListener('blur', () => canvas.removeAttribute('data-space'), { signal })
      return () => listening.abort()
   }, [])

   return (
      <div
         ref={canvasRef}
         role={reading === undefined ? 'group' : 'listbox'}
         aria-label={label}
         aria-activedescendant={reading?.activeId}
         tabIndex={reading === undefined ? -1 : 0}
         className={clsx('map-canvas', className)}
         onPointerDownCapture={pressAnywhere}
         onPointerDown={pressGround}
         onClick={event => { if ((event.target as Element).closest('[data-map-card], [data-map-tools]') === null) onGroundClick?.() }}
         onFocus={({ target }) => { if (target.matches(':focus-visible') && target.closest('[data-map-card]') !== null) stage.reveal(target) }}
         // The browser scrolls the canvas to a card that takes the focus; the view goes there instead.
         onScroll={event => event.currentTarget.scrollTo(0, 0)}
      >
         <div ref={worldRef} className="map-world">
            <StageLines cards={cards} uses={uses} classOf={lineClassOf} />
            {cards.map(renderCard)}
            {marks}
         </div>
         {tools !== undefined && <div data-map-tools="" data-map-corner="left" className="map-corner-left">{tools}</div>}
         {reading === undefined && (
            <div data-map-tools="" className="map-corner-right">
               <StageOverview stage={stage} cards={cards} />
               <StageZoom stage={stage} />
            </div>
         )}
         {children}
      </div>
   )
}
