/*
 * Pick-to-base64 downscaler for presentation images (watermark, logo). Unlike compressImage it caps
 * the LONGEST edge (a wide banner keeps its short axis) and preserves transparency, re-encoding to
 * PNG or WebP and keeping the smaller; it never blocks a large image, just downscales. SVGs and
 * animated rasters embed raw (canvas would rasterize vector art and flatten animation). The sample images of a
 * Typst document keep their own bytes unless they are an opaque photo past 2480 px on the long side
 * (downscaleSampleImage).
 */

import { isSvgFile, isAnimatedImageBytes, readFileAsDataUrl } from './imageFormat'
import { fileExtensionOf, reportError } from './errors'

/** Default cap on the longest edge of a downscaled image, in device pixels. */
export const DEFAULT_MAX_EDGE = 2048

/** Scale width/height down so the longest edge is at most maxEdge, preserving aspect ratio. Never
 *  scales up (an image within the cap is returned rounded, same size). Pure, no DOM. */
export function fitWithinLongestEdge(
   width:  number,
   height: number,
   maxEdge = DEFAULT_MAX_EDGE,
): { width: number; height: number } {
   const longest = Math.max(width, height)
   const scale = longest > maxEdge ? maxEdge / longest : 1
   return {
      width:  Math.max(1, Math.round(width  * scale)),
      height: Math.max(1, Math.round(height * scale)),
   }
}

function hasTransparency(context: CanvasRenderingContext2D, width: number, height: number): boolean {
   const data = context.getImageData(0, 0, width, height).data
   for (let index = 3; index < data.length; index += 4) {
      if (data[index] < 255) return true
   }
   return false
}

function pickSmallest(candidates: string[]): string {
   return candidates.reduce((smallest, candidate) =>
      candidate.length < smallest.length ? candidate : smallest)
}

export interface DownscaledImage {
   src:    string
   width:  number
   height: number
}

/** Downscale an image File to a base64 data URL whose longest edge is at most maxEdge, plus the
 *  dimensions it was encoded at. Transparent sources re-encode to WebP and PNG, opaque to WebP and
 *  JPEG, keeping the smaller (WebP drops out on a browser that can't encode it). An SVG or animated
 *  source embeds its raw bytes and reads dims off the decoded image (an SVG with no intrinsic size
 *  falls back to a square of maxEdge). */
export async function downscaleImageToDataUrl(file: File, maxEdge = DEFAULT_MAX_EDGE): Promise<DownscaledImage> {
   const isSvg = isSvgFile(file)
   const bytes = isSvg ? null : new Uint8Array(await file.arrayBuffer())
   const embedRaw = isSvg || isAnimatedImageBytes(bytes!, file.type)

   if (embedRaw) {
      const rawDataUrl = await readFileAsDataUrl(file)
      const { width, height } = await decodeImageSize(rawDataUrl)
      return {
         src:    rawDataUrl,
         width:  width  > 0 ? width  : maxEdge,
         height: height > 0 ? height : maxEdge,
      }
   }

   return new Promise((resolve, reject) => {
      const image = new Image()
      const url = URL.createObjectURL(file)
      image.onload = () => {
         URL.revokeObjectURL(url)
         const { width, height } = fitWithinLongestEdge(image.naturalWidth, image.naturalHeight, maxEdge)

         const canvas = document.createElement('canvas')
         canvas.width  = width
         canvas.height = height
         const context = canvas.getContext('2d')!
         context.drawImage(image, 0, 0, width, height)

         const transparent = hasTransparency(context, width, height)
         const candidates = transparent
            ? [canvas.toDataURL('image/webp', 0.9), canvas.toDataURL('image/png')]
            : [canvas.toDataURL('image/webp', 0.85), canvas.toDataURL('image/jpeg', 0.85)]
         resolve({ src: pickSmallest(candidates), width, height })
      }
      image.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Failed to load image')) }
      image.src = url
   })
}

/** Natural pixel dimensions of an existing data:/URL src, without re-encoding. A src that fails to
 *  load resolves to { width: 0, height: 0 } rather than rejecting, so adding markup never throws. */
export function decodeImageSize(src: string): Promise<{ width: number; height: number }> {
   return new Promise(resolve => {
      if (!src) { resolve({ width: 0, height: 0 }); return }
      const image = new Image()
      image.onload  = () => resolve({ width: image.naturalWidth, height: image.naturalHeight })
      image.onerror = () => resolve({ width: 0, height: 0 })
      image.src = src
   })
}

