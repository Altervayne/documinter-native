/*
 * Reads a compile result's diagnostics for display: the lines the diagnostics strip lists (each with the
 * block it points into, when known), the per-block summary the rendered pages frame a quarantined block with,
 * and the localized words of the error panel Typst draws in its place. A result without `diagnostics` (one
 * built on this side, or an older native build) falls back to its plain `errors` / `warnings` lines, which
 * carry no block.
 */

// -- Type Imports --
import type { TypstPreviewResult } from './compilePreview'
import type { QuarantinePanelWording, QuarantineState } from './quarantineCompile'
import type { TypstDocument } from './model/types'
import type { T } from '../i18n'

// -- Utils Imports --
import { findNode } from './model/nodeIndex'
import { typstNodeLabel } from './nodeLabel'
import { offersPageBreakReplace, rawSentenceOf, rawStubViewOf, type RawQuarantineContext, type RawStubView } from './rawQuarantine'

// #########
// # TYPES #
// #########

/** One strip line: the message, and the bare block id it points into (null at document level). A raw node's page
 *  break the page can do without carries the action that moves it into a Page break block. */
export interface DiagnosticLine {
   message:             string
   blockId:             string | null
   canReplacePageBreak?: boolean
}

/** A quarantined block folded for its frame: its state, and the block-relative line of its first error when
 *  known. */
export interface QuarantineSummary {
   state:     QuarantineState
   blockLine: number | null
   /** A raw node in error: what its stub's label says. Absent for any other node and for a pending one. */
   raw?:      RawStubView
}

/** A block a good compile held out, as a raw node's source window reads it: its state, the line and the message of
 *  its first error (the compiler's own words). */
export interface QuarantineFact {
   nodeId:    string
   state:     QuarantineState
   line:      number | null
   column:    number | null
   message:   string | null
   /** It was held out with nothing to keep: no last good height, so a stub of the default height stands in. */
   neverCompiled: boolean
}

// ###########
// # HELPERS #
// ###########

/** The blocks a good compile held out, as facts. Empty for a failed compile or one that held nothing out. */
export function quarantineFacts(result: TypstPreviewResult): QuarantineFact[] {
   if (!result.ok) return []
   return (result.quarantined ?? []).map(report => ({
      nodeId:  report.blockId,
      state:   report.state,
      line:    report.diagnostics[0]?.blockLine ?? null,
      column:  report.diagnostics[0]?.column ?? null,
      message: report.diagnostics[0]?.message ?? null,
      neverCompiled: report.neverCompiled === true,
   }))
}

/** The 0-based page each raw node of a good compile starts on, by node id, as its source window shows it. A raw
 *  node the compile did not draw has no entry. */
export function rawPageFacts(result: TypstPreviewResult, document: TypstDocument): Record<string, number> {
   const pages: Record<string, number> = {}
   if (!result.ok) return pages
   for (const region of result.clickMap) {
      if (findNode(document, region.id)?.node.kind !== 'raw') continue
      pages[region.id] = Math.min(pages[region.id] ?? region.page, region.page)
   }
   return pages
}

/** The strip lines for one severity, in compiler order. */
export function diagnosticLines(result: TypstPreviewResult, severity: 'error' | 'warning'): DiagnosticLine[] {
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
export function quarantinedErrorLines(result: TypstPreviewResult, raw?: RawQuarantineContext): DiagnosticLine[] {
   return (result.quarantined ?? [])
      .filter(report => report.state === 'error')
      .flatMap(report => report.diagnostics.map((diagnostic): DiagnosticLine => {
         if (raw === undefined || findNode(raw.document, report.blockId)?.node.kind !== 'raw') return { message: diagnostic.message, blockId: report.blockId }
         const line: DiagnosticLine = { message: rawSentenceOf(raw, report.blockId, diagnostic.message), blockId: report.blockId }
         return offersPageBreakReplace(raw, report.blockId, diagnostic) ? { ...line, canReplacePageBreak: true } : line
      }))
}

/** A good compile's quarantined blocks by id. Empty for a failed compile or one that quarantined nothing. With the
 *  document a result was compiled from, a raw node in error carries the label its stub shows. */
export function quarantineById(result: TypstPreviewResult | null, raw?: RawQuarantineContext): ReadonlyMap<string, QuarantineSummary> {
   const summaries = new Map<string, QuarantineSummary>()
   if (result === null || !result.ok) return summaries
   for (const report of result.quarantined ?? []) {
      const summary: QuarantineSummary = { state: report.state, blockLine: report.diagnostics[0]?.blockLine ?? null }
      const firstPage = Math.min(...result.clickMap.filter(region => region.id === report.blockId).map(region => region.page))
      const stub = raw === undefined || report.state !== 'error' || !Number.isFinite(firstPage)
         ? null
         : rawStubViewOf(raw, report.blockId, report.diagnostics, firstPage)
      summaries.set(report.blockId, stub === null ? summary : { ...summary, raw: stub })
   }
   return summaries
}

/** The error panel's words in the active language: "<Node type> error", with " - line N" when the line is
 *  known. A node missing from the document is named by the generic block label. */
export function quarantinePanelWording(document: TypstDocument, t: T): QuarantinePanelWording {
   return {
      header: (blockId, blockLine) => {
         const location  = findNode(document, blockId)
         const typeLabel = location === null ? t.typstCanvasInspectorTitle : typstNodeLabel(location.node, t)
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
export function errorStripOf(result: TypstPreviewResult, t: T, document?: TypstDocument): { title: string; lines: DiagnosticLine[] } | null {
   if (!result.ok) return { title: t.typstPreviewErrors, lines: diagnosticLines(result, 'error') }
   const lines = quarantinedErrorLines(result, document === undefined ? undefined : { document, t })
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
export function quarantineCounts(result: TypstPreviewResult | null): { error: number; pending: number } {
   const counts = { error: 0, pending: 0 }
   if (result === null || !result.ok) return counts
   for (const report of result.quarantined ?? []) counts[report.state] += 1
   return counts
}
