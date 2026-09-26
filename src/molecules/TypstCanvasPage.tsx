// -- React Imports --
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'

// -- Type Imports --
import type { ClickRegion, TypstPageDescriptor } from '../lib/typst/compilePreview'
import type { QuarantineSummary } from '../lib/typst/blockDiagnostics'
import type { PageLoadScheduler } from '../lib/typst/pageLoadScheduler'
import type { PageBreakMarker } from '../lib/typst/pageBreakMarkers'
import type { HeldMarkShape, PageLine } from '../lib/typst/heldMarks'
import type { HorizontalSide } from '../lib/typst/model/placedAnchors'
import type { PageRect } from '../lib/typst/pageContentArea'
import type { MarkBox, PageMarkLook } from './TypstPageMark'

// -- Lib Imports --
import { paddedRegionBox } from '../lib/typst/svgMetrics'
import { breakMarkerBox } from '../lib/typst/pageBreakMarkers'

// -- Component Imports --
import { TypstPageImage } from './TypstPageImage'
import { TypstQuarantineFrame } from './TypstQuarantineFrame'
import { TypstPageBreakMarker } from './TypstPageBreakMarker'
import { TypstPageMark } from './TypstPageMark'
import { TypstWidthHandles } from './TypstWidthHandles'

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
   /** The selected leaf's width as the handles need it; null when the selection is not width-editable (nothing
    *  selected, or not a leaf). Enables the handles. */
   selectedWidth:    SelectedWidth | null
   /** Commit a new width percentage for the selected leaf, on release, with the outline it ends on. */
   onResizeWidth:    (percent: number, outline: PageRect) => void
   /** The marks this page holds until the render carrying their edit lands. */
   heldMarks:        readonly HeldMarkShape[]
   /** Told the hash of each page image once it is on screen. */
   onShown:          (hash: string) => void
   /** The shown compile's quarantined nodes by node id, framed over their regions. */
   quarantine:       ReadonlyMap<string, QuarantineSummary>
   onGoToError:      (nodeId: string) => void
   /** Chrome drawn over the page at its pt->px scale (the data underline, the rule indicators), told which
    *  region the pointer is over. */
   overlay?:         (scale: number, hoveredId: string | null) => ReactNode
}

/** The selected leaf's stored width percentage (100 when it has none), the side it is aligned on, and whether its
 *  height follows its width (an image). */
export interface SelectedWidth {
   percent:      number
   side:         HorizontalSide
   scalesHeight: boolean
}

// ###########
// # HELPERS #
// ###########

function markBoxAt(rect: PageRect, scale: number): MarkBox {
   return { left: rect.x * scale, top: rect.y * scale, width: rect.width * scale, height: rect.height * scale }
}

function markLineAt(line: PageLine, scale: number): { left: number; top: number; width: number } {
   return { left: line.x * scale, top: line.y * scale, width: line.width * scale }
}

/** A held mark's look at the page's pt->px scale; the reorder line is drawn over the canvas, not the page. */
function markLookOf(shape: HeldMarkShape, scale: number): PageMarkLook | null {
   switch (shape.kind) {
      case 'line':       return { kind: 'line', ...markLineAt(shape.line, scale) }
      case 'cell':       return { kind: 'cell', box: markBoxAt(shape.box, scale), line: markLineAt(shape.line, scale) }
      case 'fill':       return { kind: 'fill', box: markBoxAt(shape.box, scale) }
      case 'outline':    return { kind: 'outline', box: markBoxAt(shape.box, scale) }
      case 'screenLine': return null
   }
}

// #############
// # COMPONENT #
// #############

/** One rendered page: the compiled page image plus a transparent overlay of selectable regions keyed to the
 *  model nodes. The image sits in its own clipped box (for its rounded corners) while the overlay, the
 *  floating toolbar and the resize handles live in an unclipped outer wrapper, so they can float past the
 *  page edge without being cut off. A ResizeObserver tracks the rendered width so the pt->px scale follows
 *  the pane. A width resize previews as a dashed box and commits once on release (the render reflows then,
 *  not per frame), the same defer-heavy-reflow pattern the pane sash uses; its outline, like a drop's line, is
 *  then held over the page until the render carrying it lands. */
export function TypstCanvasPage({
   pageIndex, masterId, page, docTheme, pageLoads, regions, breakMarkers, selectedId, onSelect, onEdit, toolbar, selectedWidth, onResizeWidth,
   heldMarks, onShown, quarantine, onGoToError, overlay,
}: TypstCanvasPageProps) {
   const wrapperRef = useRef<HTMLDivElement>(null)
   const [renderedWidth, setRenderedWidth] = useState(0)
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

   // The padded selection box, where the toolbar floats.
   const box = scale > 0 && selectedRegion !== null ? paddedRegionBox(selectedRegion, scale) : null
   // A quarantined node, pending or in error, stands in for content that does not compile: it takes no layout
   // or formatting tools until it compiles again; an error keeps only its "Go to error" button.
   const isSelectedQuarantined = selectedRegion !== null && quarantine.has(selectedRegion.id)
   const canResize = box !== null && selectedRegion !== null && selectedWidth !== null && !isSelectedQuarantined
   // A selected page break has no region: its toolbar floats over its marker.
   const selectedMarker = scale > 0 && selectedId !== null ? breakMarkers.find(marker => marker.nodeId === selectedId) ?? null : null
   const toolbarBox = box ?? (selectedMarker === null ? null : breakMarkerBox(selectedMarker, scale))

   return (
      <div ref={wrapperRef} data-page-index={pageIndex} data-page-master={masterId} data-page-width-pt={page.widthPt} data-page-height-pt={page.heightPt} className="relative w-full max-w-[760px]">
         <TypstPageImage page={page} renderedWidthPx={renderedWidth} docTheme={docTheme} pageLoads={pageLoads} onShown={onShown} />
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
         {canResize && selectedRegion !== null && selectedWidth !== null && (
            <TypstWidthHandles
               key={selectedRegion.id}
               region={selectedRegion}
               side={selectedWidth.side}
               widthPercent={selectedWidth.percent}
               scalesHeight={selectedWidth.scalesHeight}
               scale={scale}
               snapBoxes={regions.filter(region => region.id !== selectedRegion.id).map(region => ({ x: region.x, width: region.width }))}
               onCommit={onResizeWidth}
            />
         )}
         {scale > 0 && heldMarks.map((shape, index) => {
            const look = markLookOf(shape, scale)
            return look === null ? null : <TypstPageMark key={`held-${index}`} look={look} position="absolute" />
         })}
      </div>
   )
}
