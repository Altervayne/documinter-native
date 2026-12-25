/*
 * Save fields as a schema: a name, and what saving under it does. A free name makes a schema; a taken one makes its
 * next version, with the changes shown first. Where the schema and the document both changed, saving stops and says
 * why.
 */

// -- React Imports --
import { useEffect, useRef, useState } from 'react'

// -- Atom Imports --
import { Button } from '../../atoms/Button'
import { Checkbox } from '../../atoms/Checkbox'
import { TextInput } from '../../atoms/TextInput'

// -- Molecule Imports --
import { ModalFrame } from '../../molecules/ModalFrame'
import { ModalHeader } from '../../molecules/ModalHeader'

// -- Context / Hook Imports --
import { useLang } from '../../contexts/LangContext'
import { useTypstEditing } from '../../contexts/TypstEditingContext'
import { useSaveFieldsAsSchema } from '../../hooks/useSaveFieldsAsSchema'
import { useSchemaLibrary } from '../../hooks/useSchemaLibrary'

// -- Utils Imports --
import { fillCounted, fillShown } from '../../lib/errors'
import { pressOf } from '../../lib/typst/model/pressLayer'
import { fieldCount } from '../../lib/typst/press/dataPanelRows'
import { compareSchemas } from '../../lib/typst/schemas/compareSchemas'
import { isSaveable, saveCaseOf } from '../../lib/typst/schemas/saveFromDocument'

// -- Component Imports --
import { ChangeRows } from '../SchemaEditor/ChangeRows'
import { SameFieldQuestion } from '../SchemaEditor/SameFieldQuestion'

// -- Type Imports --
import type { DocumentSchemaControls } from '../../contexts/DocumentSchemaContext'
import type { T } from '../../lib/i18n'
import type { SaveCase } from '../../lib/typst/schemas/saveFromDocument'

interface SaveAsSchemaDialogProps {
   controls: DocumentSchemaControls
   onClose:  () => void
}

export function SaveAsSchemaDialog({ controls, onClose }: SaveAsSchemaDialogProps) {
   const { t } = useLang()
   const { document } = useTypstEditing()
   const press = pressOf(document)
   const library = useSchemaLibrary(0)
   const save = useSaveFieldsAsSchema(controls)
   const [typedName, setTypedName] = useState<string | null>(null)
   const [withSamples, setWithSamples] = useState(false)
   const [sameIds, setSameIds] = useState<ReadonlySet<string>>(new Set())
   const [isSaving, setIsSaving] = useState(false)
   const [problem, setProblem] = useState<'stale' | 'nameTaken' | null>(null)
   const formRef = useRef<HTMLFormElement>(null)

   const followed = library.schemas.find(schema => schema.id === press.schema?.id)
   const name = typedName ?? followed?.name ?? press.schema?.name ?? controls.documentTitle.replace(/ [\d-]+$/, '')
   const found = saveCaseOf(document, name, library.schemas, sameIds, () => crypto.randomUUID())
   const canSave = !library.isLoading && !isSaving && isSaveable(found)
   const saveLabel = found.target === null || found.target.version === 0 ? t.schemaFromSave : fillShown(t.schemaFromSaveAs, { version: found.target.version + 1 })

   const { session } = controls
   const { refresh } = library
   // A draft left unsaved by the editor is written before the case is read from the files.
   useEffect(() => { void session.flush().then(refresh) }, [session, refresh])
   useEffect(() => {
      const input = formRef.current?.querySelector('input')
      input?.focus()
      input?.select()
   }, [])
   useEffect(() => {
      function onKeyDown(event: KeyboardEvent): void {
         if (event.key === 'Escape' && !isSaving) onClose()
      }
      window.document.addEventListener('keydown', onKeyDown)
      return () => window.document.removeEventListener('keydown', onKeyDown)
   }, [isSaving, onClose])

   async function submit(): Promise<void> {
      if (!canSave) return
      setIsSaving(true)
      setProblem(null)
      const outcome = await save({ document, name, withSamples, sameIds, shown: found })
      if (outcome === 'saved') {
         onClose()
         return
      }
      if (outcome !== 'failed') {
         setProblem(outcome)
         refresh()
      }
      setIsSaving(false)
   }

   function openSchema(id: string, schemaName: string): void {
      onClose()
      controls.openSchema(id, schemaName)
   }

   return (
      <ModalFrame
         onDismiss={() => { if (!isSaving) onClose() }}
         label={t.schemaFromTitle}
         className={found.target === null ? 'w-full max-w-[460px]' : 'w-full max-w-[600px]'}
         header={<ModalHeader title={t.schemaFromTitle} />}
         footer={
            <div className="flex items-center justify-end gap-2 border-t border-border px-4 py-3">
               <Button size="sm" variant="ghost" disabled={isSaving} onClick={onClose}>{t.binderUnsavedCancel}</Button>
               <Button size="sm" variant="primary" type="submit" form="save-as-schema" disabled={!canSave} className="disabled:cursor-not-allowed disabled:opacity-40">{saveLabel}</Button>
            </div>
         }
      >
         <form id="save-as-schema" ref={formRef} onSubmit={event => { event.preventDefault(); void submit() }} className="flex flex-col gap-3.5 p-4">
            <label className="block">
               <span className="mb-1 block text-xs text-muted">{t.schemaName}</span>
               <TextInput value={name} spellCheck={false} onChange={event => { setTypedName(event.target.value); setProblem(null) }} className="w-full" />
            </label>
            {problem !== null && <p role="alert" className="-mt-1.5 text-xs text-yellow">{problem === 'stale' ? t.schemaFromStale : t.schemaNameTaken}</p>}
            {!library.isLoading && (
               <CaseDetail
                  found={found}
                  version={press.schema?.version}
                  fieldsText={fillCounted(fieldCount(press.fields), t.schemaFieldCountOne, t.schemaFieldCount)}
                  others={(library.followers.get(found.target?.id ?? '') ?? []).filter(follower => follower.id !== controls.documentId).length}
                  sameIds={sameIds}
                  onSameIds={setSameIds}
                  onOpen={openSchema}
                  onReview={id => { onClose(); controls.openReview(id, true) }}
               />
            )}
            <div>
               <Checkbox checked={withSamples} onChange={setWithSamples} label={t.schemaFromSamples} />
               <p className="mt-[3px] ml-[22px] text-xs leading-[17px] text-muted">{t.schemaFromSamplesHint}</p>
            </div>
         </form>
      </ModalFrame>
   )
}

