/*
 * Where a live preview page image comes from: the native `typstpage` URI scheme serves a page by its visual
 * hash at a pixel density, so the URL of an unchanged page never changes and the webview caches it for good.
 * The density is what the screen shows: one image pixel per device pixel at the displayed size, so the raster is
 * no larger than it needs to be and the webview draws it without resampling. The caret's page comes with its compile
 * instead (priorityPage.ts): its bytes start decoding as the result lands, and the page takes that image rather than
 * fetching the URL.
 */

// -- Library Imports --
import { convertFileSrc } from '@tauri-apps/api/core'

// -- Type Imports --
import type { TypstPageDescriptor } from './compilePreview'

// -- Lib / Hook Imports --
import { noteStalePageImageSkipped } from './perfTrace'

// #############
// # CONSTANTS #
// #############

const PAGE_IMAGE_SCHEME = 'typstpage'

/** A URL carries the density in thousandths of a pixel per pt, so densities are requested in those steps. */
const STEPS_PER_PIXEL_PER_PT = 1000

// The native side accepts 0.25 to 16 pixels per pt and at most 40 million pixels per image; the pixel cap here
// stays under it so a rounded density never crosses it.
const NATIVE_MIN_PIXELS_PER_PT = 0.25
const MAX_PIXELS_PER_PT = 16
const MAX_PAGE_IMAGE_PIXELS = 32_000_000

// The floor for a page shown small: a zoom in from there scales an image that still reads until the sharper one
// lands, and a raster this size costs little. The pixel cap still wins over it.
export const MIN_PIXELS_PER_PT = 0.5

// The lift's cap: sharp on a 2x display up to 150%, about 8 megapixels per image for A4. Above it the lifted item is
// slightly soft while it moves, and the page drawn after the drop is sharp again.
export const LIFT_MAX_PIXELS_PER_PT = 4

// How many images that came with a compile wait for their page at most: the passes of one compile and the compile
// started ahead of the render. An older one is dropped unshown.
const MAX_PREFETCHED_IMAGES = 4

// #########
// # TYPES #
// #########

/** An image that came with a compile, decoding off the DOM: its page path, the image, and its decode. */
interface PrefetchedImage {
   path:      string
   /** The page's index in the document, or null when the caller did not say. */
   pageIndex: number | null
   objectUrl: string
   image:     HTMLImageElement
   decoded:   Promise<void>
   /** Revokes the object URL, once. */
   release:   () => void
}

// #########
// # STATE #
// #########

const prefetchedImages: PrefetchedImage[] = []

// ###########
// # HELPERS #
// ###########

/** The density to request for a page displayed `renderedWidthPx` CSS pixels wide (the zoom included) on a screen
 *  with the given device pixel ratio: one image pixel per screen pixel, rounded up to the URL's step, between the
 *  floor and the pixel cap. Null before the page has a width. */
export function pagePixelsPerPt(page: TypstPageDescriptor, renderedWidthPx: number, devicePixelRatio: number): number | null {
   if (renderedWidthPx <= 0 || page.widthPt <= 0 || page.heightPt <= 0) return null
   const exact = (devicePixelRatio * renderedWidthPx) / page.widthPt
   // The epsilon keeps a density that sits on a step, give or take float error, on that step.
   const steps = Math.ceil(exact * STEPS_PER_PIXEL_PER_PT - 1e-6)
   const pixelCap = Math.sqrt(MAX_PAGE_IMAGE_PIXELS / (page.widthPt * page.heightPt))
   const cappedSteps = Math.floor(Math.min(pixelCap, MAX_PIXELS_PER_PT) * STEPS_PER_PIXEL_PER_PT)
   const flooredSteps = Math.max(steps, MIN_PIXELS_PER_PT * STEPS_PER_PIXEL_PER_PT)
   return Math.max(NATIVE_MIN_PIXELS_PER_PT * STEPS_PER_PIXEL_PER_PT, Math.min(flooredSteps, cappedSteps)) / STEPS_PER_PIXEL_PER_PT
}

/**
 * The density a page image is asked at. `need` is the density its displayed width wants. A page far from view asks
 * at most `standby` (the density at fit width), so a zoomed-in idle pass never renders the whole document large;
 * it sharpens when it comes near. `shown` is the density of the image shown for the same hash: it is kept while it
 * is at least what is asked and at most twice it, so zooming out asks nothing. A new hash passes null and gets the
 * density the screen shows, never a larger one left over from a zoom.
 */
