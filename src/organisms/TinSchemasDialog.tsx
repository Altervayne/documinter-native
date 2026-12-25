/*
 * The second step of merging a Tin: for each schema that is here at another version, which one to keep. The one here is
 * chosen to begin with, and a line says what each choice does to the documents. Nothing is written before Import.
 */

// -- React Imports --
import { useEffect, useRef, useState } from 'react'

// -- Library Imports --
import { TableProperties } from 'lucide-react'

// -- Atom Imports --
import { Button } from '../atoms/Button'
import { SegmentedIconToggle } from '../atoms/SegmentedIconToggle'

// -- Molecule Imports --
import { ModalFrame } from '../molecules/ModalFrame'
import { ModalHeader } from '../molecules/ModalHeader'

// -- Context Imports --
import { useLang } from '../contexts/LangContext'

// -- Utils Imports --
import { fillCounted, fillShown } from '../lib/errors'
import { savedDay } from '../lib/shortDate'
import { compareSchemas } from '../lib/typst/schemas/compareSchemas'

// -- Component Imports --
import { ChangeRows } from './SchemaEditor/ChangeRows'

// -- Type Imports --
import type { Lang, T } from '../lib/i18n'
import type { CountedTinQuestion } from '../lib/readTinQuestions'
import type { SchemaRecord } from '../lib/schemaRecord'
import type { SchemaTakes } from '../lib/tinSchemas'

interface TinSchemasDialogProps {
   questions:   readonly CountedTinQuestion[]
   /** How many schemas the Tin holds. */
   schemaCount: number
   onImport:    (takes: SchemaTakes) => void
   /** Back to the first step. */
   onCancel:    () => void
}

export function TinSchemasDialog({ questions, schemaCount, onImport, onCancel }: TinSchemasDialogProps) {
   const { t } = useLang()
   const [takenIds, setTakenIds] = useState<ReadonlySet<string>>(new Set())
   const bodyRef = useRef<HTMLDivElement>(null)
   const taken = questions.filter(({ here }) => takenIds.has(here.id))

   useEffect(() => { bodyRef.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus() }, [])
   useEffect(() => {
      function onKeyDown(event: KeyboardEvent): void {
         if (event.key === 'Escape') onCancel()
      }
      document.addEventListener('keydown', onKeyDown)
      return () => document.removeEventListener('keydown', onKeyDown)
   }, [onCancel])

   function answer(id: string, isTaken: boolean): void {
      setTakenIds(new Set(isTaken ? [...takenIds, id] : [...takenIds].filter(other => other !== id)))
   }

   return (
      <ModalFrame
         onDismiss={onCancel}
         label={t.tinImportModeTitle}
         className="w-full max-w-[600px]"
         header={<ModalHeader title={t.tinImportModeTitle} subtitle={t.tinImportMergeLabel} />}
         footer={
            <div className="flex items-center justify-end gap-2 border-t border-border px-4 py-3">
               <Button size="sm" variant="ghost" onClick={onCancel}>{t.tinImportCancel}</Button>
               <Button size="sm" variant="primary" onClick={() => onImport(new Map(taken.map(({ here }) => [here.id, here.revision])))}>{t.tinSchemasImport}</Button>
            </div>
         }
      >
         <div ref={bodyRef} className="flex flex-col gap-3.5 p-4">
            <p className="text-[13px] leading-[19px] text-text">{questionOf(questions.length, schemaCount, t)}</p>
            <div className="overflow-hidden rounded-lg border border-border bg-raised">
               {questions.map(question => (
                  <SchemaChoice key={question.here.id} question={question} isTaken={takenIds.has(question.here.id)} onAnswer={isTaken => answer(question.here.id, isTaken)} />
               ))}
            </div>
            {taken.map(question => <TakenChanges key={question.here.id} question={question} isNamed={questions.length > 1} />)}
         </div>
      </ModalFrame>
   )
}

// #########
// # WORDS #
// #########

