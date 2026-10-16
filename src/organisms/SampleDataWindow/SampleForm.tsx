// -- React Imports --
import { useState } from 'react'
import type { ReactNode } from 'react'

// -- Icon Imports --
import { Plus, X } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Lib Imports --
import { formatFieldValue, formatPressDate } from '../../lib/typst/model/pressFormat'
import { plainItemType } from '../../lib/typst/model/pressFields'
import { itemCountLabel } from '../../lib/typst/press/dataLabels'
import {
   arrayWithItemText, arrayWithMovedItemText, arrayWithoutItemText, rawValueText, sampleForm, sampleInputId, sampleRoot, stepsKey, tokensOf,
   tokensValueText, writableLocation,
} from '../../lib/typst/press/sampleValues'
import { todayIso } from '../../lib/today'

// -- Component Imports --
import { Button } from '../../atoms/Button'
import { DataTypeIcon } from '../../atoms/DataTypeIcon'
import { NumberField } from '../../atoms/NumberField'
import { SegmentedIconToggle } from '../../atoms/SegmentedIconToggle'
import { DateField } from '../../molecules/DateField'
import { TokenField } from '../../molecules/TokenField'
import { ColorCell } from './ColorCell'
import { ImageCell } from './ImageCell'

// -- Type Imports --
import type { JsonStep, JsonValue } from '../../lib/typst/model/jsonText'
import type { PressLocale } from '../../lib/typst/model/pressFormat'
import type { DataField, DataSample, PressLayer } from '../../lib/typst/model/types'
import type { SampleFormEntry } from '../../lib/typst/press/sampleValues'
import type { CellTools } from './cellTools'

// #########
// # TYPES #
// #########

interface SampleFormProps {
   press:       PressLayer
   sample:      DataSample
   locale:      PressLocale
   /** The locations (stepsKey) of the values the validation flags. */
   problemKeys: ReadonlySet<string>
   /** What the Color and Image cells share (the sample images, the open picker, how an import starts). */
   tools:       CellTools
   onWrite:     WriteValue
}

/** Writes a value; `gesture` groups the writes of one pick into one undo step. */
type WriteValue = (steps: readonly JsonStep[], valueText: string, gesture?: string) => void

const TEXT_INPUT_CLASS = 'w-full min-w-0 rounded-md border border-border bg-control px-[7px] py-[3px] text-xs text-text outline-none focus:border-accent-fill/60'

// A value the validation flags: a yellow border and tint, like a number field holding text that is not a number.
const PROBLEM_CLASS = 'border-yellow/75 bg-yellow/8'

// #############
// # COMPONENT #
// #############

/** The Sample data window's form: the fields in order, an object as a small-caps header over its fields, an
 *  array of objects as a grid (add an item, remove one on hover, drag a row by its number to reorder), every
 *  other value as the app input of its type. Each value commits on blur or Enter. */
export function SampleForm({ press, sample, locale, problemKeys, tools, onWrite }: SampleFormProps) {
   const root = sampleRoot(sample.json)

   function write(steps: readonly JsonStep[], valueText: string, gesture?: string): void {
      const location = writableLocation(root, steps, valueText)
      if (location !== null) onWrite(location.steps, location.valueText, gesture)
   }

   return (
      <div className="flex flex-col">
         {sampleForm(press, sample.json).map(entry => (
            <FormEntry key={entry.fieldPath} entry={entry} sample={sample} locale={locale} problemKeys={problemKeys} tools={tools} onWrite={write} />
         ))}
      </div>
   )
}

interface FormEntryProps {
   entry:       SampleFormEntry
   sample:      DataSample
   locale:      PressLocale
   problemKeys: ReadonlySet<string>
   tools:       CellTools
   onWrite:     WriteValue
}

function FormEntry({ entry, sample, locale, problemKeys, tools, onWrite }: FormEntryProps) {
   const { t } = useLang()
   if (entry.kind === 'group') {
      return (
         <div className="mb-1.5 mt-2.5 flex items-baseline gap-2 border-b border-border pb-1 text-[0.66rem] font-semibold uppercase tracking-[0.08em] text-muted" style={{ marginLeft: entry.depth * 12 }}>
            {entry.key}
         </div>
      )
   }
   if (entry.kind === 'grid') {
      return (
         <div className="mt-2.5" style={{ marginLeft: entry.depth * 12 }}>
            <div className="mb-1.5 flex items-baseline gap-2 border-b border-border pb-1 text-[0.66rem] font-semibold uppercase tracking-[0.08em] text-muted">
               {entry.field.key}
               <span className="font-mono font-medium normal-case tracking-normal">{itemCountLabel(entry.items.length, t)}</span>
            </div>
            <SampleGrid entry={entry} sample={sample} locale={locale} problemKeys={problemKeys} tools={tools} onWrite={onWrite} />
         </div>
      )
   }
   return (
      <div className="grid grid-cols-[116px_1fr] items-center gap-x-2.5 gap-y-1 py-px" style={{ marginLeft: entry.depth * 12 }}>
         <span className="flex min-w-0 items-center gap-[5px] font-mono text-[11.5px] leading-4 text-muted">
            <DataTypeIcon type={entry.field.type} size={12} className="shrink-0 text-faint" />
            <span className="truncate">{entry.field.key}</span>
         </span>
         <div className="flex min-w-0 items-center gap-2">
            <ValueInput
               field={entry.field}
               value={entry.value}
               steps={entry.steps}
               id={sampleInputId(sample.id, entry.steps)}
               isProblem={problemKeys.has(stepsKey(entry.steps))}
               locale={locale}
               tools={tools}
               onWrite={onWrite}
            />
         </div>
      </div>
   )
}

