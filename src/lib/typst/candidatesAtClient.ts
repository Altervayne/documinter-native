/*
 * What lies under a pointer event on the Typst page: the page the event's target sits in is read from its marks, the
 * screen point turned into page points, and candidatesAt answers for it. The same read feeds the Ctrl+click picker and
 * the right-click menu's Select.
 */

// -- Utils Imports --
import { candidatesAt } from './selectionCandidates'

// -- Type Imports --
import type { ClickRegion } from './compilePreview'
import type { CandidateContext, SelectionCandidate } from './selectionCandidates'

// #########
// # TYPES #
// #########

/** What the canvas knows besides the pointer: the context candidatesAt reads and the regions as the page stacks them
 *  in the mode, the one drawn on top last. */
export interface CandidateSource extends CandidateContext {
   regions: readonly ClickRegion[]
}

export interface ClientCandidates {
   /** The page index the pointer is over. */
   page:       number
   /** The pointer in the page's points. */
   point:      { x: number; y: number }
   candidates: SelectionCandidate[]
}

// ##############
// # PUBLIC API #
// ##############

/** The candidates under the pointer at (`clientX`, `clientY`), on the page holding `target`; null off the pages. */
export function candidatesAtClient(target: EventTarget | null, clientX: number, clientY: number, source: CandidateSource): ClientCandidates | null {
   const element = target instanceof Element ? target.closest<HTMLElement>('[data-page-index]') : null
   if (element === null) return null
   const widthPt = Number(element.dataset.pageWidthPt ?? 0)
   const heightPt = Number(element.dataset.pageHeightPt ?? 0)
   const box = element.getBoundingClientRect()
   if (widthPt <= 0 || box.width <= 0) return null
   const scale = box.width / widthPt
   const index = Number(element.dataset.pageIndex)
   const point = { x: (clientX - box.left) / scale, y: (clientY - box.top) / scale }
   const page = { index, masterId: element.dataset.pageMaster ?? '', widthPt, heightPt }
   return { page: index, point, candidates: candidatesAt({ ...source, scale }, page, point) }
}