// #########
// # PARTS #
// #########

/** The sentence of a case: what saving does, or why it cannot. */
function sentenceOf({ kind, target, isOwn }: SaveCase, ownVersion: number | undefined, others: number, t: T): string {
   const values = { name: target?.name ?? '', version: target?.version ?? 0, own: ownVersion ?? 0 }
   const next = { ...values, version: values.version + 1, current: values.version }
   switch (kind) {
      case 'unversioned': return fillShown(t.schemaFromUnversioned, values)
      case 'behind':      return fillShown(t.schemaFromBehind, values)
      case 'drafted':     return fillCounted(target === null ? 0 : compareSchemas(target.published, target.draft).length, t.schemaFromDraftedOne, t.schemaFromDrafted).replace('{name}', () => values.name)
      case 'nothing':     return fillShown(isOwn ? t.schemaFromSameOwn : t.schemaFromSameOther, values)
      case 'next':        return [fillShown(t.schemaFromOwn, next), ...(others === 0 ? [] : [fillCounted(others, t.schemaFromOthersOne, t.schemaFromOthers)])].join(' ')
      case 'matched':     return fillShown(t.schemaFromTaken, next)
      case 'unnamed':
      case 'new':         return ''
   }
}

interface CaseDetailProps {
   found:      SaveCase
   /** The version the document last took of the schema it follows. */
   version:    number | undefined
   fieldsText: string
   /** The other documents and templates that follow the schema. */
   others:     number
   sameIds:    ReadonlySet<string>
   onSameIds:  (sameIds: ReadonlySet<string>) => void
   onOpen:     (id: string, name: string) => void
   onReview:   (id: string) => void
}

function CaseDetail({ found, version, fieldsText, others, sameIds, onSameIds, onOpen, onReview }: CaseDetailProps) {
   const { t } = useLang()
   const { kind, target } = found
   if (kind === 'unnamed') return null
   if (target === null) return <p data-save-case={kind} className="-mt-1.5 text-xs leading-[17px] text-muted">{fillShown(t.schemaFromNew, { fields: fieldsText })}</p>
   return (
      <>
         <p data-save-case={kind} className="-mt-1.5 text-xs leading-[17px] text-text">{sentenceOf(found, version, others, t)}</p>
         {(kind === 'behind' || kind === 'drafted') && (
            <div>
               <Button size="sm" type="button" onClick={() => { if (kind === 'behind') onReview(target.id); else onOpen(target.id, target.name) }}>
                  {kind === 'behind' ? t.schemaFromReview : fillShown(t.schemaOpenNamed, { name: target.name })}
               </Button>
            </div>
         )}
         {(kind === 'next' || kind === 'matched') && (
            <div>
               <h3 className="px-0.5 pb-[7px] text-[10.5px] leading-none font-semibold tracking-[.06em] text-muted uppercase">{fillShown(t.schemaChangedSince, { version: target.version })}</h3>
               <div className="overflow-hidden rounded-lg border border-border bg-raised">
                  <ChangeRows changes={found.changes} />
                  {found.pairs.map(pair => (
                     <SameFieldQuestion
                        key={pair.removed.id}
                        pair={pair}
                        isSame={sameIds.has(pair.removed.id)}
                        onAnswer={isSame => onSameIds(new Set(isSame ? [...sameIds, pair.removed.id] : [...sameIds].filter(id => id !== pair.removed.id)))}
                     />
                  ))}
               </div>
            </div>
         )}
      </>
   )
}