function questionOf(count: number, total: number, t: T): string {
   if (total === 1) return t.tinSchemasQuestionOnly
   return fillCounted(count, t.tinSchemasQuestionOne, t.tinSchemasQuestion, { total })
}

function nameOf(schema: SchemaRecord, t: T): string {
   return schema.name === '' ? t.schemaNew : schema.name
}

/** "version 3, saved 20 December" */
function savedText({ version, savedOn }: SchemaRecord, now: number, t: T, lang: Lang): string {
   if (savedOn === null) return t.tinSchemaUnversioned
   const day = savedDay(Date.parse(savedOn), Math.max(now, Date.parse(savedOn)), lang)
   return day === null ? fillShown(t.tinSchemaSavedToday, { version }) : fillShown(t.tinSchemaSavedOn, { version, date: day })
}

function takenText({ here, inTin, behindCount }: CountedTinQuestion, t: T): string {
   // Two computers can each save a version 2: it is older only when it was saved first as well.
   const isOlder = inTin.version < here.version && (inTin.savedOn ?? '') <= (here.savedOn ?? '')
   return [
      fillShown(isOlder ? t.tinSchemaTakeOlder : t.tinSchemaTake, { version: here.version + 1 }),
      ...(behindCount === null || behindCount === 0 ? [] : [fillCounted(behindCount, t.tinSchemaBehindOne, t.tinSchemaBehind)]),
   ].join(' ')
}

// #########
// # PARTS #
// #########

interface SchemaChoiceProps {
   question: CountedTinQuestion
   isTaken:  boolean
   onAnswer: (isTaken: boolean) => void
}

function SchemaChoice({ question, isTaken, onAnswer }: SchemaChoiceProps) {
   const { t, lang } = useLang()
   const [now] = useState(() => Date.now())
   const { here, inTin, hasDraft } = question
   const name = nameOf(here, t)
   const refusal = fillShown(t.tinSchemaDrafted, { name })
   return (
      <div data-tin-schema={here.id} className="flex flex-col gap-[9px] border-t border-border px-3 pt-[11px] pb-3 text-[12.5px] leading-[18px] text-text first:border-t-0">
         <div className="flex items-start gap-2">
            <TableProperties size={14} className="mt-0.5 shrink-0 text-muted" />
            <div className="min-w-0 flex-1 break-words">
               <b className="font-semibold">{name}</b>
               <div className="text-muted">{fillShown(t.tinSchemaVersions, { here: savedText(here, now, t, lang), tin: savedText(inTin, now, t, lang) })}</div>
            </div>
         </div>
         <div className="ml-6">
            <SegmentedIconToggle
               ariaLabel={name}
               value={isTaken ? 'tin' : 'here'}
               onChange={choice => onAnswer(choice === 'tin')}
               options={[
                  { value: 'here', label: t.tinSchemaKeepHere },
                  { value: 'tin', label: t.tinSchemaTakeTin, disabled: hasDraft, title: hasDraft ? refusal : undefined },
               ]}
            />
         </div>
         <p className="ml-6 text-xs leading-[17px] text-muted">{isTaken ? takenText(question, t) : t.tinSchemaKept}</p>
         {hasDraft && <p data-tin-drafted="" className="ml-6 text-xs leading-[17px] text-text">{refusal}</p>}
      </div>
   )
}

/** What the documents here find in the next version, in the rows of every list of changes. */
function TakenChanges({ question: { here, inTin }, isNamed }: { question: CountedTinQuestion; isNamed: boolean }) {
   const { t } = useLang()
   const changes = compareSchemas(here.published, inTin.published)
   if (changes.length === 0) return null
   const values = { name: nameOf(here, t), version: here.version + 1 }
   return (
      <div data-tin-changes={here.id}>
         <h3 className="px-0.5 pb-[7px] text-[10.5px] leading-none font-semibold tracking-[.06em] text-muted uppercase">{fillShown(isNamed ? t.tinSchemaChangesOf : t.tinSchemaChanges, values)}</h3>
         <div className="overflow-hidden rounded-lg border border-border bg-raised">
            <ChangeRows changes={changes} />
         </div>
      </div>
   )
}
