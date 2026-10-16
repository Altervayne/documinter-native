/*
 * Cut: copy, then the removal Delete does. The plan carries the payload to write and the removal to commit once the
 * write has succeeded, so a clipboard that refuses the write deletes nothing. A node Delete refuses (page template
 * content in content mode, the main flow in template mode) is not cut either. Copy and removal take the same group
 * (a node and the placed items anchored to it), so a cut deletes exactly what it copied.
 */

// -- Utils Imports --
import { canDelete } from '../editPermissions'
import { removeNodes } from '../model/operations'
import { buildNodesPayload } from './payload'

// -- Type Imports --
import type { CanvasMode } from '../editPermissions'
import type { RemovalResult } from '../model/operations'
import type { TypstNodesPayload } from '../model/nodesPayload'
import type { NodeId, TypstDocument } from '../model/types'

export interface CutPlan {
   /** What to write to the clipboard. */
   payload: TypstNodesPayload
   /** The removal, run against the document as it is when the write has resolved. */
   remove: (document: TypstDocument) => RemovalResult
}

/** The cut of a node, or null when the node is unknown or Delete would refuse it. */
export function planCut(document: TypstDocument, nodeId: NodeId, mode: CanvasMode): CutPlan | null {
   if (!canDelete(document, nodeId, mode)) return null
   const payload = buildNodesPayload(document, nodeId)
   if (payload === null) return null
   return { payload, remove: current => removeNodes(current, [nodeId]) }
}
