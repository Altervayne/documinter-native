/*
 * What a right-click on the Typst page is about, read off the element under the pointer, the same element a left
 * click there lands on: a node of the page (its region, a page break's marker, a hidden node's hairline, a data
 * underline, which sits over the regions), a control of the page's chrome that keeps the press to itself (Go to
 * error, the selection's toolbar and handles), empty space on a page, or the canvas around the pages. A guide strip,
 * the Custom lines chrome and the rulers open their own menus before the press gets here.
 */

// -- Type Imports --
import type { NodeId } from './model/types'

// #########
// # TYPES #
// #########

/** A page element's facts: its 0-based index and the page template it is laid out with. */
export interface MenuPage {
   page:     number
   masterId: NodeId
}

export type CanvasMenuTarget =
   /** A node: `id` is a region's id (an empty grid cell's stands for its grid), selected as a left click there
    *  selects it, or with `direct` a node selected as itself (a hidden node's hairline). */
   | { kind: 'node'; id: string; direct: boolean; element: Element; at: MenuPage }
   | { kind: 'page'; at: MenuPage }
   | { kind: 'chrome' }
   | { kind: 'outside' }

// #############
// # CONSTANTS #
// #############

/** The elements on a page that stand for a node, and whether the node is selected as itself. */
const NODE_SELECTORS: readonly { attribute: string; direct: boolean }[] = [
   { attribute: 'data-mark-node-id', direct: false },
   { attribute: 'data-hidden-node-id', direct: true },
   { attribute: 'data-region-id', direct: false },
   { attribute: 'data-break-marker-id', direct: false },
]

/** The page chrome that takes a press for itself: a right-click there opens nothing. */
const CHROME_SELECTOR = [
   'button', 'a', 'input', 'textarea', '[role="button"]', '[data-selection-toolbar]', '[data-placed-handle]', '[data-width-handle]',
   '[data-column-divider]', '[data-column-divider-unresolved]', '[data-column-chip]', '.page-rule-badge',
].join(', ')

// ##############
// # PUBLIC API #
// ##############

/** What a right-click at `target` opens a menu for. */
export function canvasMenuTargetAt(target: EventTarget | null): CanvasMenuTarget {
   if (!(target instanceof Element)) return { kind: 'outside' }
   const pageElement = target.closest('[data-page-index]')
   if (pageElement === null) return target.closest(CHROME_SELECTOR) === null ? { kind: 'outside' } : { kind: 'chrome' }
   const at: MenuPage = {
      page:     Number(pageElement.getAttribute('data-page-index')),
      masterId: pageElement.getAttribute('data-page-master') ?? '',
   }
   const nodeElement = target.closest(NODE_SELECTORS.map(selector => `[${selector.attribute}]`).join(', '))
   // The nearest one wins, and only inside this page.
   if (nodeElement !== null && pageElement.contains(nodeElement)) {
      for (const { attribute, direct } of NODE_SELECTORS) {
         const id = nodeElement.getAttribute(attribute)
         if (id !== null) return { kind: 'node', id, direct, element: nodeElement, at }
      }
   }
   if (target.closest(CHROME_SELECTOR) !== null) return { kind: 'chrome' }
   return { kind: 'page', at }
}
