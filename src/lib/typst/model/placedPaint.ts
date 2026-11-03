/*
 * A frame's fill: a plain color on any frame, or a gradient or a tiling on a shape item only. A frame that is not a
 * shape's never holds a gradient or a tiling, so it reads its fill through `solidFill`.
 */

// -- Type Imports --
import type { PlacedFrame, TilingPreset } from './types'

export const TILING_PRESETS: readonly TilingPreset[] = ['stripes', 'dots', 'grid', 'hatch', 'checks']

/** A frame's fill when it is a plain color; undefined when it has none, a gradient or a tiling. */
export function solidFill(frame: PlacedFrame | undefined): string | undefined {
   return typeof frame?.fill === 'string' ? frame.fill : undefined
}
