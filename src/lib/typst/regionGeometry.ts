/*
 * The horizontal extent of each node's box on the rendered pages. The compiler measures what a node draws and
 * how tall its own block is, not the width the node was laid out in: Typst merges a small page body or grid cell
 * into its parent frame, so that width is gone from the laid-out pages. The emitter wrote every one of those
 * widths (page margins, a grid's tracks and gutter, a leaf's width and alignment), so they are resolved here the
 * way Typst resolves them: a node spans its container, a narrower leaf its share of it at its alignment (its grid
 * cell's when it has none of its own), and a figure keeps the size it was measured at. An `auto` grid column is as
 * wide as its content, so its cells take the extent the page drew them at, from the lines the preview strokes such a
 * grid with. The vertical extent stays the compiler's. A placed item, a node inside a columns, placed or Repeat body,
 * and each copy of a Repeat (copies side by side share its width in columns the compiler lays out), whose column
 * the compiler alone knows, keep their measured extent; a Repeat's box as a whole spans its container.
 */

// -- Type Imports --
import type { Block } from '../../types'
import type { ClickRegion, TypstPageDescriptor } from './compilePreview'
import type { FlowNode, GridNode, NodeId, TrackSize, TypstDocument } from './model/types'

// -- Utils Imports --
import { FIGURE_TYPES } from './emitBlock'
import { cellOfNode } from './model/cellAlign'
import { sideOfAlign } from './model/leafBlock'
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

/** Each column's extent as the page drew it, from the lines the preview strokes a grid with: one per edge
 *  without a gutter, both sides of every column with one. Null when the lines do not give `count` columns. */
export function drawnColumnSpans(lines: readonly number[] | undefined, count: number): Span[] | null {
   if (lines === undefined || count < 1) return null
   const edges = [...lines].sort((first, second) => first - second)
   if (edges.length === count + 1) return edges.slice(0, -1).map((left, index) => ({ x: left, width: edges[index + 1] - left }))
   if (edges.length === count * 2) return Array.from({ length: count }, (_, index) => ({ x: edges[index * 2], width: edges[index * 2 + 1] - edges[index * 2] }))
   return null
}

/** The extent of one cell of a grid laid out across `grid`: cells fill the tracks row-major, a spanning cell
 *  covering its tracks and the gutters between them. `drawn` holds the columns as the page drew them, which an
 *  `auto` column needs: without it, it takes a one-`fr` share. */
function cellSpan(node: GridNode, cellId: NodeId, grid: Span, drawn: readonly Span[] | null): Span | null {
   const gutter = node.columnGap === undefined ? 0 : lengthToPt(node.columnGap)
   const widths = trackWidths(node.columns, grid.width, gutter)
   const columnCount = Math.max(1, widths.length)
   let position = 0
   for (const cell of node.cells) {
      const column = position % columnCount
      const span = Math.min(cell.colSpan ?? 1, columnCount - column)
      if (cell.id === cellId) {
         if (drawn !== null && drawn.length === columnCount) {
            const last = drawn[column + span - 1]
            return { x: drawn[column].x, width: last.x + last.width - drawn[column].x }
         }
         const x = grid.x + widths.slice(0, column).reduce((total, value) => total + value + gutter, 0)
         const width = widths.slice(column, column + span).reduce((total, value) => total + value, 0) + gutter * (span - 1)
         return { x, width }
      }
      position += span
   }
   return null
}

/** The columns of the grids with an `auto` column, as one page drew them. */
type DrawnGrids = ReadonlyMap<NodeId, readonly Span[]>

const NO_GRIDS: DrawnGrids = new Map()

/** The extent a node is laid out in: the page's content area at the top of the flow and in a master's header
 *  and footer, a grid cell's extent inside a grid, or null inside a columns, placed or Repeat body. */
