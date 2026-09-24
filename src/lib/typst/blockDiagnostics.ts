/*
 * Reads a compile result's diagnostics for display: the lines the diagnostics strip lists (each with the
 * block it points into, when known), the per-block summary the rendered pages frame a quarantined block with,
 * and the localized words of the error panel Typst draws in its place. A result without `diagnostics` (one
 * built on this side, or an older native build) falls back to its plain `errors` / `warnings` lines, which
 * carry no block.
 */

// -- Type Imports --
import type { Section } from '../../types'
import type { TypstCompileResult } from './compilePreview'
import type { QuarantinePanelWording, QuarantineState } from './quarantineCompile'
import type { T } from '../i18n'

// -- Utils Imports --
import { blockTypeLabel } from '../blockTypeLabel'
import { resolveBlockSelection } from './resolveBlockSelection'

// #########
// # TYPES #
// #########

/** One strip line: the message, and the bare block id it points into (null at document level). */
export interface DiagnosticLine {
   message: string
   blockId: string | null
}

/** A quarantined block folded for its frame: its state, and the block-relative line of its first error when
 *  known. */
export interface QuarantineSummary {
   state:     QuarantineState
   blockLine: number | null
}

// ###########
// # HELPERS #
// ###########

/** The strip lines for one severity, in compiler order. */
export function diagnosticLines(result: TypstCompileResult, severity: 'error' | 'warning'): DiagnosticLine[] {
   if (result.diagnostics === undefined) {
      const messages = severity === 'error' ? result.errors : result.warnings
      return messages.map(message => ({ message, blockId: null }))
   }
   return result.diagnostics
      .filter(diagnostic => diagnostic.severity === severity)
      .map(diagnostic => ({ message: diagnostic.message, blockId: diagnostic.blockId }))
}

/** The strip lines for the blocks a good compile quarantined as errors. Pending blocks are left out: they are
 *  still being typed. */
export function quarantinedErrorLines(result: TypstCompileResult): DiagnosticLine[] {
   return (result.quarantined ?? [])
      .filter(report => report.state === 'error')
      .flatMap(report => report.diagnostics.map(diagnostic => ({ message: diagnostic.message, blockId: report.blockId })))
}

/** A good compile's quarantined blocks by id. Empty for a failed compile or one that quarantined nothing. */
export function quarantineById(result: TypstCompileResult | null): ReadonlyMap<string, QuarantineSummary> {
   const summaries = new Map<string, QuarantineSummary>()
   if (result === null || !result.ok) return summaries
   for (const report of result.quarantined ?? []) {
      summaries.set(report.blockId, { state: report.state, blockLine: report.diagnostics[0]?.blockLine ?? null })
   }
   return summaries
}

/** The error panel's words in the active language: "<Block type> error", with " - line N" when the line is
 *  known. A block missing from `sections` is named by the generic block label. */
export function quarantinePanelWording(sections: Section[], t: T): QuarantinePanelWording {
   return {
      header: (blockId, blockLine) => {
         const resolved  = resolveBlockSelection(sections, blockId)
         const typeLabel = resolved === null ? t.typstCanvasInspectorTitle : blockTypeLabel(resolved.block.type, t)
         // Replacer functions, so a `$` in a label is never read as a replacement pattern.
         const template = blockLine === null ? t.typstQuarantineErrorTitleNoLine : t.typstQuarantineErrorTitle
         return template.replace('{type}', () => typeLabel).replace('{line}', () => String(blockLine))
      },
      hintPrefix: t.typstQuarantineHintPrefix,
      moreErrors: count => t.typstMoreErrors.replace('{count}', String(count)),
   }
}

/** The error strip for the newest compile: a failure lists its errors, a good compile the errors of the blocks
 *  it quarantined under a count title. Null when there is nothing to list. */
export function errorStripOf(result: TypstCompileResult, t: T): { title: string; lines: DiagnosticLine[] } | null {
   if (!result.ok) return { title: t.typstPreviewErrors, lines: diagnosticLines(result, 'error') }
   const lines = quarantinedErrorLines(result)
   if (lines.length === 0) return null
   return {
      title: blockCountLabel(quarantineCounts(result).error, t.typstBlocksQuarantinedOne, t.typstBlocksQuarantinedMany),
      lines,
   }
}

/** The singular string for one block, else the plural one with its `{count}` filled in. */
export function blockCountLabel(count: number, one: string, many: string): string {
   return count === 1 ? one : many.replace('{count}', String(count))
}

/** How many blocks a result holds out of the page in each state. */
export function quarantineCounts(result: TypstCompileResult | null): { error: number; pending: number } {
   const counts = { error: 0, pending: 0 }
   if (result === null || !result.ok) return counts
   for (const report of result.quarantined ?? []) counts[report.state] += 1
   return counts
}
