// -- React Imports --
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, MouseEvent, PointerEvent, ReactNode } from 'react'

// -- Type Imports --
import type { ClickRegion, TypstPageDescriptor } from '../lib/typst/compilePreview'
import type { QuarantineSummary } from '../lib/typst/blockDiagnostics'
import type { PageLoadScheduler } from '../lib/typst/pageLoadScheduler'
import type { PageBreakMarker } from '../lib/typst/pageBreakMarkers'
import type { HeldMarkShape, PageLine } from '../lib/typst/heldMarks'
import type { HorizontalSide } from '../lib/typst/model/placedAnchors'
import type { PageRect } from '../lib/typst/pageContentArea'
import type { MarkBox, PageMarkLook } from './TypstPageMark'
import type { PageGuidesProps } from './TypstPageGuides'
import type { CopyTrail } from '../lib/typst/copyRegions'
import type { CandidateContext, SelectionCandidate } from '../lib/typst/selectionCandidates'
import type { GuideLineView } from '../lib/typst/guideView'
import type { NodeId } from '../lib/typst/model/types'
import type { PageHostStore } from '../lib/typst/pageHosts'

// -- Lib Imports --
import { regionNodeId } from '../lib/typst/model/nodeIndex'
import { boxOnPage, paddedRegionBox, REGION_PADDING_PX } from '../lib/typst/svgMetrics'
import { breakMarkerBox } from '../lib/typst/pageBreakMarkers'
import { toolbarTop } from '../lib/typst/toolbarPlacement'
import { copyAttribute, regionKey, regionsOfCopy } from '../lib/typst/copyRegions'
import { candidatesAt, isShapeRegion, regionButtonBox } from '../lib/typst/selectionCandidates'

// -- Hook Imports --
import { useTypstToolbarSide } from '../hooks/useTypstToolbarSide'
import { useSettledNumber } from '../hooks/useSettledNumber'

// -- Component Imports --
import { TypstPageImage } from './TypstPageImage'
import { TypstQuarantineFrame } from './TypstQuarantineFrame'
import { TypstPageBreakMarker } from './TypstPageBreakMarker'
import { TypstPageMark } from './TypstPageMark'
import { TypstWidthHandles } from './TypstWidthHandles'
import { TypstLiftedPixels } from './TypstLiftedPixels'
import { TypstGuideLines, TypstGuideStrips } from './TypstPageGuides'
import { VectorBadge } from '../atoms/VectorBadge'

// #########
// # TYPES #
// #########

