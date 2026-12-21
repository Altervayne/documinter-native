/*
 * Pure operations on raw nodes. Returns the input document itself when nothing changed, like operations.ts.
 */

// -- Utils Imports --
import { pageBreakPlanOf } from '../rawPageEffects'
import { findNode } from './nodeIndex'
import { insertNodes, removeNodes, updateNode } from './operations'
import { anchoredIndicesIn } from './placedAnchors'
import { resolveParent } from './treeUpdate'

// -- Type Imports --
import type { BreakNode, NodeId, OperationResult, TypstDocument } from './types'

// ##############
// # OPERATIONS #
// ##############

/** Moves a refused page break call out of a raw node into a Page break block, in one result. The block goes before
 *  the raw node (past the placed items anchored to it) when only blank text or comments preceded the call, after it
 *  when only blank text followed, and replaces it when the call was all it held; the raw node keeps the rest.
 *  Refused (the input comes back) when the page would change, when the node is not in the main flow, or when a
 *  node that would be replaced carries anchored items. */
export function replaceRawPageBreak(document: TypstDocument, id: NodeId, newId: () => NodeId): OperationResult {
   const location = findNode(document, id)
   if (location === null || location.node.kind !== 'raw') return { document, touched: [] }
   const plan = pageBreakPlanOf(location.node.source)
   const list = resolveParent(document, location.parent)?.list
   if (typeof plan === 'string' || list === undefined) return { document, touched: [] }
   const anchored = anchoredIndicesIn(list, location.index)
   if (plan.placement === 'only' && anchored.length > 0) return { document, touched: [] }

   const pageBreak: BreakNode = { kind: 'break', id: newId(), break: 'page' }
   const index = plan.placement === 'after' ? location.index + 1 : Math.min(location.index, ...anchored)
   const trimmed = plan.placement === 'only' ? { document, touched: [] } : updateNode(document, id, 'raw', { source: plan.source })
   const inserted = insertNodes(trimmed.document, location.parent, index, [pageBreak])
   if (inserted.touched.length === 0) return { document, touched: [] }
   if (plan.placement !== 'only') return { document: inserted.document, touched: [...trimmed.touched, pageBreak.id] }
   const removed = removeNodes(inserted.document, [id])
   return { document: removed.document, touched: [pageBreak.id, ...removed.touched] }
}

/** Why the page break call in a raw node cannot move out of it, null when it can: code on both sides of it, or any
 *  other reason (no plain call, anchored items, a node outside the main flow). */
export function rawPageBreakRefusal(document: TypstDocument, id: NodeId): 'codeOnBothSides' | 'other' | null {
   const source = findNode(document, id)?.node
   if (source?.kind === 'raw' && pageBreakPlanOf(source.source) === 'codeOnBothSides') return 'codeOnBothSides'
   return replaceRawPageBreak(document, id, () => 'probe').touched.length > 0 ? null : 'other'
}

/** Whether the page break call in a raw node can move out of it without changing the page. */
export function canReplaceRawPageBreak(document: TypstDocument, id: NodeId): boolean {
   return rawPageBreakRefusal(document, id) === null
}
