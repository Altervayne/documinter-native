/*
 * The quarantine compile loop: when a compile fails on errors that sit inside nodes, those nodes are held out
 * of the flow and the document compiles again, so one broken node never costs the rest of the pages. The
 * innermost node a diagnostic points into is the one held out. A node edited moments ago stands in with its
 * last good version (pending); a settled one stands in as a panel showing its error, except a raw node, which
 * keeps an empty stub of its last good height so the page does not move. When a stand-in fails too, the node
 * falls back to that stub. A raw node held out of the last compile and unchanged since is held out from the first
 * pass (quarantineCarry.ts), so a document with a known-broken raw node compiles in one pass. An error placed in no
 * file at all (Typst refusing a page call inside a raw block) is laid on the one raw node that changed, when only
 * one did. Any other error outside every node ends the loop as a plain failure. Framework-free: the source
 * builder, the compiler, the panel wording and the facts about raw nodes are injected.
 */

// -- Utils Imports --
import { childLists, masterRegionLists } from './model/nodeIndex'
import { regionsOfCopy } from './copyRegions'

// -- Type Imports --
import type { ClickRegion, TypstPreviewResult, TypstDiagnostic } from './compilePreview'
import type { QuarantinedNode } from './emitBlock'
import type { WrittenSource } from './sourceWriter'
import type { FlowNode, NodeId, TypstDocument } from './model/types'

// #############
// # CONSTANTS #
// #############

// Each pass can only add blocks to the quarantine, so a bounded count covers cascading failures without ever
// looping on a document that keeps failing.
export const MAX_QUARANTINE_PASSES = 4

// #########
// # TYPES #
// #########

/** 'pending' while the block was edited too recently to call it broken; 'error' once it has settled. */
export type QuarantineState = 'pending' | 'error'

/** One node held out of a compile: its own errors, and whether it still counts as being typed. The field keeps
 *  its block name: every consumer frames a block on the page. */
export interface QuarantinedBlockReport {
   blockId:     string
   diagnostics: TypstDiagnostic[]
   state:       QuarantineState
   /** Held out as a stub with no last good height to keep: it has never compiled. Absent otherwise. */
   neverCompiled?: true
}

/** What the loop knows about the document's earlier compiles. */
export interface QuarantineHistory {
   /** Each node as it was in the last compile it passed cleanly in, by node id. */
   lastGoodNodes: ReadonlyMap<NodeId, FlowNode>
   /** Each node's rendered height in pt from the last compile it rendered as itself in, by node id. */
   heightsPt:      ReadonlyMap<NodeId, number>
   /** True while the document changed too recently for a failing block to be shown as an error. */
   isEditing:      boolean
}

export const EMPTY_QUARANTINE_HISTORY: QuarantineHistory = {
   lastGoodNodes:  new Map(),
   heightsPt:      new Map(),
   isEditing:      false,
}

/** A raw node held out from the first pass: its stand-in, the errors it was held out of the last compile for, and
 *  the state it was reported in there. */
export interface CarriedRawNode {
   standIn:     QuarantinedNode
   diagnostics: TypstDiagnostic[]
   state:       QuarantineState
}

/** What the loop knows of the document's raw nodes. */
export interface RawNodeFacts {
   isRawNode:  (nodeId: NodeId) => boolean
   /** Held out from the first pass, by node id. */
   carried:    ReadonlyMap<NodeId, CarriedRawNode>
   /** The non-empty raw nodes whose source differs from their last good version, asked only when an error is
    *  placed in no file. */
   changedIds: () => readonly NodeId[]
}

/** The localized words of an error panel. */
export interface QuarantinePanelWording {
   /** The panel's title for a block, with the block-relative line of its first error when known. */
   header:     (blockId: string, blockLine: number | null) => string
   /** Printed before each compiler hint. */
   hintPrefix: string
   /** The muted last line counting a block's errors past the first. */
   moreErrors: (count: number) => string
}

// ########
// # LOOP #
// ########

/** Compiles `emit(quarantine)` through `compile`, quarantining failing blocks between passes; `raw` tells which
 *  blocks are raw nodes (stubbed instead of paneled once settled), which are held out from the first pass, and
 *  which changed. Returns the first result untouched when nothing had to be quarantined; a successful quarantined
 *  compile comes back `ok` with its current pages plus `quarantined`. A failure keeps the quarantined blocks'
 *  errors in its diagnostics so none of them drops out of sight. The timings and the bytes transferred are summed
 *  over the passes. */