interface TypstCanvasPageProps {
   /** The page's index in the document, marked on the page so a drop over it can tell pages apart. */
   pageIndex:  number
   /** The page template the page is laid out with, marked on the page so a drop over it reads its content area. */
   masterId:   string
   page:       TypstPageDescriptor
   /** The page's width at the canvas zoom, in CSS pixels; without it the page fills its column up to 760 px. */
   displayWidthPx?: number
   /** The width whose density the page's image asks at most while the page is far from view. */
   standbyWidthPx?: number
   docTheme:   'light' | 'dark'
   pageLoads:  PageLoadScheduler
   regions:    ClickRegion[]
   /** The page breaks this page ends, drawn as selectable markers. */
   breakMarkers: readonly PageBreakMarker[]
   selectedId: string | null
   /** The copy of a repeat the selection was picked in: of a node with copies, that copy's region alone is selected. */
   selectedCopy?: CopyTrail | null
   /** A node a menu row previews (Select): its regions get a dashed ring beside the selection's. */
   previewId?: string | null
   /** The selected region carries no ring: chrome of its own marks what was picked in it (the cell of a table's line). */
   isRingHidden?: boolean
   /** The selection's text is being typed in: its ring is a hairline. */
   isTyping?:     boolean
   /** A press on a region, offered first to text typed on the page; true when it placed the caret there, and the
    *  region's own press stands down. */
   onTextPress?:  (regionId: string, copy: CopyTrail | null, event: MouseEvent<HTMLElement>) => boolean
   /** Whether a region prints text typed on the page: it shows the I-beam and its press is the text's. */
   isTextRegion?: (regionId: string) => boolean
   /** Where the canvas's caret and text selection layers find this page and its pt->px scale. */
   textHosts?:    PageHostStore
   /** Select a region on click, with the copy it belongs to and the point clicked, in page points. */
   onSelect:   (regionId: string, copy?: CopyTrail | null, point?: PagePoint) => void
   /** Open the region's node for editing on double-click, beside the region's on-screen box. */
   onEdit:     (regionId: string, anchorRect: DOMRect) => void
   /** A press on a region (in a repeat's `copy`), which may start moving the placed item it belongs to. */
   onRegionPointerDown?: (regionId: string, event: PointerEvent<HTMLElement>, copy: CopyTrail | null) => void
   /** The floating toolbar for the currently selected node, positioned above its region or its break marker
    *  when that is on this page, or below it when the room above is out of the visible canvas. Null when nothing
    *  is selected. */
   toolbar:    ReactNode
   /** The selected leaf's width as the handles need it; null when the selection is not width-editable (nothing
    *  selected, or not a leaf). Enables the handles. */
   selectedWidth:    SelectedWidth | null
   /** Commit a new width percentage for the selected leaf, on release, with the outline it ends on. */
   onResizeWidth:    (percent: number, outline: PageRect) => void
   /** The Snap toggle: off, the width handles move freely. */
   snapping:         boolean
   /** Extra room the toolbar keeps above the selection, clear of a rotation handle. */
   toolbarClearance: number
   /** Extra room the toolbar keeps below the selection when it sits there, clear of the frame's handles. */
   toolbarClearanceBelow?: number
   /** The selected placed item's chrome on this page, drawn at the page's pt->px scale. */
   placedChrome?:    (scale: number) => ReactNode
   /** The selected grid's or table's column dividers on this page, drawn at the page's pt->px scale. */
   columnChrome?:    (scale: number) => ReactNode
   /** The table lines mode on this page, drawn at the page's pt->px scale. */
   linesChrome?:     (scale: number) => ReactNode
   /** The pen on this page while it is armed or drawing, or the points of the path being edited, over everything
    *  else, drawn at the page's pt->px scale. */
   penChrome?:       (scale: number) => ReactNode
   /** Whether a region draws a vector drawing (an SVG image), which shows the Vector badge while it is hovered. */
   isVectorRegion?:  (regionId: string) => boolean
   /** The marks this page holds until the render carrying their edit lands. */
   heldMarks:        readonly HeldMarkShape[]
   /** Told the page index and the hash of each page image once it is on screen. One handler serves every page, so
    *  the image of a page that did not change keeps its props through an edit. */
   onShown:          (page: number, hash: string) => void
   /** The shown compile's quarantined nodes by node id, framed over their regions. */
   quarantine:       ReadonlyMap<string, QuarantineSummary>
   onGoToError:      (nodeId: string) => void
   /** Chrome drawn over the page at its pt->px scale (the data underline, the rule indicators), told which
    *  region the pointer is over. */
   overlay?:         (scale: number, hoveredId: string | null) => ReactNode
   /** Chrome drawn under the regions, at the page's scale: the veil over the flow in template mode. */
   underlay?:        (scale: number) => ReactNode
   /** How a region looks and takes the pointer; every region looks like flow content without it. */
   toneOf?:          (regionId: string) => RegionTone
   /** The region a refused drag is being refused on, which shows a not-allowed cursor. */
   refusedId?:       string | null
   /** How the selection's ring, width handles and toolbar show while its block is moved by its grip. */
   selectionChrome?: SelectionChrome
   /** The page's fill, which veils the carried block in place. */
   pageFill?:        string
   /** The page template's guides on this page: their hit strips go under the regions, their lines over them. */
   guides?:          PageGuidesProps
   /** What a press, a click, a double-click and a right-click on a shape read to find what lies under it; without it a shape takes them on its whole box. */
   candidates?:      CandidateContext
   /** A right-click on a shape's missed area, for the canvas menu to open as if it had landed on `target`: the region
    *  of what a click there selects, or the page with nothing selectable there. */
   onRetargetedContextMenu?: (target: Element, event: MouseEvent<HTMLElement>) => void
}

