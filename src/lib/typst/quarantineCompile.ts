/*
 * The quarantine compile loop: when a compile fails on errors that sit inside blocks, those blocks are held out
 * of the flow and the document compiles again, so one broken block never costs the rest of the pages. A block
 * edited moments ago stands in with its last good version (pending); a settled one stands in as a panel
 * showing its error. When that stand-in fails too, the block falls back to an empty stub of its last rendered
 * height. An error outside every block ends the loop as a plain failure. Framework-free: the source builder,
 * the compiler and the panel wording are injected.
 */

// -- Type Imports --
import type { Block, Section } from '../../types'
import type { ClickRegion, TypstPreviewResult, TypstDiagnostic } from './compilePreview'
import type { QuarantinedBlock } from './emitter'
import type { WrittenSource } from './sourceWriter'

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

/** One block held out of a compile: its own errors, and whether it still counts as being typed. */
export interface QuarantinedBlockReport {
   blockId:     string
   diagnostics: TypstDiagnostic[]
   state:       QuarantineState
}

/** What the loop knows about the document's earlier compiles. */
export interface QuarantineHistory {
   /** Each block as it was in the last compile it passed cleanly in, by block id. */
   lastGoodBlocks: ReadonlyMap<string, Block>
   /** Each block's rendered height in pt from the last good click map, by block id. */
   heightsPt:      ReadonlyMap<string, number>
   /** True while the document changed too recently for a failing block to be shown as an error. */
   isEditing:      boolean
}

export const EMPTY_QUARANTINE_HISTORY: QuarantineHistory = {
   lastGoodBlocks: new Map(),
   heightsPt:      new Map(),
   isEditing:      false,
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

/** Compiles `emit(quarantine)` through `compile`, quarantining failing blocks between passes. Returns the first
 *  result untouched when nothing had to be quarantined; a successful quarantined compile comes back `ok` with
 *  its current pages plus `quarantined`. A failure keeps the quarantined blocks' errors in its diagnostics so
 *  none of them drops out of sight. */
export async function compileWithQuarantine(
   emit:    (quarantine: ReadonlyMap<string, QuarantinedBlock>) => WrittenSource,
   compile: (bundle: WrittenSource) => Promise<TypstPreviewResult>,
   history: QuarantineHistory,
   wording: QuarantinePanelWording,
): Promise<TypstPreviewResult> {
   const quarantine = new Map<string, QuarantinedBlock>()
   const reports    = new Map<string, QuarantinedBlockReport>()
   let compileMs = 0
   let renderMs  = 0
   let regionsMs = 0

   for (let pass = 1; ; pass += 1) {
      const result = await compile(emit(quarantine))
      compileMs += result.timings?.compileMs ?? 0
      renderMs  += result.timings?.renderMs ?? 0
      regionsMs += result.timings?.regionsMs ?? 0
      const timings = result.timings === undefined
         ? undefined
         : { compileMs, renderMs, ...(result.timings.regionsMs === undefined ? {} : { regionsMs }) }

      if (result.ok) {
         if (reports.size === 0) return result
         return { ...result, timings, quarantined: [...reports.values()] }
      }

      const errorsByBlock = blockErrors(result)
      if (errorsByBlock === null || pass === MAX_QUARANTINE_PASSES) return withQuarantinedErrors(result, reports)

      let hasProgressed = false
      for (const [blockId, diagnostics] of errorsByBlock) {
         const current = quarantine.get(blockId)
         if (current === undefined) {
            quarantine.set(blockId, firstStandIn(blockId, diagnostics, history, wording))
            reports.set(blockId, { blockId, diagnostics, state: history.isEditing ? 'pending' : 'error' })
            hasProgressed = true
         } else if (current.kind !== 'stub') {
            quarantine.set(blockId, stubFor(blockId, history))
            hasProgressed = true
         }
      }
      if (!hasProgressed) return withQuarantinedErrors(result, reports)
   }
}

// ###########
// # HISTORY #
// ###########

/** Each block's total rendered height in pt from a click map, summing the pieces of a block split across
 *  pages. */
export function regionHeightsPt(clickMap: ClickRegion[]): Map<string, number> {
   const heights = new Map<string, number>()
   for (const region of clickMap) heights.set(region.id, (heights.get(region.id) ?? 0) + region.height)
   return heights
}

/** The last good blocks after a successful compile of `sections`: every block that rendered as itself, and
 *  for a quarantined one its earlier entry. A container counts as clean only when none of its children were
 *  quarantined either. Blocks no longer in the document drop out. */
export function nextLastGoodBlocks(
   previous:       ReadonlyMap<string, Block>,
   sections:       Section[],
   quarantinedIds: ReadonlySet<string>,
): Map<string, Block> {
   const next = new Map<string, Block>()
   const visit = (blocks: Block[]): boolean => {
      let isAllClean = true
      for (const block of blocks) {
         const areChildrenClean = visit([...(block.left ?? []), ...(block.right ?? [])])
         const isClean = !quarantinedIds.has(block.id) && areChildrenClean
         const kept = isClean ? block : previous.get(block.id)
         if (kept !== undefined) next.set(block.id, kept)
         isAllClean &&= isClean
      }
      return isAllClean
   }
   for (const section of sections) visit(section.blocks)
   return next
}

// ###########
// # HELPERS #
// ###########

function stubFor(blockId: string, history: QuarantineHistory): QuarantinedBlock {
   return { kind: 'stub', heightPt: history.heightsPt.get(blockId) }
}

/** A block's first stand-in: its last good version while it is being typed, its error panel once settled, and
 *  a stub while typing a block that never compiled. */
function firstStandIn(
   blockId:     string,
   diagnostics: TypstDiagnostic[],
   history:     QuarantineHistory,
   wording:     QuarantinePanelWording,
): QuarantinedBlock {
   if (history.isEditing) {
      const lastGood = history.lastGoodBlocks.get(blockId)
      return lastGood === undefined ? stubFor(blockId, history) : { kind: 'lastGood', block: lastGood }
   }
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

/** A failed result's errors grouped by block, or null when any error sits outside every block (or the result
 *  carries no located diagnostics at all), since quarantining blocks cannot fix those. */
function blockErrors(result: TypstPreviewResult): Map<string, TypstDiagnostic[]> | null {
   const errors = (result.diagnostics ?? []).filter(diagnostic => diagnostic.severity === 'error')
   if (errors.length === 0) return null
   const grouped = new Map<string, TypstDiagnostic[]>()
   for (const error of errors) {
      if (error.blockId === null) return null
      grouped.set(error.blockId, [...(grouped.get(error.blockId) ?? []), error])
   }
   return grouped
}

function withQuarantinedErrors(result: TypstPreviewResult, reports: ReadonlyMap<string, QuarantinedBlockReport>): TypstPreviewResult {
   if (reports.size === 0 || result.diagnostics === undefined) return result
   const earlier = [...reports.values()].flatMap(report => report.diagnostics)
   return {
      ...result,
      errors:      [...earlier.map(diagnostic => diagnostic.message), ...result.errors],
      diagnostics: [...earlier, ...result.diagnostics],
   }
}
