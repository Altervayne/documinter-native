// -- React Imports --
import { useState } from 'react'
import type { KeyboardEvent } from 'react'

// -- Icon Imports --
import { Braces, TriangleAlert } from 'lucide-react'

// -- Type Imports --
import type { RawNode } from '../lib/typst/model/types'

// -- Lib Imports --
import { updateNode } from '../lib/typst/model/operations'
import { typstPropertyUndoKind } from '../lib/typst/model/undoKinds'
import { rawSentenceOf } from '../lib/typst/rawQuarantine'

// -- Context Imports --
import { useLang } from '../contexts/LangContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'

// #############
// # CONSTANTS #
// #############

// The gutter, the error band and the field share one line height and one top padding, so the band sits on its line.
const LINE_HEIGHT_PX = 18
const TOP_PADDING_PX = 8

// What Tab types: two spaces, so the key never leaves the field.
const TAB_TEXT = '  '

// #############
// # COMPONENT #
// #############

interface TypstRawSourceEditorProps {
   node: RawNode
}

/** The source of a raw node: a meta row, a field with a line-number gutter, and the state of its compile. Every key commits as a property edit of the node,
 *  so one burst is one undo step and the page follows as it would for any edit; blur commits last. The line of the
 *  newest settled error is marked in the gutter and as a band behind the field; it stays through a pending compile
 *  (the page is still showing the last good render), moves with the next settled error and clears on a good one. An
 *  undo or redo that changes the source shows through. Tab types two spaces at the caret as one more key of the
 *  burst; Shift+Tab is left alone. The row under the field reads the same held-out fact: pending, compiles, or the
 *  error with its line in the app's sentence. */
export function TypstRawSourceEditor({ node }: TypstRawSourceEditorProps) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const nodeId = node.id

   // The text as typed. A source that changes under the field without being typed (an undo) replaces it.
   const [draft, setDraft] = useState(node.source)
   const [seenSource, setSeenSource] = useState(node.source)
   if (node.source !== seenSource) {
      setSeenSource(node.source)
      if (node.source !== draft) setDraft(node.source)
   }

   const fact = editing.canvasFacts?.quarantined?.find(candidate => candidate.nodeId === nodeId)
   const factKey = fact === undefined ? 'good' : `${fact.state}:${fact.line}`
   const [mark, setMark] = useState<number | null>(fact?.state === 'error' ? fact.line : null)
   const [seenFactKey, setSeenFactKey] = useState(factKey)
   if (factKey !== seenFactKey) {
      setSeenFactKey(factKey)
      if (fact === undefined) setMark(null)
      else if (fact.state === 'error') setMark(fact.line)
   }

   function commitSource(source: string): void {
      editing.commit(typstPropertyUndoKind(nodeId, 'source'), document => updateNode(document, nodeId, 'raw', { source }))
   }

   function typeTab(event: KeyboardEvent<HTMLTextAreaElement>): void {
      if (event.key !== 'Tab' || event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) return
      event.preventDefault()
      const field = event.currentTarget
      field.setRangeText(TAB_TEXT, field.selectionStart, field.selectionEnd, 'end')
      setDraft(field.value)
      commitSource(field.value)
   }

   const lines = draft.split('\n')
   const markedLine = mark !== null && mark >= 1 && mark <= lines.length ? mark : null

   const settledFacts = editing.canvasFacts?.quarantined
   const state: 'pending' | 'compiles' | 'error' = settledFacts === undefined || fact?.state === 'pending' ? 'pending' : fact === undefined ? 'compiles' : 'error'
   const errorMessage = fact?.message === null || fact?.message === undefined ? '' : rawSentenceOf({ document: editing.document, t }, nodeId, fact.message)
   const errorLine = fact?.line ?? null
   const errorColumn = fact?.column ?? null
   const errorTemplate = errorColumn === null ? t.typstRawErrorAtLine : t.typstRawErrorAtColumn
   const errorText = errorLine === null
      ? errorMessage
      : errorTemplate.replace('{line}', () => String(errorLine)).replace('{column}', () => String(errorColumn)).replace('{message}', () => errorMessage)
   const page = editing.canvasFacts?.rawPages?.[nodeId] ?? null

   return (
      <div className="flex flex-col gap-2.5">
         <div className="flex items-center gap-1.5 text-[11px] leading-4 text-muted">
            <Braces size={12} aria-hidden="true" />
            <span>{t.typstRawSourceMeta}</span>
            <span className="flex-1" />
            {page !== null && <span data-raw-page="">{t.typstRawSourcePage.replace('{page}', () => String(page + 1))}</span>}
         </div>
         <div data-block-id={nodeId} className="flex max-h-[60vh] min-h-[7rem] overflow-auto rounded-md border border-border bg-raised">
            <div aria-hidden="true" className="sticky left-0 z-10 shrink-0 select-none border-r border-border bg-raised py-2 text-right font-mono text-xs leading-[18px] text-faint">
               {lines.map((_, index) => (
                  <span
                     key={index}
                     data-error-line={index + 1 === markedLine ? '' : undefined}
                     className={`block pl-2.5 pr-2 ${index + 1 === markedLine ? 'bg-red/14 font-bold text-red' : ''}`}
                  >
                     {index + 1}
                  </span>
               ))}
            </div>
            <div className="relative min-w-0 flex-1">
               {markedLine !== null && (
                  <div
                     data-error-band=""
                     aria-hidden="true"
                     className="pointer-events-none absolute inset-x-0 bg-red/14"
                     style={{ top: TOP_PADDING_PX + (markedLine - 1) * LINE_HEIGHT_PX, height: LINE_HEIGHT_PX }}
                  />
               )}
               <textarea
                  aria-label={t.typstRawSourceLabel}
                  className="relative block w-full resize-none overflow-x-auto overflow-y-hidden whitespace-pre bg-transparent py-2 pl-2.5 pr-3 font-mono text-xs leading-[18px] text-text outline-none"
                  value={draft}
                  rows={lines.length}
                  wrap="off"
                  spellCheck={false}
                  autoComplete="off"
                  onKeyDown={typeTab}
                  onChange={event => {
                     setDraft(event.target.value)
                     commitSource(event.target.value)
                  }}
                  onBlur={event => { if (event.target.value !== node.source) commitSource(event.target.value) }}
               />
            </div>
         </div>
         <div data-raw-state={state} className="flex flex-col gap-1 text-xs leading-4">
            {state === 'error' ? (
               <>
                  <span className="flex items-start gap-1.5 font-semibold text-red">
                     <TriangleAlert size={13} className="mt-px shrink-0" aria-hidden="true" />
                     <span className="min-w-0 break-words">{errorText}</span>
                  </span>
                  <span className="pl-[19px] text-[11px] leading-[15px] text-text/75">{fact?.neverCompiled === true ? t.typstRawQuarantinedNever : t.typstRawQuarantinedKept}</span>
               </>
            ) : (
               <span className="flex items-center gap-2 text-muted">
                  <span aria-hidden="true" className={`size-[7px] shrink-0 rounded-full ${state === 'pending' ? 'bg-yellow' : 'bg-green'}`} />
                  {state === 'pending' ? t.typstRawStatePending : t.typstRawStateCompiles}
               </span>
            )}
         </div>
      </div>
   )
}
