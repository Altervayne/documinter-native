/*
 * Where a menu opened from the keyboard (Shift+F10, the Menu key) sits on the Typst page, read live from the DOM: the
 * selected node's menu under its first element on the page, a selected guide's beside its strip, and the page menu
 * inside the page in view. Every point is held inside the canvas column's visible box, so a node taller than the view
 * still gets its menu on screen.
 */

// -- Utils Imports --
import { pageAtY } from './canvasPages'
import { regionElementOf } from './copyRegions'

// -- Type Imports --
import type { CopyTrail } from './copyRegions'
import type { MenuPage } from './menuHitTest'
import type { NodeId } from './model/types'

// #############
// # CONSTANTS #
// #############

// The gap between a node's box and the menu opened under it.
const BELOW_GAP_PX = 6

// How far inside a page or a guide's strip the menu opens.
const INSET_PX = 24

// #########
// # TYPES #
// #########

/** A box on screen: a DOMRect fits. */
export interface ScreenBox {
   left:   number
   top:    number
   right:  number
   bottom: number
}

export interface ScreenPoint {
   x: number
   y: number
}

/** The page the keyboard's page menu is about, and its element. */
export interface PageInView {
   at:      MenuPage
   element: Element
}

// ###############
// # POINT RULES #
// ###############

/** Under `box`, at its left edge, both held inside `view`. */
export function pointBelow(box: ScreenBox, view: ScreenBox): ScreenPoint {
   return {
      x: Math.min(Math.max(box.left, view.left), view.right),
      y: Math.min(Math.max(box.bottom, view.top), view.bottom) + BELOW_GAP_PX,
   }
}

/** A little inside the top left corner of the part of `box` that `view` shows. */
export function pointInside(box: ScreenBox, view: ScreenBox): ScreenPoint {
   return {
      x: Math.min(Math.max(box.left, view.left) + INSET_PX, view.right),
      y: Math.min(Math.max(box.top, view.top) + INSET_PX, view.bottom),
   }
}

/** Whether any of `box` shows inside `view`. */
export function isInView(box: ScreenBox, view: ScreenBox): boolean {
   return box.right > view.left && box.left < view.right && box.bottom > view.top && box.top < view.bottom
}

// #####################
// # ELEMENTS ON PAGES #
// #####################

/** The first element standing for the node on the page: a region (of `copy` for a node of a repeat's template), a
 *  page break's marker or a hidden node's hairline. Null while the page draws none (a node added since the last
 *  compile). */
export function nodeElementOf(canvas: Element, nodeId: NodeId, copy: CopyTrail | null = null): Element | null {
   const id = CSS.escape(nodeId)
   return regionElementOf(canvas, nodeId, copy) ?? canvas.querySelector(`[data-break-marker-id="${id}"], [data-hidden-node-id="${id}"]`)
}

/** The page drawn at the middle of the canvas column's view, or the nearest one; null with no page. */
export function pageInView(canvas: Element): PageInView | null {
   const view = canvas.getBoundingClientRect()
   const page = pageAtY(canvas, view.top + view.height / 2)
   const element = page === null ? null : canvas.querySelector(`[data-page-index="${page}"]`)
   if (page === null || element === null) return null
   return { at: { page, masterId: element.getAttribute('data-page-master') ?? '' }, element }
}

/** A guide's strip on the page in view, else on the first page drawing it. */
export function guideStripOf(canvas: Element, masterId: NodeId, guideId: string): Element | null {
   const selector = `[data-guide-strip="${CSS.escape(guideId)}"]`
   const shown = pageInView(canvas)
   const onShown = shown !== null && shown.at.masterId === masterId ? shown.element.querySelector(selector) : null
   if (onShown !== null) return onShown
   return canvas.querySelector(`[data-page-master="${CSS.escape(masterId)}"] ${selector}`)
}
