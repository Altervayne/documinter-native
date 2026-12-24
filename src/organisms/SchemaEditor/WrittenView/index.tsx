/*
 * The Written view: a schema as text, one field to a line, in the notation of writtenNotation. Beside each line stand
 * the places that print the field and what the sample shown prints in it. The lines are the draft itself: nothing is
 * read back from the page.
 */

// -- React Imports --
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import type { ReactNode } from 'react'

// -- Library Imports --
import { Plus } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../../../contexts/LangContext'

// -- Utils Imports --
import { validateSample } from '../../../lib/typst/model/pressData'
import { activeSampleOf, firstValueAt, sampleRoot } from '../../../lib/typst/press/sampleValues'
import { applyLine, draftFieldsOf, putBack, removeRow } from '../../../lib/typst/schemas/schemaDraft'
import { lineText } from '../../../lib/typst/schemas/writtenNotation'
import { arrayAncestors } from '../../../lib/typst/model/dataPath'
import { changeMarks } from './changeMarks'
import { LINE_GRID, indentOf } from './lineLayout'
import { rowSettings, writtenItems } from './writtenItems'
import { misfitText } from './writtenWords'
import { useWrittenLine } from './useWrittenLine'

// -- Component Imports --
import { ActiveLine } from './ActiveLine'
import { EmptyWritten } from './EmptyWritten'
import { ChangeBar, FoldButton, Guides, LineNote, UsesCell } from './LineParts'
import { PrintedValue } from './PrintedValue'
import { WrittenRow } from './WrittenRow'

// -- Type Imports --
import type { FieldUses } from '../../../lib/typst/schemas/schemaLibrary'
import type { OpenSchema, SchemaSession } from '../../../lib/schemaSession'
import type { PressLayer } from '../../../lib/typst/model/types'
import type { SchemaChange } from '../../../lib/typst/schemas/compareSchemas'
import type { SampleMisfit } from './writtenWords'
import type { WrittenItem } from './writtenItems'

interface WrittenViewProps {
   session:    SchemaSession
   open:       OpenSchema
   /** The data layer of the draft, with the sample to show. */
   press:      PressLayer
   changes:    readonly SchemaChange[]
   uses:       ReadonlyMap<string, FieldUses>
   /** The field whose line is open when the view shows. */
   selectedId: string | null
   onSelect:   (id: string | null) => void
   onReadJson: () => void
}

