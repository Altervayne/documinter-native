/*
 * The hues the accent keeps away from: each one already means something in the app, so an accent near it would
 * make a selection read as that thing. A warning, never a lock: the user may keep their color.
 */

// -- Lib Imports --
import { hexToOklch, hueDistance, oklchToHex } from './color'

// #########
// # TYPES #
// #########

export type ProtectedHueId = 'template' | 'data' | 'overflow' | 'red'

export interface ProtectedHue {
   id:    ProtectedHueId
   /** OKLCH hue in degrees. */
   hue:   number
   /** How close, in degrees, counts as too close. */
   range: number
}

// #############
// # CONSTANTS #
// #############

export const PROTECTED_HUES: readonly ProtectedHue[] = [
   { id: 'template', hue: 258, range: 40 },
   { id: 'data',     hue: 300, range: 40 },
   { id: 'overflow', hue: 70,  range: 40 },
   { id: 'red',      hue: 25,  range: 20 },
]

/** Below this OKLCH chroma a color reads as gray whatever its hue, and is never flagged. */
export const PROTECTED_MIN_CHROMA = 0.06

// ###########
// # CHECKS  #
// ###########

/** The nearest protected hue within its range (the ranges of the blue and the violet overlap), or null. */
function hueClash(hue: number): ProtectedHue | null {
   let nearest: ProtectedHue | null = null
   for (const entry of PROTECTED_HUES) {
      const distance = hueDistance(hue, entry.hue)
      if (distance < entry.range && (nearest === null || distance < hueDistance(hue, nearest.hue))) nearest = entry
   }
   return nearest
}

/** The protected hue a color comes too close to, or null. */
export function protectedHueClash(hex: string): ProtectedHue | null {
   const color = hexToOklch(hex)
   if (color.c < PROTECTED_MIN_CHROMA) return null
   return hueClash(color.h)
}

/**
 * The same color turned to the nearest hue that clashes with nothing, its lightness and chroma kept as far as
 * sRGB allows. Each candidate is checked after the conversion to hex, so rounding cannot land it back inside a
 * protected range.
 */
export function nearestSafeAccent(hex: string): string {
   const color = hexToOklch(hex)
   if (protectedHueClash(hex) === null) return hex
   for (let step = 1; step <= 180; step++) {
      for (const hue of [(color.h + step) % 360, (color.h - step + 360) % 360]) {
         const candidate = oklchToHex(color.l, color.c, hue)
         if (protectedHueClash(candidate) === null) return candidate
      }
   }
   return hex
}
