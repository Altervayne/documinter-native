/*
 * Writes the Typst page's readout into its tab's store (canvasReadout.ts) for the position footer: after every render
 * of the page, and on a scroll that brings another page to the middle of the view. Nothing here is React state, so
 * a drag frame or a scroll renders the footer alone. The drawn pages are measured after each render, in the scroll
 * area's content, so a scroll only looks the page up.
 */

// -- React Imports --
import { useEffect, useEffectEvent, useRef } from 'react'
import type { RefObject } from 'react'

// -- Context Imports --
import { useLang } from '../contexts/LangContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'

// -- Utils Imports --
import { canvasReadoutOf } from '../lib/typst/canvasReadout'
import { pageAtContentY, rulerPagesOf } from '../lib/typst/rulerLayout'

// -- Type Imports --
import type { ClickRegion, OrientedFrame } from '../lib/typst/compilePreview'
import type { CanvasMode } from '../lib/typst/editPermissions'
import type { PageMaster, TypstDocument } from '../lib/typst/model/types'
import type { PageSize } from '../lib/typst/pageContentArea'
import type { RulerPage } from '../lib/typst/rulerLayout'

// #########
// # TYPES #
// #########

interface ReadoutPublisherOptions {
   scrollRef:     RefObject<HTMLElement | null>
   /** The document the shown pages were compiled from. */
   drawnDocument: TypstDocument | null
   pages:         readonly PageSize[]
   regions:       readonly ClickRegion[]
   pageMasters:   readonly PageMaster[]
   mode:          CanvasMode
   /** The ring of the placed item a gesture carries, on each page that draws it. */
   movingFrames:  ReadonlyMap<number, OrientedFrame>
   zoomPercent:   number | null
   /** A compile is pending or a gesture runs on the page. */
   isSettling:    boolean
}

// ###########
// # HELPERS #
// ###########

/** The drawn pages in the scroll area's content coordinates. */
function measurePages(scroller: HTMLElement): RulerPage[] {
   const box = scroller.getBoundingClientRect()
   const found = Array.from(scroller.querySelectorAll<HTMLElement>('[data-page-index]'), element => ({
      index:    Number(element.dataset.pageIndex),
      box:      element.getBoundingClientRect(),
      widthPt:  Number(element.dataset.pageWidthPt ?? 0),
      heightPt: Number(element.dataset.pageHeightPt ?? 0),
   }))
   const origin = { left: box.left + scroller.clientLeft, top: box.top + scroller.clientTop }
   return rulerPagesOf(found, origin, { left: scroller.scrollLeft, top: scroller.scrollTop })
}

/** The page at the middle of the view. */
function pageInViewOf(scroller: HTMLElement | null, pages: readonly RulerPage[]): number | null {
   return scroller === null ? null : pageAtContentY(pages, scroller.scrollTop + scroller.clientHeight / 2)
}

// ########
// # HOOK #
// ########

export function useTypstCanvasReadoutPublisher(options: ReadoutPublisherOptions): void {
   const { t } = useLang()
   const editing = useTypstEditing()
   const measured = useRef<readonly RulerPage[]>([])
   const pageInView = useRef<number | null>(null)

   const publish = useEffectEvent(() => {
      editing.readout.set(canvasReadoutOf({
         document:      editing.document,
         drawnDocument: options.drawnDocument,
         pages:         options.pages,
         regions:       options.regions,
         pageMasters:   options.pageMasters,
         mode:          options.mode,
         selectedId:    editing.selectedId,
         selectedPage:  editing.selectedPage,
         selectedCopy:  editing.selectedCopy,
         movingFrames:  options.movingFrames,
         pageInView:    pageInView.current,
         zoomPercent:   options.zoomPercent,
         isSettling:    options.isSettling,
      }, t))
   })

   // After every render of the page: a drag frame, a selection, a compile landing, a zoom.
   useEffect(() => {
      const scroller = options.scrollRef.current
      measured.current = scroller === null ? [] : measurePages(scroller)
      pageInView.current = pageInViewOf(scroller, measured.current)
      publish()
   })

   const { scrollRef } = options
   useEffect(() => {
      const scroller = scrollRef.current
      if (scroller === null) return
      function handleScroll(): void {
         const page = pageInViewOf(scroller, measured.current)
         if (page === pageInView.current) return
         pageInView.current = page
         publish()
      }
      scroller.addEventListener('scroll', handleScroll, { passive: true })
      return () => scroller.removeEventListener('scroll', handleScroll)
   }, [scrollRef])
}
