/*
 * Whether a page point lands on a shape item, from the shape's own geometry rather than its frame: a star's corner
 * or the hole of an unfilled ring is a miss. Page points throughout, the item's rotation applied. A fill takes the
 * inside; a border takes a band of half its width plus a few screen pixels, so a thin or dashed border is still hit
 * along its gaps; a line, and a path flat along an axis, takes a band at least LINE_HIT_BAND_PX tall on screen. A
 * shape that paints nothing is hit inside, so it can still be picked. A path's curves are read as short straight runs;
 * an open path is filled as if closed, as Typst draws it, and stroked along its own segments only.
 */

// -- Utils Imports --
import { lengthToPt } from './pageContentArea'
import { flattenedPath } from './model/pathModel'
import { regularPolygonPoints, starPoints } from './shapeGeometry'

// -- Type Imports --
import type { OrientedFrame } from './compilePreview'
import type { PathShape, PlacedNode, PlacedShape } from './model/types'
import type { ShapePoint } from './shapeGeometry'

// #############
// # CONSTANTS #
// #############

/** The least height on screen, in pixels, of the band a line is hit along. */
export const LINE_HIT_BAND_PX = 9

// How far past the edge of a border, in screen pixels, a press still lands on it.
const STROKE_TOLERANCE_PX = 3

// The straight runs each curved segment of a path is read as.
const CURVE_STEPS = 24

// #########
// # TYPES #
// #########

/** A point in the unrotated frame, from its top left, in page points. */
interface FramePoint {
   x: number
   y: number
}

/** How a closed shape answers a point: whether the point is inside, and its distance to the outline. */
interface OutlineReading {
   isInside: boolean
   distance: number
}

// ###########
// # HELPERS #
// ###########

/** The point in the frame's own axes: turned back by the frame's rotation about its center, from its top left. */
function toFrame(frame: OrientedFrame, point: { x: number; y: number }): FramePoint {
   const radians = frame.rotation * Math.PI / 180
   const cosine = Math.cos(radians)
   const sine = Math.sin(radians)
   const offsetX = point.x - frame.centerX
   const offsetY = point.y - frame.centerY
   return {
      x: offsetX * cosine + offsetY * sine + frame.width / 2,
      y: -offsetX * sine + offsetY * cosine + frame.height / 2,
   }
}

function segmentDistance(point: FramePoint, start: FramePoint, end: FramePoint): number {
   const runX = end.x - start.x
   const runY = end.y - start.y
   const lengthSquared = runX * runX + runY * runY
   const along = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, ((point.x - start.x) * runX + (point.y - start.y) * runY) / lengthSquared))
   return Math.hypot(point.x - (start.x + along * runX), point.y - (start.y + along * runY))
}

/** A rectangle with its corners rounded by `radius`, from its signed distance: negative inside. */
function roundedRectReading(point: FramePoint, width: number, height: number, radius: number): OutlineReading {
   const corner = Math.max(0, Math.min(radius, width / 2, height / 2))
   const overX = Math.abs(point.x - width / 2) - (width / 2 - corner)
   const overY = Math.abs(point.y - height / 2) - (height / 2 - corner)
   const signed = Math.hypot(Math.max(overX, 0), Math.max(overY, 0)) + Math.min(Math.max(overX, overY), 0) - corner
   return { isInside: signed <= 0, distance: Math.abs(signed) }
}

/** An ellipse filling the frame. The distance is a first-order estimate, close to the outline where the band is
 *  read. */
function ellipseReading(point: FramePoint, width: number, height: number): OutlineReading {
   const radiusX = width / 2
   const radiusY = height / 2
   const offsetX = point.x - radiusX
   const offsetY = point.y - radiusY
   // A flat ellipse is the segment across its frame.
   if (radiusX === 0 || radiusY === 0) return { isInside: false, distance: segmentDistance(point, { x: 0, y: 0 }, { x: width, y: height }) }
   const scaled = Math.hypot(offsetX / radiusX, offsetY / radiusY)
   const gradient = Math.hypot(offsetX / (radiusX * radiusX), offsetY / (radiusY * radiusY))
   const distance = gradient === 0 ? Math.min(radiusX, radiusY) : Math.abs(scaled * (scaled - 1) / gradient)
   return { isInside: scaled <= 1, distance }
}

