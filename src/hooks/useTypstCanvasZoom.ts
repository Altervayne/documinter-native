/*
 * The Typst page's zoom as the scrolling canvas applies it: the canvas's measured size, each page's width at the
 * zoom, the percent the toolbar reads, Ctrl+wheel and pinch on the canvas, and the scroll that keeps a page point
 * in place while the zoom changes. Ctrl+wheel keeps the point under the pointer; every other zoom keeps the point
 * at the viewport's center, which is recorded as the canvas scrolls since it can no longer be read once the pages
 * have been laid out at the new zoom.
 */

// -- React Imports --
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'

// -- Type Imports --
import type { CanvasViewport, CanvasZoom, PageSize, ZoomAnchor, ZoomCommand } from '../lib/typst/canvasZoom'

// -- Utils Imports --
import {
   anchorScrollDelta, effectiveZoomPercent, explicitPageWidthPx, fitWidthPx, percentZoom, scaledZoomPercent, wheelZoomFactor, zoomAfter,
} from '../lib/typst/canvasZoom'
import { pageAtY, pageFrameOf, pagePointOf } from '../lib/typst/canvasPages'

// #############
// # CONSTANTS #
// #############

// A wheel zoom closer than this to the current percent changes nothing.
const WHEEL_MIN_CHANGE_PERCENT = 0.05

// #########
// # TYPES #
// #########

interface CanvasZoomOptions {
   /** The open tab's key: a tab switch brings another document's pages and zoom, which keep no anchor. */
   documentKey: string
   scrollRef:   RefObject<HTMLDivElement | null>
   zoom:        CanvasZoom
   onZoom:      (zoom: CanvasZoom) => void
   /** The shown pages' sizes; the first one's gives the shown percent. Empty before the first compile. */
   pages:       readonly PageSize[]
}

export interface TypstCanvasZoom {
   /** The percent the first page is shown at; null before the canvas has measured itself. */
   shownPercent:   number | null
   /** A page's width at the zoom, in CSS pixels; undefined at fit width, where the page fills its column by CSS. */
   widthOf:        (page: PageSize) => number | undefined
   /** The widest page at the zoom, the least width of the column the pages are centered in, so a page wider than the
    *  pane scrolls sideways instead of being cut on its left. */
   columnMinWidth: number | undefined
   /** The width whose density pages far from view ask at most: fit width. */
   standbyWidthPx: number | undefined
   run:            (command: ZoomCommand) => void
}

/** Pending Ctrl+wheel events, applied once per animation frame. */
interface WheelTurn {
   factor:  number
   clientX: number
   clientY: number
}

// ###########
// # HELPERS #
// ###########

/** The page point under the viewport point `view` (from the canvas's top-left corner), or null with no page. */
function anchorAt(canvas: HTMLElement, view: { x: number; y: number }): ZoomAnchor | null {
   const box = canvas.getBoundingClientRect()
   const clientX = box.left + view.x
   const clientY = box.top + view.y
   const page = pageAtY(canvas, clientY)
   const frame = page === null ? null : pageFrameOf(canvas, page)
   if (page === null || frame === null) return null
   return { page, point: pagePointOf(frame, clientX, clientY), view }
}

function centerAnchorOf(canvas: HTMLElement): ZoomAnchor | null {
   return anchorAt(canvas, { x: canvas.clientWidth / 2, y: canvas.clientHeight / 2 })
}

// ########
// # HOOK #
// ########