/**
 * How the selection's chrome shows. 'moving' while the block is carried by its grip: the ring, the width handles
 * and the toolbar faded out (the toolbar stays mounted, its grip holding the pointer) and the block veiled in place.
 * 'landing' after the drop until the page carrying it is on screen: the chrome stays out, so it never comes back at
 * the old place first.
 */
export type SelectionChrome = 'shown' | 'moving' | 'landing'

/** A point on the page, in page points. */
export interface PagePoint {
   x: number
   y: number
}

/**
 * How a region answers the pointer. 'flow' is content. 'filled' is page template content outside template mode,
 * filled rather than built: a dashed outline in the template hue on hover, a plain ring when selected ('filledSlot'
 * takes a text cursor, as a slot is typed in). 'built' is a page template node while its template is open: always
 * outlined in the template hue, 'builtItem' for a page item, which moves.
 */
export type RegionTone = 'flow' | 'filled' | 'filledSlot' | 'built' | 'builtItem'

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

function regionButtonStyle(region: ClickRegion, scale: number, page: TypstPageDescriptor): CSSProperties {
   const { rotation, ...box } = regionButtonBox(region, scale, page)
   return rotation === null ? box : { ...box, transform: `rotate(${rotation}deg)` }
}

function markLineAt(line: PageLine, scale: number): { left: number; top: number; width: number } {
   return { left: line.x * scale, top: line.y * scale, width: line.width * scale }
}

const SELECTED_RING = 'shadow-[inset_0_0_0_2px_var(--color-accent-fill)]'

// The ring of a selection being typed in: thinner and fainter than the selected ring, so the two never read alike.
const TYPING_RING = 'cursor-text bg-transparent shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--color-accent-fill)_45%,transparent)]'

// The Vector badge's rise above a hovered region's box, as over a selected frame's.
const VECTOR_BADGE_RISE_PX = 19

// The veil over a carried block: the page's fill at this share, so its text reads faint and nothing opaque covers
// the blocks around it.
const MOVE_VEIL_PERCENT = 55

/** The classes of a region button for its tone, selected or not; text typed on the page takes the I-beam. */
function regionClasses(tone: RegionTone, isSelected: boolean, isErrorPanel: boolean, isRefused: boolean, isText: boolean): string {
   const cursor = isRefused ? 'cursor-not-allowed'
      : isText || tone === 'filledSlot' ? 'cursor-text'
      : tone === 'filled' ? 'cursor-default' : tone === 'builtItem' ? 'cursor-move' : 'cursor-pointer'
   if (isSelected) return `${cursor} ${isErrorPanel ? 'bg-transparent' : 'bg-accent-fill/10'} ${SELECTED_RING}`
   switch (tone) {
      case 'flow':
         return `${cursor} bg-transparent hover:shadow-[inset_0_0_0_1.5px_color-mix(in_srgb,var(--color-accent-fill)_70%,transparent)]`
      case 'filled':
      case 'filledSlot':
         return `${cursor} bg-transparent hover:bg-template/6 hover:outline-dashed hover:outline-[1.5px] hover:-outline-offset-[1.5px] hover:outline-template`
      case 'built':
      case 'builtItem':
         return `${cursor} bg-template/5 outline-dashed outline-[1.5px] -outline-offset-[1.5px] outline-template/85 hover:bg-template/10`
   }
}

/** A held mark's look at the page's pt->px scale; lifted pixels are drawn as themselves. */
function markLookOf(shape: HeldMarkShape, scale: number): PageMarkLook | null {
   switch (shape.kind) {
      case 'line':       return { kind: 'line', ...markLineAt(shape.line, scale) }
      case 'cell':       return { kind: 'cell', box: markBoxAt(shape.box, scale), line: markLineAt(shape.line, scale) }
      case 'fill':       return { kind: 'fill', box: markBoxAt(shape.box, scale) }
      case 'outline':    return { kind: 'outline', box: markBoxAt(shape.box, scale), rotation: shape.rotation }
      case 'lifted':     return null
   }
}

// How long a zoom or a resize rests before the page asks its image at the new density.
const DENSITY_SETTLE_MS = 200

