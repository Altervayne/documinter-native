/*
 * The chrome of a selected placed item on one page: its resize handles and rotation handle on the frame itself
 * (turned with it, so a turned stamp is grabbed where it is drawn), the pin to its anchor, the hatch over the text
 * it covers, and while a gesture runs, the lifted pixels, the frame's ring where the item goes (or a resize's
 * dashed frame, padded like the ring so it sits where the ring lands on release), the snapping guides, the gap
 * measure and the readout; for an item of a repeat's template, an echo on each other copy of the page (its ring
 * dashed, its readout lighter). A line shows a handle on each end instead. Everything is computed ahead (see
 * useTypstPlacedGesture); this only draws it at the page's scale. Only the handles take the pointer.
 */

// -- React Imports --
import type { PointerEvent } from 'react'

// -- Icon Imports --
import { RotateCw } from 'lucide-react'

// -- Type Imports --
import type { LabelFlip } from '../lib/typst/canvasLabelPlacement'
import type { OrientedFrame } from '../lib/typst/compilePreview'
import type { MeasureView, PlacedChromeView, ReadoutView } from '../lib/typst/placedChromeView'
import type { FrameHandle } from '../lib/typst/placedTransform'
import type { LineEnd } from '../lib/typst/lineEnds'

// -- Lib Imports --
import { handleCursor } from '../lib/typst/placedTransform'
import { REGION_PADDING_PX } from '../lib/typst/svgMetrics'

// -- Style Imports --
import './typstPlacedChrome.css'

// -- Component Imports --
import { VectorBadge } from '../atoms/VectorBadge'
import { TypstAnchorPin } from './TypstAnchorPin'
import { TypstCanvasLabel } from './TypstCanvasLabel'
import { TypstLiftedPixels } from './TypstLiftedPixels'

// #########
// # TYPES #
// #########

interface TypstPlacedChromeProps {
   view:          PlacedChromeView
   scale:         number
   /** The page's size in points, which guides run across. */
   pageWidthPt:   number
   pageHeightPt:  number
   rotateTitle:   string
   onResizeStart: (handle: FrameHandle, event: PointerEvent<HTMLElement>) => void
   onRotateStart: (event: PointerEvent<HTMLElement>) => void
   onLineEndStart: (end: LineEnd, event: PointerEvent<HTMLElement>) => void
   /** A double-click on a handle: that axis goes back to fitting the content, or an image frame fits its picture. */
   onHandleReset: (handle: FrameHandle) => void
}

// #############
// # CONSTANTS #
// #############

// Where each handle sits on the frame, as fractions of its size.
const HANDLE_POSITIONS: Record<FrameHandle, [number, number]> = {
   nw: [0, 0], n: [0.5, 0], ne: [1, 0], e: [1, 0.5], se: [1, 1], s: [0.5, 1], sw: [0, 1], w: [0, 0.5],
}

// The readout's distance from its point, and the measure label's under its line.
const READOUT_GAP_PX = 10
const MEASURE_LABEL_GAP_PX = 7

// The Vector badge's height and gap above the frame's box.
const BADGE_RISE_PX = 19

// Diagonal stripes in an amber that reads on white: chrome over text the item covers, never printed.
const OVERLAP_HATCH = 'repeating-linear-gradient(-45deg, color-mix(in srgb, #d97706 50%, transparent) 0 1.5px, transparent 1.5px 6px)'

// The selection ring of a region (see TypstCanvasPage), carried with the frame over the lifted pixels.
const RING_CLASS = 'pointer-events-none absolute z-[25] rounded-[2px] bg-(--paper-accent)/10 shadow-[inset_0_0_0_2px_var(--paper-accent)]'

// A 12 px dot with a 20 px hit area around it.
const HANDLE_CLASS = "pointer-events-auto absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-(--paper-accent) bg-white shadow-sm before:absolute before:-inset-1 before:rounded-full before:content-['']"

const LINE_ENDS: readonly LineEnd[] = ['start', 'end']

const PILL_CLASS = 'pointer-events-none absolute z-[35] whitespace-nowrap rounded bg-accent-fill px-1.5 py-px font-mono text-[10.5px] font-semibold leading-4 text-on-accent shadow-lg'

// ###########
// # HELPERS #
// ###########

/** A frame's box on the page in pixels, padded like a selection ring, and the rotation to turn it by. */
function frameStyle(frame: OrientedFrame, scale: number, padding: number): { left: number; top: number; width: number; height: number; transform?: string } {
   return {
      left:      (frame.centerX - frame.width / 2) * scale - padding,
      top:       (frame.centerY - frame.height / 2) * scale - padding,
      width:     frame.width * scale + padding * 2,
      height:    frame.height * scale + padding * 2,
      transform: frame.rotation === 0 ? undefined : `rotate(${frame.rotation}deg)`,
   }
}

