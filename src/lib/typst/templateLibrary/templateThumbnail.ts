/*
 * Page one's thumbnail, stored in a template so the libraries never wait on a compile. The page comes from a compile
 * of the template's own content: the native side renders it at a thumbnail density, the same raster the `typstpage`
 * scheme serves, and hands the PNG bytes over, which are kept as a data URL.
 */

// -- Library Imports --
import { invoke } from '@tauri-apps/api/core'

// -- Platform Imports --
import { isTauri } from '../../platform'
import { reportError } from '../../errors'

// -- Type Imports --
import type { TypstPageDescriptor } from '../compilePreview'

// #############
// # CONSTANTS #
// #############

/** The long side of a thumbnail, in pixels: sharp at twice the largest size a library draws it. A template saved
 *  earlier keeps the 240 px image it was stored with. */
export const THUMBNAIL_LONG_SIDE_PX = 480

/** The densities the native side accepts, in coarse steps. */
export const PIXELS_PER_PT_STEP = 0.25
export const MIN_PIXELS_PER_PT = PIXELS_PER_PT_STEP
export const MAX_PIXELS_PER_PT = 16

// A page so large that even the lowest density draws it past this is kept with no thumbnail: its paper's outline
// stands in for it.
const MAX_THUMBNAIL_SIDE_PX = 1200

// ###########
// # HELPERS #
// ###########

/** The density that draws the page's long side at THUMBNAIL_LONG_SIDE_PX, on the native side's steps. Null for a
 *  page with no size, or one too large for a thumbnail even at the lowest density. */
export function thumbnailPixelsPerPt(page: Pick<TypstPageDescriptor, 'widthPt' | 'heightPt'>): number | null {
   const longSidePt = Math.max(page.widthPt, page.heightPt)
   if (!(longSidePt > 0)) return null
   const exact = THUMBNAIL_LONG_SIDE_PX / longSidePt
   const stepped = Math.min(MAX_PIXELS_PER_PT, Math.max(MIN_PIXELS_PER_PT, Math.round(exact / PIXELS_PER_PT_STEP) * PIXELS_PER_PT_STEP))
   return longSidePt * stepped > MAX_THUMBNAIL_SIDE_PX ? null : stepped
}

/** PNG bytes as a data URL. */
export function pngDataUrl(bytes: Uint8Array): string {
   let binary = ''
   for (const byte of bytes) binary += String.fromCharCode(byte)
   return `data:image/png;base64,${btoa(binary)}`
}

/** The PNG of the retained page `pageHash` at `pixelsPerPt`, rendered off the main thread. Throws when the native
 *  side no longer holds the page (a newer compile evicted it) or the density is out of bounds. */
export async function readPagePng(pageHash: string, pixelsPerPt: number): Promise<Uint8Array> {
   return new Uint8Array(await invoke<ArrayBuffer>('typst_page_png', { pageHash, pixelsPerPt }))
}

/** Page `page` of a retained preview compile as a thumbnail data URL, or null off-desktop, for a page too large for
 *  one, or when the native side no longer holds the page. */
export async function capturePageThumbnail(page: TypstPageDescriptor): Promise<string | null> {
   if (!isTauri()) return null
   const pixelsPerPt = thumbnailPixelsPerPt(page)
   if (pixelsPerPt === null) return null
   try {
      return pngDataUrl(await readPagePng(page.hash, pixelsPerPt))
   } catch (error) {
      reportError('template.thumbnail', error, { target: 'png' }, { kind: 'degraded' })
      return null
   }
}