export function WrittenView({ session, open, press, changes, uses, selectedId, onSelect, onReadJson }: WrittenViewProps) {
   const { t } = useLang()
   const actions = useWrittenLine(session, open)
   const { line, restingId } = actions
   const addRef = useRef<HTMLButtonElement>(null)
   const { draft, record } = open
   const items = writtenItems({
      draft, folded: record.folded, published: record.published,
      newLine: line === null || line.place === null ? null : { id: line.id, place: line.place },
   })
   const [carriedId] = useState(() => (items.some(item => item.kind === 'row' && item.id === selectedId) ? selectedId : null))
   const openCarried = useEffectEvent(() => { if (carriedId !== null) actions.openRow(carriedId, Number.MAX_SAFE_INTEGER) })
   useEffect(() => { openCarried() }, [])
   const lineId = line?.id ?? null
   const lineDraft = line?.replaced
   useEffect(() => { onSelect(lineId) }, [lineId, lineDraft, onSelect])
   const isRestingGone = restingId !== null && !items.some(item => item.id === restingId)
   useEffect(() => { if (isRestingGone) addRef.current?.focus() }, [isRestingGone])

   const addField = (): void => actions.openNew({ parentId: null, index: draftFieldsOf(draft).length })
   if (items.length === 0) return <div className="flex min-h-0 flex-1 flex-col font-mono text-[14.5px] leading-[29px]"><EmptyWritten onAdd={addField} onReadJson={onReadJson} /></div>

   const sample = activeSampleOf(press)
   const root = sample === null ? null : sampleRoot(sample.json)
   const misfits = new Map<string, SampleMisfit>()
   for (const problem of sample === null ? [] : validateSample(press, sample.json)) {
      if (problem.kind === 'type' && !misfits.has(problem.fieldPath)) misfits.set(problem.fieldPath, problem)
   }
   const marks = changeMarks(changes, t)

   function toggleFold(id: string): void {
      session.setFolded(record.folded.includes(id) ? record.folded.filter(folded => folded !== id) : [...record.folded, id])
   }

   function renderRow(item: Extract<WrittenItem, { kind: 'row' }>): ReactNode {
      const { id, row } = item
      const { field, path, depth } = row
      const value = firstValueAt(root, path)
      const misfit = misfits.get(path)
      const around = arrayAncestors(path).at(-1)
      const itemsAround = around === undefined ? undefined : firstValueAt(root, around)
      const isAwaited = root !== null && (around === undefined || (Array.isArray(itemsAround) && itemsAround.length > 0))
      const gutter = (
         <>
            <UsesCell uses={uses.get(id)} isObject={field.type === 'object'} />
            <ChangeBar mark={marks.get(id)} />
            <span className="grid place-items-center">{item.isGroup && <FoldButton isFolded={item.isFolded} onToggle={() => toggleFold(id)} />}</span>
         </>
      )
      const printed = <PrintedValue field={field} value={value} isAwaited={isAwaited} isMisfit={misfit !== undefined} />
      const note = misfit === undefined ? null : (
         <LineNote depth={depth} text={misfitText(misfit, t)}>
            {field.type !== 'string' && (
               <TextLink label={t.schemaMakeString} onClick={() => {
                  const before = rowSettings(row)
                  const { name, isList, isOptional, note } = before
                  session.edit(current => applyLine(current, id, before, { name, isList, isOptional, note, type: 'string', sameAs: null }))
               }} />
            )}
         </LineNote>
      )
      if (line?.id === id) return <ActiveLine key={id} line={line} actions={actions} depth={depth} name={path} value={value} gutter={gutter} printed={printed} note={note} />
      return (
         <div key={id}>
            <WrittenRow
               item={item}
               takesFocus={restingId === id}
               gutter={gutter}
               printed={printed}
               onOpen={(caret, isListOpen) => actions.openRow(id, caret, isListOpen)}
               onAddFormat={() => actions.addFormat(id)}
               onFold={() => toggleFold(id)}
               onRemove={() => session.edit(current => removeRow(current, id))}
            />
            {note}
         </div>
      )
   }

   function renderItem(item: WrittenItem): ReactNode {
      if (item.kind === 'row') return renderRow(item)
      if (item.kind === 'new') {
         if (line === null) return null
         const gutter = <><span /><ChangeBar mark={{ tone: 'added', text: t.schemaMarkNew }} /><span /></>
         return <ActiveLine key={item.id} line={line} actions={actions} depth={item.depth} name={t.schemaNewField} value={undefined} gutter={gutter} printed={<span />} note={null} />
      }
      const { id, field, depth, listAround } = item
      return (
         <div key={`removed-${id}`} data-removed={id} className={`${LINE_GRID} relative min-h-[29px] bg-red/5`}>
            <UsesCell uses={uses.get(id)} isObject={field.type === 'object'} />
            <ChangeBar mark={{ tone: 'removed', text: t.schemaChangeRemoved }} />
            <span />
            <span className="relative min-w-0 whitespace-pre" style={{ paddingLeft: indentOf(depth) }}>
               <Guides depth={depth} />
               <span className="inline-block max-w-full overflow-hidden align-top text-muted line-through">{lineText(field, { depth, isOptional: field.required === false, listAround })}</span>
               <span className="ml-3.5"><TextLink label={t.schemaPutBack} onClick={() => session.edit(current => putBack(current, id, record.published))} /></span>
            </span>
         </div>
      )
   }

   return (
      <div className="flex min-h-0 flex-1 flex-col font-mono text-[14.5px] leading-[29px]">
         <div className={`${LINE_GRID} h-7 shrink-0 border-b border-border font-sans text-[11.5px] leading-4 text-muted`}>
            <span className="pr-[9px] text-right">{t.schemaPrintedHead}</span>
            <span />
            <span />
            <span>{t.schemaFieldHead}</span>
            <span className="text-right">{t.schemaValueHead}</span>
         </div>
         <div data-written-lines="" className="min-h-0 flex-1 overflow-y-auto pt-2 pb-[90px]">
            {items.map(renderItem)}
            <button ref={addRef} type="button" onClick={addField} className={`${LINE_GRID} min-h-[29px] w-full cursor-pointer text-left font-sans text-[12.5px] leading-[27px] font-medium text-muted hover:bg-hover/55 hover:text-text focus-visible:-outline-offset-2`}>
               <span />
               <span />
               <span className="grid place-items-center"><Plus size={13} /></span>
               <span>{t.typstDataAddField}</span>
               <span />
            </button>
         </div>
         <KeyHints />
      </div>
   )
}

function TextLink({ label, onClick }: { label: string; onClick: () => void }) {
   return <button type="button" onClick={onClick} className="cursor-pointer font-sans text-xs font-medium text-accent-text underline decoration-accent-text/40 underline-offset-2 hover:decoration-current">{label}</button>
}

function KeyHints() {
   const { t } = useLang()
   const hints = [['Enter', t.schemaKeyNewLine], ['Tab', t.schemaKeyInto], ['Shift Tab', t.schemaKeyOut], ['Ctrl Space', t.schemaKeyTypes]]
   return (
      <div className="flex shrink-0 flex-wrap items-center gap-x-[18px] border-t border-border bg-footer px-5 py-1.5 font-sans text-xs leading-5 text-muted">
         {hints.map(([key, text]) => (
            <span key={key} className="inline-flex items-center gap-2">
               <kbd className="rounded border border-border bg-control px-1.5 font-mono text-[10.5px] text-text">{key}</kbd>
               {text}
            </span>
         ))}
      </div>
   )
}
