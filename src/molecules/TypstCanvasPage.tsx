// -- React Imports --
import { useEffect, useRef, useState } from 'react'
import type { PointerEvent, ReactNode } from 'react'

// -- Type Imports --
import type { ClickRegion, TypstPageDescriptor } from '../lib/typst/compilePreview'
import type { QuarantineSummary } from '../lib/typst/blockDiagnostics'
import type { PageLoadScheduler } from '../lib/typst/pageLoadScheduler'
import type { PageBreakMarker } from '../lib/typst/pageBreakMarkers'

// -- Lib Imports --
import { paddedRegionBox, REGION_PADDING_PX } from '../lib/typst/svgMetrics'
import { containerWidthOf, resizedWidthPercent } from '../lib/typst/regionGeometry'
import { breakMarkerBox } from '../lib/typst/pageBreakMarkers'

// -- Component Imports --
import { TypstPageImage } from './TypstPageImage'
import { TypstQuarantineFrame } from './TypstQuarantineFrame'
import { TypstPageBreakMarker } from './TypstPageBreakMarker'

// #########
// # TYPES #
// #########

interface TypstCanvasPageProps {
   /** The page's index in the document, marked on the page so a drop over it can tell pages apart. */
   pageIndex:  number
   /** The page template the page is laid out with, marked on the page so a drop over it reads its content area. */
   masterId:   string
   page:       TypstPageDescriptor
   docTheme:   'light' | 'dark'
   pageLoads:  PageLoadScheduler
   regions:    ClickRegion[]
   /** The page breaks this page ends, drawn as selectable markers. */
   breakMarkers: readonly PageBreakMarker[]
   selectedId: string | null
   /** Select a region on click. */
   onSelect:   (regionId: string) => void
   /** Open the region's node for editing on double-click, beside the region's on-screen box. */
   onEdit:     (regionId: string, anchorRect: DOMRect) => void
   /** The floating toolbar for the currently selected node, positioned above its region or its break marker
    *  when that is on this page. Null when nothing is selected. */
   toolbar:    ReactNode
   /** The selected leaf's current width percentage (`blockWidth ?? 100`), or null when the selection is not
    *  width-editable (nothing selected, or not a leaf). Enables the handles. */
   selectedWidthPct: number | null
   /** Commit a new width percentage for the selected leaf (fires on drag release, not per frame). */
   onResizeWidth:    (percent: number) => void
   /** The shown compile's quarantined nodes by node id, framed over their regions. */
   quarantine:       ReadonlyMap<string, QuarantineSummary>
   onGoToError:      (nodeId: string) => void
   /** Chrome drawn over the page at its pt->px scale (the data underline, the rule indicators), told which
    *  region the pointer is over. */
   overlay?:         (scale: number, hoveredId: string | null) => ReactNode
}

/** An in-progress width resize: which side is dragged, the pointer's start x, the leaf's width percentage at
 *  grab time, and the live preview percentage the box follows. */
interface ResizeDrag {
   side:       'east' | 'west'
   startX:     number
   startPct:   number
   previewPct: number
}

// Percentage bounds a width resize clamps to, matching the inspector slider.
const MIN_WIDTH_PERCENT = 10
const MAX_WIDTH_PERCENT = 100

// #############
// # COMPONENT #
// #############

/** One rendered page: the compiled page image plus a transparent overlay of selectable regions keyed to the
 *  model nodes. The image sits in its own clipped box (for its rounded corners) while the overlay, the
 *  floating toolbar and the resize handles live in an unclipped outer wrapper, so they can float past the
 *  page edge without being cut off. A ResizeObserver tracks the rendered width so the pt->px scale follows
 *  the pane. A width resize previews as a dashed box and commits once on release (the render reflows then,
 *  not per frame), the same defer-heavy-reflow pattern the pane sash uses. */
