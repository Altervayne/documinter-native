/*
 * The width handles of a selected flow leaf. Only the edges that follow the width get a handle (see
 * widthResize.ts), so the edge under the pointer is the edge that moves, during the drag and after it. While
 * dragging, the new width shows as a dashed outline with a readout under the dragged edge, and a vertical guide
 * when a stop catches it; Alt moves freely and Escape cancels. The release commits once, handing the outline on
 * so the page can hold it until the new render lands.
 */

// -- React Imports --
import { useEffect, useState } from 'react'
import type { PointerEvent } from 'react'

// -- Type Imports --
import type { ClickRegion } from '../lib/typst/compilePreview'
import type { HorizontalSide } from '../lib/typst/model/placedAnchors'
import type { PageRect } from '../lib/typst/pageContentArea'
import type { Span, SnappedWidth, WidthHandle } from '../lib/typst/widthResize'

// -- Lib / Context Imports --
import { useLang } from '../contexts/LangContext'
import { useLengthFormat } from '../hooks/useLengthFormat'
import { paddedRegionBox, REGION_PADDING_PX } from '../lib/typst/svgMetrics'
import {
   WIDTH_STOPS_PERCENT, edgeStopsPercent, handleEdge, leafContainerSpan, percentAtEdge, snapThresholdPercent,
   snapWidthPercent, spanAtPercent, widthHandlesOf, widthReadout,
} from '../lib/typst/widthResize'

// -- Component Imports --
import { TypstCanvasLabel } from './TypstCanvasLabel'
import { TypstPageMark } from './TypstPageMark'

// #########
// # TYPES #
// #########

interface TypstWidthHandlesProps {
   region:       ClickRegion
   side:         HorizontalSide
   /** The width percentage the leaf stores (100 when it has none). */
   widthPercent: number
   /** An image's height follows its width in the outline. */
   scalesHeight: boolean
   /** The page's pt->px scale. */
   scale:        number
   /** The other boxes on the page, whose edges the dragged edge snaps to. */
   snapBoxes:    readonly Span[]
   /** The Snap toggle: off, the edge moves freely, as with Alt. */
   snapping:     boolean
   /** Commits the new width and hands over the outline it ends on, in page points. */
   onCommit:     (percent: number, outline: PageRect) => void
   /** Fades the handles out and off the pointer, while the block is carried elsewhere. */
   stepsAside?:  boolean
}

/** An in-progress drag: the handle, the pointer's start x, the dragged edge's start and the container, in page
 *  points, the stops that catch it, and the width it would commit. */
interface WidthDrag {
   handle:      WidthHandle
   startX:      number
   startEdgePt: number
   container:   Span
   stops:       readonly number[]
   preview:     SnappedWidth
}

// #############
// # CONSTANTS #
// #############

const MIN_WIDTH_PERCENT = 10
const MAX_WIDTH_PERCENT = 100

// How close on screen the dragged edge has to come to a stop to be caught by it.
const SNAP_THRESHOLD_PX = 8

// The readout hangs this far below the outline; the guide runs this far past the block above and below.
const READOUT_GAP_PX = 8
const GUIDE_OVERHANG_PX = 30

// #############
// # COMPONENT #
// #############

