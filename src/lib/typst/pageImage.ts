/*
 * Where a live preview page image comes from: the native `typstpage` URI scheme serves a page by its visual
 * hash at a pixel density, so the URL of an unchanged page never changes and the webview caches it for good.
 * The density is what the screen shows: one image pixel per device pixel at the displayed size, so the raster is
 * no larger than it needs to be and the webview draws it without resampling. The caret's page comes with its compile
 * instead (priorityPage.ts): a PNG that starts decoding as the result lands, or a strip, the raw pixels of the
 * rectangle that changed since the raster the page shows, which the page paints onto that raster in place, without a
 * decode or an element swap. A strip names the generation of the raster it was diffed against and is drawn onto that
 * raster only. A surface painted in place counts its paints (surfacePaintOf) and carries the count in its
 * `data-page-surface` attribute, so a watcher of the page sees the new pixels as an attribute change.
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

/** The priority page's image as the native side describes it (typst_pages.rs): a PNG of the page or a strip of a
 *  `pageWidth` by `pageHeight` raster, and the generation of the raster the page shows once it is drawn. A strip
 *  covers `left`, `top`, `width` by `height` pixels and applies onto the raster of generation `base` only. */
export interface NativePageImage {
   kind:       'png' | 'strip'
   generation: number
   base?:      number
   pageWidth:  number
   pageHeight: number
   left:       number
   top:        number
   width:      number
   height:     number
}

/** A strip with its pixels: straight-alpha RGBA rows of its rectangle. */
export interface PageStrip extends NativePageImage {
   base:   number
   pixels: Uint8ClampedArray<ArrayBuffer>
}

/** What a page shows its raster with: a decoded image, or the canvas a strip was drawn into. */
export type PageSurface = HTMLImageElement | HTMLCanvasElement

/** An image that came with a compile, decoding off the DOM: its page path, the image, its decode, and the generation
 *  the native side named its raster, null for none. */
interface PrefetchedImage {
   kind:       'png'
   path:       string
   /** The page's index in the document, or null when the caller did not say. */
   pageIndex:  number | null
   generation: number | null
   objectUrl:  string
   image:      HTMLImageElement
   decoded:    Promise<void>
   /** Revokes the object URL, once. */
   release:    () => void
}

/** A strip that came with a compile, for the page path it brings the page to. */
interface PrefetchedStrip {
   kind:      'strip'
   path:      string
   pageIndex: number | null
   strip:     PageStrip
   release:   () => void
}

/** What a page takes of a compile's image: a decoding image, or a strip that applies onto the raster it shows. */
export type TakenPageImage =
   | { kind: 'png'; image: HTMLImageElement; decoded: Promise<void>; release: () => void; generation: number | null }
   | { kind: 'strip'; strip: PageStrip }

/** The raster a page index shows, by the page image that drew it, at a density in thousandths of a pixel per pt. */
interface ShownRaster {
   owner:      object
   milli:      number
   generation: number
}

// #########
// # STATE #
// #########

const prefetchedImages: (PrefetchedImage | PrefetchedStrip)[] = []

const shownRasters = new Map<number, ShownRaster>()

// How many strips each surface took in place since it was shown.
const surfacePaints = new WeakMap<PageSurface, number>()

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

/** Keeps the image a compile brought for page `hash` at `pixelsPerPt` for the page to take (takePrefetchedPageImage):
 *  a PNG starts decoding, a strip is kept as its pixels. `described` is the native side's account of the bytes;
 *  without it they are a PNG naming no raster. Kept until taken or pushed out by newer ones. An image waiting for the
 *  same page index under an older hash is stale the moment a newer one arrives, so it is dropped unshown. */
export function prefetchPageImage(
   hash: string, pixelsPerPt: number, bytes: Uint8Array<ArrayBuffer>, pageIndex: number | null = null, described: NativePageImage | null = null,
): void {
   const path = pageImagePath(hash, pixelsPerPt)
   if (prefetchedImages.some(prefetched => prefetched.path === path)) return
   const isStrip = described?.kind === 'strip'
   if (isStrip && (described.base === undefined || bytes.byteLength !== described.width * described.height * 4)) return
   if (pageIndex !== null) {
      for (let index = prefetchedImages.length - 1; index >= 0; index -= 1) {
         if (prefetchedImages[index].pageIndex !== pageIndex) continue
         const [stale] = prefetchedImages.splice(index, 1)
         stale.release()
         noteStalePageImageSkipped()
      }
   }
   if (isStrip && described.base !== undefined) {
      const pixels = new Uint8ClampedArray(bytes.buffer, bytes.byteOffset, bytes.byteLength)
      prefetchedImages.push({ kind: 'strip', path, pageIndex, strip: { ...described, base: described.base, pixels }, release: () => {} })
   } else {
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
      prefetchedImages.push({ kind: 'png', path, pageIndex, generation: described?.generation ?? null, objectUrl, image, decoded, release })
   }
   while (prefetchedImages.length > MAX_PREFETCHED_IMAGES) prefetchedImages.shift()?.release()
}

/** The decode of the newest image a compile brought for page `pageIndex` that its page has not taken yet, or null when
 *  none waits or the newest is a strip, which draws without a decode. Settles when the decode does, failed or not. */
