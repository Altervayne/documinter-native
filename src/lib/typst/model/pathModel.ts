/*
 * The geometry of a path shape. A path is a run of cubic segments between its nodes, a handle-free one straight. Its
 * frame is its curve's tight bounds (read from where each segment's derivative turns, not from its handles), so after
 * an edit the path is renormalized: the frame shrinks or grows to the new bounds, moving so that every point of the
 * drawing stays where it was on the page under the item's rotation, and the nodes are re-expressed in it on the
 * stored grid. Also here: the paths a polygon and a star convert to, a segment split at a point of its curve (de
 * Casteljau), a node removed with its neighbours joined, a node or a handle moved, a node made a corner or smooth,
 * and the outline flattened for hit testing. Coordinates are fractions of a frame, as the model stores them; frames
 * are in points.
 */

// -- Utils Imports --
import { regularPolygonPoints, starPoints } from '../shapeGeometry'

// -- Type Imports --
import type { OrientedFrame } from '../compilePreview'
import type { PathNode, PathPoint, PathShape } from './types'
import type { ShapePoint } from '../shapeGeometry'

// #########
// # TYPES #
// #########

/** One segment of a path as a cubic: from its start through two control points to its end. A side with no handle
 *  has its control point on its own end. */
export interface PathSegment {
   start:        PathPoint
   controlStart: PathPoint
   controlEnd:   PathPoint
   end:          PathPoint
   /** Neither end has a handle on this segment, so it is straight. */
   isStraight:   boolean
}

/** The least and greatest coordinate a path's curve reaches on each axis. */
export interface PathBounds {
   minX: number
   minY: number
   maxX: number
   maxY: number
}

/** Which handle of a node: `in` bends the segment that ends at it, `out` the one that starts there. */
export type PathHandleSide = 'in' | 'out'

/** A path's nodes as fractions of `frame`, a frame in points that turns by its rotation about its center. */
export interface FramedPath {
   frame:  OrientedFrame
   closed: boolean
   nodes:  PathNode[]
}

// #############
// # CONSTANTS #
// #############

/** The step every stored path coordinate sits on. */
export const PATH_GRID = 1e-4

export const PATH_NODES_MIN = 2

const GRID_STEPS = 1 / PATH_GRID

// A coordinate within this of a grid step is on it: floating point never lands exactly.
const GRID_TOLERANCE = 1e-6

// A path is already normalized when its bounds sit within half a grid step of 0 and 1: rounding its handles onto the
// grid moves a curve's turning point by at most that much, so a normalized path renormalizes to itself.
const NORMALIZED_SLACK = PATH_GRID / 2 + 1e-9

// A span shorter than this, in points, is no span: the path is flat on that axis.
const FLAT_SPAN_PT = 1e-6

// The size an axis of no size takes while its path is edited, in points. Any size works: the axis is only a scale.
const EDIT_AXIS_PT = 1

// The samples a segment is first read at for the point nearest the pointer, and the passes that narrow it down.
const NEAREST_SAMPLES = 32
const NEAREST_PASSES = 24

// ###########
// # HELPERS #
// ###########

function onGrid(value: number): number {
   const rounded = Math.round(value * GRID_STEPS) / GRID_STEPS
   return rounded === 0 ? 0 : rounded
}

function isOnGrid(value: number): boolean {
   return Math.abs(value * GRID_STEPS - Math.round(value * GRID_STEPS)) < GRID_TOLERANCE
}

function pointOf(point: PathPoint): PathPoint {
   return { x: point.x, y: point.y }
}

function between(from: PathPoint, to: PathPoint, t: number): PathPoint {
   return { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t }
}

function samePoint(first: PathPoint, second: PathPoint): boolean {
   return first.x === second.x && first.y === second.y
}

/** A node with each coordinate passed through `map` on its axis, its handles and flag kept as they are. */
function mappedNode(node: PathNode, map: (point: PathPoint) => PathPoint): PathNode {
   let mapped: PathNode = map(node)
   if (node.in !== undefined) mapped = { ...mapped, in: map(node.in) }
   if (node.out !== undefined) mapped = { ...mapped, out: map(node.out) }
   if (node.smooth === true) mapped = { ...mapped, smooth: true }
   return mapped
}

/** The point at `t` along a cubic segment. */
export function segmentPointAt(segment: PathSegment, t: number): PathPoint {
   const rest = 1 - t
   const weights = [rest * rest * rest, 3 * rest * rest * t, 3 * rest * t * t, t * t * t]
   const controls = [segment.start, segment.controlStart, segment.controlEnd, segment.end]
   return {
      x: controls.reduce((sum, control, index) => sum + weights[index] * control.x, 0),
      y: controls.reduce((sum, control, index) => sum + weights[index] * control.y, 0),
   }
}

