/*
 * What the Typst page's rulers read from the canvas, kept off React on every scroll and pointer move: the drawn pages
 * in the scroll area's content coordinates (measured after a render and when the scroll area or its page column
 * changes size), the transform that scrolls each ruler's drawing with the content, the pages near the view the left
 * ruler draws, the page the top ruler follows, and the two pointer marks. A scroll only rewrites the two transforms;
 * React renders the rulers again only when a page enters or leaves the drawn set, or the top ruler has to follow a
 * page drawn differently across.
 */

// -- React Imports --
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'

// -- Type Imports --
import type { PageRect } from '../lib/typst/pageContentArea'
import type { RulerPage } from '../lib/typst/rulerLayout'

// -- Utils Imports --
import { pageAtContentY, pagesNearView, rulerPagesOf, rulerTransforms, samePages, sameTopRuler } from '../lib/typst/rulerLayout'

// #########
// # TYPES #
// #########

interface RulerViewOptions {
   /** The rulers and the scroll area together: the pointer marks follow the pointer anywhere over them. */
   areaRef:          RefObject<HTMLElement | null>
   scrollRef:        RefObject<HTMLElement | null>
   /** Each page's text area in page points, by page index. */
   bodies:           readonly PageRect[]
   /** The page the top ruler follows while the pointer is away: the selection's. */
   selectionTopPage: number | null
   /** The number of pages drawn: the page column is observed again when it comes or goes. */
   pageCount:        number
}

export interface TypstRulerView {
   pages:     readonly RulerPage[]
   /** The indices of the pages the left ruler draws. */
   nearPages: readonly number[]
   /** The index of the page the top ruler draws; null before the pages are measured. */
   topPage:   number | null
   topGroupRef:  RefObject<SVGGElement | null>
   leftGroupRef: RefObject<SVGGElement | null>
   topStripRef:  RefObject<HTMLDivElement | null>
   leftStripRef: RefObject<HTMLDivElement | null>
   topMarkRef:   RefObject<HTMLDivElement | null>
   leftMarkRef:  RefObject<HTMLDivElement | null>
}

interface PointerAt {
   clientX: number
   clientY: number
}

// ###########
// # HELPERS #
// ###########

function sameIndices(first: readonly number[], second: readonly number[]): boolean {
   return first.length === second.length && first.every((index, position) => index === second[position])
}

/** Moves a pointer mark to the pointer along its ruler, hidden while the pointer is away or past the ruler's ends. */
function placeMark(mark: HTMLElement | null, strip: HTMLElement | null, pointer: PointerAt | null, axis: 'x' | 'y'): void {
   if (mark === null || strip === null) return
   const box = strip.getBoundingClientRect()
   const at = pointer === null ? null : axis === 'x' ? pointer.clientX - box.left : pointer.clientY - box.top
   const extent = axis === 'x' ? box.width : box.height
   if (at === null || at < 0 || at > extent) {
      mark.style.visibility = 'hidden'
      return
   }
   mark.style.visibility = 'visible'
   mark.style.transform = axis === 'x' ? `translateX(${Math.round(at)}px)` : `translateY(${Math.round(at)}px)`
}

// ########
// # HOOK #
// ########

