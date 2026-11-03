/*
 * The pure edits behind the Fill editor: the paint each mode starts from, and the changes to a gradient's stops. A
 * gradient's stops stay sorted and never drop below two, so every result here is a paint the model accepts.
 */

// -- Utils Imports --
import { STARTING_FILL } from '../../lib/typst/shapeDefaults'

// -- Type Imports --
import type { GradientStop, PlacedGradient, PlacedPaint, PlacedTiling } from '../../lib/typst/model/types'

// #############
// # CONSTANTS #
// #############

export const MIN_STOPS = 2

// A new pattern starts with stripes, this far apart.
const STARTING_PATTERN: Pick<PlacedTiling, 'preset' | 'spacing'> = { preset: 'stripes', spacing: { unit: 'mm', value: 2.5 } }

// A stop is placed to whole percents, so a dragged stop and a typed one land on the same grid.
const AT_STEPS = 100

// ###########
// # HELPERS #
// ###########

interface Rgba { red: number; green: number; blue: number; alpha: number }

function readColor(color: string): Rgba {
   const channel = (start: number): number => parseInt(color.slice(start, start + 2), 16)
   return { red: channel(1), green: channel(3), blue: channel(5), alpha: color.length > 7 ? channel(7) : 255 }
}

function hexPair(value: number): string {
   return Math.round(Math.min(255, Math.max(0, value))).toString(16).padStart(2, '0')
}

function writeColor({ red, green, blue, alpha }: Rgba): string {
   const rgb = `#${hexPair(red)}${hexPair(green)}${hexPair(blue)}`
   return Math.round(alpha) >= 255 ? rgb : `${rgb}${hexPair(alpha)}`
}

function snapped(at: number): number {
   return Math.round(Math.min(1, Math.max(0, at)) * AT_STEPS) / AT_STEPS
}

// ##############
// # PUBLIC API #
// ##############

/** The color a paint is read as when the fill changes mode: a color itself, a gradient's first stop, a tiling's color. */
export function paintColor(paint: PlacedPaint | undefined): string {
   if (paint === undefined) return STARTING_FILL
   if (typeof paint === 'string') return paint
   return paint.kind === 'gradient' ? paint.stops[0].color : paint.color
}

/** A linear gradient fading from `color` to the same color, transparent. */
export function startingGradient(color: string): PlacedGradient {
   const { red, green, blue } = readColor(color)
   return {
      kind:  'gradient',
      type:  'linear',
      stops: [{ color, at: 0 }, { color: writeColor({ red, green, blue, alpha: 0 }), at: 1 }],
   }
}

export function startingTiling(color: string): PlacedTiling {
   return { kind: 'tiling', ...STARTING_PATTERN, spacing: { ...STARTING_PATTERN.spacing }, color }
}

/** The color a gradient shows at `at`, mixed between the two stops around it (in sRGB, a close preview of the mix). */
export function colorAt(stops: readonly GradientStop[], at: number): string {
   const after = stops.findIndex(stop => stop.at >= at)
   if (after === -1) return stops[stops.length - 1].color
   if (after === 0) return stops[0].color
   const from = stops[after - 1]
   const to = stops[after]
   const share = to.at === from.at ? 0 : (at - from.at) / (to.at - from.at)
   const start = readColor(from.color)
   const end = readColor(to.color)
   const mix = (first: number, second: number): number => first + (second - first) * share
   return writeColor({ red: mix(start.red, end.red), green: mix(start.green, end.green), blue: mix(start.blue, end.blue), alpha: mix(start.alpha, end.alpha) })
}

/** The stops with one more at `at`, colored as the gradient is there, and where it landed in the sorted list. */
export function insertStop(stops: readonly GradientStop[], at: number): { stops: GradientStop[]; index: number } {
   const position = snapped(at)
   const stop = { color: colorAt(stops, position), at: position }
   const firstAfter = stops.findIndex(existing => existing.at > position)
   const index = firstAfter === -1 ? stops.length : firstAfter
   return { stops: [...stops.slice(0, index), stop, ...stops.slice(index)], index }
}

/** The stops with one moved to `at`, held between its neighbours so the order never changes. */
export function moveStop(stops: readonly GradientStop[], index: number, at: number): GradientStop[] {
   const lowest = index === 0 ? 0 : stops[index - 1].at
   const highest = index === stops.length - 1 ? 1 : stops[index + 1].at
   const position = Math.min(highest, Math.max(lowest, snapped(at)))
   return stops.map((stop, current) => (current === index ? { ...stop, at: position } : stop))
}

/** The stops without one; the same stops when only the minimum is left. */
export function removeStop(stops: readonly GradientStop[], index: number): GradientStop[] {
   return stops.length <= MIN_STOPS ? [...stops] : stops.filter((_stop, current) => current !== index)
}

export function recolorStop(stops: readonly GradientStop[], index: number, color: string): GradientStop[] {
   return stops.map((stop, current) => (current === index ? { ...stop, color } : stop))
}