export async function compileWithQuarantine(
   emit:    (quarantine: ReadonlyMap<NodeId, QuarantinedNode>) => WrittenSource,
   compile: (bundle: WrittenSource) => Promise<TypstPreviewResult>,
   history: QuarantineHistory,
   wording: QuarantinePanelWording,
   raw:     RawNodeFacts,
): Promise<TypstPreviewResult> {
   const quarantine = new Map<NodeId, QuarantinedNode>()
   const reports    = new Map<string, QuarantinedBlockReport>()
   // The nodes an error placed nowhere was laid on: a failure leaves their copy of that error out.
   const guessedIds = new Set<NodeId>()
   for (const [blockId, carried] of raw.carried) {
      quarantine.set(blockId, carried.standIn)
      reports.set(blockId, { blockId, diagnostics: carried.diagnostics, state: carried.state })
   }
   let compileMs = 0
   let renderMs  = 0
   let regionsMs = 0
   let geometryMs = 0
   let requestBytes  = 0
   let responseBytes = 0

   for (let pass = 1; ; pass += 1) {
      const result = await compile(emit(quarantine))
      compileMs  += result.timings?.compileMs ?? 0
      renderMs   += result.timings?.renderMs ?? 0
      regionsMs  += result.timings?.regionsMs ?? 0
      geometryMs += result.timings?.geometryMs ?? 0
      requestBytes  += result.transfer?.requestBytes ?? 0
      responseBytes += result.transfer?.responseBytes ?? 0
      // A first pass already carries its own bytes, and comes back as it is.
      const transfer = pass === 1 || result.transfer === undefined ? null : { requestBytes, responseBytes }
      const withTransfer = (finished: TypstPreviewResult): TypstPreviewResult => (transfer === null ? finished : { ...finished, transfer })
      const timings = result.timings === undefined
         ? undefined
         : {
            compileMs,
            renderMs,
            ...(result.timings.regionsMs === undefined ? {} : { regionsMs }),
            ...(result.timings.geometryMs === undefined ? {} : { geometryMs }),
         }

      if (result.ok) {
         if (reports.size === 0) return result
         const held = [...reports.values()].map((report): QuarantinedBlockReport => {
            const standIn = quarantine.get(report.blockId)
            return standIn?.kind === 'stub' && standIn.heightPt === undefined ? { ...report, neverCompiled: true } : report
         })
         return withTransfer({ ...result, timings, quarantined: held })
      }

      const placed = blockErrors(result, quarantine, raw.changedIds)
      const failed = (): TypstPreviewResult => withTransfer(withQuarantinedErrors(result, reports, guessedIds))
      if (placed === null || pass === MAX_QUARANTINE_PASSES) return failed()

      let hasProgressed = false
      for (const [blockId, diagnostics] of placed.errorsByBlock) {
         const current = quarantine.get(blockId)
         if (current === undefined) {
            quarantine.set(blockId, firstStandIn(blockId, diagnostics, history, wording, raw.isRawNode(blockId)))
            reports.set(blockId, { blockId, diagnostics, state: history.isEditing ? 'pending' : 'error' })
            if (placed.guessedId === blockId) guessedIds.add(blockId)
            hasProgressed = true
         } else if (current.kind !== 'stub') {
            quarantine.set(blockId, stubFor(blockId, history))
            hasProgressed = true
         }
      }
      if (!hasProgressed) return failed()
   }
}

// ###########
// # HISTORY #
// ###########

/** Each block's total rendered height in pt from a click map, summing the pieces of a block split across
 *  pages; a block of a repeat's template counts one copy, the copies all being the one block. */
export function regionHeightsPt(clickMap: ClickRegion[]): Map<string, number> {
   const byNode = new Map<string, ClickRegion[]>()
   for (const region of clickMap) {
      const regions = byNode.get(region.id)
      if (regions === undefined) byNode.set(region.id, [region])
      else regions.push(region)
   }
   const heights = new Map<string, number>()
   for (const [id, regions] of byNode) heights.set(id, regionsOfCopy(regions, id, null).reduce((total, region) => total + region.height, 0))
   return heights
}

/** The heights after a successful compile: a quarantined node keeps its earlier entry, since its stand-in is not
 *  what it draws, and every other node takes its height in `clickMap`. A quarantined node with no earlier entry
 *  has none, and nodes the click map no longer holds drop out. */
export function nextHeightsPt(
   previous:       ReadonlyMap<NodeId, number>,
   clickMap:       ClickRegion[],
   quarantinedIds: ReadonlySet<NodeId>,
): Map<NodeId, number> {
   const next = regionHeightsPt(clickMap)
   for (const id of quarantinedIds) {
      const kept = previous.get(id)
      if (kept === undefined) next.delete(id)
      else next.set(id, kept)
   }
   return next
}

/** The last good nodes after a successful compile of `document`: every node that rendered as itself, and for
 *  a quarantined one its earlier entry. A structured node counts as clean only when none of its descendants
 *  were quarantined either. Nodes no longer in the document drop out. */
