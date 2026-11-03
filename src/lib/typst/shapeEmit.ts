/*
 * A shape item in native Typst, so the exported source needs no helper: a rect, an ellipse, a line in a box of no
 * height, or a polygon or a curve of percent points in a box of the frame's size, which the points fill. No clip: it
 * would cut the outer half of the stroke at the frame. A stroke keeps the plain `width + paint` form unless a dash, cap
 * or join is set. Typst has no group opacity, so an item's opacity scales the alpha of each color it paints instead,
 * each gradient stop and a tiling's color included.
 */

// -- Utils Imports --
import { typstLength, typstRgb } from './documintStyle'
import { pathSegments } from './model/pathModel'
import { regularPolygonPoints, starPoints } from './shapeGeometry'
import { tilingSource } from './tilingPresets'

// -- Type Imports --
import type { GradientStop, PathPoint, PathShape, PlacedGradient, PlacedNode, PlacedPaint, PlacedShape, PlacedStroke } from './model/types'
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

/** A gradient's stops as Typst `(color, ratio)` pairs. Typst wants the first at 0 % and the last at 100 %, so an end
 *  stop short of the edge is repeated there, its color running on to the edge. */
function gradientStops(gradient: PlacedGradient, opacity: number | undefined): string[] {
   const stops: GradientStop[] = [...gradient.stops]
   const first = stops[0]
   const last = stops[stops.length - 1]
   if (first.at > 0) stops.unshift({ color: first.color, at: 0 })
   if (last.at < 1) stops.push({ color: last.color, at: 1 })
   return stops.map(stop => `(${typstRgb(scaledAlpha(stop.color, opacity))}, ${percent(stop.at)})`)
}

function percentPoint(point: ShapePoint | PathPoint): string {
   return `(${percent(point.x)}, ${percent(point.y)})`
}

function pointsBox(placed: PlacedNode, settings: readonly string[], points: readonly ShapePoint[]): string {
   return `#box(${[...sizeSettings(placed), `polygon(${[...settings, ...points.map(percentPoint)].join(', ')})`].join(', ')})`
}

/** A path as curve components: a move to its first node, a line along each segment with no handle and a cubic along
 *  each with one. A closed path draws its last segment back to the first node itself and closes straight, since
 *  Typst's default close would bend that segment by the first node's handle; a straight last segment is the close. */
function curveComponents(shape: PathShape): string[] {
   const segments = pathSegments(shape.nodes, shape.closed)
   const components = [`curve.move(${percentPoint(shape.nodes[0])})`]
   segments.forEach((segment, index) => {
      const isClosing = shape.closed && index === segments.length - 1
      if (segment.isStraight) {
         if (!isClosing) components.push(`curve.line(${percentPoint(segment.end)})`)
         return
      }
      components.push(`curve.cubic(${[segment.controlStart, segment.controlEnd, segment.end].map(percentPoint).join(', ')})`)
   })
   if (shape.closed) components.push('curve.close(mode: "straight")')
   return components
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

/** A fill as a Typst paint, every alpha in it scaled by `opacity`: a color, a gradient over the shape's own bounds, or
 *  a tiling. */
export function paintSource(paint: PlacedPaint, opacity: number | undefined): string {
   if (typeof paint === 'string') return typstRgb(scaledAlpha(paint, opacity))
   if (paint.kind === 'tiling') return tilingSource(paint, typstRgb(scaledAlpha(paint.color, opacity)))
   const angle = paint.angle === undefined ? [] : [`angle: ${paint.angle}deg`]
   return `gradient.${paint.type}(${[...gradientStops(paint, opacity), ...angle].join(', ')})`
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
      case 'path':
         return `#box(${[...sizeSettings(placed), `curve(${[...fill, stroke, ...curveComponents(shape)].join(', ')})`].join(', ')})`
   }
}