export function useTypstRulerView({ areaRef, scrollRef, bodies, selectionTopPage, pageCount }: RulerViewOptions): TypstRulerView {
   const [pages, setPages] = useState<readonly RulerPage[]>([])
   const [nearPages, setNearPages] = useState<readonly number[]>([])
   const [topPage, setTopPage] = useState<number | null>(null)
   // The last measurement, read by the scroll and pointer handlers between renders.
   const measured = useRef<readonly RulerPage[]>([])
   const pointer = useRef<PointerAt | null>(null)
   const topGroupRef = useRef<SVGGElement>(null)
   const leftGroupRef = useRef<SVGGElement>(null)
   const topStripRef = useRef<HTMLDivElement>(null)
   const leftStripRef = useRef<HTMLDivElement>(null)
   const topMarkRef = useRef<HTMLDivElement>(null)
   const leftMarkRef = useRef<HTMLDivElement>(null)

   // The top ruler follows the page under the pointer, else the selection's, else the one at the view's middle; it
   // changes only when that page is drawn differently across, so pages alike never render the ruler again.
   const followPage = useEffectEvent(() => {
      const scroller = scrollRef.current
      const current = measured.current
      if (scroller === null || current.length === 0) return
      const box = scroller.getBoundingClientRect()
      const candidate = pointer.current !== null
         ? pageAtContentY(current, pointer.current.clientY - box.top - scroller.clientTop + scroller.scrollTop)
         : selectionTopPage ?? pageAtContentY(current, scroller.scrollTop + scroller.clientHeight / 2)
      if (candidate === null) return
      setTopPage(shown => {
         if (shown === candidate) return shown
         const shownPage = current.find(page => page.index === shown)
         const candidatePage = current.find(page => page.index === candidate)
         if (shown === null || shownPage === undefined || candidatePage === undefined) return candidate
         return sameTopRuler(shownPage, candidatePage, bodies[shown], bodies[candidate]) ? shown : candidate
      })
   })

   const scrollRulers = useEffectEvent(() => {
      const scroller = scrollRef.current
      if (scroller === null) return
      const transforms = rulerTransforms({ left: scroller.scrollLeft, top: scroller.scrollTop })
      topGroupRef.current?.setAttribute('transform', transforms.top)
      leftGroupRef.current?.setAttribute('transform', transforms.left)
      const near = pagesNearView(measured.current, scroller.scrollTop, scroller.clientHeight)
      setNearPages(shown => (sameIndices(shown, near) ? shown : near))
      followPage()
   })

   const measure = useEffectEvent(() => {
      const scroller = scrollRef.current
      if (scroller === null) return
      const box = scroller.getBoundingClientRect()
      const found = Array.from(scroller.querySelectorAll<HTMLElement>('[data-page-index]'), element => ({
         index:    Number(element.dataset.pageIndex),
         box:      element.getBoundingClientRect(),
         widthPt:  Number(element.dataset.pageWidthPt ?? 0),
         heightPt: Number(element.dataset.pageHeightPt ?? 0),
      }))
      const origin = { left: box.left + scroller.clientLeft, top: box.top + scroller.clientTop }
      const next = rulerPagesOf(found, origin, { left: scroller.scrollLeft, top: scroller.scrollTop })
      if (!samePages(measured.current, next)) {
         measured.current = next
         setPages(next)
      }
      scrollRulers()
   })

   // After every render of the rulers (a zoom, the selection, the unit), before the paint.
   useLayoutEffect(() => { measure() })

   // A pane resize, or a page column that grows, shrinks or shifts (a zoom, a page more, the diagnostics strip).
   useEffect(() => {
      const scroller = scrollRef.current
      if (scroller === null || typeof ResizeObserver === 'undefined') return
      const observer = new ResizeObserver(() => measure())
      observer.observe(scroller)
      const column = scroller.firstElementChild
      if (column !== null) observer.observe(column)
      return () => observer.disconnect()
   }, [scrollRef, pageCount])

   // Scroll events come once per frame, before it paints, so the rulers move in the same frame as the pages.
   useEffect(() => {
      const scroller = scrollRef.current
      if (scroller === null) return
      function handleScroll(): void { scrollRulers() }
      scroller.addEventListener('scroll', handleScroll, { passive: true })
      return () => scroller.removeEventListener('scroll', handleScroll)
   }, [scrollRef])

   const placeMarks = useEffectEvent(() => {
      placeMark(topMarkRef.current, topStripRef.current, pointer.current, 'x')
      placeMark(leftMarkRef.current, leftStripRef.current, pointer.current, 'y')
   })

   useEffect(() => {
      const area = areaRef.current
      if (area === null) return
      function handleMove(event: PointerEvent): void {
         pointer.current = { clientX: event.clientX, clientY: event.clientY }
         placeMarks()
         followPage()
      }
      function handleLeave(): void {
         pointer.current = null
         placeMarks()
         followPage()
      }
      area.addEventListener('pointermove', handleMove, { passive: true })
      area.addEventListener('pointerleave', handleLeave)
      return () => {
         area.removeEventListener('pointermove', handleMove)
         area.removeEventListener('pointerleave', handleLeave)
      }
   }, [areaRef])

   return { pages, nearPages, topPage, topGroupRef, leftGroupRef, topStripRef, leftStripRef, topMarkRef, leftMarkRef }
}
