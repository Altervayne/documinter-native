/*
 * The pen over one page while it is armed or drawing: a surface that takes the pointer for it, and over it the path
 * so far (corners square, smooth points round, the last point filled with its handles out), the dashed rubber band
 * from the last point to where the pointer aims, the ring that closes the path on its first point, the snap lines
 * caught that light no guide, and a pill with the aimed position. Drawn at the page's pt->px scale, in the accent.
 */

// -- React Imports --
import type { MouseEvent, PointerEvent } from 'react'

// -- Context / Hook Imports --
import { useLang } from '../contexts/LangContext'
import { useLengthFormat } from '../hooks/useLengthFormat'

// -- Utils Imports --
import { lengthNumber, unitSymbol } from '../lib/lengthUnits'
import { pathSegments } from '../lib/typst/model/pathModel'
import { ptToMm } from '../lib/typst/pageContentArea'

// -- Type Imports --
import type { PathNode, PathPoint } from '../lib/typst/model/types'
import type { PenView } from '../lib/typst/penGeometry'
import type { SnapGuide } from '../lib/typst/placedTransform'

// -- Style Imports --
import './typstPenOverlay.css'

// #########
// # TYPES #
// #########

interface TypstPenOverlayProps {
   view:          PenView | null
   scale:         number
   pageWidthPt:   number
   pageHeightPt:  number
   /** The snap lines the aim caught that light no guide, drawn dashed across the page. */
   snaps:         readonly SnapGuide[]
   onPointerDown: (event: PointerEvent<HTMLElement>) => void
   onPointerMove: (event: PointerEvent<HTMLElement>) => void
   onPointerLeave: () => void
   onDoubleClick: () => void
}

// #############
// # CONSTANTS #
// #############

const PILL_CLASS = 'absolute -translate-y-full whitespace-nowrap rounded bg-current px-1.5 py-px font-mono text-[10.5px] font-semibold leading-4 shadow-lg'

// The pill sits up and to the right of the aim, or to its left in the page's last fifth, clear of the paper's edge.
const PILL_OFFSET_PX = 10
const PILL_FLIP_SHARE = 0.8

const NODE_STROKE = 1.6

// ###########
// # HELPERS #
// ###########

function pointText(point: PathPoint, scale: number): string {
   return `${point.x * scale} ${point.y * scale}`
}

/** The SVG path data of the open path through `nodes`, at `scale`. */
function curveData(nodes: readonly PathNode[], scale: number): string {
   const segments = pathSegments(nodes, false)
   if (segments.length === 0) return ''
   return `M ${pointText(segments[0].start, scale)} ${segments.map(segment => (
      `C ${pointText(segment.controlStart, scale)} ${pointText(segment.controlEnd, scale)} ${pointText(segment.end, scale)}`
   )).join(' ')}`
}

function stopClick(event: MouseEvent<HTMLElement>): void {
   event.stopPropagation()
}

// #############
// # COMPONENT #
// #############

export function TypstPenOverlay({ view, scale, pageWidthPt, pageHeightPt, snaps, onPointerDown, onPointerMove, onPointerLeave, onDoubleClick }: TypstPenOverlayProps) {
   const { t } = useLang()
   const format = useLengthFormat()
   const nodes = view?.nodes ?? []
   const cursor = view?.cursor ?? null
   const last = nodes[nodes.length - 1]
   const first = nodes[0]
   const pillText = cursor === null ? '' : view?.closes === true
      ? t.typstPenClose
      : t.typstPenPill
         .replace('{x}', () => lengthNumber(ptToMm(cursor.x), format, 'readout'))
         .replace('{y}', () => lengthNumber(ptToMm(cursor.y), format, 'readout'))
         .replace('{unit}', () => unitSymbol(format.unit, format))

   return (
      <>
         <div
            data-pen-surface=""
            className="typst-pen-surface absolute inset-0 z-[49]"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerLeave={onPointerLeave}
            onDoubleClick={onDoubleClick}
            onClick={stopClick}
            onContextMenu={event => {
               event.preventDefault()
               event.stopPropagation()
            }}
         />
         <div aria-hidden="true" data-pen-overlay="" className="pointer-events-none absolute inset-0 z-[50] text-accent-fill">
            {snaps.map((guide, index) => (
               <div
                  key={`snap-${index}`}
                  className={`absolute border-dashed border-current ${guide.orientation === 'vertical' ? 'w-0 border-l' : 'h-0 border-t'}`}
                  style={guide.orientation === 'vertical'
                     ? { left: guide.position * scale, top: 0, height: pageHeightPt * scale }
                     : { top: guide.position * scale, left: 0, width: pageWidthPt * scale }}
               />
            ))}
            <svg className="absolute left-0 top-0 overflow-visible" width={pageWidthPt * scale} height={pageHeightPt * scale}>
               {nodes.length > 1 && <path data-pen-path="" d={curveData(nodes, scale)} fill="none" stroke="currentColor" strokeWidth={1.5} />}
               {last !== undefined && cursor !== null && (
                  <path
                     data-pen-rubber=""
                     d={`M ${pointText(last, scale)} C ${pointText(last.out ?? last, scale)} ${pointText(cursor, scale)} ${pointText(cursor, scale)}`}
                     fill="none"
                     stroke="currentColor"
                     strokeWidth={1.5}
                     strokeDasharray="5 4"
                     opacity={0.85}
                  />
               )}
               {last?.smooth === true && [last.in, last.out].map((handle, index) => handle !== undefined && (
                  <g key={`handle-${index}`} data-pen-handle="">
                     <line x1={last.x * scale} y1={last.y * scale} x2={handle.x * scale} y2={handle.y * scale} stroke="currentColor" strokeWidth={1} />
                     <circle cx={handle.x * scale} cy={handle.y * scale} r={3.5} className="fill-canvas" stroke="currentColor" strokeWidth={1.5} />
                  </g>
               ))}
               {nodes.map((node, index) => {
                  const fill = index === nodes.length - 1 ? 'fill-current' : 'fill-canvas'
                  return node.smooth === true
                     ? <circle key={`node-${index}`} data-pen-node="smooth" cx={node.x * scale} cy={node.y * scale} r={4.5} className={fill} stroke="currentColor" strokeWidth={NODE_STROKE} />
                     : <rect key={`node-${index}`} data-pen-node="corner" x={node.x * scale - 4} y={node.y * scale - 4} width={8} height={8} className={fill} stroke="currentColor" strokeWidth={NODE_STROKE} />
               })}
               {view?.closes === true && first !== undefined && (
                  <circle data-pen-close="" cx={first.x * scale} cy={first.y * scale} r={10} fill="currentColor" fillOpacity={0.16} stroke="currentColor" strokeWidth={1.5} />
               )}
            </svg>
            {cursor !== null && (
               <>
                  <span
                     className="absolute h-[5px] w-[5px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-current shadow-[0_0_0_1.5px_var(--color-canvas)]"
                     style={{ left: cursor.x * scale, top: cursor.y * scale }}
                  />
                  <span
                     data-pen-pill=""
                     className={`${PILL_CLASS} ${cursor.x > pageWidthPt * PILL_FLIP_SHARE ? '-translate-x-full' : ''}`}
                     style={{
                        left: cursor.x * scale + (cursor.x > pageWidthPt * PILL_FLIP_SHARE ? -PILL_OFFSET_PX : PILL_OFFSET_PX),
                        top:  cursor.y * scale - PILL_OFFSET_PX,
                     }}
                  >
                     <span className="text-on-accent">{pillText}</span>
                  </span>
               </>
            )}
         </div>
      </>
   )
}
