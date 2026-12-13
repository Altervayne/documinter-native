/*
 * One live preview page shown as the image the native renderer made of it. Double-buffered: a new image (a
 * new hash after an edit, or a new density after a resize or a zoom) loads and decodes off the DOM, then replaces
 * the shown one in a single step, so a page never blanks or paints half-way. A zoomed page scales the image it
 * has at once, soft for a moment, then sharpens when the image at the new density lands. Until an edited page's
 * new image lands it keeps the previous one and shows a small yellow dot in its top-left margin. Before its first
 * image the page is an empty sheet in the document's page color. What is shown lives here, so a swap renders
 * this page image alone. An image that came with the compile (the caret's page) is taken as it decodes, never fetched
 * again.
 */

// -- React Imports --
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'

// -- Type Imports --
import type { TypstPageDescriptor } from '../lib/typst/compilePreview'
import type { PageLoadScheduler } from '../lib/typst/pageLoadScheduler'

// -- Lib / Hook Imports --
import { pageImageUrl, pagePixelsPerPt, requestedPixelsPerPt, takePrefetchedPageImage } from '../lib/typst/pageImage'
import { typstPageFill } from '../lib/typst/documintStyle'
import { notePageImageRequested, notePageImageShown, noteStalePageImageSkipped } from '../lib/typst/perfTrace'
import { noteFieldPageNear } from '../lib/typst/fieldPages'
import { reportError } from '../lib/errors'
import { useDevicePixelRatio } from '../hooks/useDevicePixelRatio'

// #########
// # TYPES #
// #########

interface TypstPageImageProps {
   page:            TypstPageDescriptor
   /** The page's index in the document, which the latency trace matches against its target page. */
   pageIndex:       number
   /** The page's displayed width in CSS pixels, which sets the density its image is requested at. */
   renderedWidthPx: number
   /** The page's width as a style, for a zoomed page; without it the page fills its column up to 760 px. */
   displayWidthPx?: number
   /** The width whose density a page far from view asks at most; without it every page asks its own. */
   standbyWidthPx?: number
   docTheme:        'light' | 'dark'
   /** The pane's scheduler, which decides when this page may load. */
   pageLoads:       PageLoadScheduler
   /** Told the hash of each image once it is decoded and on screen, so chrome held until the page lands can go. */
   onShown?:        (hash: string) => void
   /** Drawn over the page, clipped to it. */
   children?:       ReactNode
}

/** What this page has loaded and shown so far. Loads are numbered in the order they start; an image lands only
 *  when it is newer than the shown one, so a slow older load can never replace a newer image. */
interface ImageLoads {
   started:       number
   shownSequence: number
   shownUrl:      string | null
   newestUrl:     string | null
   inFlight:      Map<string, InFlightLoad>
}

/** A load that has started: dropping it stops its request, ignores its decode and frees its Blob URL. */
interface InFlightLoad {
   cancel: () => void
}

/** The image on screen: the page hash it shows and the density it was rasterized at. */
interface ShownImage {
   hash:        string
   pixelsPerPt: number
}

// #############
// # COMPONENT #
// #############

