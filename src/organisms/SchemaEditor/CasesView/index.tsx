/*
 * The Cases view: one row to a field and one column to a sample, with the answer first, in a sentence. A value is
 * changed in its cell, a field's settings open under its row. The table is the draft itself: nothing is kept beside it.
 */

// -- React Imports --
import { Fragment, useState } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'

// -- Library Imports --
import { Plus } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../../../contexts/LangContext'

// -- Utils Imports --
import { fillShown } from '../../../lib/errors'
import { uniqueFieldKey } from '../../../lib/typst/model/pressFieldSeeding'
import { addSample, removeSample, renameSample } from '../../../lib/typst/model/pressSampleOperations'
import { uniqueSampleName } from '../../../lib/typst/model/pressSampleImport'
import { sampleRoot, valueAtSteps } from '../../../lib/typst/press/sampleValues'
import { caseAnswer, needsLook, presenceOf, readCell, valuesIn } from '../../../lib/typst/schemas/caseTable'
import { addPlainRow, draftFieldsOf, draftRows, patchRow, putBack, removeRow, removedRows, withDocument } from '../../../lib/typst/schemas/schemaDraft'
import { changeMarks } from '../WrittenView/changeMarks'
import { isGroupField } from '../WrittenView/writtenItems'
import { misfitText } from '../WrittenView/writtenWords'
import { answerText, printedCase } from './caseWords'
import { useCaseCells } from './useCaseCells'

// -- Component Imports --
import { Button } from '../../../atoms/Button'
import { Checkbox } from '../../../atoms/Checkbox'
import { CaseCellView } from './CaseCellView'
import { CaseRow } from './CaseRow'
import { CaseSettings } from './CaseSettings'
import { EmptyCases } from './EmptyCases'
import { MisfitNote } from './MisfitNote'
import { RemovedCaseRow } from './RemovedCaseRow'
import { HEAD_CLASS, SampleHead } from './SampleHead'
import { ACCEPT } from '../../../hooks/useSampleImageImport'

// -- Type Imports --
import type { OpenSchema, SchemaSession } from '../../../lib/schemaSession'
import type { DataSample, PressLayer, TypstDocument } from '../../../lib/typst/model/types'
import type { SchemaChange } from '../../../lib/typst/schemas/compareSchemas'
import type { CaseCell } from '../../../lib/typst/schemas/caseTable'
import type { DraftRow } from '../../../lib/typst/schemas/schemaDraft'
import type { FieldUses } from '../../../lib/typst/schemas/schemaLibrary'

interface CasesViewProps {
   session:    SchemaSession
   open:       OpenSchema
   /** The data layer of the draft. */
   press:      PressLayer
   changes:    readonly SchemaChange[]
   uses:       ReadonlyMap<string, FieldUses>
   /** The field whose settings are open. */
   selectedId: string | null
   onSelect:   (id: string | null) => void
   onReadJson: () => void
}

/** The widths of the name and share columns, the last one, and the narrowest a sample's column gets. */
const FIXED_WIDTH = 296
const SAMPLE_WIDTH = 130

