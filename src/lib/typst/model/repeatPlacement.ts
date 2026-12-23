/*
 * Where a repeat may sit and what its template may hold. A template is what prints once per item: the body of a
 * Repeat, or the cells of a repeated grid row. A Repeat or a repeated grid row lives in the main flow's content
 * only (page template content prints on every page, so a repeat there is not a list of items), and never inside
 * another template: repeats do not nest. A template holds what any body holds except a title or a page number (one
 * per document or per page, never one per item), a page break, and anything that repeats. The node operations
 * refuse what breaks these rules (treeUpdate.ts nodesFitParent) and validation repairs a stored document that does.
 */

// -- Utils Imports --
import { childLists, findNode } from './nodeIndex'

// -- Type Imports --
import type { FlowNode, GridNode, NodeId, RegionKind, TypstDocument } from './types'

/** Whether a node makes a template of what it holds: a Repeat, or a grid repeating its row. */
export function holdsTemplate(node: FlowNode): boolean {
   return node.kind === 'repeat' || (node.kind === 'grid' && node.repeat !== undefined)
}

/** Whether a node repeats what it holds: a template holder, or a table whose row range repeats. */
export function isRepeating(node: FlowNode): boolean {
   if (holdsTemplate(node)) return true
   return node.kind === 'block' && node.type === 'table' && (node.rowBindings ?? []).some(binding => binding.repeat !== undefined)
}

/** Where a Repeat or a repeated grid row may sit: in the main flow's content, outside every template. */
export function canHoldRepeat(region: RegionKind, isInTemplate: boolean): boolean {
   return region === 'flow' && !isInTemplate
}

/** Whether a node sits at the top level of the main flow only: a page break or a table of contents. */
export function isTopLevelOnly(node: FlowNode): boolean {
   return node.kind === 'break' || node.kind === 'contents'
}

/** Whether a template may hold a node (the node itself, not what it holds). */
export function templateMayHold(node: FlowNode): boolean {
   return node.kind !== 'title' && node.kind !== 'pageNumber' && !isTopLevelOnly(node) && !isRepeating(node)
}

/** Whether a grid can repeat its row: one row of cells, none spanning. */
export function canGridRepeat(grid: GridNode): boolean {
   return grid.cells.length <= grid.columns.length && grid.cells.every(cell => (cell.colSpan ?? 1) === 1 && (cell.rowSpan ?? 1) === 1)
}

/** Whether a list enclosed by `ancestors` sits in a template. */
export function isInTemplate(document: TypstDocument, ancestors: readonly NodeId[]): boolean {
   return ancestors.some(id => {
      const node = findNode(document, id)?.node
      return node !== undefined && holdsTemplate(node)
   })
}

/** Whether these nodes, at any depth, keep the rules above in a list of `region` enclosed by `ancestors`. */
export function repeatsFitList(document: TypstDocument, nodes: readonly FlowNode[], region: RegionKind, ancestors: readonly NodeId[]): boolean {
   const fits = (list: readonly FlowNode[], inTemplate: boolean): boolean => list.every(node => {
      if (holdsTemplate(node) && !canHoldRepeat(region, inTemplate)) return false
      if (inTemplate && !templateMayHold(node)) return false
      const inner = inTemplate || holdsTemplate(node)
      return childLists(node).every(child => fits(child, inner))
   })
   return fits(nodes, isInTemplate(document, ancestors))
}
