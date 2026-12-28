/*
 * Point editing over one page: the path drawn in the accent as it is edited, its points (corners square, smooth points
 * round, the picked one filled), the picked point's handles, and on the segment under the pointer a wider stroke with
 * a plus where a click adds a point. The points, the handles and the segments take the pointer; nothing else does, so
 * the page around the path stays clickable. Drawn at the page's pt->px scale, in the accent.
 */

// -- React Imports --
import type { MouseEvent, PointerEvent } from 'react'

// -- Utils Imports --
import { pathSegments } from '../lib/typst/model/pathModel'

// -- Type Imports --
import type { PathHandleSide, PathSegment } from '../lib/typst/model/pathModel'
import type { PathNode, PathPoint } from '../lib/typst/model/types'

// #########
// # TYPES #
// #########

/** What point editing shows on a page, in page points. */
export interface PathPointView {
   nodes:    readonly PathNode[]
   closed:   boolean
   /** The picked point, whose handles show. */
   selected: number | null
   /** The segment under the pointer and the point on it a click adds. */
   hover:    { segment: number; point: PathPoint } | null
}

interface TypstPathPointChromeProps {
   view:           PathPointView
   scale:          number
   pageWidthPt:    number
   pageHeightPt:   number
   onPointDown:    (index: number, event: PointerEvent<Element>) => void
   onHandleDown:   (index: number, side: PathHandleSide, event: PointerEvent<Element>) => void
   onSegmentDown:  (segment: number, event: PointerEvent<Element>) => void
   onSegmentMove:  (segment: number, event: PointerEvent<Element>) => void
   onSegmentLeave: () => void
}

// #############
// # CONSTANTS #
// #############

const NODE_STROKE = 1.6

// The reach of a point, a handle and a segment under the pointer, in pixels: wider than they are drawn.
const NODE_HIT_RADIUS_PX = 8
const HANDLE_HIT_RADIUS_PX = 7
const SEGMENT_HIT_WIDTH_PX = 10

const HANDLE_SIDES: readonly PathHandleSide[] = ['in', 'out']

// ###########
// # HELPERS #
// ###########

function pointText(point: PathPoint, scale: number): string {
   return `${point.x * scale} ${point.y * scale}`
}

function segmentData(segment: PathSegment, scale: number): string {
   return `M ${pointText(segment.start, scale)} C ${pointText(segment.controlStart, scale)} ${pointText(segment.controlEnd, scale)} ${pointText(segment.end, scale)}`
}

function stopClick(event: MouseEvent<HTMLElement>): void {
   event.stopPropagation()
}

// #############
// # COMPONENT #
// #############

export function TypstPathPointChrome({
   view, scale, pageWidthPt, pageHeightPt, onPointDown, onHandleDown, onSegmentDown, onSegmentMove, onSegmentLeave,
}: TypstPathPointChromeProps) {
   const { nodes, closed, selected, hover } = view
   const segments = pathSegments(nodes, closed)
   const picked = selected === null ? undefined : nodes[selected]
   const hovered = hover === null ? undefined : segments[hover.segment]

   return (
      <div
         data-path-points=""
         className="pointer-events-none absolute inset-0 z-[50] text-(--paper-accent)"
         onClick={stopClick}
         onDoubleClick={stopClick}
         onContextMenu={event => {
            event.preventDefault()
            event.stopPropagation()
         }}
      >
         <svg className="absolute left-0 top-0 overflow-visible" width={pageWidthPt * scale} height={pageHeightPt * scale}>
            {segments.map((segment, index) => (
               <path key={`curve-${index}`} data-path-curve="" d={segmentData(segment, scale)} fill="none" stroke="currentColor" strokeWidth={1.5} />
            ))}
            {hovered !== undefined && hover !== null && (
               <>
                  <path data-path-hover="" d={segmentData(hovered, scale)} fill="none" stroke="currentColor" strokeWidth={4} strokeLinecap="round" opacity={0.45} />
                  <g data-path-plus="" transform={`translate(${pointText(hover.point, scale)})`}>
                     <circle r={8} className="fill-white" stroke="currentColor" strokeWidth={1.5} />
                     <path d="M -3.5 0 H 3.5 M 0 -3.5 V 3.5" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" />
                  </g>
               </>
            )}
            {segments.map((segment, index) => (
               <path
                  key={`hit-${index}`}
                  data-path-segment={index}
                  d={segmentData(segment, scale)}
                  fill="none"
                  stroke="transparent"
                  strokeWidth={SEGMENT_HIT_WIDTH_PX}
                  pointerEvents="stroke"
                  className="cursor-copy"
                  onPointerDown={event => onSegmentDown(index, event)}
                  onPointerMove={event => onSegmentMove(index, event)}
                  onPointerLeave={onSegmentLeave}
               />
            ))}
            {picked !== undefined && selected !== null && HANDLE_SIDES.map(side => {
               const handle = picked[side]
               if (handle === undefined) return null
               return (
                  <g key={`handle-${side}`} data-path-handle={side}>
                     <line x1={picked.x * scale} y1={picked.y * scale} x2={handle.x * scale} y2={handle.y * scale} stroke="currentColor" strokeWidth={1} />
                     <circle cx={handle.x * scale} cy={handle.y * scale} r={3.5} className="fill-white" stroke="currentColor" strokeWidth={1.5} />
                     <circle
                        cx={handle.x * scale}
                        cy={handle.y * scale}
                        r={HANDLE_HIT_RADIUS_PX}
                        fill="transparent"
                        pointerEvents="all"
                        className="cursor-move"
                        onPointerDown={event => onHandleDown(selected, side, event)}
                     />
                  </g>
               )
            })}
            {nodes.map((node, index) => {
               const fill = index === selected ? 'fill-current' : 'fill-white'
               return (
                  <g key={`node-${index}`} data-path-node={node.smooth === true ? 'smooth' : 'corner'} data-selected={index === selected ? '' : undefined}>
                     {node.smooth === true
                        ? <circle cx={node.x * scale} cy={node.y * scale} r={4.5} className={fill} stroke="currentColor" strokeWidth={NODE_STROKE} />
                        : <rect x={node.x * scale - 4} y={node.y * scale - 4} width={8} height={8} className={fill} stroke="currentColor" strokeWidth={NODE_STROKE} />}
                     <circle
                        cx={node.x * scale}
                        cy={node.y * scale}
                        r={NODE_HIT_RADIUS_PX}
                        fill="transparent"
                        pointerEvents="all"
                        className="cursor-move"
                        onPointerDown={event => onPointDown(index, event)}
                     />
                  </g>
               )
            })}
         </svg>
      </div>
   )
}
