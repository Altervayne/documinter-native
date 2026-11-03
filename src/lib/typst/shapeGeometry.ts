/*
 * The points of the parametric shapes, as fractions of their frame: a regular polygon and a star, each with its first
 * vertex straight up and stretched to its tight bounds, so every coordinate runs from exactly 0 to exactly 1 and the
 * frame is what the shape draws. The emitter writes them as percent points; hit testing reads the same numbers.
 */

// #########
// # TYPES #
// #########

/** A point as fractions of its frame's width and height, from the top left. */
export interface ShapePoint {
   x: number
   y: number
}

// #############
// # CONSTANTS #
// #############

export const POLYGON_SIDES_MIN = 3
export const POLYGON_SIDES_MAX = 64
export const STAR_POINTS_MIN = 3
export const STAR_POINTS_MAX = 64

// ###########
// # HELPERS #
// ###########

/** Points on circles about the origin, the first at the top and going clockwise, `radiusAt` giving each one's
 *  radius. */
function ring(count: number, radiusAt: (index: number) => number): ShapePoint[] {
   return Array.from({ length: count }, (_, index) => {
      const angle = -Math.PI / 2 + (2 * Math.PI * index) / count
      const radius = radiusAt(index)
      return { x: radius * Math.cos(angle), y: radius * Math.sin(angle) }
   })
}

function extentOf(values: readonly number[]): { min: number; span: number } {
   const min = Math.min(...values)
   return { min, span: Math.max(...values) - min }
}

/** The ring stretched to its bounds. */
function stretchedRing(count: number, radiusAt: (index: number) => number): ShapePoint[] {
   const raw = ring(count, radiusAt)
   const horizontal = extentOf(raw.map(point => point.x))
   const vertical = extentOf(raw.map(point => point.y))
   return raw.map(point => ({ x: (point.x - horizontal.min) / horizontal.span, y: (point.y - vertical.min) / vertical.span }))
}

/** Height over width of the ring as drawn without stretching. */
function ringAspect(count: number, radiusAt: (index: number) => number): number {
   const raw = ring(count, radiusAt)
   return extentOf(raw.map(point => point.y)).span / extentOf(raw.map(point => point.x)).span
}

// ##############
// # PUBLIC API #
// ##############

export function regularPolygonPoints(sides: number): ShapePoint[] {
   return stretchedRing(sides, () => 1)
}

/** A star's outer points and notches in turn, outer first. */
export function starPoints(points: number, innerRatio: number): ShapePoint[] {
   return stretchedRing(points * 2, index => (index % 2 === 0 ? 1 : innerRatio))
}

/** Height over width of a regular polygon drawn without stretching. */
export function regularPolygonAspect(sides: number): number {
   return ringAspect(sides, () => 1)
}

/** Height over width of a star drawn without stretching. */
export function starAspect(points: number, innerRatio: number): number {
   return ringAspect(points * 2, index => (index % 2 === 0 ? 1 : innerRatio))
}
