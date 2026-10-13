/*
 * Keeps a floating label over the Typst canvas inside the part of the canvas the scroll area shows (see
 * canvasLabelPlacement). The label is measured where its own styles draw it, after every render and before the
 * paint, and again on a scroll of the canvas or a resize of the pane or the window, so it never shows a jump. The
 * correction is written straight onto the element as margins (which move an absolute or fixed box without touching
 * the transforms and translate utilities that center it), and as a width with wrapping for a label wider than the
 * view. A label outside the canvas scroll area (one fixed over the window) is kept inside the window.
 */

// -- React Imports --
import { useEffect, useEffectEvent, useLayoutEffect } from 'react'
import type { RefObject } from 'react'

// -- Type Imports --
import type { LabelFlip, ScreenBox } from '../lib/typst/canvasLabelPlacement'

// -- Utils Imports --
import { labelShift, labelWrapWidth } from '../lib/typst/canvasLabelPlacement'

// #############
// # CONSTANTS #
// #############

const CANVAS_SELECTOR = '[data-typst-canvas]'

// The inline styles the correction writes, cleared before each measure.
const CORRECTION_PROPERTIES = ['margin-left', 'margin-top', 'width', 'white-space'] as const

// ###########
// # HELPERS #
// ###########

/** The scroll area's visible box, less its scrollbars, or the window's. */
function viewOf(scroller: HTMLElement | null): ScreenBox {
   if (scroller === null) return { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight }
   const box = scroller.getBoundingClientRect()
   const left = box.left + scroller.clientLeft
   const top = box.top + scroller.clientTop
   return { left, top, right: left + scroller.clientWidth, bottom: top + scroller.clientHeight }
}

function placeLabel(element: HTMLElement, scroller: HTMLElement | null, flip: LabelFlip | null): void {
   for (const property of CORRECTION_PROPERTIES) element.style.removeProperty(property)
   let rect = element.getBoundingClientRect()
   // Not laid out (hidden, or no layout engine): nothing to measure.
   if (rect.width === 0 && rect.height === 0) return
   const view = viewOf(scroller)
   const wrapWidth = labelWrapWidth(rect.width, view)
   if (wrapWidth !== null) {
      element.style.setProperty('width', `${wrapWidth}px`)
      element.style.setProperty('white-space', 'normal')
      rect = element.getBoundingClientRect()
   }
   const shift = labelShift(rect, view, flip)
   if (shift.x !== 0) element.style.setProperty('margin-left', `${shift.x}px`)
   if (shift.y !== 0) element.style.setProperty('margin-top', `${shift.y}px`)
}

// ########
// # HOOK #
// ########

/** Keeps the label `ref` holds inside the visible canvas, flipping it to the other side of its target if `flip`
 *  says it has one. The label is positioned by left and top, and sets no margin, width or white-space inline. */
export function useCanvasLabelClamp(ref: RefObject<HTMLElement | null>, flip: LabelFlip | null): void {
   const place = useEffectEvent(() => {
      const element = ref.current
      if (element !== null) placeLabel(element, element.closest<HTMLElement>(CANVAS_SELECTOR), flip)
   })

   // After every render (a new position, a new text, a zoom), before the paint.
   useLayoutEffect(() => { place() })

   useEffect(() => {
      const element = ref.current
      if (element === null) return
      const scroller = element.closest<HTMLElement>(CANVAS_SELECTOR)
      function handleChange(): void { place() }
      scroller?.addEventListener('scroll', handleChange, { passive: true })
      window.addEventListener('resize', handleChange)
      const observer = scroller === null || typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(handleChange)
      if (scroller !== null) observer?.observe(scroller)
      return () => {
         scroller?.removeEventListener('scroll', handleChange)
         window.removeEventListener('resize', handleChange)
         observer?.disconnect()
      }
   }, [ref])
}