/** Where in (0, 1) one coordinate of a cubic with these four control values stops rising or falling: the roots of
 *  its derivative, a quadratic (a line when its leading term vanishes). */
function turningTimes(start: number, controlStart: number, controlEnd: number, end: number): number[] {
   const quadratic = -start + 3 * controlStart - 3 * controlEnd + end
   const linear = 2 * (start - 2 * controlStart + controlEnd)
   const constant = controlStart - start
   let roots: number[]
   if (Math.abs(quadratic) < 1e-12) {
      roots = Math.abs(linear) < 1e-12 ? [] : [-constant / linear]
   } else {
      const discriminant = linear * linear - 4 * quadratic * constant
      if (discriminant < 0) return []
      const root = Math.sqrt(discriminant)
      roots = [(-linear + root) / (2 * quadratic), (-linear - root) / (2 * quadratic)]
   }
   return roots.filter(t => t > 0 && t < 1)
}

/** One axis of the renormalized frame: where the bounds fall on it and how long it is, in fractions of the old frame
 *  and in points. An axis shorter than FLAT_SPAN_PT is flat. */
function axisSpan(min: number, max: number, sizePt: number): { min: number; span: number; isFlat: boolean } {
   const span = max - min
   return { min, span, isFlat: span * sizePt < FLAT_SPAN_PT }
}

function isNormalizedAxis(min: number, max: number, isFlat: boolean): boolean {
   return Math.abs(min) <= NORMALIZED_SLACK && Math.abs(max - (isFlat ? 0 : 1)) <= NORMALIZED_SLACK
}

// ##############
// # PUBLIC API #
// ##############

/** A path's segments in order, the closing one back to the first node last when it is closed. */
export function pathSegments(nodes: readonly PathNode[], closed: boolean): PathSegment[] {
   const count = closed ? nodes.length : nodes.length - 1
   return Array.from({ length: Math.max(0, count) }, (_, index) => {
      const from = nodes[index]
      const to = nodes[(index + 1) % nodes.length]
      return {
         start:        pointOf(from),
         controlStart: from.out === undefined ? pointOf(from) : pointOf(from.out),
         controlEnd:   to.in === undefined ? pointOf(to) : pointOf(to.in),
         end:          pointOf(to),
         isStraight:   from.out === undefined && to.in === undefined,
      }
   })
}

/** The tight bounds of a path's curve: its nodes and, on each curved segment, the points where it turns on an axis.
 *  A handle that pulls a curve past its nodes widens them only as far as the curve goes. */
export function pathBounds(nodes: readonly PathNode[], closed: boolean): PathBounds {
   const reached: PathPoint[] = nodes.map(pointOf)
   for (const segment of pathSegments(nodes, closed)) {
      if (segment.isStraight) continue
      const { start, controlStart, controlEnd, end } = segment
      const times = [
         ...turningTimes(start.x, controlStart.x, controlEnd.x, end.x),
         ...turningTimes(start.y, controlStart.y, controlEnd.y, end.y),
      ]
      for (const t of times) reached.push(segmentPointAt(segment, t))
   }
   const xs = reached.map(point => point.x)
   const ys = reached.map(point => point.y)
   return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) }
}

/** A point in fractions of `frame` on the page: its place in the unrotated frame, turned by the frame's rotation
 *  about its center. */
export function framePointToPage(frame: OrientedFrame, point: PathPoint): PathPoint {
   const radians = frame.rotation * Math.PI / 180
   const cosine = Math.cos(radians)
   const sine = Math.sin(radians)
   const localX = (point.x - 0.5) * frame.width
   const localY = (point.y - 0.5) * frame.height
   return { x: frame.centerX + localX * cosine - localY * sine, y: frame.centerY + localX * sine + localY * cosine }
}

/** A page point in fractions of `frame`, turned back by its rotation; 0 on an axis of no size. */
export function pagePointToFrame(frame: OrientedFrame, point: PathPoint): PathPoint {
   const radians = frame.rotation * Math.PI / 180
   const cosine = Math.cos(radians)
   const sine = Math.sin(radians)
   const offsetX = point.x - frame.centerX
   const offsetY = point.y - frame.centerY
   const localX = offsetX * cosine + offsetY * sine
   const localY = -offsetX * sine + offsetY * cosine
   return {
      x: frame.width === 0 ? 0 : localX / frame.width + 0.5,
      y: frame.height === 0 ? 0 : localY / frame.height + 0.5,
   }
}