export function TypstCanvasPage({ pageIndex, masterId, page, docTheme, pageLoads, regions, breakMarkers, selectedId, onSelect, onEdit, toolbar, selectedWidthPct, onResizeWidth, quarantine, onGoToError, overlay }: TypstCanvasPageProps) {
   const wrapperRef = useRef<HTMLDivElement>(null)
   const [renderedWidth, setRenderedWidth] = useState(0)
   const [resize, setResize] = useState<ResizeDrag | null>(null)
   const [hoveredId, setHoveredId] = useState<string | null>(null)

   useEffect(() => {
      const element = wrapperRef.current
      if (!element || typeof ResizeObserver === 'undefined') return
      const observer = new ResizeObserver(entries => {
         const width = entries[0]?.contentRect.width
         if (width === undefined) return
         setRenderedWidth(width)
      })
      observer.observe(element)
      return () => observer.disconnect()
   }, [])

   // Aspect is preserved between pt and px, so one scale maps a region's x, y, width, and height alike.
   const scale = renderedWidth > 0 ? renderedWidth / page.widthPt : 0

   const selectedRegion = selectedId === null ? null : regions.find(region => region.id === selectedId) ?? null

   // The padded selection box, shared by the ring overlay, the handles and the resize preview.
   const box = scale > 0 && selectedRegion !== null ? paddedRegionBox(selectedRegion, scale) : null
   // A quarantined node, pending or in error, stands in for content that does not compile: it takes no layout
   // or formatting tools until it compiles again; an error keeps only its "Go to error" button.
   const isSelectedQuarantined = selectedRegion !== null && quarantine.has(selectedRegion.id)
   const canResize = box !== null && selectedRegion !== null && selectedWidthPct !== null && !isSelectedQuarantined
   // A selected page break has no region: its toolbar floats over its marker.
   const selectedMarker = scale > 0 && selectedId !== null ? breakMarkers.find(marker => marker.nodeId === selectedId) ?? null : null
   const toolbarBox = box ?? (selectedMarker === null ? null : breakMarkerBox(selectedMarker, scale))

   function startResize(side: 'east' | 'west', event: PointerEvent): void {
      if (selectedRegion === null || selectedWidthPct === null) return
      event.stopPropagation()
      event.preventDefault()
      event.currentTarget.setPointerCapture(event.pointerId)
      setResize({ side, startX: event.clientX, startPct: selectedWidthPct, previewPct: selectedWidthPct })
   }

   // The percentage is the dragged width over the width the leaf is laid out in (its cell, or the page between
   // its margins), so a short paragraph at full width resizes from the full width.
   function moveResize(event: PointerEvent): void {
      const clientX = event.clientX
      const region = selectedRegion
      setResize(current => {
         if (current === null || region === null || scale <= 0) return current
         const signedDelta = current.side === 'east' ? clientX - current.startX : current.startX - clientX
         const previewPct = resizedWidthPercent(region, current.startPct, signedDelta / scale, MIN_WIDTH_PERCENT, MAX_WIDTH_PERCENT)
         return { ...current, previewPct }
      })
   }

   function endResize(event: PointerEvent): void {
      if (resize !== null) {
         event.currentTarget.releasePointerCapture?.(event.pointerId)
         if (resize.previewPct !== resize.startPct) onResizeWidth(resize.previewPct)
      }
      setResize(null)
   }

   // The dashed preview box: the live percentage of the container, anchored on the side NOT being dragged.
   const previewCoreWidth = resize !== null && box !== null && selectedRegion !== null
      ? containerWidthOf(selectedRegion, resize.startPct) * scale * resize.previewPct / 100
      : 0
   const previewWidth = previewCoreWidth + REGION_PADDING_PX * 2

   return (
      <div ref={wrapperRef} data-page-index={pageIndex} data-page-master={masterId} data-page-width-pt={page.widthPt} data-page-height-pt={page.heightPt} className="relative w-full max-w-[760px]">
         <TypstPageImage page={page} renderedWidthPx={renderedWidth} docTheme={docTheme} pageLoads={pageLoads} />
         {scale > 0 && regions.map(region => {
            const isSelected = selectedId === region.id
            // An error panel keeps its own tint; the accent ring alone marks it as selected or hovered.
            const isErrorPanel = quarantine.get(region.id)?.state === 'error'
            return (
               <button
                  key={region.id}
                  type="button"
                  data-region-id={region.id}
                  onClick={event => { event.stopPropagation(); onSelect(region.id) }}
                  onDoubleClick={event => { event.stopPropagation(); onEdit(region.id, event.currentTarget.getBoundingClientRect()) }}
                  onMouseEnter={() => setHoveredId(region.id)}
                  onMouseLeave={() => setHoveredId(current => (current === region.id ? null : current))}
                  // Inset box-shadow rings, not borders, so selection never shifts the region box.
                  className={`absolute cursor-pointer rounded-[2px] transition-[background-color,box-shadow] ${
                     isSelected
                        ? `${isErrorPanel ? 'bg-transparent' : 'bg-accent/10'} shadow-[inset_0_0_0_2px_var(--color-accent)]`
                        : `bg-transparent ${isErrorPanel ? '' : 'hover:bg-accent/8'} hover:shadow-[inset_0_0_0_1.5px_var(--color-accent)]`
                  }`}
                  style={paddedRegionBox(region, scale)}
               />
            )
         })}
         {scale > 0 && breakMarkers.map(marker => (
            <TypstPageBreakMarker
               key={`break-${marker.nodeId}`}
               nodeId={marker.nodeId}
               box={breakMarkerBox(marker, scale)}
               isSelected={selectedId === marker.nodeId}
               onSelect={onSelect}
            />
         ))}
         {scale > 0 && overlay?.(scale, hoveredId)}
         {scale > 0 && regions.map(region => {
            const nodeId = region.id
            const summary = quarantine.get(nodeId)
            if (summary === undefined) return null
            return (
               <TypstQuarantineFrame
                  key={`quarantine-${region.id}`}
                  box={paddedRegionBox(region, scale)}
                  state={summary.state}
                  onGoToError={() => onGoToError(nodeId)}
               />
            )
         })}
         {toolbarBox !== null && toolbar !== null && !isSelectedQuarantined && (
            <div className="absolute z-20 -translate-y-full" style={{ left: toolbarBox.left, top: toolbarBox.top - 6 }}>
               {toolbar}
            </div>
         )}
         {canResize && box !== null && (
            <>
               <ResizeHandle side="west" x={box.left}             y={box.top + box.height / 2} onPointerDown={startResize} onPointerMove={moveResize} onPointerUp={endResize} />
               <ResizeHandle side="east" x={box.left + box.width} y={box.top + box.height / 2} onPointerDown={startResize} onPointerMove={moveResize} onPointerUp={endResize} />
            </>
         )}
         {resize !== null && box !== null && (
            <div
               className="pointer-events-none absolute z-10 rounded-[2px] border-2 border-dashed border-accent bg-accent/5"
               style={{
                  left:   resize.side === 'east' ? box.left : box.left + box.width - previewWidth,
                  top:    box.top,
                  width:  previewWidth,
                  height: box.height,
               }}
            >
               <span className="absolute -top-6 right-0 rounded bg-accent px-1.5 py-0.5 text-[0.65rem] font-semibold text-on-accent">
                  {resize.previewPct}%
               </span>
            </div>
         )}
      </div>
   )
}

interface ResizeHandleProps {
   side:          'east' | 'west'
   x:             number
   y:             number
   onPointerDown: (side: 'east' | 'west', event: PointerEvent) => void
   onPointerMove: (event: PointerEvent) => void
   onPointerUp:   (event: PointerEvent) => void
}

/** A width-resize grab handle centred on the east or west edge of the selection box. Width is the only
 *  freely resizable axis in Typst's flow layout (height is intrinsic), so the selection carries just the
 *  two side handles. */
function ResizeHandle({ side, x, y, onPointerDown, onPointerMove, onPointerUp }: ResizeHandleProps) {
   return (
      <div
         onPointerDown={event => onPointerDown(side, event)}
         onPointerMove={onPointerMove}
         onPointerUp={onPointerUp}
         className="absolute z-30 h-3 w-3 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize rounded-full border-2 border-accent bg-canvas shadow-sm"
         style={{ left: x, top: y }}
      />
   )
}
