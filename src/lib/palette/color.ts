/*
 * The color math of the app palette: hex parsing, WCAG 2 contrast and the OKLCH conversion the solver moves
 * colors in. Pure functions on `#rrggbb` strings; no DOM.
 */

// #########
// # TYPES #
// #########

export interface Oklch {
   /** Perceived lightness, 0 (black) to 1 (white). */
   l: number
   /** Colorfulness, 0 for a gray; sRGB colors stay under about 0.37. */
   c: number
   /** Hue angle in degrees, 0 to 360. */
   h: number
}

type Rgb = [number, number, number]

// #############
// # CONSTANTS #
// #############

const HEX_PATTERN = /^#?([0-9a-f]{6})$/i

/** How far outside 0-1 a linear channel may sit and still count as in gamut (it rounds into the byte). */
const GAMUT_TOLERANCE = 0.0005

const GAMUT_SEARCH_STEPS = 24

// ########
// # HEX  #
// ########

/** A `#rrggbb` color in lower case, or null when the text is not six hex digits (a leading # optional). */
export function normalizeHex(text: string): string | null {
   const match = HEX_PATTERN.exec(text.trim())
   return match ? `#${match[1].toLowerCase()}` : null
}

function hexToRgb(hex: string): Rgb {
   const digits = hex.replace('#', '')
   return [0, 2, 4].map(start => parseInt(digits.slice(start, start + 2), 16) / 255) as Rgb
}

function rgbToHex(rgb: readonly number[]): string {
   return '#' + rgb.map(channel => {
      const clamped = Math.max(0, Math.min(1, channel))
      return Math.round(clamped * 255).toString(16).padStart(2, '0')
   }).join('')
}

/** `over` laid on `base` at `share` (0 to 1), mixed per sRGB channel: what `color-mix(in srgb, over N%,
 *  transparent)` paints on an opaque `base`. */
export function mixHex(base: string, over: string, share: number): string {
   const baseRgb = hexToRgb(base)
   const overRgb = hexToRgb(over)
   return rgbToHex(baseRgb.map((channel, index) => channel * (1 - share) + overRgb[index] * share))
}

function toLinear(channel: number): number {
   return channel <= 0.04045 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4)
}

function fromLinear(channel: number): number {
   return channel <= 0.0031308 ? channel * 12.92 : 1.055 * Math.pow(channel, 1 / 2.4) - 0.055
}

// ############
// # CONTRAST #
// ############

/** WCAG 2 relative luminance. */
export function luminance(hex: string): number {
   const [red, green, blue] = hexToRgb(hex).map(toLinear)
   return 0.2126 * red + 0.7152 * green + 0.0722 * blue
}

/** WCAG 2 contrast ratio of two opaque colors, 1 to 21, the same whichever is the foreground. */
export function contrast(first: string, second: string): number {
   const firstLuminance = luminance(first)
   const secondLuminance = luminance(second)
   const lighter = Math.max(firstLuminance, secondLuminance)
   const darker = Math.min(firstLuminance, secondLuminance)
   return (lighter + 0.05) / (darker + 0.05)
}

// #########
// # OKLCH #
// #########

export function hexToOklch(hex: string): Oklch {
   const [red, green, blue] = hexToRgb(hex).map(toLinear)
   const long = Math.cbrt(0.4122214708 * red + 0.5363325363 * green + 0.0514459929 * blue)
   const medium = Math.cbrt(0.2119034982 * red + 0.6806995451 * green + 0.1073969566 * blue)
   const short = Math.cbrt(0.0883024619 * red + 0.2817188376 * green + 0.6299787005 * blue)
   const lightness = 0.2104542553 * long + 0.7936177850 * medium - 0.0040720468 * short
   const greenRed = 1.9779984951 * long - 2.4285922050 * medium + 0.4505937099 * short
   const blueYellow = 0.0259040371 * long + 0.7827717662 * medium - 0.8086757660 * short
   let hue = Math.atan2(blueYellow, greenRed) * 180 / Math.PI
   if (hue < 0) hue += 360
   return { l: lightness, c: Math.sqrt(greenRed * greenRed + blueYellow * blueYellow), h: hue }
}

/** OKLCH to linear sRGB, unclamped: an out-of-gamut color has a channel outside 0-1. */
function oklchToLinear(lightness: number, chroma: number, hue: number): Rgb {
   const radians = hue * Math.PI / 180
   const greenRed = chroma * Math.cos(radians)
   const blueYellow = chroma * Math.sin(radians)
   const long = Math.pow(lightness + 0.3963377774 * greenRed + 0.2158037573 * blueYellow, 3)
   const medium = Math.pow(lightness - 0.1055613458 * greenRed - 0.0638541728 * blueYellow, 3)
   const short = Math.pow(lightness - 0.0894841775 * greenRed - 1.2914855480 * blueYellow, 3)
   return [
      4.0767416621 * long - 3.3077115913 * medium + 0.2309699292 * short,
      -1.2684380046 * long + 2.6097574011 * medium - 0.3413193965 * short,
      -0.0041960863 * long - 0.7034186147 * medium + 1.7076147010 * short,
   ]
}

function inGamut(linear: Rgb): boolean {
   return linear.every(channel => channel >= -GAMUT_TOLERANCE && channel <= 1 + GAMUT_TOLERANCE)
}

/** OKLCH to hex. A color outside sRGB loses chroma (hue and lightness kept) until it fits. */
export function oklchToHex(lightness: number, chroma: number, hue: number): string {
   const boundedLightness = Math.max(0, Math.min(1, lightness))
   const full = oklchToLinear(boundedLightness, chroma, hue)
   if (inGamut(full)) return rgbToHex(full.map(fromLinear))
   let low = 0
   let high = chroma
   for (let step = 0; step < GAMUT_SEARCH_STEPS; step++) {
      const middle = (low + high) / 2
      if (inGamut(oklchToLinear(boundedLightness, middle, hue))) low = middle
      else high = middle
   }
   return rgbToHex(oklchToLinear(boundedLightness, low, hue).map(fromLinear))
}

/** The shorter way round the hue circle between two angles, 0 to 180. */
export function hueDistance(first: number, second: number): number {
   const difference = Math.abs(first - second) % 360
   return difference > 180 ? 360 - difference : difference
}