// #########
// # INPUT #
// #########

interface ValueInputProps {
   field:     DataField
   value:     JsonValue | undefined
   steps:     JsonStep[]
   id:        string
   isProblem: boolean
   locale:    PressLocale
   tools:     CellTools
   onWrite:   WriteValue
   /** Inside a grid: a borderless input that shows its box on hover and focus. */
   compact?:  boolean
}

/** One value, by its field's type: text, a number with its formatted value, an ISO date with the date written
 *  out, true or false, a color or an image with its picker, or the items of an array of plain values as tokens. */
function ValueInput({ field, value, steps, id, isProblem, locale, tools, onWrite, compact }: ValueInputProps) {
   const { t } = useLang()
   const itemType = plainItemType(field)
   if (itemType !== null) {
      return (
         <TokenField
            id={id}
            tokens={tokensOf(value)}
            onChange={tokens => onWrite(steps, tokensValueText(tokens, itemType))}
            placeholder={t.fieldTokenHint}
            ariaLabel={field.key}
            removeLabel={t.fieldTokenRemove}
            className={`min-w-0 flex-1 ${isProblem ? PROBLEM_CLASS : ''}`}
         />
      )
   }
   switch (field.type) {
      case 'number':
         return (
            <NumberField
               id={id}
               value={typeof value === 'number' ? value : null}
               rawText={typeof value === 'number' ? undefined : rawValueText(value)}
               allowEmpty
               ariaLabel={field.key}
               invalidHint={t.fieldNotANumber}
               echo={compact ? undefined : formatFieldValue(field, value, locale)}
               onCommit={next => onWrite(steps, next === null ? 'null' : String(next))}
               unstyled={compact}
               inputClassName={`${compact ? GRID_INPUT_CLASS : ''} ${isProblem ? PROBLEM_CLASS : ''}`}
               className={compact ? 'w-full' : 'min-w-0 flex-1 [&>input]:w-[110px] [&>input]:flex-none'}
            />
         )
      case 'date':
         return (
            <DateField
               id={id}
               value={typeof value === 'string' ? value : null}
               rawText={typeof value === 'string' ? undefined : rawValueText(value)}
               allowEmpty
               ariaLabel={field.key}
               invalidHint={t.fieldNotADate}
               echo={compact ? undefined : formatPressDate(value, locale)}
               onCommit={next => onWrite(steps, next === null ? 'null' : JSON.stringify(next))}
               inputClassName={`${compact ? GRID_INPUT_CLASS : ''} ${isProblem ? PROBLEM_CLASS : ''}`}
               className={compact ? 'w-full' : 'min-w-0 flex-1 [&>input]:w-[110px] [&>input]:flex-none'}
            />
         )
      case 'boolean':
         return (
            <SegmentedIconToggle<'true' | 'false' | ''>
               options={[{ value: 'true', label: 'true' }, { value: 'false', label: 'false' }]}
               value={value === true ? 'true' : value === false ? 'false' : ''}
               onChange={next => { if (next !== '') onWrite(steps, next) }}
               ariaLabel={field.key}
            />
         )
      case 'color':
         return <ColorCell id={id} fieldKey={field.key} value={value} steps={steps} isProblem={isProblem} tools={tools} onWrite={onWrite} compact={compact} />
      case 'image':
         return <ImageCell id={id} fieldKey={field.key} value={value} steps={steps} isProblem={isProblem} tools={tools} onWrite={onWrite} />
      default:
         return <TextValueInput id={id} value={value} isProblem={isProblem} compact={compact} ariaLabel={field.key} onCommit={text => onWrite(steps, JSON.stringify(text))} />
   }
}

// A column's minimum width by type: a color holds its swatch and hex, an image its picture and path.
const COLUMN_MIN_WIDTH: Partial<Record<DataField['type'], string>> = { number: 'min-w-[64px]', color: 'min-w-[130px]', image: 'min-w-[180px]' }

const GRID_INPUT_CLASS = 'w-full rounded border border-transparent bg-transparent px-[5px] py-[2px] text-[11.5px] text-text outline-none hover:border-border focus:border-accent-fill/60 focus:bg-control'

