/*
 * The tile each tiling preset repeats, a square as wide as the tiling's spacing, drawn in one paint. Every part is a
 * filled polygon or circle sized in percent of the tile and no two parts overlap, so a translucent paint keeps one
 * alpha everywhere. Stripes and hatch run diagonally and join across the tile edges.
 */

// -- Utils Imports --
import { typstLength } from './documintStyle'

// -- Type Imports --
import type { PlacedTiling, TilingPreset } from './model/types'

// #########
// # TYPES #
// #########

/** A corner of a part, in percent of the tile from its top left. */
export type TilePoint = readonly [number, number]

/** What a preset's tile draws: filled polygons, and for the dots a circle, all in percent of the tile. */
export interface TileGeometry {
   polygons: readonly (readonly TilePoint[])[]
   circle?:  { x: number; y: number; diameter: number }
}

// #############
// # CONSTANTS #
// #############

/** One diagonal band from the bottom left to the top right, and the two corners of its neighbours. */
const STRIPES: readonly (readonly TilePoint[])[] = [
   [[0, 0], [15, 0], [0, 15]],
   [[0, 85], [85, 0], [100, 0], [100, 15], [15, 100], [0, 100]],
   [[100, 85], [100, 100], [85, 100]],
]

/** Both diagonals as one cross, so where they meet is painted once. */
const HATCH: readonly (readonly TilePoint[])[] = [[
   [0, 0], [10, 0], [50, 40], [90, 0], [100, 0], [100, 10], [60, 50], [100, 90],
   [100, 100], [90, 100], [50, 60], [10, 100], [0, 100], [0, 90], [40, 50], [0, 10],
]]

/** The top edge and the left edge as one corner piece. */
const GRID: readonly (readonly TilePoint[])[] = [[[0, 0], [100, 0], [100, 10], [10, 10], [10, 100], [0, 100]]]

const CHECKS: readonly (readonly TilePoint[])[] = [
   [[0, 0], [50, 0], [50, 50], [0, 50]],
   [[50, 50], [100, 50], [100, 100], [50, 100]],
]

const DOT = { x: 30, y: 30, diameter: 40 }

// ###########
// # HELPERS #
// ###########

function polygons(parts: readonly (readonly TilePoint[])[], paint: string): string {
   return parts.map(part => `#place(polygon(fill: ${paint}, ${part.map(([x, y]) => `(${x}%, ${y}%)`).join(', ')}))`).join('')
}

/** The parts a preset's tile is drawn from, for the emitter and for a preview of the tile. */
export function tileGeometry(preset: TilingPreset): TileGeometry {
   switch (preset) {
      case 'stripes': return { polygons: STRIPES }
      case 'dots':    return { polygons: [], circle: DOT }
      case 'grid':    return { polygons: GRID }
      case 'hatch':   return { polygons: HATCH }
      case 'checks':  return { polygons: CHECKS }
   }
}

function tileBody(preset: TilingPreset, paint: string): string {
   const { polygons: parts, circle } = tileGeometry(preset)
   const dot = circle === undefined ? '' : `#place(dx: ${circle.x}%, dy: ${circle.y}%, circle(width: ${circle.diameter}%, fill: ${paint}))`
   return polygons(parts, paint) + dot
}

// ##############
// # PUBLIC API #
// ##############

/** A tiling fill in Typst, its tile drawn in `paint` (a Typst color). */
export function tilingSource(tiling: PlacedTiling, paint: string): string {
   const side = typstLength(tiling.spacing)
   return `tiling(size: (${side}, ${side}))[${tileBody(tiling.preset, paint)}]`
}
