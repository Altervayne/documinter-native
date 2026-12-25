/*
 * The "New document" entry point: the document type on two cards, then a body of the type's own. Documint picks
 * Blank or a template with its accent, theme and page format; Typst picks Blank or a Typst template and a paper,
 * with the margins line. Each type keeps its own choices while the dialog is open, and both bodies have one height,
 * so the dialog keeps its size, centered on the window, and nothing in it moves when the body changes. It opens on
 * the type asked for, else the type made last, and a Blank Typst document on the last paper used.
 * A Typst document can start with the fields of a schema, chosen in a dialog over this one.
 * Ctrl+Enter creates from anywhere in it, Escape cancels.
 */

// -- React Imports --
import { useEffect, useEffectEvent, useState } from 'react'
import type { KeyboardEvent } from 'react'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Hook Imports --
import { useTemplates } from '../../hooks/useTemplates'

// -- Lib Imports --
import { DOCUMINT_BLANK_ID, documintChoiceFor } from '../../lib/newDocumentChoice'
import { readNewDocumentDefaults, rememberNewDocument } from '../../lib/newDocumentDefaults'
import { blankTypstChoice, startingSchema } from '../../lib/typst/newTypstChoice'

// -- Component Imports --
import { Button } from '../../atoms/Button'
import { SchemaPicker } from '../../organisms/SchemaPicker'
import { ModalFrame } from '../ModalFrame'
import { ModalHeader } from '../ModalHeader'
import { DocumintBranch } from './DocumintBranch'
import { NewDocumentTypeCards } from './NewDocumentTypeCards'
import { TypstBranch } from './TypstBranch'

// -- Type Imports --
import type { DocumentKind } from '../../types'
import type { DocumintChoice, NewDocumentRequest } from '../../lib/newDocumentChoice'
import type { NewTypstChoice } from '../../lib/typst/newTypstChoice'

interface NewDocumentDialogProps {
   /** The type to open on (Home's two New actions); the type made last when absent. */
   initialKind?: DocumentKind
   onCreate: (request: NewDocumentRequest) => void
   onCancel: () => void
   /** The ways out to the Schemas page: a schema with no version yet, or a new one. */
   onOpenSchema: (id: string, name: string) => void
   onNewSchema:  () => void
}

export function NewDocumentDialog({ initialKind, onCreate, onCancel, onOpenSchema, onNewSchema }: NewDocumentDialogProps) {
   const { t } = useLang()
   // Read-only; never mutates templates, so onChanged is a no-op.
   const { templates, typstTemplates, isLoading } = useTemplates(0, () => {})

   const [defaults] = useState(readNewDocumentDefaults)
   const [kind, setKind] = useState<DocumentKind>(initialKind ?? defaults.kind)
   const [documint, setDocumint] = useState<DocumintChoice>(() => documintChoiceFor(null))
   const [typst, setTypst] = useState<NewTypstChoice>(() => blankTypstChoice(defaults.blankTypstPage))
   const [isPickingSchema, setIsPickingSchema] = useState(false)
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
      const schema = startingSchema(typst, template)
      rememberNewDocument('typst', template === null ? typst.page : null)
      onCreate({ kind: 'typst', template, page: typst.page, scaleMargins: typst.scaledMargins, ...(schema === null ? {} : { schema }) })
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

   function closePicker(): void {
      setIsPickingSchema(false)
      // Drawn first: a schema shown there has a button of its own, and makes the block taller.
      requestAnimationFrame(() => {
         const choice = document.querySelector('[data-new-document-fields]')
         choice?.querySelector<HTMLElement>('[data-choose-schema]')?.focus({ preventScroll: true })
         choice?.scrollIntoView({ block: 'nearest' })
      })
   }

   return (
      <>
         <ModalFrame
            onDismiss={onCancel}
            label={t.newDocument}
            dataAttributes={{ 'data-new-document-dialog': '' }}
            className="w-[880px] max-w-full"
            onKeyDown={handleKeyDown}
            scrollBody={false}
            header={<ModalHeader title={t.newDocument} />}
            strip={<NewDocumentTypeCards value={kind} onChange={setKind} />}
            footer={
               <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-border">
                  <Button size="sm" variant="ghost" onClick={onCancel}>{t.binderUnsavedCancel}</Button>
                  <Button size="sm" variant="primary" onClick={create}>{t.newDocumentCreate}</Button>
               </div>
            }
         >
            <div className="flex min-h-0" style={{ height: '38rem' }} data-new-document-body={kind}>
               {kind === 'documint' ? (
                  <DocumintBranch templates={templates} isLoading={isLoading} value={documint} onChange={setDocumint} />
               ) : (
                  <TypstBranch templates={typstTemplates} isLoading={isLoading} value={typst} onChange={setTypst} onCreate={create} onChooseSchema={() => setIsPickingSchema(true)} />
               )}
            </div>
         </ModalFrame>
         {isPickingSchema && (
            // Beside the frame, not in it: its keys are its own.
            <SchemaPicker
               target={null}
               initialId={typst.schema?.id}
               onTake={schema => {
                  setTypst(current => ({ ...current, schema }))
                  closePicker()
               }}
               onClose={closePicker}
               onOpenSchema={onOpenSchema}
               onNewSchema={onNewSchema}
            />
         )}
      </>
   )
}
