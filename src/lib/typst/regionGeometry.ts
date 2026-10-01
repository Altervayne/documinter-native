/*
 * The horizontal extent of each node's box on the rendered pages. The compiler measures what a node draws and
 * how tall its own block is, not the width the node was laid out in: Typst merges a small page body or grid cell
 * into its parent frame, so that width is gone from the laid-out pages. The emitter wrote every one of those
 * widths (page margins, a grid's tracks and gutter, a leaf's width and alignment), so they are resolved here the
 * way Typst resolves them: a node spans its container, a narrower leaf its share of it at its alignment, and a
 * figure keeps the size it was measured at. The vertical extent stays the compiler's. A placed item, and a node
 * inside a columns or placed body, whose column the compiler alone knows, keep their measured extent.
 */

// -- Type Imports --
import type { Block } from '../../types'
import type { ClickRegion, TypstPageDescriptor } from './compilePreview'
import type { FlowNode, GridNode, NodeId, TrackSize, TypstDocument } from './model/types'

// -- Utils Imports --
import { FIGURE_TYPES } from './emitBlock'
import { findCell, findNode } from './model/nodeIndex'
import { contentAreasOfPages } from './pageBreakMarkers'
import { lengthToPt } from './pageContentArea'

// #########
// # TYPES #
// #########

/** A horizontal extent in page points. */
interface Span {
   x:     number
   width: number
}

// ###########
// # HELPERS #
// ###########

/** A leaf's own extent in its container: the whole container, or a narrower leaf's share at its alignment.
 *  Null for a figure, which sizes and places its own image. */
function ownSpan(block: Pick<Block, 'type' | 'blockWidth' | 'align'>, container: Span): Span | null {
   if (FIGURE_TYPES.has(block.type)) return null
   if (block.blockWidth === undefined || block.blockWidth >= 100) return container
   const width = container.width * block.blockWidth / 100
   const offset = block.align === 'right' ? container.width - width : block.align === 'center' ? (container.width - width) / 2 : 0
   return { x: container.x + offset, width }
}

/** Each track's width in a grid of `width` points: percentages and lengths are fixed, `fr` shares what is left
 *  after them and the gutters, and `auto` takes a one-`fr` share (its content width is the compiler's to know). */
export function trackWidths(tracks: readonly TrackSize[], width: number, gutter: number): number[] {
   const fixed = tracks.map(track => track.kind === 'percent' ? width * track.value / 100 : track.kind === 'length' ? lengthToPt(track.length) : null)
   const fractions = tracks.map(track => track.kind === 'fr' ? track.value : track.kind === 'auto' ? 1 : 0)
   const fixedTotal = fixed.reduce<number>((total, value) => total + (value ?? 0), 0)
   const fractionTotal = fractions.reduce((total, value) => total + value, 0)
   const remaining = Math.max(0, width - fixedTotal - gutter * Math.max(0, tracks.length - 1))
   return tracks.map((_track, index) => fixed[index] ?? (fractionTotal > 0 ? remaining * fractions[index] / fractionTotal : 0))
}

/** The extent of one cell of a grid laid out across `grid`: cells fill the tracks row-major, a spanning cell
 *  covering its tracks and the gutters between them. */
function cellSpan(node: GridNode, cellId: NodeId, grid: Span): Span | null {
   const gutter = node.columnGap === undefined ? 0 : lengthToPt(node.columnGap)
   const widths = trackWidths(node.columns, grid.width, gutter)
   const columnCount = Math.max(1, widths.length)
   let position = 0
   for (const cell of node.cells) {
      const column = position % columnCount
      const span = Math.min(cell.colSpan ?? 1, columnCount - column)
      if (cell.id === cellId) {
         const x = grid.x + widths.slice(0, column).reduce((total, value) => total + value + gutter, 0)
         const width = widths.slice(column, column + span).reduce((total, value) => total + value, 0) + gutter * (span - 1)
         return { x, width }
      }
      position += span
   }
   return null
}

/** The extent a node is laid out in: the page's content area at the top of the flow and in a master's header
 *  and footer, a grid cell's extent inside a grid, or null inside a columns or placed body. */
function containerSpan(document: TypstDocument, node: FlowNode, page: Span): Span | null {
   const location = findNode(document, node.id)
   if (location === null) return null
   const { parent } = location
   if (parent.kind === 'flow') return page
   if (parent.kind === 'masterRegion') return parent.region === 'items' ? null : page
   if (parent.kind === 'body') return null
   const grid = findNode(document, parent.gridId)
   if (grid === null || grid.node.kind !== 'grid') return null
   const gridSpan = containerSpan(document, grid.node, page)
   return gridSpan === null ? null : cellSpan(grid.node, parent.cellId, gridSpan)
}

/** The extent of an empty grid cell's box: the cell's own extent in its grid, or null when the grid's is only the
 *  compiler's to know. */
function emptyCellSpan(document: TypstDocument, cellId: NodeId, page: Span): Span | null {
   const location = findCell(document, cellId)
   const grid = location === null ? null : findNode(document, location.gridId)
   if (location === null || grid === null || grid.node.kind !== 'grid') return null
   const gridSpan = containerSpan(document, grid.node, page)
   return gridSpan === null ? null : cellSpan(grid.node, cellId, gridSpan)
}

// ##############
// # PUBLIC API #
// ##############

/** The width a region's node is laid out in, in pt. A region without a known container reads it back from the
 *  node's width percentage. */
export function containerWidthOf(region: Pick<ClickRegion, 'width' | 'containerWidth'>, widthPercent: number): number {
   return region.containerWidth ?? region.width * 100 / widthPercent
}

/** Every node's box spanning the extent the node occupies across, its height kept, with `containerWidth` set to
 *  the width it was laid out in and `drawnSpan` to the extent it was measured at; an empty grid cell's box spans
 *  the cell. A region whose id names neither a node
 *  nor a cell, whose page is unknown, or whose container only the compiler knows is left as it is. */
export function regionsInContainers(clickMap: ClickRegion[], pages: TypstPageDescriptor[], document: TypstDocument): ClickRegion[] {
   const areas = contentAreasOfPages(document, clickMap, pages)
   return clickMap.map(region => {
      const location = findNode(document, region.id)
      const area = areas[region.page]
      if (location === null && area !== undefined) {
         const cell = emptyCellSpan(document, region.id, { x: area.x, width: area.width })
         return cell === null ? region : { ...region, x: cell.x, width: cell.width, containerWidth: cell.width }
      }
      // A placed item sits where it was put, as wide as its own frame.
      if (location === null || area === undefined || location.node.kind === 'placed') return region
      const container = containerSpan(document, location.node, { x: area.x, width: area.width })
      if (container === null) return region
      const own = location.node.kind === 'block' ? ownSpan(location.node, container) : container
      const span = own ?? { x: region.x, width: region.width }
      return { ...region, x: span.x, width: span.width, containerWidth: container.width, drawnSpan: { x: region.x, width: region.width } }
   })
}
