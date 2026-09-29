/*
 * The "New document" entry point: the document type on two cards, then a body of the type's own. Documint picks
 * Blank or a template with its accent, theme and page format; Typst picks Blank or a Typst template and a paper,
 * with the margins line, the accent and the theme. Each type keeps its own choices while the dialog is open, and
 * both bodies have one height, so the footer never moves. The dialog is anchored to the top of the window, so the
 * type cards never move either. It opens on the type made last and a Blank Typst document on the last paper used.
 * Ctrl+Enter creates from anywhere in it, Escape cancels.
 */

// -- React Imports --
import { useEffect, useEffectEvent, useState } from 'react'
import type { KeyboardEvent } from 'react'

// -- Library Imports --
import { createPortal } from 'react-dom'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Hook Imports --
import { useTemplates } from '../../hooks/useTemplates'

// -- Lib Imports --
import { DEFAULT_DOC_ACCENT } from '../../lib/documentTemplate'
import { DOCUMINT_BLANK_ID, documintChoiceFor } from '../../lib/newDocumentChoice'
import { readNewDocumentDefaults, rememberNewDocument } from '../../lib/newDocumentDefaults'
import { blankTypstChoice } from '../../lib/typst/newTypstChoice'

// -- Component Imports --
import { Button } from '../../atoms/Button'
import { DocumintBranch } from './DocumintBranch'
import { NewDocumentTypeCards } from './NewDocumentTypeCards'
import { TypstBranch } from './TypstBranch'

// -- Type Imports --
import type { DocumentKind } from '../../types'
import type { DocumintChoice, NewDocumentRequest } from '../../lib/newDocumentChoice'
import type { NewTypstChoice } from '../../lib/typst/newTypstChoice'

interface NewDocumentDialogProps {
   onCreate: (request: NewDocumentRequest) => void
   onCancel: () => void
}

export function NewDocumentDialog({ onCreate, onCancel }: NewDocumentDialogProps) {
   const { t } = useLang()
   // Read-only; never mutates templates, so onChanged is a no-op.
   const { templates, typstTemplates, isLoading } = useTemplates(0, () => {})

   const [defaults] = useState(readNewDocumentDefaults)
   const [kind, setKind] = useState<DocumentKind>(defaults.kind)
   const [documint, setDocumint] = useState<DocumintChoice>(() => documintChoiceFor(null))
   const [typst, setTypst] = useState<NewTypstChoice>(() => blankTypstChoice(defaults.blankTypstPage, DEFAULT_DOC_ACCENT))
   // Counts Ctrl+Enter presses. Creating waits for the render after one, so a number typed in a field and committed
   // by that same keystroke is part of the document.
   const [createRequests, setCreateRequests] = useState(0)

   useEffect(() => {
      function handleKeyDown(event: globalThis.KeyboardEvent) {
         if (event.key === 'Escape') onCancel()
      }
      document.addEventListener('keydown', handleKeyDown)
      return () => document.removeEventListener('keydown', handleKeyDown)
   }, [onCancel])

   function create(): void {
      if (kind === 'documint') {
         const template = documint.selectedId === DOCUMINT_BLANK_ID ? null : templates.find(candidate => candidate.id === documint.selectedId) ?? null
         rememberNewDocument('documint', null)
         onCreate({ kind: 'documint', template, chrome: documint.chrome })
         return
      }
      const template = typst.templateId === null ? null : typstTemplates.find(candidate => candidate.id === typst.templateId) ?? null
      rememberNewDocument('typst', template === null ? typst.page : null)
      onCreate({ kind: 'typst', template, page: typst.page, scaleMargins: typst.scaledMargins, docAccent: typst.docAccent, docTheme: typst.docTheme })
   }

   const createRequested = useEffectEvent(create)
   useEffect(() => {
      if (createRequests > 0) createRequested()
   }, [createRequests])

   function handleKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
      if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey)) return
      event.preventDefault()
      setCreateRequests(count => count + 1)
   }

   return createPortal(
      <div className="fixed inset-0 z-[10000] flex items-start justify-center bg-black/40 px-4 pt-[44px]" onMouseDown={onCancel}>
         <div
            role="dialog"
            aria-modal="true"
            aria-label={t.newDocument}
            data-new-document-dialog=""
            className="w-[880px] max-w-full max-h-[calc(100%-88px)] rounded-lg border border-border bg-raised shadow-xl overflow-hidden flex flex-col"
            style={{ animation: 'menu-in 120ms ease-out both' }}
            onMouseDown={event => event.stopPropagation()}
            onKeyDown={handleKeyDown}
         >
            <div className="shrink-0 px-4 pt-4 pb-3 border-b border-border text-sm font-semibold text-text">{t.newDocument}</div>

            <NewDocumentTypeCards value={kind} onChange={setKind} />

            <div className="flex min-h-0" style={{ height: '38rem' }} data-new-document-body={kind}>
               {kind === 'documint' ? (
                  <DocumintBranch templates={templates} isLoading={isLoading} value={documint} onChange={setDocumint} />
               ) : (
                  <TypstBranch templates={typstTemplates} isLoading={isLoading} value={typst} onChange={setTypst} onCreate={create} />
               )}
            </div>

            <div className="shrink-0 flex items-center justify-end gap-2 px-4 py-3 border-t border-border">
               <Button size="sm" variant="ghost" onClick={onCancel}>{t.binderUnsavedCancel}</Button>
               <Button size="sm" variant="primary" onClick={create}>{t.newDocumentCreate}</Button>
            </div>
         </div>
      </div>,
      document.body,
   )
}
