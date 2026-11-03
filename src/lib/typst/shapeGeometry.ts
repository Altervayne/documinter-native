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
 *  radius, stretched to their bounds. */
function stretchedRing(count: number, radiusAt: (index: number) => number): ShapePoint[] {
   const raw = Array.from({ length: count }, (_, index) => {
      const angle = -Math.PI / 2 + (2 * Math.PI * index) / count
      const radius = radiusAt(index)
      return { x: radius * Math.cos(angle), y: radius * Math.sin(angle) }
   })
   const xs = raw.map(point => point.x)
   const ys = raw.map(point => point.y)
   const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
   return raw.map(point => ({ x: (point.x - minX) / (maxX - minX), y: (point.y - minY) / (maxY - minY) }))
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