/** Where the Vector badge sits: above the top-left corner of the box a turned frame spans on the page, in pixels. */
function badgePoint(frame: OrientedFrame, scale: number): { left: number; top: number } {
   const radians = frame.rotation * Math.PI / 180
   const halfWidth = (Math.abs(frame.width * Math.cos(radians)) + Math.abs(frame.height * Math.sin(radians))) / 2
   const halfHeight = (Math.abs(frame.width * Math.sin(radians)) + Math.abs(frame.height * Math.cos(radians))) / 2
   return { left: (frame.centerX - halfWidth) * scale - REGION_PADDING_PX, top: (frame.centerY - halfHeight) * scale - REGION_PADDING_PX - BADGE_RISE_PX }
}

/** An above or below readout flips over the frame to the other side; one beside its point stays beside it. */
function readoutFlip(readout: ReadoutView, scale: number): LabelFlip | undefined {
   return readout.placement === 'right' ? undefined : { side: readout.placement, gap: READOUT_GAP_PX, across: readout.across * scale }
}

function readoutTransform(placement: ReadoutView['placement']): string {
   switch (placement) {
      case 'above': return `translate(-50%, calc(-100% - ${READOUT_GAP_PX}px))`
      case 'below': return `translate(-50%, ${READOUT_GAP_PX}px)`
      case 'right': return `translate(${READOUT_GAP_PX}px, -50%)`
   }
}

// #############
// # COMPONENT #
// #############

export function TypstPlacedChrome({ view, scale, pageWidthPt, pageHeightPt, rotateTitle, onResizeStart, onRotateStart, onLineEndStart, onHandleReset }: TypstPlacedChromeProps) {
   const { lifted, handles, ring, outline, guides, measure, readout, pin, overlaps, echoes = [] } = view
   const lineEnds = handles?.lineEnds ?? null
   return (
      <>
         {lifted !== null && (
            <TypstLiftedPixels
               baseUrl={lifted.baseUrl}
               layerUrl={lifted.layerUrl}
               layer={lifted.layer}
               rotation={lifted.rotation}
               pivot={lifted.pivot}
               fit={lifted.fit}
               scale={scale}
            />
         )}
         {overlaps.map((overlap, index) => (
            <div
               key={`overlap-${index}`}
               aria-hidden="true"
               className="pointer-events-none absolute z-[15] overflow-hidden"
               style={{ left: overlap.clip.x * scale, top: overlap.clip.y * scale, width: overlap.clip.width * scale, height: overlap.clip.height * scale }}
            >
               <div
                  className="absolute shadow-[inset_0_0_0_1.5px_#d97706]"
                  style={{
                     backgroundImage: OVERLAP_HATCH,
                     ...frameStyle(overlap.frame, scale, 0),
                     left:         (overlap.frame.centerX - overlap.frame.width / 2 - overlap.clip.x) * scale,
                     top:          (overlap.frame.centerY - overlap.frame.height / 2 - overlap.clip.y) * scale,
                     borderRadius: overlap.radiusPt * scale,
                  }}
               />
            </div>
         ))}
         {pin !== null && (
            <TypstAnchorPin
               itemCenter={{ x: pin.itemCenter.x * scale, y: pin.itemCenter.y * scale }}
               anchorPoint={{ x: pin.anchorPoint.x * scale, y: pin.anchorPoint.y * scale }}
               anchorBox={{ left: pin.anchorBox.x * scale, top: pin.anchorBox.y * scale, width: pin.anchorBox.width * scale, height: pin.anchorBox.height * scale }}
               label={pin.label}
               side={pin.side}
               position="absolute"
            />
         )}
         {guides.map((guide, index) => (
            <div
               key={`guide-${index}`}
               aria-hidden="true"
               className={`pointer-events-none absolute z-20 border-dashed border-(--paper-accent) ${guide.orientation === 'vertical' ? 'w-0 border-l' : 'h-0 border-t'}`}
               style={guide.orientation === 'vertical'
                  ? { left: guide.position * scale, top: 0, height: pageHeightPt * scale }
                  : { top: guide.position * scale, left: 0, width: pageWidthPt * scale }}
            />
         ))}
         {measure !== null && <MeasureLine measure={measure} scale={scale} />}
         {outline !== null && (
            <div
               aria-hidden="true"
               data-placed-outline=""
               className="pointer-events-none absolute z-20 rounded-[2px] border-[1.5px] border-dashed border-(--paper-accent)"
               style={frameStyle(outline, scale, REGION_PADDING_PX)}
            />
         )}
         {ring !== null && <div aria-hidden="true" data-placed-ring="" className={RING_CLASS} style={frameStyle(ring, scale, REGION_PADDING_PX)} />}
         {echoes.map((echo, index) => (
            <span key={`echo-${index}`}>
               <div aria-hidden="true" data-placed-echo="" className="placed-echo-ring" style={frameStyle(echo.ring, scale, REGION_PADDING_PX)} />
               <TypstCanvasLabel
                  aria-hidden="true"
                  className="placed-echo-readout"
                  style={{ left: echo.readout.at.x * scale, top: echo.readout.at.y * scale, transform: readoutTransform(echo.readout.placement) }}
                  flip={readoutFlip(echo.readout, scale)}
               >
                  {echo.readout.text}
               </TypstCanvasLabel>
            </span>
         ))}
         {handles !== null && (
            <div
               className={`pointer-events-none absolute z-30 rounded-[2px] ${handles.dashed ? 'border border-dashed border-(--paper-accent)/60' : ''}`}
               style={frameStyle(handles.frame, scale, REGION_PADDING_PX)}
            >
               {handles.canRotate && (
                  <>
                     <span aria-hidden="true" className="absolute left-1/2 top-[-16px] h-4 w-0 border-l-[1.5px] border-(--paper-accent)" />
                     <div
                        data-placed-handle="rotate"
                        title={rotateTitle}
                        onPointerDown={onRotateStart}
                        className="pointer-events-auto absolute left-1/2 top-[-22px] flex h-4 w-4 -translate-x-1/2 -translate-y-1/2 cursor-grab items-center justify-center rounded-full border-2 border-(--paper-accent) bg-white text-(--paper-accent) shadow-sm before:absolute before:-inset-0.5 before:rounded-full before:content-['']"
                     >
                        <RotateCw size={10} />
                     </div>
                  </>
               )}
               {handles.handles.map(handle => {
                  const [fractionX, fractionY] = HANDLE_POSITIONS[handle]
                  return (
                     <div
                        key={handle}
                        data-placed-handle={handle}
                        title={handles.titles === null ? undefined : handle.length === 2 ? handles.titles.corner : handles.titles.side}
                        onPointerDown={event => onResizeStart(handle, event)}
                        onDoubleClick={event => { event.stopPropagation(); onHandleReset(handle) }}
                        className={HANDLE_CLASS}
                        style={{ left: `${fractionX * 100}%`, top: `${fractionY * 100}%`, cursor: handleCursor(handle, handles.frame.rotation) }}
                     />
                  )
               })}
            </div>
         )}
         {lineEnds !== null && LINE_ENDS.map(end => (
            <div
               key={end}
               data-placed-handle={`line-${end}`}
               onPointerDown={event => onLineEndStart(end, event)}
               className={`${HANDLE_CLASS} z-30 cursor-move`}
               style={{ left: lineEnds[end].x * scale, top: lineEnds[end].y * scale }}
            />
         ))}
         {handles?.isVector === true && (
            <VectorBadge floating style={badgePoint(handles.frame, scale)} />
         )}
         {readout !== null && (
            <TypstCanvasLabel
               aria-hidden="true"
               className={PILL_CLASS}
               style={{ left: readout.at.x * scale, top: readout.at.y * scale, transform: readoutTransform(readout.placement) }}
               flip={readoutFlip(readout, scale)}
            >
               {readout.text}
            </TypstCanvasLabel>
         )}
      </>
   )
}