/**
 * A path in the frame of its curve's tight bounds: the frame takes the bounds' size (zero on an axis the path is flat
 * along, every coordinate 0 there) and the same rotation, its center moved so that every point of the drawing keeps
 * its place on the page, and the nodes are re-expressed in it on the grid. A path whose bounds already fill its frame
 * comes back in that frame, only rounded onto the grid, so renormalizing twice gives the first result.
 */
export function renormalizePath(path: FramedPath): FramedPath {
   const { frame, closed, nodes } = path
   const bounds = pathBounds(nodes, closed)
   const axisX = axisSpan(bounds.minX, bounds.maxX, frame.width)
   const axisY = axisSpan(bounds.minY, bounds.maxY, frame.height)
   // A flat axis whose frame still has a size there is not normalized: the frame loses that size.
   const keepsFlatSize = (axisX.isFlat && frame.width !== 0) || (axisY.isFlat && frame.height !== 0)
   if (!keepsFlatSize && isNormalizedAxis(bounds.minX, bounds.maxX, axisX.isFlat) && isNormalizedAxis(bounds.minY, bounds.maxY, axisY.isFlat)) {
      return { frame, closed, nodes: nodes.map(node => mappedNode(node, point => ({ x: onGrid(point.x), y: onGrid(point.y) }))) }
   }
   const center = framePointToPage(frame, {
      x: axisX.isFlat ? axisX.min : axisX.min + axisX.span / 2,
      y: axisY.isFlat ? axisY.min : axisY.min + axisY.span / 2,
   })
   const width = axisX.isFlat ? 0 : axisX.span * frame.width
   const height = axisY.isFlat ? 0 : axisY.span * frame.height
   const remap = (point: PathPoint): PathPoint => ({
      x: axisX.isFlat ? 0 : onGrid((point.x - axisX.min) / axisX.span),
      y: axisY.isFlat ? 0 : onGrid((point.y - axisY.min) / axisY.span),
   })
   return {
      frame:  { centerX: center.x, centerY: center.y, width, height, rotation: frame.rotation },
      closed,
      nodes:  nodes.map(node => mappedNode(node, remap)),
   }
}

/** A path in a frame it can be edited in: its own, with an axis of no size given a small one about the same center
 *  and its coordinates there re-expressed, so a point can move off the line it lies on. */
export function editablePath(path: FramedPath): FramedPath {
   const { frame } = path
   if (frame.width > 0 && frame.height > 0) return path
   const width = frame.width > 0 ? frame.width : EDIT_AXIS_PT
   const height = frame.height > 0 ? frame.height : EDIT_AXIS_PT
   const restate = (value: number, size: number, editSize: number): number => 0.5 + (value - 0.5) * size / editSize
   const remap = (point: PathPoint): PathPoint => ({
      x: frame.width > 0 ? point.x : restate(point.x, frame.width, width),
      y: frame.height > 0 ? point.y : restate(point.y, frame.height, height),
   })
   return { frame: { ...frame, width, height }, closed: path.closed, nodes: path.nodes.map(node => mappedNode(node, remap)) }
}

/** Whether a path holds what the model stores: two or more nodes, each point in [0, 1], every coordinate finite. */
export function isSoundPath(shape: PathShape): boolean {
   const isFinitePoint = (point: PathPoint | undefined): boolean => point === undefined || (Number.isFinite(point.x) && Number.isFinite(point.y))
   return typeof shape.closed === 'boolean' && shape.nodes.length >= PATH_NODES_MIN && shape.nodes.every(node =>
      isFinitePoint(node) && node.x >= 0 && node.x <= 1 && node.y >= 0 && node.y <= 1 && isFinitePoint(node.in) && isFinitePoint(node.out))
}

/** Whether every coordinate of a path, its handles' too, sits on the stored grid. */
export function isPathOnGrid(nodes: readonly PathNode[]): boolean {
   return nodes.every(node => [node, node.in, node.out].every(point => point === undefined || (isOnGrid(point.x) && isOnGrid(point.y))))
}

function cornerPath(points: readonly ShapePoint[]): PathShape {
   return { kind: 'path', closed: true, nodes: points.map(point => ({ x: onGrid(point.x), y: onGrid(point.y) })) }
}

/** A regular polygon as a closed path of corners, the points it draws on the grid: it fills its frame as before. */
export function pathFromPolygon(sides: number): PathShape {
   return cornerPath(regularPolygonPoints(sides))
}