export function useTypstCanvasZoom({ documentKey, scrollRef, zoom, onZoom, pages }: CanvasZoomOptions): TypstCanvasZoom {
   const [viewport, setViewport] = useState<CanvasViewport>({ width: 0, height: 0 })
   const hasViewport = viewport.width > 0

   useEffect(() => {
      const canvas = scrollRef.current
      if (canvas === null || typeof ResizeObserver === 'undefined') return
      const observer = new ResizeObserver(entries => {
         const box = entries[0]?.contentRect
         if (box === undefined) return
         setViewport(current => (current.width === box.width && current.height === box.height ? current : { width: box.width, height: box.height }))
      })
      observer.observe(canvas)
      return () => observer.disconnect()
   }, [scrollRef])

   const firstPage = pages[0] ?? null
   const pageCount = pages.length
   const shownPercent = firstPage === null || (!hasViewport && zoom.kind !== 'percent') ? null : effectiveZoomPercent(zoom, firstPage, viewport)
   const widthOf = (page: PageSize): number | undefined => {
      if (!hasViewport && zoom.kind !== 'percent') return undefined
      return explicitPageWidthPx(zoom, page, viewport) ?? undefined
   }
   const widths = pages.map(widthOf).filter(width => width !== undefined)
   const columnMinWidth = widths.length === 0 ? undefined : Math.max(...widths)

   // ==== Where the zoom keeps the page ====

   // The point the next zoom keeps in place: the pointer's for a wheel zoom, else the center recorded on scroll.
   const pointerAnchor = useRef<ZoomAnchor | null>(null)
   const centerAnchor = useRef<ZoomAnchor | null>(null)
   const recordCenter = useEffectEvent(() => {
      const canvas = scrollRef.current
      if (canvas !== null) centerAnchor.current = centerAnchorOf(canvas)
   })

   useEffect(() => {
      const canvas = scrollRef.current
      if (canvas === null) return
      let frame = 0
      function handleScroll(): void {
         if (frame !== 0) return
         frame = requestAnimationFrame(() => {
            frame = 0
            recordCenter()
         })
      }
      canvas.addEventListener('scroll', handleScroll, { passive: true })
      return () => {
         canvas.removeEventListener('scroll', handleScroll)
         cancelAnimationFrame(frame)
      }
   }, [scrollRef])

   // A canvas that has not scrolled yet still has a center to keep.
   useEffect(() => {
      if (pageCount > 0 && hasViewport) recordCenter()
   }, [documentKey, pageCount, hasViewport, viewport.width, viewport.height])

   const zoomKey = zoom.kind === 'percent' ? `percent:${zoom.percent}` : zoom.kind
   const laidOut = useRef({ documentKey, zoomKey })
   useLayoutEffect(() => {
      const previous = laidOut.current
      laidOut.current = { documentKey, zoomKey }
      if (previous.documentKey !== documentKey) {
         pointerAnchor.current = null
         centerAnchor.current = null
         return
      }
      if (previous.zoomKey === zoomKey) return
      const anchor = pointerAnchor.current ?? centerAnchor.current
      pointerAnchor.current = null
      const canvas = scrollRef.current
      const frame = canvas === null || anchor === null ? null : pageFrameOf(canvas, anchor.page)
      if (canvas === null || anchor === null || frame === null) return
      const box = canvas.getBoundingClientRect()
      const delta = anchorScrollDelta(anchor, frame, { left: box.left, top: box.top })
      canvas.scrollLeft += delta.left
      canvas.scrollTop += delta.top
      centerAnchor.current = centerAnchorOf(canvas)
   }, [documentKey, zoomKey, scrollRef])

   // ==== Ctrl+wheel and pinch ====

   // The percent the next wheel frame scales from: the last one asked, ahead of a render that has not landed yet.
   const wheelPercent = useRef<number | null>(null)
   useEffect(() => { wheelPercent.current = shownPercent }, [shownPercent])

   const applyWheel = useEffectEvent((turn: WheelTurn) => {
      const canvas = scrollRef.current
      const from = wheelPercent.current
      if (canvas === null || from === null) return
      const next = scaledZoomPercent(from, turn.factor)
      if (Math.abs(next - from) < WHEEL_MIN_CHANGE_PERCENT) return
      const box = canvas.getBoundingClientRect()
      pointerAnchor.current = anchorAt(canvas, { x: turn.clientX - box.left, y: turn.clientY - box.top })
      wheelPercent.current = next
      onZoom(percentZoom(next))
   })

   // Native and not passive: React's wheel listener is passive, and the webview must not scroll or zoom itself.
   useEffect(() => {
      const canvas = scrollRef.current
      if (canvas === null) return
      let pending: WheelTurn | null = null
      let frame = 0
      function handleWheel(event: WheelEvent): void {
         if (!(event.ctrlKey || event.metaKey)) return
         event.preventDefault()
         const factor = wheelZoomFactor(event.deltaY, event.deltaMode)
         pending = { factor: (pending?.factor ?? 1) * factor, clientX: event.clientX, clientY: event.clientY }
         if (frame !== 0) return
         frame = requestAnimationFrame(() => {
            frame = 0
            const turn = pending
            pending = null
            if (turn !== null) applyWheel(turn)
         })
      }
      canvas.addEventListener('wheel', handleWheel, { passive: false })
      return () => {
         canvas.removeEventListener('wheel', handleWheel)
         cancelAnimationFrame(frame)
      }
   }, [scrollRef])

   return {
      shownPercent,
      widthOf,
      columnMinWidth,
      standbyWidthPx: hasViewport ? fitWidthPx(viewport) : undefined,
      run:            command => onZoom(zoomAfter(command, zoom, shownPercent ?? 100)),
   }
}