export function nextLastGoodNodes(
   previous:       ReadonlyMap<NodeId, FlowNode>,
   document:       TypstDocument,
   quarantinedIds: ReadonlySet<NodeId>,
): Map<NodeId, FlowNode> {
   const next = new Map<NodeId, FlowNode>()
   const visit = (nodes: readonly FlowNode[]): boolean => {
      let isAllClean = true
      for (const node of nodes) {
         const areChildrenClean = childLists(node).map(visit).every(Boolean)
         const isClean = !quarantinedIds.has(node.id) && areChildrenClean
         const kept = isClean ? node : previous.get(node.id)
         if (kept !== undefined) next.set(node.id, kept)
         isAllClean &&= isClean
      }
      return isAllClean
   }
   for (const master of document.masters) {
      for (const { list } of masterRegionLists(master)) visit(list)
   }
   visit(document.flow)
   return next
}

// ###########
// # HELPERS #
// ###########

function stubFor(blockId: string, history: QuarantineHistory): QuarantinedNode {
   return { kind: 'stub', heightPt: history.heightsPt.get(blockId) }
}

/** A failing node's stand-in while the document is being typed: its last good version, else a stub. */
export function editingStandIn(blockId: string, history: QuarantineHistory): QuarantinedNode {
   const lastGood = history.lastGoodNodes.get(blockId)
   return lastGood === undefined ? stubFor(blockId, history) : { kind: 'lastGood', node: lastGood }
}

/** A block's first stand-in: its last good version while it is being typed, its error panel once settled (a
 *  raw node's stub), and a stub while typing a block that never compiled. */
function firstStandIn(
   blockId:     string,
   diagnostics: TypstDiagnostic[],
   history:     QuarantineHistory,
   wording:     QuarantinePanelWording,
   isRaw:       boolean,
): QuarantinedNode {
   if (history.isEditing) return editingStandIn(blockId, history)
   if (isRaw) return stubFor(blockId, history)
   const first = diagnostics[0]
   return {
      kind:       'errorPanel',
      header:     wording.header(blockId, first.blockLine ?? null),
      message:    first.message,
      hints:      first.hints ?? [],
      hintPrefix: wording.hintPrefix,
      moreErrors: diagnostics.length > 1 ? wording.moreErrors(diagnostics.length - 1) : null,
   }
}

/** True when Typst gave an error no place in any file, as it does refusing a page call inside a container. */
function isPlacedNowhere(diagnostic: TypstDiagnostic): boolean {
   return diagnostic.file === null || diagnostic.file === undefined || diagnostic.start === null || diagnostic.start === undefined
}

/** A failed result's errors grouped by block, or null when quarantining blocks cannot fix them: an error placed
 *  outside every block, no error at all, or errors placed nowhere that no one raw node accounts for. Errors placed
 *  nowhere go to the one changed raw node that is neither held out nor failing on its own, when there is exactly
 *  one; `guessedId` names it. */
function blockErrors(
   result:     TypstPreviewResult,
   quarantine: ReadonlyMap<NodeId, QuarantinedNode>,
   changedIds: () => readonly NodeId[],
): { errorsByBlock: Map<string, TypstDiagnostic[]>; guessedId: NodeId | null } | null {
   const errors = (result.diagnostics ?? []).filter(diagnostic => diagnostic.severity === 'error')
   if (errors.length === 0) return null
   const grouped = new Map<string, TypstDiagnostic[]>()
   const placedNowhere: TypstDiagnostic[] = []
   for (const error of errors) {
      if (error.blockId !== null) grouped.set(error.blockId, [...(grouped.get(error.blockId) ?? []), error])
      else if (isPlacedNowhere(error)) placedNowhere.push(error)
      else return null
   }
   if (placedNowhere.length === 0) return { errorsByBlock: grouped, guessedId: null }
   const candidates = changedIds().filter(nodeId => !quarantine.has(nodeId) && !grouped.has(nodeId))
   if (candidates.length !== 1) return null
   const [guessedId] = candidates
   grouped.set(guessedId, placedNowhere.map(error => ({ ...error, blockId: guessedId, blockLine: null })))
   return { errorsByBlock: grouped, guessedId }
}

/** A failure with the errors of the blocks held out before it, but for the nodes an error placed nowhere was laid
 *  on: that error is still in the failure itself. */
function withQuarantinedErrors(
   result:     TypstPreviewResult,
   reports:    ReadonlyMap<string, QuarantinedBlockReport>,
   guessedIds: ReadonlySet<NodeId>,
): TypstPreviewResult {
   if (reports.size === 0 || result.diagnostics === undefined) return result
   const earlier = [...reports.values()].filter(report => !guessedIds.has(report.blockId)).flatMap(report => report.diagnostics)
   return {
      ...result,
      errors:      [...earlier.map(diagnostic => diagnostic.message), ...result.errors],
      diagnostics: [...earlier, ...result.diagnostics],
   }
}
