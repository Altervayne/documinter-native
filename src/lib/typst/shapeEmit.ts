/*
 * A shape item in native Typst, so the exported source needs no helper: a rect, an ellipse, a line in a box of no
 * height, or a polygon of percent points in a box of the frame's size, which the points fill. No clip: it would cut
 * the outer half of the stroke at the frame. A stroke keeps the plain `width + paint` form unless a dash, cap or join
 * is set. Typst has no group opacity, so an item's opacity scales the alpha of each color it paints instead.
 */

// -- Utils Imports --
import { typstLength } from './documintStyle'
import { regularPolygonPoints, starPoints } from './shapeGeometry'

// -- Type Imports --
import type { PlacedNode, PlacedShape, PlacedStroke } from './model/types'
import type { ShapePoint } from './shapeGeometry'

// #########
// # TYPES #
// #########

/** A shape's fill and border as Typst values; null where it has none. */
export interface ShapePaint {
   fill:   string | null
   stroke: string | null
}

// ###########
// # HELPERS #
// ###########

function percent(fraction: number): string {
   return `${Number((fraction * 100).toFixed(2))}%`
}

function sizeSettings(placed: PlacedNode): string[] {
   return [
      ...(placed.width === undefined ? [] : [`width: ${typstLength(placed.width)}`]),
      ...(placed.height === undefined ? [] : [`height: ${typstLength(placed.height)}`]),
   ]
}

function pointsBox(placed: PlacedNode, settings: readonly string[], points: readonly ShapePoint[]): string {
   const vertices = points.map(point => `(${percent(point.x)}, ${percent(point.y)})`)
   return `#box(${[...sizeSettings(placed), `polygon(${[...settings, ...vertices].join(', ')})`].join(', ')})`
}

// ##############
// # PUBLIC API #
// ##############

/** A `#rrggbb` or `#rrggbbaa` color with its alpha times `opacity`, as `#rrggbbaa`; as it is with no opacity. */
export function scaledAlpha(hex: string, opacity: number | undefined): string {
   if (opacity === undefined) return hex
   const alpha = hex.length === 9 ? Number.parseInt(hex.slice(7), 16) : 255
   return `${hex.slice(0, 7)}${Math.round(alpha * opacity).toString(16).padStart(2, '0')}`
}

/** A color expression made `opacity` as opaque, as `scaledAlpha` does to a stored color. One that can print `none`
 *  (a color read from the data with no fallback) is tested first: `none` takes no transparency. */
export function transparentized(expression: string, opacity: number | undefined, mayBeNone: boolean): string {
   if (opacity === undefined) return expression
   const scale = `${Number(((1 - opacity) * 100).toFixed(2))}%`
   return mayBeNone
      ? `{ let paint = ${expression}; if paint == none { none } else { paint.transparentize(${scale}) } }`
      : `${expression}.transparentize(${scale})`
}

/** A border in `paint`: `width + paint`, or the stroke dictionary when a dash, cap or join is set. */
export function strokeArgument(stroke: PlacedStroke, paint: string): string {
   if (stroke.dash === undefined && stroke.cap === undefined && stroke.join === undefined) return `${stroke.widthPt}pt + ${paint}`
   const parts = [`paint: ${paint}`, `thickness: ${stroke.widthPt}pt`]
   if (stroke.dash !== undefined) parts.push(`dash: "${stroke.dash}"`)
   if (stroke.cap !== undefined) parts.push(`cap: "${stroke.cap}"`)
   if (stroke.join !== undefined) parts.push(`join: "${stroke.join}"`)
   return `(${parts.join(', ')})`
}

/** What a shape item draws inside its outer box. A shape with no border writes `stroke: none`, which Typst would
 *  otherwise draw as a black line on a shape with no fill; a line with no border draws nothing. */
export function shapeSource(placed: PlacedNode, shape: PlacedShape, paint: ShapePaint): string {
   const fill = paint.fill === null ? [] : [`fill: ${paint.fill}`]
   const stroke = `stroke: ${paint.stroke ?? 'none'}`
   switch (shape.kind) {
      case 'rectangle': {
         const radius = placed.frame?.radius === undefined ? [] : [`radius: ${typstLength(placed.frame.radius)}`]
         return `#rect(${[...sizeSettings(placed), ...fill, stroke, ...radius].join(', ')})`
      }
      case 'ellipse':
         return `#ellipse(${[...sizeSettings(placed), ...fill, stroke].join(', ')})`
      case 'line': {
         const width = placed.width === undefined ? [] : [`width: ${typstLength(placed.width)}`]
         const drawn = paint.stroke === null ? [] : [`line(length: 100%, stroke: ${paint.stroke})`]
         return `#box(${[...width, 'height: 0pt', ...drawn].join(', ')})`
      }
      case 'polygon':
         return pointsBox(placed, [...fill, stroke], regularPolygonPoints(shape.sides))
      case 'star':
         return pointsBox(placed, [...fill, stroke], starPoints(shape.points, shape.innerRatio))
   }
}