export function CasesView({ session, open, press, changes, uses, selectedId, onSelect, onReadJson }: CasesViewProps) {
   const { t, lang } = useLang()
   const cells = useCaseCells(session, open, press)
   const [isOnlyLook, setOnlyLook] = useState(false)
   const [freshId, setFreshId] = useState<string | null>(null)
   const [firstId] = useState(() => crypto.randomUUID())
   const { draft, record } = open

   // A schema without a sample shows the column its first one will take.
   const isVirtual = press.samples.length === 0
   const samples: readonly DataSample[] = isVirtual ? [{ id: firstId, name: t.schemaCasesFirstSample, json: '{}' }] : press.samples
   const roots = samples.map(sample => sampleRoot(sample.json))
   const rows = draftRows(draft)
   const byId = new Map(rows.map(row => [row.id, row]))
   const removed = record.published.length === 0 ? [] : removedRows(record.published, draftFieldsOf(draft))
   const answers = rows.map(row => {
      const answered: CaseCell[] = roots.map(root => readCell(byId, row, root, (field, value) => printedCase(field, value, lang)))
      return { row, cells: answered, presence: presenceOf(answered) }
   })
   const look = answers.filter(({ presence }) => needsLook(presence))
   const isNarrowed = isOnlyLook && look.length > 0
   const isHidden = (row: DraftRow): boolean => row.parentId !== null && (record.folded.includes(row.parentId) || isHidden(byId.get(row.parentId)!))
   const shown = isNarrowed ? look : answers.filter(({ row }) => !isHidden(row))
   const marks = changeMarks(changes, t)
   const columns = samples.length + 3

   function addField(): void {
      const id = crypto.randomUUID()
      const key = uniqueFieldKey(draftFieldsOf(session.getOpen()?.draft ?? draft), 'field')
      session.edit(current => addPlainRow(current, id, key))
      setOnlyLook(false)
      setFreshId(id)
      onSelect(id)
   }

   function editSamples(change: (document: TypstDocument) => TypstDocument): void {
      session.edit(current => withDocument(current, change(current.document)))
   }

   function newSample(): void {
      editSamples(document => {
         // The column shown before there was a sample stays, beside the new one.
         const held = isVirtual ? addSample(document, samples[0]).document : document
         return addSample(held, { id: crypto.randomUUID(), name: uniqueSampleName(held, t.schemaCasesNewSample), json: '{}' }).document
      })
   }

   function handleKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
      if (event.key !== 'Escape' || event.defaultPrevented || selectedId === null || !event.currentTarget.contains(event.target as Node)) return
      event.preventDefault()
      event.stopPropagation()
      onSelect(null)
   }

   function renderCell(row: DraftRow, cell: CaseCell, index: number): ReactNode {
      const { field, path, id } = row
      const sample = samples[index]
      const key = `${id} ${sample.id}`
      const isOwn = row.listAround === null && field.type !== 'object' && field.type !== 'array'
      const steps = path.split('.')
      const isEditing = cells.edited?.key === key
      const step = cells.edited?.step ?? ''
      return (
         <CaseCellView
            cell={cell}
            isColor={field.type === 'color'}
            label={`${path}, ${sample.name}`}
            input={!isOwn ? null : {
               field, steps, locale: lang, compact: true,
               id:        `case-${id}-${sample.id}`,
               value:     valueAtSteps(roots[index], steps),
               isProblem: cell.kind === 'wrong',
               tools:     cells.toolsOf(sample),
               onWrite:   (at, valueText, gesture) => cells.write(sample, at, valueText, gesture ?? step),
            }}
            isEditing={isEditing}
            takesFocus={cells.restingKey === key}
            onOpen={() => cells.openCell(key, steps, field.type === 'image')}
            onClose={focusBack => cells.closeCell(key, focusBack)}
         />
      )
   }

   if (rows.length === 0 && removed.length === 0) {
      return <EmptyCases sampleName={samples[0].name} onAdd={addField} onReadJson={onReadJson} />
   }

   return (
      <div className="flex min-h-0 flex-1 flex-col" onKeyDown={handleKeyDown}>
         <div data-case-answer="" className="flex min-h-11 shrink-0 items-center gap-4 py-1.5 pr-4 pl-5 text-[13.5px] text-text">
            <b className="font-semibold">{answerText(caseAnswer(look.map(({ presence }) => presence)), t)}</b>
            {look.length > 0 && <Checkbox checked={isOnlyLook} onChange={setOnlyLook} label={t.schemaCasesOnlyThose} />}
            <span className="flex-1" />
            <Button size="sm" variant="ghost" onClick={addField}><Plus size={13} />{t.typstDataAddField}</Button>
         </div>
         <div className="min-h-0 flex-1 overflow-auto pb-16">
            <table className="w-full table-fixed border-separate border-spacing-0" style={{ minWidth: FIXED_WIDTH + samples.length * SAMPLE_WIDTH }}>
               <colgroup>
                  <col style={{ width: 218 }} />
                  <col style={{ width: 40 }} />
                  {samples.map(sample => <col key={sample.id} />)}
                  <col style={{ width: 38 }} />
               </colgroup>
               <thead>
                  <tr>
                     <th scope="col" className={`${HEAD_CLASS} text-[11.5px] uppercase`}>{t.schemaFieldHead}</th>
                     <th className={HEAD_CLASS} />
                     {samples.map(sample => isVirtual
                        ? <th key={sample.id} scope="col" className={HEAD_CLASS}>{sample.name}</th>
                        : <SampleHead
                           key={sample.id}
                           name={sample.name}
                           onRename={name => editSamples(document => renameSample(document, sample.id, name).document)}
                           onDelete={() => editSamples(document => removeSample(document, sample.id).document)}
                        />)}
                     <th className={`${HEAD_CLASS} !px-1.5`}>
                        <button type="button" title={t.schemaCasesNewSample} aria-label={t.schemaCasesNewSample} onClick={newSample} className="grid h-6 w-6 cursor-pointer place-items-center rounded text-muted hover:bg-hover hover:text-text">
                           <Plus size={14} />
                        </button>
                     </th>
                  </tr>
               </thead>
               <tbody>
                  {shown.map(({ row, cells: answered, presence }) => {
                     const { id, field, path, depth } = row
                     const isSelected = selectedId === id
                     const wrongAt = answered.findIndex(cell => cell.kind === 'wrong')
                     const wrong = answered[wrongAt]
                     const isGroup = isGroupField(field)
                     return (
                        <Fragment key={id}>
                           <CaseRow
                              id={id}
                              name={isNarrowed ? path : field.key}
                              type={field.type}
                              depth={isNarrowed ? 0 : depth}
                              fold={!isGroup ? null : {
                                 isFolded: record.folded.includes(id),
                                 onToggle: () => session.setFolded(record.folded.includes(id) ? record.folded.filter(folded => folded !== id) : [...record.folded, id]),
                              }}
                              presence={presence}
                              mark={marks.get(id)}
                              isSelected={isSelected}
                              onSelect={() => { setFreshId(null); onSelect(isSelected ? null : id) }}
                              cells={answered.map((cell, index) => renderCell(row, cell, index))}
                           />
                           {wrong?.kind === 'wrong' && !isSelected && (
                              <MisfitNote
                                 columns={columns}
                                 text={`${fillShown(t.schemaCasesSampleSays, { name: samples[wrongAt].name })} ${misfitText({ kind: 'type', path, fieldPath: path, expected: field.type, found: 'string', value: typeof wrong.value === 'object' ? undefined : wrong.value }, t)}`}
                                 fix={field.type === 'string' ? null : { label: t.schemaMakeString, apply: () => session.edit(current => patchRow(current, id, { type: 'string' })) }}
                              />
                           )}
                           {isSelected && (
                              <CaseSettings
                                 session={session}
                                 draft={draft}
                                 row={row}
                                 presence={presence}
                                 uses={uses.get(id)}
                                 sampleNames={samples.map(sample => sample.name)}
                                 values={roots.map(root => valuesIn(byId, row, root).values)}
                                 takesFocus={freshId === id}
                                 onDelete={() => { onSelect(null); session.edit(current => removeRow(current, id)) }}
                              />
                           )}
                        </Fragment>
                     )
                  })}
                  {!isNarrowed && removed.map(({ field, parentId }) => {
                     const id = field.schemaFieldId ?? field.key
                     const parent = parentId === null ? undefined : byId.get(parentId)
                     const gone: DraftRow = { id, field, path: field.key, parentId: parent?.id ?? null, depth: 0, index: 0, isRequired: false, listAround: null }
                     return (
                        <RemovedCaseRow
                           key={id}
                           id={id}
                           name={parent === undefined ? field.key : `${parent.path}.${field.key}`}
                           values={roots.map(root => printedCase(field, valuesIn(byId, gone, root).values[0], lang))}
                           onPutBack={() => session.edit(current => putBack(current, id, record.published))}
                        />
                     )
                  })}
               </tbody>
            </table>
         </div>
         <input type="file" accept={ACCEPT} multiple hidden {...cells.fileInputProps} />
      </div>
   )
}
