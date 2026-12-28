/*
 * What a Shapes card makes: a placed item drawing its shape, with nothing in it, at the size it is dropped at and in
 * its starting paint. A polygon starts with six sides, a star with five points notched at 0.45 of their radius; both
 * sizes are their tight bounds, so the frame is what they draw. A line is as long as its width, with no height.
 */

// -- Utils Imports --
import { lengthToPt } from './pageContentArea'

// -- Type Imports --
import type { ShapeCardKind } from './blockKinds'
import type { Length, NodeId, PlacedNode, PlacedShape, PlacedStroke } from './model/types'

// #############
// # CONSTANTS #
// #############

const POLYGON_SIDES = 6
const STAR_POINTS = 5
const STAR_INNER_RATIO = 0.45

// The size each card drops at; a line has no height.
const DROP_SIZES: Record<ShapeCardKind, { width: Length; height?: Length }> = {
   rectangle: { width: { unit: 'mm', value: 40 }, height: { unit: 'mm', value: 25 } },
   ellipse:   { width: { unit: 'mm', value: 30 }, height: { unit: 'mm', value: 30 } },
   line:      { width: { unit: 'mm', value: 60 } },
   polygon:   { width: { unit: 'mm', value: 26 }, height: { unit: 'mm', value: 30 } },
   star:      { width: { unit: 'mm', value: 30 }, height: { unit: 'mm', value: 28.5 } },
}

export const STARTING_FILL = '#e8eef6'
export const STARTING_STROKE: PlacedStroke = { widthPt: 1, color: '#7d8a9c' }

// ##############
// # PUBLIC API #
// ##############

/** The shape a card's item draws. */
export function newShape(kind: ShapeCardKind): PlacedShape {
   switch (kind) {
      case 'polygon': return { kind, sides: POLYGON_SIDES }
      case 'star':    return { kind, points: STAR_POINTS, innerRatio: STAR_INNER_RATIO }
      default:        return { kind }
   }
}

/** The frame a card's item drops as, in points: its width and its height, zero for a line. */
export function shapeDropSizePt(kind: ShapeCardKind): { widthPt: number; heightPt: number } {
   const { width, height } = DROP_SIZES[kind]
   return { widthPt: lengthToPt(width), heightPt: height === undefined ? 0 : lengthToPt(height) }
}

/** The item a Shapes card inserts: behind the text, at its drop size and in its starting paint, holding nothing.
 *  Where it lands sets its offsets, its list and its lock. */
export function newShapeNode(kind: ShapeCardKind, newId: () => NodeId): PlacedNode {
   const { width, height } = DROP_SIZES[kind]
   return {
      kind:   'placed',
      id:     newId(),
      dx:     { unit: 'mm', value: 0 },
      dy:     { unit: 'mm', value: 0 },
      width:  { ...width },
      ...(height === undefined ? {} : { height: { ...height } }),
      layer:  'background',
      frame:  kind === 'line' ? { stroke: { ...STARTING_STROKE } } : { fill: STARTING_FILL },
      shape:  newShape(kind),
      body:   [],
   }
}