/** A star as a closed path of corners, outer point first, the points it draws on the grid. */
export function pathFromStar(points: number, innerRatio: number): PathShape {
   return cornerPath(starPoints(points, innerRatio))
}

/**
 * The path with a node added on segment `segment` at `t` in (0, 1), the curve unchanged: a straight segment gains a
 * corner on its line, where its cubic is at `t`; a curved one is split by de Casteljau, its ends' handles shortened to the halves and the new
 * node smooth between its two. Not on the grid: a commit renormalizes it. Null for a segment or a `t` out of range.
 */
export function splitPathSegment(shape: PathShape, segment: number, t: number): PathShape | null {
   const segments = pathSegments(shape.nodes, shape.closed)
   if (!Number.isInteger(segment) || segment < 0 || segment >= segments.length || !(t > 0 && t < 1)) return null
   const { start, controlStart, controlEnd, end, isStraight } = segments[segment]
   const nodes = [...shape.nodes]
   const endIndex = (segment + 1) % nodes.length
   let added: PathNode
   if (isStraight) {
      // The point the segment's cubic reaches at `t` (its controls on its ends), so `t` reads the same on every segment.
      added = segmentPointAt(segments[segment], t)
   } else {
      const towardStart = between(start, controlStart, t)
      const across = between(controlStart, controlEnd, t)
      const towardEnd = between(controlEnd, end, t)
      const handleIn = between(towardStart, across, t)
      const handleOut = between(across, towardEnd, t)
      added = { ...between(handleIn, handleOut, t), in: handleIn, out: handleOut, smooth: true }
      const { out: _out, ...startRest } = nodes[segment]
      nodes[segment] = samePoint(towardStart, start) ? startRest : { ...startRest, out: towardStart }
      const { in: _in, ...endRest } = nodes[endIndex]
      nodes[endIndex] = samePoint(towardEnd, end) ? endRest : { ...endRest, in: towardEnd }
   }
   nodes.splice(segment + 1, 0, added)
   return { ...shape, nodes }
}

/** The path without node `index`, its neighbours joined by the segment their own handles shape; an open path's new
 *  end loses the handle that pointed past it. Null when it would leave fewer than two nodes. */
export function removePathNode(shape: PathShape, index: number): PathShape | null {
   if (!Number.isInteger(index) || index < 0 || index >= shape.nodes.length || shape.nodes.length - 1 < PATH_NODES_MIN) return null
   const nodes = shape.nodes.filter((_, position) => position !== index)
   if (!shape.closed && index === 0) {
      const { in: _in, ...first } = nodes[0]
      nodes[0] = first
   }
   if (!shape.closed && index === shape.nodes.length - 1) {
      const { out: _out, ...last } = nodes[nodes.length - 1]
      nodes[nodes.length - 1] = last
   }
   return { ...shape, nodes }
}

/** The path with node `index` at `to`, its handles carried along with it. Null for an index out of range. */
export function movePathNode(shape: PathShape, index: number, to: PathPoint): PathShape | null {
   const node = shape.nodes[index]
   if (!Number.isInteger(index) || node === undefined) return null
   const shiftX = to.x - node.x
   const shiftY = to.y - node.y
   const nodes = [...shape.nodes]
   nodes[index] = mappedNode(node, point => ({ x: point.x + shiftX, y: point.y + shiftY }))
   return { ...shape, nodes }
}

/** The path with the `side` handle of node `index` at `to`; on a smooth node the other handle, where it has one,
 *  mirrors it through the node. Null for an index out of range or a side the node has no handle on. */
export function movePathHandle(shape: PathShape, index: number, side: PathHandleSide, to: PathPoint): PathShape | null {
   const node = shape.nodes[index]
   if (!Number.isInteger(index) || node === undefined || node[side] === undefined) return null
   const other: PathHandleSide = side === 'in' ? 'out' : 'in'
   let moved: PathNode = { ...node, [side]: pointOf(to) }
   if (node.smooth === true && node[other] !== undefined) moved = { ...moved, [other]: { x: 2 * node.x - to.x, y: 2 * node.y - to.y } }
   const nodes = [...shape.nodes]
   nodes[index] = moved
   return { ...shape, nodes }
}

