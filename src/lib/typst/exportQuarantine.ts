/*
 * Whether an export of a Typst document has to ask first: the document is compiled the way the page compiles
 * it, and every node that compile holds out of the flow is an error the export would carry. The answer lists
 * them with their page, line and message for the dialog, and the stand-ins that leave them out of the export:
 * an empty block as tall as the node's place on the page, so the rest lays out as the page shows it.
 */

// -- Platform Imports --
import { isTauri } from '../platform'

// -- Utils Imports --
import { compileTypstPreview, type TypstPreviewResult } from './compilePreview'
import { regionHeightsPt, type QuarantinePanelWording } from './quarantineCompile'
import { exportQuarantineHistory } from './quarantineHistoryStore'

// -- Type Imports --
import type { QuarantinedNode, TypstEnvelope } from './emitDocument'
import type { NodeId, TypstDocument } from './model/types'

// #########
// # TYPES #
// #########

/** One node an export would carry broken: where it sits and its first error. `pageNumber` is 1-based, `line`
 *  counts from the node's own first line, and each is null when unknown. `heightPt` is the height of its place
 *  on the page, undefined when it has none. */
export interface ExportQuarantineIssue {
   blockId:    NodeId
   pageNumber: number | null
   line:       number | null
   column:     number | null
   message:    string
   heightPt:   number | undefined
}

/** 'clear' exports straight away; 'ask' lists the nodes to confirm leaving out. */
export type ExportCheck =
   | { kind: 'clear' }
   | { kind: 'ask'; issues: ExportQuarantineIssue[] }

// ##############
// # PUBLIC API #
// ##############

/** The decision a compile result calls for. A failed compile is 'clear': its error sits outside every node,
 *  so leaving nodes out would not fix it, and the export reports it itself. */
export function exportCheckOf(result: TypstPreviewResult): ExportCheck {
   if (!result.ok) return { kind: 'clear' }
   const reports = result.quarantined ?? []
   if (reports.length === 0) return { kind: 'clear' }
   const heights = regionHeightsPt(result.clickMap)
   const issues = reports.map((report): ExportQuarantineIssue => {
      const pages = result.clickMap.filter(region => region.id === report.blockId).map(region => region.page)
      const first = report.diagnostics[0]
      return {
         blockId:    report.blockId,
         pageNumber: pages.length === 0 ? null : Math.min(...pages) + 1,
         line:       first?.blockLine ?? null,
         column:     first?.column ?? null,
         message:    first?.message ?? '',
         heightPt:   heights.get(report.blockId),
      }
   })
   return { kind: 'ask', issues }
}

/** The stand-ins that leave every listed node out of an export. */
export function omittedStandIns(issues: readonly ExportQuarantineIssue[]): Map<NodeId, QuarantinedNode> {
   return new Map(issues.map(issue => [issue.blockId, { kind: 'omitted', heightPt: issue.heightPt }]))
}

/** Compiles the document as the page does, with the quarantine history of its tab `documentKey` (the empty one
 *  for a tab that never compiled), and reads the decision off the result: a node left out keeps the height the
 *  page shows for it. Off-desktop there is no compiler, so nothing can be known and the export goes ahead. */
export async function checkTypstExport(
   document:    TypstDocument,
   envelope:    TypstEnvelope,
   wording:     QuarantinePanelWording,
   documentKey: string | null = null,
): Promise<ExportCheck> {
   if (!isTauri()) return { kind: 'clear' }
   const result = await compileTypstPreview(document, envelope, undefined, exportQuarantineHistory(documentKey), wording)
   return exportCheckOf(result)
}