// #############
// # COMPONENT #
// #############

/** One rendered page: the compiled page image plus a transparent overlay of selectable regions keyed to the
 *  model nodes. The image sits in its own clipped box (for its rounded corners) while the overlay, the
 *  floating toolbar and the resize handles live in an unclipped outer wrapper, so they can float past the
 *  page edge without being cut off. A zoomed page is given its width, so its chrome scales in the frame the zoom
 *  changes; at fit width a ResizeObserver tracks the rendered width so the pt->px scale follows the pane. A width
 *  resize previews as a dashed box and commits once on release (the render reflows then,
 *  not per frame), the same defer-heavy-reflow pattern the pane sash uses; its outline, like a drop's line, is
 *  then held over the page until the render carrying it lands. */
export function TypstCanvasPage({
   pageIndex, masterId, page, displayWidthPx, standbyWidthPx, docTheme, pageLoads, regions, breakMarkers, selectedId, selectedCopy = null, isRingHidden = false, isTyping = false, onTextPress, isTextRegion, textHosts, previewId = null, onSelect, onEdit, onRegionPointerDown, toolbar, selectedWidth,
   onResizeWidth, snapping, toolbarClearance, toolbarClearanceBelow = 0, placedChrome, columnChrome, linesChrome, penChrome, isVectorRegion, heldMarks, onShown, quarantine, onGoToError, overlay, underlay, toneOf,
   refusedId = null, selectionChrome = 'shown', pageFill = 'transparent', guides, candidates, onRetargetedContextMenu,
}: TypstCanvasPageProps) {
   const wrapperRef = useRef<HTMLDivElement>(null)
   const toolbarRef = useRef<HTMLDivElement>(null)
   const [renderedWidth, setRenderedWidth] = useState(0)
   const [hoveredId, setHoveredId] = useState<string | null>(null)
   const [hoveredGuideId, setHoveredGuideId] = useState<string | null>(null)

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
   const layoutWidth = displayWidthPx ?? renderedWidth
   const scale = layoutWidth > 0 ? layoutWidth / page.widthPt : 0

   // Before the paint, so a caret or a selection moving onto this page draws in the same frame.
   useLayoutEffect(() => {
      const element = wrapperRef.current
      if (textHosts === undefined || element === null || scale <= 0) return
      textHosts.set(pageIndex, { element, scale })
      return () => textHosts.remove(pageIndex, element)
   }, [textHosts, pageIndex, scale])

   /** Where a click landed on the page, in page points; undefined while the page has no scale. */
   function pointOf(event: MouseEvent<HTMLElement>): PagePoint | undefined {
      const rect = wrapperRef.current?.getBoundingClientRect()
      if (rect === undefined || scale <= 0) return undefined
      return { x: (event.clientX - rect.left) / scale, y: (event.clientY - rect.top) / scale }
   }
   const densityWidth = useSettledNumber(layoutWidth, DENSITY_SETTLE_MS)

   /** What lies first under the pointer of an event on a shape's region, whose button covers the shape's whole frame:
    *  the shape only where it is drawn, else what is under it. Null with nothing selectable there; undefined for any
    *  other region, which takes its event as it comes. */
   function firstUnder(region: ClickRegion, event: MouseEvent<HTMLElement>): SelectionCandidate | null | undefined {
      const point = pointOf(event)
      if (candidates === undefined || point === undefined || !isShapeRegion(candidates.document, region.id)) return undefined
      const pageFacts = { index: pageIndex, masterId, widthPt: page.widthPt, heightPt: page.heightPt }
      return candidatesAt({ ...candidates, regions, scale }, pageFacts, point)[0] ?? null
   }

   /** The guide drawn on this page that a guide candidate stands for. */
   function guideLineOf(candidate: SelectionCandidate | null): GuideLineView | undefined {
      return candidate?.kind === 'guide' ? guides?.layer.lines.find(line => line.id === candidate.guideId) : undefined
   }

   /** The region element of a node on this page, in `copy` when one is named; undefined when the page draws none. */
   function regionElementOf(nodeId: NodeId, copy?: CopyTrail | null): HTMLElement | undefined {
      if (candidates === undefined) return undefined
      const elements = Array.from(wrapperRef.current?.querySelectorAll<HTMLElement>('[data-region-id]') ?? [])
      return elements.find(candidate => regionNodeId(candidates.document, candidate.dataset.regionId ?? '') === nodeId
         && (copy === undefined || candidate.dataset.regionCopy === copyAttribute(copy)))
   }

   /** The screen box of the region of a node, where its editor opens; `fallback` when the page draws none. */
   function regionRectOf(nodeId: NodeId, fallback: DOMRect): DOMRect {
      return regionElementOf(nodeId)?.getBoundingClientRect() ?? fallback
   }

   /** A press on a region. On a shape's missed area it presses what lies there: an item that may then move, or a guide
    *  that may then be dragged; the template and the empty page press nothing. */
   function handleRegionPointerDown(region: ClickRegion, event: PointerEvent<HTMLElement>): void {
      if (event.button === 0 && isTextRegion?.(region.id) === true) return
      const first = firstUnder(region, event)
      if (first === undefined) {
         onRegionPointerDown?.(region.id, event, region.copy ?? null)
         return
      }
      if (first?.kind === 'node') onRegionPointerDown?.(first.nodeId, event, first.copy)
      const line = guideLineOf(first)
      if (line !== undefined) guides?.onPress(line, event)
   }

   /** A click on a region. A click on a shape's missed area selects what lies under the point; a guide there was
    *  selected by the press, and with nothing selectable under it the click goes on to the canvas, as a click on the
    *  empty page. */
   function handleRegionClick(region: ClickRegion, event: MouseEvent<HTMLElement>): void {
      const first = firstUnder(region, event)
      if (first === undefined) {
         event.stopPropagation()
         onSelect(region.id, region.copy ?? null, pointOf(event))
         return
      }
      if (first?.kind === 'node') {
         event.stopPropagation()
         onSelect(first.nodeId, first.copy, pointOf(event))
      } else if (first?.kind === 'guide') {
         event.stopPropagation()
      }
   }

   /** A double-click on a region edits what a click there selects, the guide's position for a guide. */
   function handleRegionDoubleClick(region: ClickRegion, event: MouseEvent<HTMLElement>): void {
      event.stopPropagation()
      const here = event.currentTarget.getBoundingClientRect()
      const first = firstUnder(region, event)
      if (first === undefined) {
         onEdit(region.id, here)
         return
      }
      if (first?.kind === 'node') onEdit(first.nodeId, regionRectOf(first.nodeId, here))
      const line = guideLineOf(first)
      if (line !== undefined) guides?.onDoubleClick(line)
   }

   /** A right-click on a region. On a shape's missed area it opens the menu of what a click there selects: a guide's,
    *  another item's, or the page's with nothing selectable there. Anywhere else it goes on to the canvas as it comes. */
   function handleRegionContextMenu(region: ClickRegion, event: MouseEvent<HTMLElement>): void {
      const first = firstUnder(region, event)
      if (first === undefined || candidates === undefined) return
      if (first?.kind === 'node' && first.nodeId === regionNodeId(candidates.document, region.id)) return
      const line = guideLineOf(first)
      if (line !== undefined) {
         guides?.onContextMenu(line, event)
         return
      }
      const target = first?.kind === 'node' ? regionElementOf(first.nodeId, first.copy) : wrapperRef.current
      if (target !== undefined && target !== null) onRetargetedContextMenu?.(target, event)
   }

   // A node of a repeat's template is selected in one copy: the one picked, else the first drawn here.
   const selectedRegions = selectedId === null ? [] : regionsOfCopy(regions, selectedId, selectedCopy)
   const selectedRegion = selectedRegions[0] ?? null

   // The padded selection box, where the toolbar floats.
   const box = scale > 0 && selectedRegion !== null ? paddedRegionBox(selectedRegion, scale) : null
   // A quarantined node, pending or in error, stands in for content that does not compile: it takes no layout
   // or formatting tools until it compiles again; an error keeps only its "Go to error" button.
   const isSelectedQuarantined = selectedRegion !== null && quarantine.has(selectedRegion.id)
   const canResize = box !== null && selectedRegion !== null && selectedWidth !== null && !isSelectedQuarantined
   // A selected page break has no region: its toolbar floats over its marker.
   const selectedMarker = scale > 0 && selectedId !== null ? breakMarkers.find(marker => marker.nodeId === selectedId) ?? null : null
   const toolbarBox = box ?? (selectedMarker === null ? null : breakMarkerBox(selectedMarker, scale))
   const isChromeAside = selectionChrome !== 'shown'
   const showsToolbar = toolbarBox !== null && toolbar !== null && !isSelectedQuarantined
   const toolbarSide = useTypstToolbarSide(wrapperRef, toolbarRef, showsToolbar ? toolbarBox.top : null, toolbarClearance)
   // A hovered vector drawing names itself where its hover ring draws; a selected frame's chrome carries the badge.
   const hoveredRegion = hoveredId === null || hoveredId === selectedId || isVectorRegion?.(hoveredId) !== true
      ? undefined
      : regions.find(region => region.id === hoveredId)

   return (
      <div
         ref={wrapperRef}
         data-page-index={pageIndex}
         data-page-master={masterId}
         data-page-width-pt={page.widthPt}
         data-page-height-pt={page.heightPt}
         data-page-density-width={densityWidth}
         className={`relative shrink-0 ${displayWidthPx === undefined ? 'w-full max-w-[760px]' : ''}`}
         style={{ width: displayWidthPx }}
      >
         <TypstPageImage
            page={page}
            pageIndex={pageIndex}
            renderedWidthPx={densityWidth}
            displayWidthPx={displayWidthPx}
            standbyWidthPx={standbyWidthPx}
            docTheme={docTheme}
            pageLoads={pageLoads}
            onShown={hash => onShown(pageIndex, hash)}
         />
         {scale > 0 && underlay?.(scale)}
         {/* Under the regions, so a click on text picks the text; over the veil, so a guide is picked through it. */}
         {scale > 0 && guides !== undefined && (
            <TypstGuideStrips {...guides} scale={scale} pageWidthPt={page.widthPt} pageHeightPt={page.heightPt} onHover={setHoveredGuideId} />
         )}
         {scale > 0 && regions.map(region => {
            const isSelected = selectedRegions.includes(region)
            const isAside = isSelected && isChromeAside
            // An error panel keeps its own tint; the accent ring alone marks it as selected or hovered.
            const isErrorPanel = quarantine.get(region.id)?.state === 'error'
            return (
               <button
                  key={regionKey(region)}
                  type="button"
                  data-region-id={region.id}
                  data-region-copy={copyAttribute(region.copy)}
                  data-column-lines={region.columnLines?.join(' ')}
                  onPointerDown={event => handleRegionPointerDown(region, event)}
                  onMouseDown={event => onTextPress?.(region.id, region.copy ?? null, event)}
                  onClick={event => handleRegionClick(region, event)}
                  onDoubleClick={event => handleRegionDoubleClick(region, event)}
                  onContextMenu={event => handleRegionContextMenu(region, event)}
                  onMouseEnter={() => setHoveredId(region.id)}
                  onMouseLeave={() => setHoveredId(current => (current === region.id ? null : current))}
                  // Inset box-shadow rings and outlines, not borders, so selection never shifts the region box.
                  className={`absolute rounded-[2px] transition-[background-color,box-shadow,opacity] ${
                     isSelected && isTyping ? TYPING_RING : regionClasses(toneOf?.(region.id) ?? 'flow', isSelected && !isRingHidden, isErrorPanel, refusedId === region.id, isTextRegion?.(region.id) === true)
                  } ${isAside ? 'pointer-events-none opacity-0' : ''}`}
                  style={regionButtonStyle(region, scale, page)}
               />
            )
         })}
         {scale > 0 && previewId !== null && regions.filter(region => region.id === previewId).map(region => (
            <div
               key={`preview-${regionKey(region)}`}
               aria-hidden="true"
               data-preview-ring={region.id}
               className="pointer-events-none absolute rounded-[2px] outline-dashed outline-2 outline-offset-[3px] outline-accent-fill"
               style={regionButtonStyle(region, scale, page)}
            />
         ))}
         {scale > 0 && breakMarkers.map(marker => (
            <TypstPageBreakMarker
               key={`break-${marker.nodeId}`}
               nodeId={marker.nodeId}
               box={breakMarkerBox(marker, scale)}
               isSelected={selectedId === marker.nodeId && !isChromeAside}
               onSelect={onSelect}
            />
         ))}
         {scale > 0 && guides !== undefined && (
            <TypstGuideLines
               layer={guides.layer}
               isFull={guides.isFull}
               scale={scale}
               pageWidthPt={page.widthPt}
               pageHeightPt={page.heightPt}
               hoveredId={hoveredGuideId}
            />
         )}
         {scale > 0 && overlay?.(scale, hoveredId)}
         {scale > 0 && hoveredRegion !== undefined && (
            <VectorBadge
               floating
               style={{ left: hoveredRegion.x * scale - REGION_PADDING_PX, top: hoveredRegion.y * scale - REGION_PADDING_PX - VECTOR_BADGE_RISE_PX }}
            />
         )}
         {scale > 0 && placedChrome?.(scale)}
         {scale > 0 && !isSelectedQuarantined && columnChrome?.(scale)}
         {scale > 0 && linesChrome?.(scale)}
         {scale > 0 && penChrome?.(scale)}
         {scale > 0 && regions.map(region => {
            const nodeId = region.id
            const summary = quarantine.get(nodeId)
            if (summary === undefined) return null
            return (
               <TypstQuarantineFrame
                  key={`quarantine-${regionKey(region)}`}
                  box={paddedRegionBox(region, scale)}
                  state={summary.state}
                  onGoToError={() => onGoToError(nodeId)}
               />
            )
         })}
         {selectionChrome === 'moving' && box !== null && (
            <div
               aria-hidden="true"
               data-move-veil=""
               className="pointer-events-none absolute rounded-[2px]"
               style={{ ...boxOnPage(box, page.widthPt * scale, page.heightPt * scale), background: `color-mix(in srgb, ${pageFill} ${MOVE_VEIL_PERCENT}%, transparent)`, animation: 'sidebar-fadein 150ms ease both' }}
            />
         )}
         {showsToolbar && (
            // Over every piece of page chrome, which tops out at z-40, and under menus and popovers.
            <div
               ref={toolbarRef}
               data-selection-toolbar={selectionChrome}
               data-toolbar-side={toolbarSide}
               className={`absolute z-[45] transition-opacity duration-150 ${toolbarSide === 'above' ? '-translate-y-full' : ''} ${
                  selectionChrome === 'moving' ? 'opacity-0' : selectionChrome === 'landing' ? 'pointer-events-none opacity-0' : ''
               }`}
               style={{ left: toolbarBox.left, top: toolbarTop(toolbarBox, toolbarSide, { above: toolbarClearance, below: toolbarClearanceBelow }) }}
            >
               {toolbar}
            </div>
         )}
         {canResize && selectedRegion !== null && selectedWidth !== null && (
            <TypstWidthHandles
               key={regionKey(selectedRegion)}
               region={selectedRegion}
               side={selectedWidth.side}
               widthPercent={selectedWidth.percent}
               scalesHeight={selectedWidth.scalesHeight}
               scale={scale}
               snapBoxes={regions.filter(region => region.id !== selectedRegion.id).map(region => ({ x: region.x, width: region.width }))}
               snapping={snapping}
               onCommit={onResizeWidth}
               stepsAside={isChromeAside}
            />
         )}
         {scale > 0 && heldMarks.map((shape, index) => {
            if (shape.kind === 'lifted') {
               return (
                  <TypstLiftedPixels
                     key={`held-${index}`}
                     baseUrl={shape.pixels.baseUrl}
                     layerUrl={shape.pixels.layerUrl}
                     layer={shape.layer}
                     rotation={shape.rotation}
                     pivot={shape.pivot}
                     scale={scale}
                  />
               )
            }
            const look = markLookOf(shape, scale)
            return look === null ? null : <TypstPageMark key={`held-${index}`} look={look} position="absolute" />
         })}
      </div>
   )
}