export function prefetchedDecodeOf(pageIndex: number): Promise<void> | null {
   for (let index = prefetchedImages.length - 1; index >= 0; index -= 1) {
      const prefetched = prefetchedImages[index]
      if (prefetched.pageIndex !== pageIndex) continue
      return prefetched.kind === 'png' ? prefetched.decoded.catch(() => undefined) : null
   }
   return null
}

/** The image a compile brought for page `hash` at `pixelsPerPt`, or null when none did. It is handed out once: a
 *  second page showing the same image fetches it by URL. A PNG comes decoding or decoded; `release` revokes its
 *  object URL at once, for a load that is dropped, otherwise it is revoked when the decode settles. A strip is handed
 *  out only to a page showing the raster of its base generation, `shownGeneration`; any other page gets null. */
export function takePrefetchedPageImage(hash: string, pixelsPerPt: number, shownGeneration: number | null = null): TakenPageImage | null {
   const path = pageImagePath(hash, pixelsPerPt)
   const index = prefetchedImages.findIndex(prefetched => prefetched.path === path)
   if (index === -1) return null
   const found = prefetchedImages[index]
   if (found.kind === 'strip') {
      if (found.strip.base !== shownGeneration) return null
      prefetchedImages.splice(index, 1)
      return { kind: 'strip', strip: found.strip }
   }
   prefetchedImages.splice(index, 1)
   // A loaded image keeps showing once its object URL is revoked.
   found.decoded.then(found.release, found.release)
   return { kind: 'png', image: found.image, decoded: found.decoded, release: found.release, generation: found.generation }
}

// #################
// # SHOWN RASTERS #
// #################

/** Records the raster page `pageIndex` shows through `owner`, named `generation` by the native side. A raster no
 *  generation names forgets the one `owner` recorded. */
export function noteShownRaster(owner: object, pageIndex: number, pixelsPerPt: number, generation: number | null): void {
   if (generation === null) {
      forgetShownRaster(owner, pageIndex)
      return
   }
   shownRasters.set(pageIndex, { owner, milli: Math.round(pixelsPerPt * STEPS_PER_PIXEL_PER_PT), generation })
}

/** Forgets the raster `owner` recorded for page `pageIndex`, leaving one another owner recorded since. */
export function forgetShownRaster(owner: object, pageIndex: number): void {
   if (shownRasters.get(pageIndex)?.owner === owner) shownRasters.delete(pageIndex)
}

/** The generation of the raster page `pageIndex` shows at `milli` thousandths of a pixel per pt, the base a compile
 *  names for the strip of that page; null when it shows none the native side named. */
export function shownRasterGeneration(pageIndex: number, milli: number): number | null {
   const shown = shownRasters.get(pageIndex)
   return shown !== undefined && shown.milli === milli ? shown.generation : null
}

// #################
// # PAGE SURFACES #
// #################

/** A surface's raster size in pixels: an image's natural size, a canvas's backing size. */
export function surfacePixelSize(surface: PageSurface): { width: number; height: number } {
   return surface instanceof HTMLImageElement
      ? { width: surface.naturalWidth, height: surface.naturalHeight }
      : { width: surface.width, height: surface.height }
}

/** The surface a page element shows its raster with, null before it has one with pixels. */
export function shownPageSurfaceOf(pageElement: HTMLElement): PageSurface | null {
   const surface = pageElement.querySelector<HTMLElement>('[data-page-surface]')
   if (!(surface instanceof HTMLImageElement || surface instanceof HTMLCanvasElement)) return null
   if (surface instanceof HTMLImageElement && !surface.complete) return null
   return surfacePixelSize(surface).width > 0 ? surface : null
}

/** How many strips `surface` took in place: with the surface itself, it names the pixels it shows. */
export function surfacePaintOf(surface: PageSurface): number {
   return surfacePaints.get(surface) ?? 0
}

/** Paints a strip onto the shown canvas of the raster it was diffed against, in place. False, with nothing drawn, when
 *  the canvas is not of the strip's raster size or has no 2D context. */
export function paintStripInPlace(surface: HTMLCanvasElement, strip: PageStrip): boolean {
   if (surface.width !== strip.pageWidth || surface.height !== strip.pageHeight) return false
   const context = surface.getContext('2d')
   if (context === null) return false
   if (strip.width > 0 && strip.height > 0) context.putImageData(new ImageData(strip.pixels, strip.width, strip.height), strip.left, strip.top)
   const paint = surfacePaintOf(surface) + 1
   surfacePaints.set(surface, paint)
   surface.dataset.pageSurface = String(paint)
   return true
}

/** Draws `source`, the raster a strip was diffed against, into `target`, then the strip over it. False, with nothing
 *  drawn, when the source is not of the strip's raster size or the canvas has no 2D context. */
export function paintStrip(target: HTMLCanvasElement, source: PageSurface, strip: PageStrip): boolean {
   const size = surfacePixelSize(source)
   if (size.width !== strip.pageWidth || size.height !== strip.pageHeight) return false
   if (target.width !== strip.pageWidth) target.width = strip.pageWidth
   if (target.height !== strip.pageHeight) target.height = strip.pageHeight
   const context = target.getContext('2d')
   if (context === null) return false
   context.drawImage(source, 0, 0)
   if (strip.width > 0 && strip.height > 0) context.putImageData(new ImageData(strip.pixels, strip.width, strip.height), strip.left, strip.top)
   return true
}