/** downscaleImageToDataUrl for an image the writer picked: a file that does not load is reported with `shown`
 *  and comes back as null, so the pick simply changes nothing. */
export async function downscalePickedImage(file: File, shown: string, maxEdge = DEFAULT_MAX_EDGE): Promise<DownscaledImage | null> {
   try {
      return await downscaleImageToDataUrl(file, maxEdge)
   } catch (error) {
      reportError('image.pick', error, { fileExtension: fileExtensionOf(file.name) }, { shown })
      return null
   }
}

// #################
// # SAMPLE IMAGES #
// #################

/** The longest edge a sample image of a Typst document keeps: an A4 page's width at 300 dpi. */
export const SAMPLE_IMAGE_MAX_EDGE = 2480

// Quality of the re-encoded candidates of a scaled-down photo: high, since the image prints.
const SAMPLE_IMAGE_QUALITY = 0.9

/** What a sample image is, as its import sees it. */
export interface SampleImageTraits {
   isSvg:           boolean
   isAnimated:      boolean
   hasTransparency: boolean
   width:           number
   height:          number
}

/** Whether import keeps a sample image as it is ('keep': an SVG, an animated raster, a raster with transparency,
 *  or one within the cap on its long side) or scales it down to the cap ('downscale': an opaque photo past it). */
export function sampleImageTreatment(image: SampleImageTraits, maxEdge = SAMPLE_IMAGE_MAX_EDGE): 'keep' | 'downscale' {
   if (image.isSvg || image.isAnimated || image.hasTransparency) return 'keep'
   return Math.max(image.width, image.height) > maxEdge ? 'downscale' : 'keep'
}

/** A sample image as stored, and the size it had before it was scaled down (absent when it was kept as it is). */
export interface ImportedSampleImage extends DownscaledImage {
   originalWidth?:  number
   originalHeight?: number
}

function loadImageFile(file: File): Promise<HTMLImageElement> {
   return new Promise((resolve, reject) => {
      const image = new Image()
      const url = URL.createObjectURL(file)
      image.onload = () => { URL.revokeObjectURL(url); resolve(image) }
      image.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Failed to load image')) }
      image.src = url
   })
}

/** A sample image file as it is stored (sampleImageTreatment): its own bytes when kept, else its long side scaled
 *  to `maxEdge` and re-encoded as JPEG or WebP, whichever is smaller. Transparency is read from the scaled pixels,
 *  so a large transparent image is never decoded at full size twice. */
export async function downscaleSampleImage(file: File, maxEdge = SAMPLE_IMAGE_MAX_EDGE): Promise<ImportedSampleImage> {
   const isSvg = isSvgFile(file)
   const isAnimated = !isSvg && isAnimatedImageBytes(new Uint8Array(await file.arrayBuffer()), file.type)
   const kept = async (): Promise<ImportedSampleImage> => {
      const src = await readFileAsDataUrl(file)
      const { width, height } = await decodeImageSize(src)
      return { src, width: width > 0 ? width : maxEdge, height: height > 0 ? height : maxEdge }
   }
   if (isSvg || isAnimated) return kept()
   const image = await loadImageFile(file)
   const traits = { isSvg, isAnimated, hasTransparency: false, width: image.naturalWidth, height: image.naturalHeight }
   if (sampleImageTreatment(traits, maxEdge) === 'keep') return kept()
   const { width, height } = fitWithinLongestEdge(image.naturalWidth, image.naturalHeight, maxEdge)
   const canvas = document.createElement('canvas')
   canvas.width  = width
   canvas.height = height
   const context = canvas.getContext('2d')!
   context.drawImage(image, 0, 0, width, height)
   if (sampleImageTreatment({ ...traits, hasTransparency: hasTransparency(context, width, height) }, maxEdge) === 'keep') return kept()
   const src = pickSmallest([canvas.toDataURL('image/jpeg', SAMPLE_IMAGE_QUALITY), canvas.toDataURL('image/webp', SAMPLE_IMAGE_QUALITY)])
   return { src, width, height, originalWidth: image.naturalWidth, originalHeight: image.naturalHeight }
}
