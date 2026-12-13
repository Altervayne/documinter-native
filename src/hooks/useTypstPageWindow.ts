/*
 * The pages the canvas draws in full, with their regions, overlays and chrome: those within one view's height of the
 * view (pagesNearView, as the left ruler draws), the first two pages, whose frames place every other page
 * (rulerLayout.ts), and the page the selection was made on. Every other page shows its frame and its image alone. The
 * set follows the scroll and the pane's size, and renders the canvas only when it changes.
 */

// -- React Imports --
import { useEffect, useEffectEvent, useLayoutEffect, useState } from 'react'
import type { RefObject } from 'react'

// -- Utils Imports --
import { drawnPagesOf, pagesNearView } from '../lib/typst/rulerLayout'

// -- Type Imports --
import type { PageSize } from '../lib/typst/pageContentArea'

// #############
// # CONSTANTS #
// #############

// The pages drawn in full whatever the view: the first two frames place the others.
const ALWAYS_DRAWN = [0, 1]

// ###########
// # HELPERS #
// ###########

function pagesNearViewOf(scroller: HTMLElement | null, pages: readonly PageSize[]): number[] {
   if (scroller === null) return []
   return pagesNearView(drawnPagesOf(scroller, pages), scroller.scrollTop, scroller.clientHeight)
}

// ########
// # HOOK #
// ########

export function useTypstPageWindow(scrollRef: RefObject<HTMLElement | null>, pages: readonly PageSize[], selectedPage: number | null): ReadonlySet<number> {
   const [nearKey, setNearKey] = useState('')

   // Sets the key only when it moved: a set of the same value after a render can still render the canvas once more.
   const measure = useEffectEvent(() => {
      const measured = pagesNearViewOf(scrollRef.current, pages).join(',')
      if (measured !== nearKey) setNearKey(measured)
   })

   // After every render: the pages or the zoom may have moved the frames.
   useLayoutEffect(() => { measure() })

   useEffect(() => {
      const scroller = scrollRef.current
      if (scroller === null) return
      const onScroll = (): void => measure()
      scroller.addEventListener('scroll', onScroll, { passive: true })
      const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => measure())
      observer?.observe(scroller)
      return () => {
         scroller.removeEventListener('scroll', onScroll)
         observer?.disconnect()
      }
   }, [scrollRef])

   const near = nearKey === '' ? [] : nearKey.split(',').map(Number)
   return new Set([...ALWAYS_DRAWN, ...near, ...(selectedPage === null ? [] : [selectedPage])].filter(index => index < pages.length))
}
