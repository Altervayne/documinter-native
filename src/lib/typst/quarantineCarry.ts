/*
 * Known-broken carry-forward for raw nodes. A raw node held out of the last compile of a tab still fails the next
 * one while its source and what it reads beside itself (the raw preamble, the Press data, the array of the repeat
 * whose item it reads) are unchanged, so the next compile answering an edit holds it out from its first pass
 * instead of failing a pass to find it again. It
 * keeps the stand-in and the state it ended the last compile with: one that settled into an error stays a stub
 * while the user types elsewhere, so the page and its side file do not change, and one still pending keeps its last
 * good render until a settle compile. A compile that does not answer an edit (the settle compile, a manual Compile, a tab opened) carries
 * nothing and tries every raw node again. Also here: the raw nodes that changed since they last compiled, which an
 * error placed in no file is laid on, and the comparison of two quarantines a patched bundle is held to.
 */

// -- Utils Imports --
import { findNode, walkDocument } from './model/nodeIndex'
import { enclosingArray } from './model/pressScope'
import { editingStandIn, type CarriedRawNode, type QuarantineHistory } from './quarantineCompile'

// -- Type Imports --
import type { QuarantinedNode } from './emitBlock'
import type { TypstPreviewResult } from './compilePreview'
import type { DataPath, FlowNode, NodeId, PressLayer, TypstDocument } from './model/types'

// #########
// # TYPES #
// #########

/** A carried raw node with the source it failed with and the array of the repeat around it (null outside every
 *  template), whose item it reads. */
interface CarriedRawRecord extends CarriedRawNode {
   source:    string
   itemArray: DataPath | null
}

/** The raw nodes the last compile of a tab held out, and what their sources could read in that compile. */
export interface QuarantineCarry {
   documentKey: string
   preamble:    string | undefined
   press:       PressLayer | undefined
   nodes:       ReadonlyMap<NodeId, CarriedRawRecord>
}

export const NO_CARRIED_NODES: ReadonlyMap<NodeId, CarriedRawNode> = new Map()

// #########
// # CARRY #
// #########

/** What a successful compile of `document` in the tab `documentKey` leaves for the next one: each raw node it held
 *  out, with the stand-in its last pass gave it and the state it was reported in. Null when the compile failed or
 *  held out no raw node. `finalQuarantine` is what the compile's last pass was emitted with. */
export function nextQuarantineCarry(
   documentKey:     string,
   document:        TypstDocument,
   history:         QuarantineHistory,
   result:          TypstPreviewResult,
   finalQuarantine: ReadonlyMap<NodeId, QuarantinedNode>,
): QuarantineCarry | null {
   if (!result.ok || result.quarantined === undefined) return null
   const nodes = new Map<NodeId, CarriedRawRecord>()
   for (const report of result.quarantined) {
      const node = findNode(document, report.blockId)?.node
      if (node?.kind !== 'raw') continue
      const standIn = finalQuarantine.get(report.blockId) ?? editingStandIn(report.blockId, history)
      nodes.set(report.blockId, { source: node.source, itemArray: enclosingArray(document, report.blockId), standIn, diagnostics: report.diagnostics, state: report.state })
   }
   return nodes.size === 0 ? null : { documentKey, preamble: document.preamble, press: document.press, nodes }
}

/** The carried raw nodes a compile of `document` in the tab `documentKey` holds out from its first pass: those
 *  still in it as raw nodes with the same source under a repeat over the same array, when its preamble and Press
 *  data are the ones they failed with. */
export function carriedRawNodes(
   carry:       QuarantineCarry | null,
   documentKey: string | null,
   document:    TypstDocument,
): ReadonlyMap<NodeId, CarriedRawNode> {
   if (carry === null || carry.documentKey !== documentKey) return NO_CARRIED_NODES
   if (carry.preamble !== document.preamble || carry.press !== document.press) return NO_CARRIED_NODES
   const carried = new Map<NodeId, CarriedRawNode>()
   for (const [nodeId, record] of carry.nodes) {
      const node = findNode(document, nodeId)?.node
      if (node?.kind === 'raw' && node.source === record.source && enclosingArray(document, nodeId) === record.itemArray) {
         carried.set(nodeId, { standIn: record.standIn, diagnostics: record.diagnostics, state: record.state })
      }
   }
   return carried
}

/** The first-pass quarantine of carried raw nodes: each one's stand-in by node id. */
export function carriedQuarantine(carried: ReadonlyMap<NodeId, CarriedRawNode>): Map<NodeId, QuarantinedNode> {
   return new Map([...carried].map(([nodeId, node]) => [nodeId, node.standIn]))
}

// ###########
// # CHANGES #
// ###########

/** The non-empty raw nodes of `document` whose source differs from their last good version, or that never compiled,
 *  in document order. */
export function changedRawIds(document: TypstDocument, lastGoodNodes: ReadonlyMap<NodeId, FlowNode>): NodeId[] {
   const ids: NodeId[] = []
   walkDocument(document, ({ node }) => {
      if (node.kind !== 'raw' || node.source.trim() === '') return
      const lastGood = lastGoodNodes.get(node.id)
      if (lastGood?.kind !== 'raw' || lastGood.source !== node.source) ids.push(node.id)
   })
   return ids
}

// ###############
// # COMPARISONS #
// ###############

function isSameStandIn(left: QuarantinedNode, right: QuarantinedNode): boolean {
   switch (left.kind) {
      case 'stub':
      case 'omitted':
         return right.kind === left.kind && right.heightPt === left.heightPt
      case 'lastGood':
         return right.kind === 'lastGood' && right.node === left.node
      case 'errorPanel':
         return right.kind === 'errorPanel' && right.header === left.header && right.message === left.message && right.hintPrefix === left.hintPrefix
            && right.moreErrors === left.moreErrors && right.hints.length === left.hints.length && right.hints.every((hint, index) => hint === left.hints[index])
   }
}

/** True when two quarantines hold out the same nodes with the same stand-ins, so they emit alike. */
export function isSameQuarantine(left: ReadonlyMap<NodeId, QuarantinedNode>, right: ReadonlyMap<NodeId, QuarantinedNode>): boolean {
   if (left.size !== right.size) return false
   for (const [nodeId, standIn] of left) {
      const other = right.get(nodeId)
      if (other === undefined || !isSameStandIn(standIn, other)) return false
   }
   return true
}
