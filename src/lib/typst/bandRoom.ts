/*
 * The room a header or footer band has on its page, and the bands whose content runs past the paper anyway. Typst
 * lays a header out in the top margin less the header's ascent, from the paper's top edge down, its content set
 * against the bottom of that room: content taller than the room grows up off the paper. A footer takes the bottom
 * margin less the footer's descent, down to the paper's bottom edge, its content set against the top: it grows
 * down off the paper. Both rooms span the text width. Page points throughout; pure.
 */

// -- Type Imports --
import type { ClickRegion } from './compilePreview'
import type { PageMaster, TypstDocument } from './model/types'
import type { PageRect, PageSize } from './pageContentArea'
import type { TemplateBand } from './templateDropTarget'

// -- Utils Imports --
import { findCell, findNode } from './model/nodeIndex'
import { PT_PER_MM } from './pageContentArea'

// #############
// # CONSTANTS #
// #############

// The share of its margin Typst leaves between a band and the text area: the page's default header ascent and
// footer descent, which the emitter never changes.
const BAND_EDGE_FRACTION = 0.3

// How far a box may reach past the paper before its band counts as running off it, in points.
const OVERFLOW_TOLERANCE_PT = 0.5

// ##############
// # PUBLIC API #
// ##############

/** The box Typst lays the `band` of a page laid out with `master` out in. */
export function bandLayoutRect(master: PageMaster, band: TemplateBand, page: PageSize): PageRect {
   const { top, right, bottom, left } = master.margins
   const x = left * PT_PER_MM
   const width = Math.max(0, page.widthPt - (left + right) * PT_PER_MM)
   if (band === 'header') return { x, y: 0, width, height: top * PT_PER_MM * (1 - BAND_EDGE_FRACTION) }
   const height = bottom * PT_PER_MM * (1 - BAND_EDGE_FRACTION)
   return { x, y: page.heightPt - height, width, height }
}

/** The bands of one page whose content runs past the paper: a box of a node (or an empty grid cell) a header
 *  list holds, at any depth, above the paper's top edge, or one a footer list holds below its bottom edge.
 *  `regions` are the page's own. */
export function overflowingBands(document: TypstDocument, regions: readonly ClickRegion[], page: PageSize): TemplateBand[] {
   const bands = new Set<TemplateBand>()
   for (const region of regions) {
      const kind = findNode(document, region.id)?.region ?? findCell(document, region.id)?.region
      if (kind === 'header' && region.y < -OVERFLOW_TOLERANCE_PT) bands.add('header')
      if (kind === 'footer' && region.y + region.height > page.heightPt + OVERFLOW_TOLERANCE_PT) bands.add('footer')
   }
   return (['header', 'footer'] as const).filter(band => bands.has(band))
}
