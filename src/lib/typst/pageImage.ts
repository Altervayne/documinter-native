/*
 * Where a live preview page image comes from: the native `typstpage` URI scheme serves a page by its visual
 * hash at a pixel density, so the URL of an unchanged page never changes and the webview caches it for good.
 * The density follows the displayed size, rounded up to coarse steps so a small pane resize reuses the image.
 */

// -- Library Imports --
import { convertFileSrc } from '@tauri-apps/api/core'

// -- Type Imports --
import type { TypstPageDescriptor } from './compilePreview'

// #############
// # CONSTANTS #
// #############

const PAGE_IMAGE_SCHEME = 'typstpage'

/** Densities are requested in steps of this many pixels per pt. */
export const PIXELS_PER_PT_STEP = 0.25

// The native side accepts 0.25 to 16 pixels per pt and at most 40 million pixels per image; the pixel cap here
// stays under it so a rounded density never crosses it.
const MIN_PIXELS_PER_PT = PIXELS_PER_PT_STEP
const MAX_PIXELS_PER_PT = 16
const MAX_PAGE_IMAGE_PIXELS = 32_000_000

// ###########
// # HELPERS #
// ###########

/** The density to request for a page displayed `renderedWidthPx` CSS pixels wide on a screen with the given
 *  device pixel ratio: one image pixel per screen pixel, rounded up to the next step. Null before the page has
 *  a width. */
export function pagePixelsPerPt(page: TypstPageDescriptor, renderedWidthPx: number, devicePixelRatio: number): number | null {
   if (renderedWidthPx <= 0 || page.widthPt <= 0 || page.heightPt <= 0) return null
   const exact = (devicePixelRatio * renderedWidthPx) / page.widthPt
   // The epsilon keeps a density that sits on a step, give or take float error, on that step.
   const stepped = Math.ceil(exact / PIXELS_PER_PT_STEP - 1e-9) * PIXELS_PER_PT_STEP
   const pixelCap = Math.sqrt(MAX_PAGE_IMAGE_PIXELS / (page.widthPt * page.heightPt))
   const cappedStep = Math.floor(pixelCap / PIXELS_PER_PT_STEP) * PIXELS_PER_PT_STEP
   return Math.max(MIN_PIXELS_PER_PT, Math.min(stepped, MAX_PIXELS_PER_PT, cappedStep))
}

/** The scheme path of a page image: `<hash>/<pixels per pt x 1000>.png`. */
export function pageImagePath(hash: string, pixelsPerPt: number): string {
   return `${hash}/${Math.round(pixelsPerPt * 1000)}.png`
}

/** The page image's URL for this platform (`http://typstpage.localhost/...` on Windows). */
export function pageImageUrl(hash: string, pixelsPerPt: number): string {
   return convertFileSrc(pageImagePath(hash, pixelsPerPt), PAGE_IMAGE_SCHEME)
}
