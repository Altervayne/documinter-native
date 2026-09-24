// -- React Imports --
import { useEffect } from 'react'

// -- Library Imports --
import { createPortal } from 'react-dom'
import { ArrowRight, FileDown } from 'lucide-react'

// -- Type Imports --
import type { T } from '../lib/i18n'
import type { ExportQuarantineIssue } from '../lib/typst/exportQuarantine'
import type { TypstDocument } from '../lib/typst/model/types'

// -- Lib / Context Imports --
import { findNode } from '../lib/typst/model/nodeIndex'
import { typstNodeLabel } from '../lib/typst/nodeLabel'
import { useLang } from '../contexts/LangContext'

// -- Component Imports --
import { Button } from '../atoms/Button'
import { TypstDiagnosticsStrip } from './TypstDiagnosticsStrip'

// #############
// # CONSTANTS #
// #############

// More boxes than this would push the buttons away; the rest are counted on one line.
const LISTED_ISSUE_COUNT = 3

// #########
// # TYPES #
// #########

interface ExportQuarantineDialogProps {
   /** The document's title, as the body names it. */
   title:           string
   issues:          readonly ExportQuarantineIssue[]
   /** The document the issues point into, which names each block's type. */
   typstDocument:   TypstDocument
   onGoToError:     () => void
   onExportWithout: () => void
   onCancel:        () => void
}

// ###########
// # HELPERS #
// ###########

function fill(template: string, values: Readonly<Record<string, string | number>>): string {
   return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in values ? String(values[key]) : match))
}

/** "page 7, line 4", from whatever of the two is known. */
function placeOf(issue: ExportQuarantineIssue, t: T): string {
   const parts: string[] = []
   if (issue.pageNumber !== null) parts.push(fill(t.exportQuarantinePage, { page: issue.pageNumber }))
   if (issue.line !== null) parts.push(fill(t.exportQuarantineLine, { line: issue.line }))
   return parts.join(', ')
}

function bodyOf(title: string, issues: readonly ExportQuarantineIssue[], t: T): string {
   if (issues.length > 1) return fill(t.exportQuarantineBodyMany, { title, count: issues.length })
   const place = placeOf(issues[0], t)
   return place === ''
      ? fill(t.exportQuarantineBodyOneNoPlace, { title })
      : fill(t.exportQuarantineBodyOne, { title, place })
}

function boxTitleOf(issue: ExportQuarantineIssue, typstDocument: TypstDocument, t: T): string {
   const location = findNode(typstDocument, issue.blockId)
   const type = location === null ? t.typstCanvasInspectorTitle : typstNodeLabel(location.node, t)
   return issue.pageNumber === null ? type : fill(t.exportQuarantineBoxTitle, { type, page: issue.pageNumber })
}

function errorLineOf(issue: ExportQuarantineIssue, t: T): string {
   if (issue.line === null) return issue.message
   return fill(t.exportQuarantineErrorLine, { line: issue.line, column: issue.column ?? 1, message: issue.message })
}

// #############
// # COMPONENT #
// #############

/** Asked before a Typst export that would carry blocks that do not compile: go to the first error, or export
 *  with those blocks left out. Escape and the backdrop cancel. */
export function ExportQuarantineDialog({ title, issues, typstDocument, onGoToError, onExportWithout, onCancel }: ExportQuarantineDialogProps) {
   const { t } = useLang()

   useEffect(() => {
      function handleKeyDown(event: KeyboardEvent) {
         if (event.key === 'Escape') onCancel()
      }
      document.addEventListener('keydown', handleKeyDown)
      return () => document.removeEventListener('keydown', handleKeyDown)
   }, [onCancel])

   const isMany = issues.length > 1
   const listed = issues.slice(0, LISTED_ISSUE_COUNT)
   const unlisted = issues.length - listed.length

   return createPortal(
      <div
         className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/40 px-4"
         onMouseDown={onCancel}
         // A portal still bubbles through the React tree: the export dialog behind must not read this as a
         // click on its backdrop.
         onClick={event => event.stopPropagation()}
      >
         <div
            role="dialog"
            className="w-full max-w-[480px] rounded-lg border border-border bg-raised shadow-xl overflow-hidden flex flex-col"
            style={{ animation: 'menu-in 120ms ease-out both' }}
            onMouseDown={event => event.stopPropagation()}
         >
            <div className="px-4 pt-4 pb-3 border-b border-border text-sm font-semibold text-text">
               {isMany ? fill(t.exportQuarantineTitleMany, { count: issues.length }) : t.exportQuarantineTitleOne}
            </div>

            <div className="p-4 flex flex-col gap-3 text-[13px] leading-relaxed text-text/85">
               <p>{bodyOf(title, issues, t)}</p>
               {listed.map(issue => (
                  <TypstDiagnosticsStrip
                     key={issue.blockId}
                     tone="error"
                     title={boxTitleOf(issue, typstDocument, t)}
                     lines={[{ message: errorLineOf(issue, t), blockId: null }]}
                  />
               ))}
               {unlisted > 0 && (
                  <span className="text-xs text-muted">{fill(t.typstMoreErrors, { count: unlisted })}</span>
               )}
            </div>

            <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-border">
               <Button size="sm" variant="ghost" onClick={onGoToError}>
                  <ArrowRight size={13} />{t.typstGoToError}
               </Button>
               <Button size="sm" variant="primary" onClick={onExportWithout} autoFocus>
                  <FileDown size={13} />{isMany ? t.exportQuarantineWithoutMany : t.exportQuarantineWithoutOne}
               </Button>
            </div>
         </div>
      </div>,
      document.body,
   )
}
