/*
 * Which side of the selected box the page's floating toolbar takes, measured against the scrolling canvas it lives
 * in: read again after every render and on every scroll of that canvas, so a box scrolled up under the strips
 * above the canvas hands its toolbar below it, and back above once there is room.
 */

// -- React Imports --
import { useLayoutEffect, useState } from 'react'
import type { RefObject } from 'react'

// -- Utils Imports --
import { toolbarSide, type ToolbarSide } from '../lib/typst/toolbarPlacement'

// ###########
// # HELPERS #
// ###########

/** The nearest ancestor of `element` that scrolls vertically, or null. */
function verticalScrollerOf(element: HTMLElement): HTMLElement | null {
   for (let parent = element.parentElement; parent !== null; parent = parent.parentElement) {
      const overflow = getComputedStyle(parent).overflowY
      if (overflow === 'auto' || overflow === 'scroll') return parent
   }
   return null
}

// ########
// # HOOK #
// ########

/** The toolbar's side. `pageRef` is the page the box is measured on, `toolbarRef` the toolbar's box, `boxTopPx` the
 *  selected box's top on that page (null with no toolbar shown). */
export function useTypstToolbarSide(
   pageRef:          RefObject<HTMLElement | null>,
   toolbarRef:       RefObject<HTMLElement | null>,
   boxTopPx:         number | null,
   clearanceAbovePx: number,
): ToolbarSide {
   const [side, setSide] = useState<ToolbarSide>('above')

   useLayoutEffect(() => {
      const page = pageRef.current
      const toolbar = toolbarRef.current
      if (page === null || toolbar === null || boxTopPx === null) return
      const scroller = verticalScrollerOf(page)
      function measure(): void {
         if (page === null || toolbar === null || boxTopPx === null) return
         const visibleTop = scroller === null ? 0 : scroller.getBoundingClientRect().top
         setSide(toolbarSide(page.getBoundingClientRect().top + boxTopPx, visibleTop, toolbar.offsetHeight, clearanceAbovePx))
      }
      measure()
      const target: HTMLElement | Window = scroller ?? window
      target.addEventListener('scroll', measure, { passive: true })
      return () => target.removeEventListener('scroll', measure)
   }, [pageRef, toolbarRef, boxTopPx, clearanceAbovePx])

   return side
}
