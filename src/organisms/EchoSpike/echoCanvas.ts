/*
 * The echo's drawing, on a canvas laid over one page image at the image's own pixel size. The band of the caret's
 * line is copied from the shown page image, its part from the caret on moved right by the insert's advance, the gap
 * filled with the page's ground, and the insert written at the caret in the run's font, size and fill. Font sizes
 * are given in points under a transform of the page's pixels per point, so a variable font's optical size follows
 * the point size, as Typst sets it.
 */

// -- Type Imports --
import type { EchoFont } from '../../lib/typst/echoSpike/echoFonts'
import type { EchoPlan } from '../../lib/typst/echoSpike/echoPlan'

// #########
// # TYPES #
// #########

/** What the echo measured of its insert, in page points. */
export interface EchoMeasure {
   /** The insert's advance with its neighbours on each side, kerning and ligatures included. */
   canvasAdvance: number
   /** The insert's advance alone. */
   bareAdvance:   number
   /** Where the insert's first glyph starts, its kerning with the glyph before it applied. */
   glyphX:        number
}

/** The band of a page image a line is drawn in, in image pixels. */
export interface ImageBand {
   top:    number
   height: number
}

// ##############
// # PUBLIC API #
// ##############

export function fontOf(font: EchoFont, size: number): string {
   return `${font.weight} ${size}px "${font.cssFamily}"`
}

/** Measures an insert between its neighbours with the canvas, in points. */
export function measureInsert(context: CanvasRenderingContext2D, plan: EchoPlan, font: EchoFont): EchoMeasure {
   context.setTransform(1, 0, 0, 1, 0, 0)
   context.font = fontOf(font, plan.run.size)
   context.fontKerning = 'normal'
   const width = (text: string): number => (text === '' ? 0 : context.measureText(text).width)
   const { before, insert, after } = plan
   const kern = (left: string, right: string): number => (left === '' || right === '' ? 0 : width(left + right) - width(left) - width(right))
   return {
      canvasAdvance: width(before + insert + after) - width(before + after),
      bareAdvance:   width(insert),
      glyphX:        plan.caretX - kern(before, after) + kern(before, insert),
   }
}

export function bandOf(plan: EchoPlan, pixelsPerPt: number, imageHeight: number): ImageBand {
   const top = Math.max(0, Math.floor((plan.line.top - 1) * pixelsPerPt))
   const bottom = Math.min(imageHeight, Math.ceil((plan.line.top + plan.line.height + 1) * pixelsPerPt))
   return { top, height: Math.max(0, bottom - top) }
}

/** Draws the echo over a cleared canvas; `ground` fills the gap the moved part leaves. */
export function drawEcho(
   canvas: HTMLCanvasElement, image: HTMLImageElement, plan: EchoPlan, font: EchoFont, measure: EchoMeasure, pixelsPerPt: number, ground: string,
): ImageBand {
   const context = canvas.getContext('2d')
   const band = bandOf(plan, pixelsPerPt, canvas.height)
   if (context === null || band.height === 0) return band
   const width = canvas.width
   const caret = plan.caretX * pixelsPerPt
   const shift = measure.canvasAdvance * pixelsPerPt
   context.setTransform(1, 0, 0, 1, 0, 0)
   context.clearRect(0, 0, width, canvas.height)
   context.drawImage(image, 0, band.top, caret, band.height, 0, band.top, caret, band.height)
   context.fillStyle = ground
   context.fillRect(caret, band.top, width - caret, band.height)
   context.drawImage(image, caret, band.top, width - caret, band.height, caret + shift, band.top, width - caret, band.height)
   context.setTransform(pixelsPerPt, 0, 0, pixelsPerPt, 0, 0)
   context.font = fontOf(font, plan.run.size)
   context.fontKerning = 'normal'
   context.fillStyle = plan.run.fill ?? '#000000'
   context.textBaseline = 'alphabetic'
   context.fillText(plan.insert, measure.glyphX, plan.line.baseline)
   context.setTransform(1, 0, 0, 1, 0, 0)
   return band
}

/** The colour of the page image at its left edge on a band: the page's ground there. Null when the image's pixels
 *  cannot be read (an image served from another origin). */
export function groundOf(image: HTMLImageElement, band: ImageBand): string | null {
   const probe = document.createElement('canvas')
   probe.width = 1
   probe.height = 1
   const context = probe.getContext('2d')
   if (context === null) return null
   context.drawImage(image, 1, band.top + 1, 1, 1, 0, 0, 1, 1)
   try {
      const [red, green, blue, alpha] = context.getImageData(0, 0, 1, 1).data
      return `rgba(${red}, ${green}, ${blue}, ${alpha / 255})`
   } catch {
      return null
   }
}

/** The pixels of a band of an image or canvas, null when they cannot be read. */
export function bandPixels(source: HTMLImageElement | HTMLCanvasElement, band: ImageBand, width: number): Uint8ClampedArray | null {
   const copy = document.createElement('canvas')
   copy.width = width
   copy.height = band.height
   const context = copy.getContext('2d')
   if (context === null || band.height === 0) return null
   context.drawImage(source, 0, band.top, width, band.height, 0, 0, width, band.height)
   try {
      return context.getImageData(0, 0, width, band.height).data
   } catch {
      return null
   }
}
