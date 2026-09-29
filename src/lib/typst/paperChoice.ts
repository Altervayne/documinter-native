/*
 * The orientation rule of the paper picker. The Orientation toggle is the page's shape. Picking a paper whose usual
 * orientation differs from the chosen page's gives the new paper its own (A4 to Slide 16:9 turns landscape, back to
 * A4 turns portrait); any other paper keeps the page's shape (A4 landscape to A5 stays landscape). A custom paper
 * counts as the shape its sides have, and picking Custom starts from the page as it prints, so it is never empty.
 */

// -- Utils Imports --
import { isCustomPaper, PAPER_CATALOG, pageOrientation, pageSizeMm, shapeOf } from './paperCatalog'

// -- Type Imports --
import type { Orientation, PageShape, PaperChoiceId } from './paperCatalog'

/** The usual shape of the page's paper: a catalog paper's usual one, a custom paper's own. */
function usualShape(page: PageShape): Orientation {
   return isCustomPaper(page.paper) ? shapeOf(page.paper) : shapeOf(PAPER_CATALOG[page.paper])
}

/** The page after picking `id` under the orientation rule. */
export function pickPaper(page: PageShape, id: PaperChoiceId): PageShape {
   if (id === 'custom') {
      if (isCustomPaper(page.paper)) return page
      return { paper: pageSizeMm(page), landscape: false }
   }
   const nextUsual = shapeOf(PAPER_CATALOG[id])
   const orientation = nextUsual === usualShape(page) ? pageOrientation(page) : nextUsual
   return { paper: id, landscape: orientation === 'landscape' }
}

/** The shape the card of `id` is drawn in: the shape a pick of it gives the page. */
export function cardOrientation(page: PageShape, id: PaperChoiceId): Orientation {
   return pageOrientation(pickPaper(page, id))
}

/** The page turned to `orientation`. A custom paper swaps its sides; a square one has no other shape. */
export function turnPage(page: PageShape, orientation: Orientation): PageShape {
   if (!isCustomPaper(page.paper)) return { paper: page.paper, landscape: orientation === 'landscape' }
   const { width, height } = page.paper
   if (shapeOf(page.paper) === orientation || width === height) return page
   return { paper: { width: height, height: width }, landscape: false }
}