export function requestedPixelsPerPt(need: number, shown: number | null, standby: number | null): number {
   const asked = standby === null ? need : Math.min(need, standby)
   if (shown !== null && shown >= asked && shown <= 2 * asked) return shown
   return asked
}

/** The density a placed item is lifted at for a drag: the page's, at most `LIFT_MAX_PIXELS_PER_PT`. The lift
 *  renders the page twice (without the item, and the item alone), on every selection. */
export function liftPixelsPerPt(pagePixelsPerPt: number): number {
   return Math.min(pagePixelsPerPt, LIFT_MAX_PIXELS_PER_PT)
}

/** The scheme path of a page image: `<hash>/<pixels per pt x 1000>.png`. */
export function pageImagePath(hash: string, pixelsPerPt: number): string {
   return `${hash}/${Math.round(pixelsPerPt * 1000)}.png`
}

/** The page image's URL for this platform (`http://typstpage.localhost/...` on Windows). */
export function pageImageUrl(hash: string, pixelsPerPt: number): string {
   return convertFileSrc(pageImagePath(hash, pixelsPerPt), PAGE_IMAGE_SCHEME)
}

// ############
// # PREFETCH #
// ############

/** Starts decoding the image a compile brought for page `hash` at `pixelsPerPt`, for the page to take
 *  (takePrefetchedPageImage). Kept until taken or pushed out by newer ones. An image waiting for the same page
 *  index under an older hash is stale the moment a newer one arrives, so it is dropped unshown. */
export function prefetchPageImage(hash: string, pixelsPerPt: number, bytes: Uint8Array<ArrayBuffer>, pageIndex: number | null = null): void {
   const path = pageImagePath(hash, pixelsPerPt)
   if (prefetchedImages.some(prefetched => prefetched.path === path)) return
   if (pageIndex !== null) {
      for (let index = prefetchedImages.length - 1; index >= 0; index -= 1) {
         if (prefetchedImages[index].pageIndex !== pageIndex) continue
         const [stale] = prefetchedImages.splice(index, 1)
         stale.release()
         noteStalePageImageSkipped()
      }
   }
   const objectUrl = URL.createObjectURL(new Blob([bytes], { type: 'image/png' }))
   const image = new Image()
   image.src = objectUrl
   const decoded = image.decode()
   // The page that takes the image reports a failed decode; one never taken fails unseen.
   decoded.catch(() => {})
   let isReleased = false
   const release = (): void => {
      if (isReleased) return
      isReleased = true
      URL.revokeObjectURL(objectUrl)
   }
   prefetchedImages.push({ path, pageIndex, objectUrl, image, decoded, release })
   while (prefetchedImages.length > MAX_PREFETCHED_IMAGES) prefetchedImages.shift()?.release()
}

/** The decode of the newest image a compile brought for page `pageIndex` that its page has not taken yet, or null when
 *  none waits. Settles when the decode does, failed or not. */
export function prefetchedDecodeOf(pageIndex: number): Promise<void> | null {
   for (let index = prefetchedImages.length - 1; index >= 0; index -= 1) {
      const prefetched = prefetchedImages[index]
      if (prefetched.pageIndex === pageIndex) return prefetched.decoded.catch(() => undefined)
   }
   return null
}

/** The image a compile brought for page `hash` at `pixelsPerPt`, decoding or decoded, or null when none did. It is
 *  handed out once: a second page showing the same image fetches it by URL. `release` revokes its object URL at
 *  once, for a load that is dropped; otherwise it is revoked when the decode settles. */
export function takePrefetchedPageImage(
   hash: string,
   pixelsPerPt: number,
): { image: HTMLImageElement; decoded: Promise<void>; release: () => void } | null {
   const path = pageImagePath(hash, pixelsPerPt)
   const index = prefetchedImages.findIndex(prefetched => prefetched.path === path)
   if (index === -1) return null
   const [taken] = prefetchedImages.splice(index, 1)
   // A loaded image keeps showing once its object URL is revoked.
   taken.decoded.then(taken.release, taken.release)
   return { image: taken.image, decoded: taken.decoded, release: taken.release }
}