export function TypstPageImage({ page, pageIndex, renderedWidthPx, displayWidthPx, standbyWidthPx, docTheme, pageLoads, onShown, children }: TypstPageImageProps) {
   const boxRef   = useRef<HTMLDivElement>(null)
   const slotRef  = useRef<HTMLDivElement>(null)
   const loadsRef = useRef<ImageLoads>({ started: 0, shownSequence: 0, shownUrl: null, newestUrl: null, inFlight: new Map() })
   const devicePixelRatio = useDevicePixelRatio()
   const [isNear, setNear] = useState(false)
   const [shown, setShown] = useState<ShownImage | null>(null)
   const reportShown = useEffectEvent((hash: string) => onShown?.(hash))

   useEffect(() => {
      const element = boxRef.current
      if (element === null) return
      return pageLoads.watch(element, setNear)
   }, [pageLoads])

   // A page near the view is one the compile walks the text fields of.
   useEffect(() => {
      if (!isNear) return
      noteFieldPageNear(pageIndex, true)
      return () => noteFieldPageNear(pageIndex, false)
   }, [isNear, pageIndex])

   const needPixelsPerPt = pagePixelsPerPt(page, renderedWidthPx, devicePixelRatio)
   const standbyPixelsPerPt = standbyWidthPx === undefined || isNear ? null : pagePixelsPerPt(page, standbyWidthPx, devicePixelRatio)
   const shownPixelsPerPt = shown !== null && shown.hash === page.hash ? shown.pixelsPerPt : null
   const pixelsPerPt = needPixelsPerPt === null ? null : requestedPixelsPerPt(needPixelsPerPt, shownPixelsPerPt, standbyPixelsPerPt)
   const url = pixelsPerPt === null ? null : pageImageUrl(page.hash, pixelsPerPt)

   // Keyed on the descriptor too, so a load that failed (a page the native store had already dropped) is tried
   // again with the next compile. A layout effect, so the request leaves at the commit rather than after a paint.
   useLayoutEffect(() => {
      if (url === null || pixelsPerPt === null) return
      const loads = loadsRef.current
      loads.newestUrl = url
      // A newer image for this page makes every load still running for another URL stale: stop it now, so only the
      // newest decodes and a stale one can never land.
      for (const [staleUrl, stale] of [...loads.inFlight]) {
         if (staleUrl === url) continue
         stale.cancel()
         noteStalePageImageSkipped()
      }
      // Back to the shown image (an undo) needs no load.
      if (loads.shownUrl === url || loads.inFlight.has(url)) return

      const hash = page.hash
      const density = pixelsPerPt
      const isInView = isNear
      const load = async (): Promise<void> => {
         // Started late by the scheduler, after a newer image was asked for.
         if (url !== loads.newestUrl) {
            noteStalePageImageSkipped()
            return
         }
         const sequence = ++loads.started
         if (isInView) notePageImageRequested(url)
         const prefetched = takePrefetchedPageImage(hash, density)
         const image = prefetched?.image ?? new Image()
         if (prefetched === null) image.src = url
         let isCancelled = false
         const entry: InFlightLoad = {
            cancel: () => {
               isCancelled = true
               loads.inFlight.delete(url)
               // An empty source ends a request still running.
               if (prefetched === null) image.removeAttribute('src')
               else prefetched.release()
            },
         }
         loads.inFlight.set(url, entry)
         try {
            await (prefetched?.decoded ?? image.decode())
         } catch (error) {
            if (!isCancelled) reportError('typst.page-image', error)
            return
         } finally {
            if (loads.inFlight.get(url) === entry) loads.inFlight.delete(url)
         }
         const slot = slotRef.current
         if (isCancelled || slot === null || sequence <= loads.shownSequence) return
         loads.shownSequence = sequence
         loads.shownUrl = url
         image.alt = ''
         image.draggable = false
         image.className = 'absolute inset-0 h-full w-full select-none'
         slot.replaceChildren(image)
         setShown({ hash, pixelsPerPt: density })
         reportShown(hash)
         if (isInView && url === loads.newestUrl) notePageImageShown(pageIndex, url, prefetched !== null)
      }

      if (isNear) {
         pageLoads.loadNow(load)
         return
      }
      return pageLoads.loadAtIdle(load)
   }, [url, page, pageIndex, pixelsPerPt, isNear, pageLoads])

   const isCatchingUp = shown !== null && shown.hash !== page.hash

   return (
      <div
         ref={boxRef}
         className={`relative shrink-0 overflow-hidden rounded-sm shadow-lg ${displayWidthPx === undefined ? 'w-full max-w-[760px]' : ''}`}
         style={{ width: displayWidthPx, aspectRatio: `${page.widthPt} / ${page.heightPt}`, backgroundColor: typstPageFill(docTheme) }}
      >
         {/* Filled imperatively with the decoded image, so the swap is one DOM operation. */}
         <div ref={slotRef} className="pointer-events-none absolute inset-0" />
         {children}
         {isCatchingUp && (
            <span
               aria-hidden="true"
               className="pointer-events-none absolute left-3 top-6 h-2 w-2 rounded-full bg-yellow shadow-[0_0_0_3px_color-mix(in_srgb,var(--color-yellow)_22%,transparent)]"
            />
         )}
      </div>
   )
}
