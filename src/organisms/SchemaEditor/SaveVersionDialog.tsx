/*
 * Save version: what changed since the last one, with a question for each removed field that may be a new one under
 * another name. The first version has nothing to compare with and asks for the name instead. No document changes here.
 */

// -- React Imports --
import { useEffect, useRef, useState } from 'react'

// -- Atom Imports --
import { Button } from '../../atoms/Button'
import { TextInput } from '../../atoms/TextInput'

// -- Molecule Imports --
import { ModalFrame } from '../../molecules/ModalFrame'
import { ModalHeader } from '../../molecules/ModalHeader'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Utils Imports --
import { fillCounted, fillShown } from '../../lib/errors'
import { fieldCount } from '../../lib/typst/press/dataPanelRows'
import { compareSchemas } from '../../lib/typst/schemas/compareSchemas'
import { sameFieldPairs, withRenumberedIds } from '../../lib/typst/schemas/saveVersion'

// -- Component Imports --
import { ChangeRows } from './ChangeRows'
import { SameFieldQuestion } from './SameFieldQuestion'

// -- Type Imports --
import type { SaveVersionOutcome } from '../../lib/schemaSession'
import type { SchemaRecord } from '../../lib/schemaRecord'

interface SaveVersionDialogProps {
   schema:      SchemaRecord
   isNameTaken: (name: string) => boolean
   onSave:      (name: string, renumbered: ReadonlyMap<string, string>) => Promise<SaveVersionOutcome>
   onCancel:    () => void
}

export function SaveVersionDialog({ schema, isNameTaken, onSave, onCancel }: SaveVersionDialogProps) {
   const { t } = useLang()
   const isFirst = schema.version === 0
   const version = schema.version + 1
   const [name, setName] = useState(schema.name)
   const [refusedName, setRefusedName] = useState<string | null>(null)
   const [isSaving, setIsSaving] = useState(false)
   const [sameIds, setSameIds] = useState<ReadonlySet<string>>(new Set())
   const formRef = useRef<HTMLFormElement>(null)

   // The changes follow the answers; the questions are those of the draft as it is.
   const pairs = isFirst ? [] : sameFieldPairs(schema.published, schema.draft)
   const renumbered = new Map(pairs.filter(({ removed }) => sameIds.has(removed.id)).map(({ removed, added }) => [added.id, removed.id]))
   const changes = isFirst ? [] : compareSchemas(schema.published, withRenumberedIds(schema.draft, renumbered))
   const isTaken = isFirst && (isNameTaken(name) || name === refusedName)
   const canSave = !isSaving && name.trim() !== '' && !isTaken

   useEffect(() => { formRef.current?.querySelector<HTMLElement>('input, button[type="submit"]')?.focus() }, [])
   useEffect(() => {
      function onKeyDown(event: KeyboardEvent): void {
         if (event.key === 'Escape') onCancel()
      }
      document.addEventListener('keydown', onKeyDown)
      return () => document.removeEventListener('keydown', onKeyDown)
   }, [onCancel])

   async function save(): Promise<void> {
      if (!canSave) return
      setIsSaving(true)
      const outcome = await onSave(name, renumbered)
      if (outcome === 'saved') return
      setIsSaving(false)
      if (outcome === 'nameTaken') setRefusedName(name)
   }

   return (
      <ModalFrame
         onDismiss={onCancel}
         label={fillShown(t.schemaSaveTitle, { version })}
         className={isFirst ? 'w-full max-w-[460px]' : 'w-full max-w-[600px]'}
         header={
            <ModalHeader
               title={fillShown(t.schemaSaveTitle, { version })}
               subtitle={[...(name.trim() === '' ? [] : [name]), fillCounted(fieldCount(schema.draft), t.schemaFieldCountOne, t.schemaFieldCount)].join(' \u00B7 ')}
            />
         }
         footer={
            <div className="flex items-center gap-2 border-t border-border px-4 py-3">
               <span className="flex-1 text-xs leading-4 text-muted">{t.schemaSaveNote}</span>
               <Button size="sm" variant="ghost" onClick={onCancel}>{t.binderUnsavedCancel}</Button>
               <Button size="sm" variant="primary" type="submit" form="save-version" disabled={!canSave} className="disabled:cursor-not-allowed disabled:opacity-40">{fillShown(t.schemaSaveTitle, { version })}</Button>
            </div>
         }
      >
         <form id="save-version" ref={formRef} onSubmit={event => { event.preventDefault(); void save() }} className="p-4">
            {isFirst ? (
               <>
                  <label className="block">
                     <span className="mb-1 block text-xs text-muted">{t.schemaName}</span>
                     <TextInput value={name} spellCheck={false} aria-invalid={isTaken} onChange={event => setName(event.target.value)} className="w-full" />
                  </label>
                  {isTaken && <p role="alert" className="mt-1.5 text-xs text-yellow">{t.schemaNameTaken}</p>}
                  <p className="mt-2 text-xs leading-[17px] text-muted">{t.schemaSaveFirst}</p>
               </>
            ) : (
               <>
                  <h3 className="px-0.5 pb-[7px] text-[10.5px] leading-none font-semibold tracking-[.06em] text-muted uppercase">{fillShown(t.schemaChangedSince, { version: schema.version })}</h3>
                  <div className="overflow-hidden rounded-lg border border-border bg-raised">
                     <ChangeRows changes={changes} />
                     {pairs.map(pair => (
                        <SameFieldQuestion
                           key={pair.removed.id}
                           pair={pair}
                           isSame={sameIds.has(pair.removed.id)}
                           onAnswer={isSame => setSameIds(new Set(isSame ? [...sameIds, pair.removed.id] : [...sameIds].filter(id => id !== pair.removed.id)))}
                        />
                     ))}
                  </div>
               </>
            )}
         </form>
      </ModalFrame>
   )
}
