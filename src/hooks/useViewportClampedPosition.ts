// -- React Imports --
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'

// #########
// # TYPES #
// #########

/** A viewport-coordinate click point (menus at the cursor), or an anchor rect for pickers that flip above/below their trigger. */
export type ClampAnchor =
   | { type: 'point'; x: number; y: number }
   | { type: 'rect';  rect: DOMRect; preferAbove?: boolean }

interface ClampedResult<ElementType extends HTMLElement> {
   /** Attach to the popover element, its rendered size drives the clamp. */
   ref:  RefObject<ElementType | null>
   top:  number
   left: number
}

// #############
// # CONSTANTS #
// #############

// Gap kept between a clamped popover and every viewport edge. Exported so a popover taller than the
// viewport can cap its own height to the same margin instead of hardcoding a second value.
export const DEFAULT_MARGIN = 12

// ############
// # INTERNAL #
// ############

// A submenu keeps this far from every window edge, closer than a menu at the pointer since it hangs off a row.
export const SUBMENU_MARGIN = 8

// A submenu overlaps its parent menu's edge by this much, so the pointer never crosses a gap between the two.
const SUBMENU_OVERLAP = 4

// Two-sided clamp. The near-edge floor (Math.max) matters because a Math.min-only clamp lets
// `viewport - size - margin` go negative and push the popover off-screen. Exported so the
// draggable-window primitive reuses the exact same rule.
export function clampAxis(desired: number, size: number, viewportSize: number, margin: number): number {
   return Math.max(margin, Math.min(desired, viewportSize - size - margin))
}

function computePosition(
   anchor:   ClampAnchor,
   size:     { width: number; height: number },
   viewport: { width: number; height: number },
   margin:   number,
): { top: number; left: number } {
   let desiredLeft: number
   let desiredTop:  number

   if (anchor.type === 'point') {
      desiredLeft = anchor.x
      desiredTop  = anchor.y
   } else {
      const spaceAbove = anchor.rect.top - margin
      const spaceBelow = viewport.height - anchor.rect.bottom - margin
      // Prefer the hinted side when it fits, otherwise open on whichever side has more room.
      const openAbove = anchor.preferAbove
         ? spaceAbove >= size.height || spaceAbove >= spaceBelow
         : spaceBelow < size.height && spaceAbove > spaceBelow
      desiredLeft = anchor.rect.left
      desiredTop  = openAbove ? anchor.rect.top - size.height : anchor.rect.bottom
   }

   return {
      left: clampAxis(desiredLeft, size.width,  viewport.width,  margin),
      top:  clampAxis(desiredTop,  size.height, viewport.height, margin),
   }
}

/**
 * Where a submenu opens beside the row that opens it: to the right, its top on the row's, flipped to the row's
 * left when it would pass the window's right edge, and shifted up when it would pass the bottom.
 */
export function submenuPosition(
   rowRect:  { top: number; left: number; right: number },
   size:     { width: number; height: number },
   viewport: { width: number; height: number },
   margin:   number = SUBMENU_MARGIN,
): { top: number; left: number } {
   const fitsRight = rowRect.right - SUBMENU_OVERLAP + size.width <= viewport.width - margin
   const desiredLeft = fitsRight ? rowRect.right - SUBMENU_OVERLAP : rowRect.left - size.width + SUBMENU_OVERLAP
   return {
      left: clampAxis(desiredLeft, size.width,  viewport.width,  margin),
      top:  clampAxis(rowRect.top, size.height, viewport.height, margin),
   }
}

/**
 * The popover's layout size, which a transform does not change. Popovers open with `menu-in` (scale 0.97 to 1), so
 * the on-screen box measured on the first frame is 3% short, and the clamp then let a tall menu pass the bottom edge
 * by 3% of its height.
 */
export function layoutSizeOf(element: HTMLElement): { width: number; height: number } {
   return { width: element.offsetWidth, height: element.offsetHeight }
}

// #############
// # HOOK      #
// #############

/**
 * Positions a portaled popover to stay fully on-screen on both axes. Size is measured from the rendered
 * node (layout effect + ref), not estimated from a row count, since an undershoot would push it
 * off-screen; recomputes on window resize so an open popover follows the viewport.
 */
export function useViewportClampedPosition<ElementType extends HTMLElement = HTMLDivElement>(
   anchor: ClampAnchor,
   margin: number = DEFAULT_MARGIN,
): ClampedResult<ElementType> {
   const ref = useRef<ElementType>(null)
   const [size, setSize] = useState({ width: 0, height: 0 })
   const [viewport, setViewport] = useState(() => ({
      width:  window.innerWidth,
      height: window.innerHeight,
   }))

   // Measure before paint (synchronous) so the 0x0 first pass is corrected without a visible flicker.
   useLayoutEffect(() => {
      const element = ref.current
      if (!element) return
      setSize(layoutSizeOf(element))
   }, [])

   // A menu can grow while open (the accent section expands an inline ColorPicker in place), so
   // re-measure on size changes to keep the taller box on-screen rather than freezing the mount-time size.
   useEffect(() => {
      const element = ref.current
      if (!element || typeof ResizeObserver === 'undefined') return
      const observer = new ResizeObserver(() => {
         const measured = layoutSizeOf(element)
         setSize(current => (current.width === measured.width && current.height === measured.height)
            ? current
            : measured)
      })
      observer.observe(element)
      return () => observer.disconnect()
   }, [])

   useEffect(() => {
      function handleResize() {
         setViewport({ width: window.innerWidth, height: window.innerHeight })
      }
      window.addEventListener('resize', handleResize)
      return () => window.removeEventListener('resize', handleResize)
   }, [])

   const { top, left } = computePosition(anchor, size, viewport, margin)
   return { ref, top, left }
}