export function TypstWidthHandles({ region, side, widthPercent, scalesHeight, scale, snapBoxes, snapping, onCommit, stepsAside = false }: TypstWidthHandlesProps) {
   const { t } = useLang()
   const lengthFormat = useLengthFormat()
   const [drag, setDrag] = useState<WidthDrag | null>(null)
   const isDragging = drag !== null

   useEffect(() => {
      if (!isDragging) return
      function cancelOnEscape(event: KeyboardEvent): void {
         if (event.key === 'Escape') setDrag(null)
      }
      window.addEventListener('keydown', cancelOnEscape)
      return () => window.removeEventListener('keydown', cancelOnEscape)
   }, [isDragging])

   const container = leafContainerSpan(region, side, widthPercent)
   const currentPercent = container.width > 0 ? region.width / container.width * 100 : widthPercent
   const span = drag === null ? { x: region.x, width: region.width } : spanAtPercent(drag.container, side, drag.preview.percent)
   const heightPt = scalesHeight && region.width > 0 ? region.height * span.width / region.width : region.height
   const outline: PageRect = { x: span.x, y: region.y, width: span.width, height: heightPt }
   const box = paddedRegionBox({ ...region, ...outline }, scale)

   function startDrag(handle: WidthHandle, event: PointerEvent<HTMLDivElement>): void {
      event.stopPropagation()
      event.preventDefault()
      event.currentTarget.setPointerCapture(event.pointerId)
      const stops = [...WIDTH_STOPS_PERCENT, ...edgeStopsPercent(snapBoxes, handle, side, container)]
      const startEdgePt = handleEdge({ x: region.x, width: region.width }, handle)
      setDrag({ handle, startX: event.clientX, startEdgePt, container, stops, preview: { percent: currentPercent, snapped: false } })
   }

   function moveDrag(event: PointerEvent<HTMLDivElement>): void {
      if (drag === null || scale <= 0) return
      const edgePt = drag.startEdgePt + (event.clientX - drag.startX) / scale
      const raw = percentAtEdge(edgePt, drag.handle, side, drag.container)
      const threshold = snapThresholdPercent(side, drag.container.width * scale, SNAP_THRESHOLD_PX)
      setDrag({ ...drag, preview: snapWidthPercent(raw, drag.stops, threshold, event.altKey || !snapping, MIN_WIDTH_PERCENT, MAX_WIDTH_PERCENT) })
   }

   function endDrag(event: PointerEvent<HTMLDivElement>): void {
      event.currentTarget.releasePointerCapture?.(event.pointerId)
      if (drag === null) return
      setDrag(null)
      if (Math.abs(drag.preview.percent - currentPercent) >= 0.05) onCommit(drag.preview.percent, outline)
   }

   const handles = widthHandlesOf(side)
   const centerY = box.top + box.height / 2
   const edgeX = (handle: WidthHandle): number => handle === 'east' ? box.left + box.width - REGION_PADDING_PX : box.left + REGION_PADDING_PX
   const handleX = (handle: WidthHandle): number => handle === 'east' ? box.left + box.width : box.left

   return (
      <>
         {drag !== null && (
            <TypstPageMark look={{ kind: 'outline', box: { left: outline.x * scale, top: outline.y * scale, width: outline.width * scale, height: outline.height * scale } }} position="absolute" />
         )}
         {drag !== null && drag.preview.snapped && handles.map(handle => (
            <div
               key={`guide-${handle}`}
               aria-hidden="true"
               className="pointer-events-none absolute z-20 w-0 border-l border-dashed border-(--paper-accent)"
               style={{ left: edgeX(handle), top: box.top - GUIDE_OVERHANG_PX, height: box.height + GUIDE_OVERHANG_PX * 2 }}
            />
         ))}
         {handles.map(handle => (
            <div
               key={handle}
               data-width-handle={handle}
               onPointerDown={event => startDrag(handle, event)}
               onPointerMove={moveDrag}
               onPointerUp={endDrag}
               onPointerCancel={() => setDrag(null)}
               // A 12 px dot with a 20 px hit area around it.
               className={`absolute z-30 h-3 w-3 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize rounded-full border-2 border-(--paper-accent) bg-white shadow-sm transition-opacity duration-150 before:absolute before:-inset-1 before:rounded-full before:content-[''] ${
                  stepsAside ? 'pointer-events-none opacity-0' : ''
               }`}
               style={{ left: handleX(handle), top: centerY }}
            />
         ))}
         {drag !== null && (
            <TypstCanvasLabel
               aria-hidden="true"
               className="pointer-events-none absolute z-[35] -translate-x-1/2 whitespace-nowrap rounded bg-accent-fill px-1.5 py-px font-mono text-[10.5px] font-semibold leading-4 text-on-accent shadow-lg"
               style={{ left: edgeX(drag.handle), top: box.top + box.height + READOUT_GAP_PX }}
               flip={{ side: 'below', gap: READOUT_GAP_PX, across: box.height }}
            >
               {widthReadout(t.typstWidthReadout, drag.preview.percent, outline.width, lengthFormat)}
            </TypstCanvasLabel>
         )}
      </>
   )
}
