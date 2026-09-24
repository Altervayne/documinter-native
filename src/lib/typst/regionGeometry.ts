/*
 * The horizontal extent of each block's box on the rendered pages. The compiler measures what a node draws and
 * how tall its own block is, not the width the block was laid out in: Typst merges a small page body or grid cell
 * into its parent frame, so that width is gone from the laid-out pages. The emitter wrote every one of those
 * widths (page margins, a container's column percentages and gutter, a block's width and alignment), so they are
 * resolved here the way Typst resolves them: a block spans its container, a narrower block its share of it at its
 * alignment, and a figure keeps the size it was measured at. The vertical extent stays the compiler's.
 */

// -- Type Imports --
import type { Block, Section } from '../../types'
import type { DocFormat } from '../format'
import type { ClickRegion, TypstPageDescriptor } from './compilePreview'

// -- Utils Imports --
import { DEFAULT_A4_MARGINS } from '../format'
import { BODY_TEXT_SIZE_PT, INFINITE_PAGE_MARGIN_CM } from './documintStyle'
import { CONTAINER_GUTTER_EM, FIGURE_TYPES } from './emitBlock'

// #############
// # CONSTANTS #
// #############

const MM_TO_PT = 72 / 25.4

// #########
// # TYPES #
// #########

/** A horizontal extent in page points. */
interface Span {
   x:     number
   width: number
}

/** Where a block sits in the model: the container block and column holding it, or null at the top level. */
interface Placement {
   block:  Block
   parent: { block: Block; side: 'left' | 'right' } | null
}

// ###########
// # HELPERS #
// ###########

function placementsOf(sections: Section[]): Map<string, Placement> {
   const placements = new Map<string, Placement>()
   for (const section of sections) {
      for (const block of section.blocks) {
         placements.set(block.id, { block, parent: null })
         for (const side of ['left', 'right'] as const) {
            for (const child of block[side] ?? []) placements.set(child.id, { block: child, parent: { block, side } })
         }
      }
   }
   return placements
}

/** The page's content area between its left and right margins. */
function pageContentSpan(page: TypstPageDescriptor, format: DocFormat | undefined): Span {
   const kind = format?.kind ?? 'infinite'
   const margins = kind === 'infinite'
      ? { left: INFINITE_PAGE_MARGIN_CM * 10, right: INFINITE_PAGE_MARGIN_CM * 10 }
      : format?.margins ?? DEFAULT_A4_MARGINS
   const left = margins.left * MM_TO_PT
   return { x: left, width: page.widthPt - left - margins.right * MM_TO_PT }
}

/** A block's own extent in its container: the whole container, or a narrower block's share at its alignment.
 *  Null for a figure, which sizes and places its own image. */
function ownSpan(block: Block, container: Span): Span | null {
   if (FIGURE_TYPES.has(block.type)) return null
   if (block.blockWidth === undefined || block.blockWidth >= 100) return container
   const width = container.width * block.blockWidth / 100
   const offset = block.align === 'right' ? container.width - width : block.align === 'center' ? (container.width - width) / 2 : 0
   return { x: container.x + offset, width }
}

/** The extent a block is laid out in: the page's content area at the top level, else its column of the
 *  container, whose tracks are percentages of the container with the gutter between them. */
function containerSpan(placement: Placement, placements: ReadonlyMap<string, Placement>, page: Span): Span {
   if (placement.parent === null) return page
   const parentPlacement = placements.get(placement.parent.block.id) ?? { block: placement.parent.block, parent: null }
   const parentContainer = containerSpan(parentPlacement, placements, page)
   const grid = ownSpan(parentPlacement.block, parentContainer) ?? parentContainer
   const leftPercent = Math.round((placement.parent.block.ratio ?? 0.5) * 100)
   const leftWidth = grid.width * leftPercent / 100
   if (placement.parent.side === 'left') return { x: grid.x, width: leftWidth }
   return { x: grid.x + leftWidth + CONTAINER_GUTTER_EM * BODY_TEXT_SIZE_PT, width: grid.width * (100 - leftPercent) / 100 }
}

// ##############
// # PUBLIC API #
// ##############

/** The width a region's block is laid out in, in pt. A region without a known container reads it back from the
 *  block's width percentage. */
export function containerWidthOf(region: ClickRegion, widthPercent: number): number {
   return region.containerWidth ?? region.width * 100 / widthPercent
}

/** The width percentage a block takes when its box edge moves by `deltaPt` (positive widens it): its new width
 *  over the width of its container, rounded and clamped to `[min, max]`. */
export function resizedWidthPercent(region: ClickRegion, widthPercent: number, deltaPt: number, min: number, max: number): number {
   const container = containerWidthOf(region, widthPercent)
   if (container <= 0) return widthPercent
   return Math.max(min, Math.min(max, Math.round((region.width + deltaPt) / container * 100)))
}

/** Every block's box spanning the extent the block occupies across, its height kept, with `containerWidth` set
 *  to the width it was laid out in. A region whose id names no block of `sections`, or whose page is unknown, is
 *  left as it is. */
export function regionsInContainers(
   clickMap: ClickRegion[],
   pages:    TypstPageDescriptor[],
   sections: Section[],
   format:   DocFormat | undefined,
): ClickRegion[] {
   const placements = placementsOf(sections)
   return clickMap.map(region => {
      const placement = placements.get(region.id)
      const page = pages[region.page]
      if (placement === undefined || page === undefined) return region
      const container = containerSpan(placement, placements, pageContentSpan(page, format))
      const own = ownSpan(placement.block, container) ?? { x: region.x, width: region.width }
      return { ...region, x: own.x, width: own.width, containerWidth: container.width }
   })
}