function containerSpan(document: TypstDocument, node: FlowNode, page: Span, drawnGrids: DrawnGrids): Span | null {
   const location = findNode(document, node.id)
   if (location === null) return null
   const { parent } = location
   if (parent.kind === 'flow') return page
   if (parent.kind === 'masterRegion') return parent.region === 'items' ? null : page
   if (parent.kind === 'body') return null
   const grid = findNode(document, parent.gridId)
   if (grid === null || grid.node.kind !== 'grid') return null
   const gridSpan = containerSpan(document, grid.node, page, drawnGrids)
   return gridSpan === null ? null : cellSpan(grid.node, parent.cellId, gridSpan, drawnGrids.get(grid.node.id) ?? null)
}

/** The extent of an empty grid cell's box: the cell's own extent in its grid, or null when the grid's is only the
 *  compiler's to know. */
function emptyCellSpan(document: TypstDocument, cellId: NodeId, page: Span, drawnGrids: DrawnGrids): Span | null {
   const location = findCell(document, cellId)
   const grid = location === null ? null : findNode(document, location.gridId)
   if (location === null || grid === null || grid.node.kind !== 'grid') return null
   const gridSpan = containerSpan(document, grid.node, page, drawnGrids)
   return gridSpan === null ? null : cellSpan(grid.node, cellId, gridSpan, drawnGrids.get(grid.node.id) ?? null)
}

/** For each page, the columns the page drew of every grid with an `auto` column. */
function drawnGridsByPage(clickMap: readonly ClickRegion[], document: TypstDocument): Map<number, Map<NodeId, Span[]>> {
   const byPage = new Map<number, Map<NodeId, Span[]>>()
   for (const region of clickMap) {
      const node = findNode(document, region.id)?.node
      if (node === undefined || node.kind !== 'grid' || !node.columns.some(track => track.kind === 'auto')) continue
      const columns = drawnColumnSpans(region.columnLines, node.columns.length)
      if (columns === null) continue
      const grids = byPage.get(region.page) ?? new Map<NodeId, Span[]>()
      grids.set(region.id, columns)
      byPage.set(region.page, grids)
   }
   return byPage
}

/** One box spanning its container, given its page's content area and the drawn columns of its page's grids. */
function regionInContainer(region: ClickRegion, area: Span | undefined, pageGrids: DrawnGrids, document: TypstDocument): ClickRegion {
   const location = findNode(document, region.id)
   if (location === null && area !== undefined) {
      const cell = emptyCellSpan(document, region.id, { x: area.x, width: area.width }, pageGrids)
      return cell === null ? region : { ...region, x: cell.x, width: cell.width, containerWidth: cell.width }
   }
   // A placed item sits where it was put, as wide as its own frame; a Repeat's copy is as wide as its column.
   if (location === null || area === undefined || location.node.kind === 'placed') return region
   if (location.node.kind === 'repeat' && region.copy !== undefined) return region
   const container = containerSpan(document, location.node, { x: area.x, width: area.width }, pageGrids)
   if (container === null) return region
   // A leaf with no alignment of its own sits at its grid cell's.
   const own = location.node.kind === 'block'
      ? ownSpan({ ...location.node, align: sideOfAlign(location.node.align) ?? cellOfNode(document, location.node.id)?.cell.align }, container)
      : container
   const span = own ?? { x: region.x, width: region.width }
   return { ...region, x: span.x, width: span.width, containerWidth: container.width, drawnSpan: { x: region.x, width: region.width } }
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
   const drawnGrids = drawnGridsByPage(clickMap, document)
   return clickMap.map(region => regionInContainer(region, areas[region.page], drawnGrids.get(region.page) ?? NO_GRIDS, document))
}

/** `regionsInContainers` for the boxes of one page, whose content area is `area`. */
export function pageRegionsInContainers(regions: readonly ClickRegion[], area: Span | undefined, document: TypstDocument): ClickRegion[] {
   const drawnGrids = drawnGridsByPage(regions, document)
   return regions.map(region => regionInContainer(region, area, drawnGrids.get(region.page) ?? NO_GRIDS, document))
}