/** A closed polygon by the even-odd rule, its distance the nearest of its edges. */
function polygonReading(point: FramePoint, vertices: readonly FramePoint[]): OutlineReading {
   let isInside = false
   let distance = Infinity
   vertices.forEach((vertex, index) => {
      const previous = vertices[(index + vertices.length - 1) % vertices.length]
      if ((vertex.y > point.y) !== (previous.y > point.y)) {
         const crossingX = previous.x + (point.y - previous.y) / (vertex.y - previous.y) * (vertex.x - previous.x)
         if (point.x < crossingX) isInside = !isInside
      }
      distance = Math.min(distance, segmentDistance(point, previous, vertex))
   })
   return { isInside, distance }
}

/** The outline of a shape drawn as straight segments, in frame points; null for a shape with a curved outline. */
function straightOutline(shape: PlacedShape, width: number, height: number): FramePoint[] | null {
   let fractions: ShapePoint[]
   switch (shape.kind) {
      case 'polygon': fractions = regularPolygonPoints(shape.sides); break
      case 'star':    fractions = starPoints(shape.points, shape.innerRatio); break
      default:        return null
   }
   return fractions.map(fraction => ({ x: fraction.x * width, y: fraction.y * height }))
}

function pathReading(shape: PathShape, point: FramePoint, width: number, height: number): OutlineReading {
   const outline = flattenedPath(shape.nodes, shape.closed, CURVE_STEPS).map(fraction => ({ x: fraction.x * width, y: fraction.y * height }))
   const area = polygonReading(point, outline)
   if (shape.closed) return area
   let distance = Infinity
   for (let index = 1; index < outline.length; index += 1) distance = Math.min(distance, segmentDistance(point, outline[index - 1], outline[index]))
   return { isInside: area.isInside, distance }
}

function closedReading(node: PlacedNode, shape: PlacedShape, point: FramePoint, width: number, height: number): OutlineReading {
   if (shape.kind === 'path') return pathReading(shape, point, width, height)
   const outline = straightOutline(shape, width, height)
   if (outline !== null) return polygonReading(point, outline)
   if (shape.kind === 'ellipse') return ellipseReading(point, width, height)
   const radius = node.frame?.radius
   return roundedRectReading(point, width, height, radius === undefined ? 0 : lengthToPt(radius))
}

// ##############
// # PUBLIC API #
// ##############

/**
 * Whether `point` lands on the shape item `node` laid out in `frame` (placedGeometry.ts placedLayoutBox), on a page
 * drawn at `scale` screen pixels per point. False for an item that draws no shape.
 */
export function isPointOnShape(node: PlacedNode, frame: OrientedFrame, point: { x: number; y: number }, scale: number): boolean {
   const shape = node.shape
   if (shape === undefined || scale <= 0) return false
   const local = toFrame(frame, point)
   const stroke = node.frame?.stroke
   const band = (stroke === undefined ? 0 : stroke.widthPt / 2) + STROKE_TOLERANCE_PX / scale
   if (shape.kind === 'line') {
      const distance = segmentDistance(local, { x: 0, y: frame.height / 2 }, { x: frame.width, y: frame.height / 2 })
      return distance <= Math.max(band, LINE_HIT_BAND_PX / 2 / scale)
   }
   const reading = closedReading(node, shape, local, frame.width, frame.height)
   if (shape.kind === 'path' && (frame.width === 0 || frame.height === 0)) return reading.distance <= Math.max(band, LINE_HIT_BAND_PX / 2 / scale)
   const hasFill = node.frame?.fill !== undefined
   if (reading.isInside && (hasFill || stroke === undefined)) return true
   return stroke !== undefined && reading.distance <= band
}
