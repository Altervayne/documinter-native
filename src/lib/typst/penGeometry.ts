/*
 * The geometry of drawing a path with the pen, in page points. A click places a corner; a drag from it pulls the
 * point's out handle and mirrors its in handle, making it smooth. Shift steps a point's direction from the point
 * before it, and a handle's from its own point, by 45 degrees; otherwise a point snaps to the lines of the guides and
 * margins around it, unless freed (Alt, or snapping off). A point aimed at the first one closes the path. The finished
 * path is renormalized: its frame is its curve's tight bounds on the page. Pure.
 */

// -- Type Imports --
import type { FramedPath } from './model/pathModel'
import type { Length, PathNode, PathPoint } from './model/types'
import type { PageRect } from './pageContentArea'
import type { SnapGuide } from './placedTransform'

// -- Utils Imports --
import { PATH_NODES_MIN, renormalizePath } from './model/pathModel'
import { PT_PER_MM } from './pageContentArea'
import { snapMove } from './placedTransform'

// #########
// # TYPES #
// #########

/** How the pointer is held: Shift steps the angle, `free` catches nothing, a point snaps to the lines of `targets`
 *  within `thresholdPt`, and one within `closeReachPt` of the first point closes the path. */
export interface PenAimOptions {
   shiftKey:     boolean
   free:         boolean
   targets:      readonly PageRect[]
   thresholdPt:  number
   closeReachPt: number
}

/** Where a press at the pointer puts the next point, the guides it caught, and whether it closes the path there. */
export interface PenAim {
   point:  PathPoint
   guides: SnapGuide[]
   closes: boolean
}

/** What the pen draws over one page: the points placed so far, the pointer where it aims (null while a handle is
 *  dragged or the pointer is elsewhere), whether a press there closes the path, and the guides the aim caught. */
export interface PenView {
   nodes:  readonly PathNode[]
   cursor: PathPoint | null
   closes: boolean
   guides: readonly SnapGuide[]
}

// #############
// # CONSTANTS #
// #############

const STEP_DEGREES = 45

// Pen points are page points: a frame one point square with its top left on the page's is the page itself.
const PAGE_FRAME = { centerX: 0.5, centerY: 0.5, width: 1, height: 1, rotation: 0 }

// A frame's size is written to the ten-thousandth of a millimetre, as a path edit writes it.
const LENGTH_STEPS = 10000

// ###########
// # HELPERS #
// ###########

function distance(first: PathPoint, second: PathPoint): number {
   return Math.hypot(second.x - first.x, second.y - first.y)
}

/** `to` turned about `from` onto the nearest multiple of 45 degrees, at the same distance. */
function stepped(from: PathPoint, to: PathPoint): PathPoint {
   const length = distance(from, to)
   const radians = Math.round(Math.atan2(to.y - from.y, to.x - from.x) * 180 / Math.PI / STEP_DEGREES) * STEP_DEGREES * Math.PI / 180
   return { x: from.x + length * Math.cos(radians), y: from.y + length * Math.sin(radians) }
}

// ##############
// # PUBLIC API #
// ##############

export function isNearPoint(first: PathPoint, second: PathPoint, reachPt: number): boolean {
   return distance(first, second) <= reachPt
}

/** Where a press at `pointer` puts the point after `nodes`: on the first point when it is within reach and there
 *  are enough points to close on it; with Shift, stepped from the last point; otherwise snapped. */
export function aimPoint(nodes: readonly PathNode[], pointer: PathPoint, options: PenAimOptions): PenAim {
   const first = nodes[0]
   if (first !== undefined && nodes.length >= PATH_NODES_MIN && isNearPoint(first, pointer, options.closeReachPt)) {
      return { point: { x: first.x, y: first.y }, guides: [], closes: true }
   }
   const last = nodes[nodes.length - 1]
   if (options.shiftKey && last !== undefined) return { point: stepped(last, pointer), guides: [], closes: false }
   const snapped = snapMove({ x: pointer.x, y: pointer.y, width: 0, height: 0 }, options.targets, options.thresholdPt, options.free)
   return { point: { x: snapped.rect.x, y: snapped.rect.y }, guides: snapped.guides, closes: false }
}

/** The point placed at `anchor` while the pointer drags to `pointer`: a corner until the drag is `minimumPt` long,
 *  then smooth, its out handle at the pointer (stepped about the anchor with Shift) and its in handle mirrored. */
export function draggedNode(anchor: PathPoint, pointer: PathPoint, shiftKey: boolean, minimumPt: number): PathNode {
   const handle = shiftKey ? stepped(anchor, pointer) : pointer
   if (distance(anchor, handle) < minimumPt) return { x: anchor.x, y: anchor.y }
   return {
      x:      anchor.x,
      y:      anchor.y,
      in:     { x: 2 * anchor.x - handle.x, y: 2 * anchor.y - handle.y },
      out:    { x: handle.x, y: handle.y },
      smooth: true,
   }
}

/** The path the placed points make, in the frame of its curve's tight bounds on the page; null under two points. */
export function penPath(nodes: readonly PathNode[], closed: boolean): FramedPath | null {
   if (nodes.length < PATH_NODES_MIN) return null
   return renormalizePath({ frame: PAGE_FRAME, closed, nodes: [...nodes] })
}

/** A frame size in points as the item stores it, in millimetres. */
export function pathFrameLength(points: number): Length {
   const value = Math.round(points / PT_PER_MM * LENGTH_STEPS) / LENGTH_STEPS
   return { unit: 'mm', value: value === 0 ? 0 : value }
}