// ###########
// # MEASURE #
// ###########

/** A solid line with an end tick at each side, and its length under it (beside it for a vertical gap). */
function MeasureLine({ measure, scale }: { measure: MeasureView; scale: number }) {
   const length = (measure.end - measure.start) * scale
   const isHorizontal = measure.axis === 'x'
   const lineStyle = isHorizontal
      ? { left: measure.start * scale, top: measure.across * scale, width: length }
      : { left: measure.across * scale, top: measure.start * scale, height: length }
   const tick = isHorizontal ? 'top-[-5px] h-[9px] w-0 border-l border-(--paper-accent)' : 'left-[-5px] w-[9px] h-0 border-t border-(--paper-accent)'
   return (
      <>
         <div aria-hidden="true" className={`pointer-events-none absolute z-20 border-(--paper-accent) ${isHorizontal ? 'h-0 border-t' : 'w-0 border-l'}`} style={lineStyle}>
            <span className={`absolute ${tick} ${isHorizontal ? 'left-0' : 'top-0'}`} />
            <span className={`absolute ${tick} ${isHorizontal ? 'right-0' : 'bottom-0'}`} />
         </div>
         <TypstCanvasLabel
            aria-hidden="true"
            className={PILL_CLASS}
            style={isHorizontal
               ? { left: (measure.start * scale) + length / 2, top: measure.across * scale + MEASURE_LABEL_GAP_PX, transform: 'translateX(-50%)' }
               : { left: measure.across * scale + MEASURE_LABEL_GAP_PX, top: (measure.start * scale) + length / 2, transform: 'translateY(-50%)' }}
            flip={isHorizontal ? { side: 'below', gap: MEASURE_LABEL_GAP_PX, across: 0 } : undefined}
         >
            {measure.text}
         </TypstCanvasLabel>
      </>
   )
}
