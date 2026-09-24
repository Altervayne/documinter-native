/*
 * Where a node lives, as the Block panel tells its author: in the main flow, in a grid cell, or on a page
 * template. A node inside a columns or placed body in the flow still lives in the flow; the innermost grid cell
 * around it wins over the flow.
 */

// -- Utils Imports --
import { findCell, findMaster, findNode } from './model/nodeIndex'

// -- Type Imports --
import type { NodeId, TypstDocument } from './model/types'

export type NodeHome =
   | { kind: 'flow' }
   | { kind: 'cell' }
   | { kind: 'template'; masterName: string }

export function nodeHome(document: TypstDocument, nodeId: NodeId): NodeHome | null {
   const location = findNode(document, nodeId)
   if (location === null) return null
   if (location.region !== 'flow') {
      const master = location.ancestors.length === 0 ? null : findMaster(document, location.ancestors[0])
      return { kind: 'template', masterName: master?.name ?? '' }
   }
   return location.ancestors.some(id => findCell(document, id) !== null) ? { kind: 'cell' } : { kind: 'flow' }
}