/**
 * The path with node `index` a corner or smooth. A corner loses its handles, so both of its segments meet it straight.
 * A smooth node gets two mirrored handles: half the span between the handles it had (a single handle reaches both
 * ways as far as it does), or, when it had none, along the line from the node before it to the node after it, a sixth
 * of that span each way, as a Catmull-Rom curve through its neighbours sets them. The first or last node of an open
 * path keeps only the handle that bends a segment. Null for an index out of range.
 */
export function setPathNodeSmooth(shape: PathShape, index: number, smooth: boolean): PathShape | null {
   const node = shape.nodes[index]
   if (!Number.isInteger(index) || node === undefined) return null
   const anchor = pointOf(node)
   const nodes = [...shape.nodes]
   if (!smooth) {
      nodes[index] = anchor
      return { ...shape, nodes }
   }
   const count = nodes.length
   const before = shape.closed || index > 0 ? nodes[(index - 1 + count) % count] : undefined
   const after = shape.closed || index < count - 1 ? nodes[(index + 1) % count] : undefined
   const inward = node.in ?? (node.out === undefined ? anchor : { x: 2 * anchor.x - node.out.x, y: 2 * anchor.y - node.out.y })
   const outward = node.out ?? (node.in === undefined ? anchor : { x: 2 * anchor.x - node.in.x, y: 2 * anchor.y - node.in.y })
   let reach = { x: (outward.x - inward.x) / 2, y: (outward.y - inward.y) / 2 }
   if (reach.x === 0 && reach.y === 0) {
      // Neighbours on either side, or the one there is; a closed path of two meets the same one twice.
      const isAcross = before !== undefined && after !== undefined && !samePoint(before, after)
      const from = isAcross || after === undefined ? before ?? anchor : anchor
      const to = after ?? anchor
      const share = isAcross ? 6 : 3
      reach = { x: (to.x - from.x) / share, y: (to.y - from.y) / share }
   }
   let smoothed: PathNode = { ...anchor, smooth: true }
   if (before !== undefined) smoothed = { ...smoothed, in: { x: anchor.x - reach.x, y: anchor.y - reach.y } }
   if (after !== undefined) smoothed = { ...smoothed, out: { x: anchor.x + reach.x, y: anchor.y + reach.y } }
   nodes[index] = smoothed
   return { ...shape, nodes }
}

/** `path` in a frame it can be edited in (editablePath), with `edit` run on its nodes there; null when the edit
 *  refuses. The result is what setPlacedPath commits. */
export function editedPath(path: FramedPath, edit: (shape: PathShape) => PathShape | null): FramedPath | null {
   const editable = editablePath(path)
   const edited = edit({ kind: 'path', closed: editable.closed, nodes: editable.nodes })
   return edited === null ? null : { frame: editable.frame, closed: edited.closed, nodes: edited.nodes }
}

/** A path's nodes on the page: every point and handle turned out of its frame by framePointToPage. */
export function pathNodesOnPage(path: FramedPath): PathNode[] {
   return path.nodes.map(node => mappedNode(node, point => framePointToPage(path.frame, point)))
}

/** Where along a cubic segment, from 0 to 1, its curve comes nearest `point`: the nearest of evenly spaced samples,
 *  then narrowed between its neighbours. */
export function nearestSegmentTime(segment: PathSegment, point: PathPoint): number {
   const distanceAt = (t: number): number => {
      const on = segmentPointAt(segment, t)
      return Math.hypot(on.x - point.x, on.y - point.y)
   }
   let best = 0
   for (let step = 1; step <= NEAREST_SAMPLES; step += 1) {
      if (distanceAt(step / NEAREST_SAMPLES) < distanceAt(best / NEAREST_SAMPLES)) best = step
   }
   let low = Math.max(0, (best - 1) / NEAREST_SAMPLES)
   let high = Math.min(1, (best + 1) / NEAREST_SAMPLES)
   for (let pass = 0; pass < NEAREST_PASSES; pass += 1) {
      const third = (high - low) / 3
      if (distanceAt(low + third) < distanceAt(high - third)) high -= third
      else low += third
   }
   return (low + high) / 2
}

/** A path's outline as straight runs: its first node, then each straight segment's end and `steps` points along each
 *  curved one; a closed path ends back on its first node. */
export function flattenedPath(nodes: readonly PathNode[], closed: boolean, steps: number): PathPoint[] {
   if (nodes.length === 0) return []
   const points: PathPoint[] = [pointOf(nodes[0])]
   for (const segment of pathSegments(nodes, closed)) {
      if (segment.isStraight) {
         points.push(segment.end)
         continue
      }
      for (let step = 1; step <= steps; step += 1) points.push(segmentPointAt(segment, step / steps))
   }
   return points
}
