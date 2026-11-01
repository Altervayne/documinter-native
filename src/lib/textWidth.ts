/*
 * The width of a text in a font, measured on one offscreen canvas and cached per font and text. Without a 2D
 * canvas (a test DOM, a worker) the width is estimated from the font size, so callers never branch on it.
 */

/** The cache is cleared when it holds this many texts, so a long session never grows it without bound. */
const MAX_CACHED_TEXTS = 20000

/** The average glyph width as a share of the font size, for the estimate. */
const ESTIMATED_GLYPH_EM = 0.55

const FONT_SIZE_PATTERN = /(\d+(?:\.\d+)?)px/

const widths = new Map<string, Map<string, number>>()
let cachedTexts = 0
let context: CanvasRenderingContext2D | null | undefined
let isListening = false

function clearCache(): void {
   widths.clear()
   cachedTexts = 0
}

/** The shared measuring context, or null when the platform has none. A loaded web font changes every width, so the
 *  cache is cleared when one arrives. */
function measuringContext(): CanvasRenderingContext2D | null {
   if (context !== undefined) return context
   context = null
   // jsdom answers getContext with a "not implemented" error and null; skip the call so tests stay quiet.
   const isTestDom = typeof navigator !== 'undefined' && navigator.userAgent.includes('jsdom')
   if (typeof document !== 'undefined' && !isTestDom) {
      context = document.createElement('canvas').getContext('2d')
      if (!isListening && document.fonts !== undefined) {
         isListening = true
         document.fonts.addEventListener('loadingdone', clearCache)
      }
   }
   return context
}

function estimatedWidth(text: string, font: string): number {
   const size = Number(FONT_SIZE_PATTERN.exec(font)?.[1] ?? 16)
   return text.length * size * ESTIMATED_GLYPH_EM
}

/** The width in CSS pixels of `text` set in `font` (a CSS font shorthand such as `500 10.5px monospace`), on one line. */
export function measureTextWidth(text: string, font: string): number {
   let byText = widths.get(font)
   const cached = byText?.get(text)
   if (cached !== undefined) return cached
   const canvas = measuringContext()
   let width: number
   if (canvas === null) {
      width = estimatedWidth(text, font)
   } else {
      canvas.font = font
      width = canvas.measureText(text).width
   }
   if (cachedTexts >= MAX_CACHED_TEXTS) {
      clearCache()
      byText = undefined
   }
   if (byText === undefined) {
      byText = new Map()
      widths.set(font, byText)
   }
   byText.set(text, width)
   cachedTexts += 1
   return width
}
