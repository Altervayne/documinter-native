/*
 * The box of the grid cell a selected node sits in, on one page, in page points: the room the cell's Align content
 * moves what it holds in. Across, the cell's tracks as its grid laid them out (an `auto` column as the page drew it);
 * down, its row, from the boxes the row's cells draw on the page.
 */

// -- Utils Imports --
import { gridCellBoxes } from './catalogDropTarget'
import { cellOfNode } from './model/cellAlign'
import { drawnColumnSpans } from './regionGeometry'

// -- Type Imports --
import type { ClickRegion } from './compilePreview'
import type { NodeBox } from './insertionGap'
import type { GridCell, NodeId, TypstDocument } from './model/types'
import type { PageRect } from './pageContentArea'

function boxOf(region: ClickRegion): NodeBox {
   return { page: region.page, left: region.x, right: region.x + region.width, top: region.y, bottom: region.y + region.height }
}

/** The cell `selectedId` sits straight in, boxed from one page's regions; null outside a cell or off this page. */
export function selectedCellBox(document: TypstDocument, selectedId: NodeId | null, regions: readonly ClickRegion[]): PageRect | null {
   if (selectedId === null) return null
   const home = cellOfNode(document, selectedId)
   const gridRegion = home === null ? undefined : regions.find(region => region.id === home.grid.id)
   if (home === null || gridRegion === undefined) return null
   const contentOf = (cell: GridCell): NodeBox[] => (cell.body.length === 0 ? [cell.id] : cell.body.map(node => node.id))
      .flatMap(id => regions.filter(region => region.id === id).map(boxOf))
   const drawn = home.grid.columns.some(track => track.kind === 'auto')
      ? drawnColumnSpans(gridRegion.columnLines, home.grid.columns.length)?.map(span => ({ left: span.x, right: span.x + span.width })) ?? null
      : null
   const found = gridCellBoxes(home.grid, boxOf(gridRegion), 1, contentOf, drawn).find(entry => entry.cell.id === home.cell.id)
   if (found === undefined) return null
   return { x: found.box.left, y: found.box.top, width: found.box.right - found.box.left, height: found.box.bottom - found.box.top }
}