function TextValueInput({ id, value, isProblem, compact, ariaLabel, onCommit }: { id: string; value: JsonValue | undefined; isProblem: boolean; compact?: boolean; ariaLabel: string; onCommit: (text: string) => void }) {
   const [draft, setDraft] = useState<string | null>(null)
   const committed = typeof value === 'string' ? value : rawValueText(value) ?? ''
   return (
      <input
         id={id}
         type="text"
         spellCheck={false}
         autoComplete="off"
         aria-label={ariaLabel}
         value={draft ?? committed}
         className={`${compact ? GRID_INPUT_CLASS : TEXT_INPUT_CLASS} ${isProblem ? PROBLEM_CLASS : ''}`}
         onChange={event => setDraft(event.target.value)}
         onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }}
         onBlur={() => {
            if (draft !== null && (draft !== committed || typeof value !== 'string')) onCommit(draft)
            setDraft(null)
         }}
      />
   )
}

// ########
// # GRID #
// ########

interface SampleGridProps {
   entry:       Extract<SampleFormEntry, { kind: 'grid' }>
   sample:      DataSample
   locale:      PressLocale
   problemKeys: ReadonlySet<string>
   tools:       CellTools
   onWrite:     WriteValue
}

function SampleGrid({ entry, sample, locale, problemKeys, tools, onWrite }: SampleGridProps) {
   const { t } = useLang()
   const [draggedRow, setDraggedRow] = useState<number | null>(null)
   const cell = (content: ReactNode, key: string, className = ''): ReactNode => (
      <td key={key} className={`border-b border-border/55 px-[3px] py-[2px] ${className}`}>{content}</td>
   )
   return (
      <>
         <div className="max-h-[190px] overflow-auto rounded-md border border-border">
            <table className="w-full border-collapse text-[11.5px]">
               <thead>
                  <tr>
                     <th className="sticky top-0 z-[1] w-[22px] border-b border-border bg-window" />
                     {entry.columns.map(column => (
                        <th
                           key={column.key}
                           className={`sticky top-0 z-[1] whitespace-nowrap border-b border-border bg-window px-1.5 py-1 font-mono text-[10.5px] font-medium leading-[14px] text-muted ${column.type === 'number' ? 'text-right' : 'text-left'}`}
                        >
                           {column.key}
                        </th>
                     ))}
                     <th className="sticky top-0 z-[1] w-[22px] border-b border-border bg-window" />
                  </tr>
               </thead>
               <tbody>
                  {entry.items.map((item, itemIndex) => (
                     <tr
                        key={itemIndex}
                        className="group"
                        onDragOver={event => { if (draggedRow !== null) event.preventDefault() }}
                        onDrop={event => {
                           if (draggedRow === null || draggedRow === itemIndex) return
                           event.preventDefault()
                           onWrite(entry.steps, arrayWithMovedItemText(entry.items, draggedRow, itemIndex))
                           setDraggedRow(null)
                        }}
                     >
                        {cell(
                           <span
                              draggable
                              onDragStart={() => setDraggedRow(itemIndex)}
                              onDragEnd={() => setDraggedRow(null)}
                              className="block cursor-grab text-center font-mono text-[10.5px] text-faint group-hover:text-muted"
                           >
                              {itemIndex + 1}
                           </span>,
                           'handle',
                           'w-[22px]',
                        )}
                        {entry.columns.map(column => {
                           const steps = [...entry.steps, itemIndex, column.key]
                           const value = item !== null && typeof item === 'object' && !Array.isArray(item) ? item[column.key] : undefined
                           return cell(
                              <ValueInput
                                 field={column}
                                 value={value}
                                 steps={steps}
                                 id={sampleInputId(sample.id, steps)}
                                 isProblem={problemKeys.has(stepsKey(steps))}
                                 locale={locale}
                                 tools={tools}
                                 onWrite={onWrite}
                                 compact
                              />,
                              column.key,
                              COLUMN_MIN_WIDTH[column.type] ?? 'min-w-[96px]',
                           )
                        })}
                        {cell(
                           <button
                              type="button"
                              title={t.typstDataRemoveItem}
                              aria-label={t.typstDataRemoveItem}
                              onClick={() => onWrite(entry.steps, arrayWithoutItemText(entry.items, itemIndex))}
                              className="hidden h-5 w-5 cursor-pointer items-center justify-center rounded text-muted hover:bg-red/10 hover:text-red group-hover:flex"
                           >
                              <X size={12} />
                           </button>,
                           'remove',
                           'w-[22px] p-0',
                        )}
                     </tr>
                  ))}
               </tbody>
            </table>
         </div>
         <Button variant="ghost" size="sm" className="mt-1.5" onClick={() => onWrite(entry.steps, arrayWithItemText(entry.items, entry.columns, todayIso()))}>
            <Plus size={13} />{t.typstDataAddItem}
         </Button>
      </>
   )
}
