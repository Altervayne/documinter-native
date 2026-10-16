// -- React Imports --
import { Fragment, useState } from 'react'
import type { ReactNode } from 'react'

// -- Icon Imports --
import { ChevronDown, ChevronRight, Plus, X } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Lib Imports --
import { isJsonObject } from '../../lib/typst/model/jsonText'
import { itemCountLabel } from '../../lib/typst/press/dataLabels'
import { arrayWithItemText, arrayWithMovedItemText, arrayWithoutItemText, sampleInputId, stepsKey } from '../../lib/typst/press/sampleValues'
import { todayIso } from '../../lib/today'

// -- Component Imports --
import { Button } from '../../atoms/Button'
import { COLUMN_MIN_WIDTH, drillColumnsOf, drillEntry } from './gridTools'
import { ValueInput } from './SampleValueInput'

// -- Type Imports --
import type { JsonValue } from '../../lib/typst/model/jsonText'
import type { PressLocale } from '../../lib/typst/model/pressFormat'
import type { DataField, DataSample } from '../../lib/typst/model/types'
import type { CellTools } from './cellTools'
import type { GridEntry } from './gridTools'
import type { WriteValue } from './SampleValueInput'

// #########
// # TYPES #
// #########

export interface GridProps {
   entry:       GridEntry
   sample:      DataSample
   locale:      PressLocale
   problemKeys: ReadonlySet<string>
   tools:       CellTools
   onWrite:     WriteValue
}

// ##########
// # DRILLS #
// ##########

/** The cell that opens an item's own array under it. */
export function DrillButton({ field, item, isOpen, onToggle }: { field: DataField; item: JsonValue | undefined; isOpen: boolean; onToggle: () => void }) {
   const { t } = useLang()
   const value = isJsonObject(item) ? item[field.key] : undefined
   return (
      <button
         type="button"
         aria-expanded={isOpen}
         aria-label={field.key}
         onClick={onToggle}
         className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded px-1 py-0.5 text-[11.5px] text-muted hover:bg-hover hover:text-text"
      >
         {isOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
         {itemCountLabel(Array.isArray(value) ? value.length : 0, t)}
      </button>
   )
}

// ########
// # GRID #
// ########

export function SampleGrid({ entry, sample, locale, problemKeys, tools, onWrite }: GridProps) {
   const { t } = useLang()
   const [draggedRow, setDraggedRow] = useState<number | null>(null)
   const [openDrills, setOpenDrills] = useState<ReadonlySet<string>>(new Set())
   const drills = drillColumnsOf(entry.field)
   const cell = (content: ReactNode, key: string, className = ''): ReactNode => (
      <td key={key} className={`border-b border-border/55 px-[3px] py-[2px] ${className}`}>{content}</td>
   )
   function toggleDrill(key: string): void {
      setOpenDrills(current => {
         const next = new Set(current)
         if (!next.delete(key)) next.add(key)
         return next
      })
   }
   return (
      <>
         <div className="max-h-[190px] overflow-auto rounded-md border border-border">
            <table className="w-full border-collapse text-[11.5px]">
               <thead>
                  <tr>
                     <th className="sticky top-0 z-[1] w-[22px] border-b border-border bg-window" />
                     {[...entry.columns, ...drills].map(column => (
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
                     <Fragment key={itemIndex}>
                        <tr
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
                              const value = isJsonObject(item) ? item[column.key] : undefined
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
                           {drills.map(drill => cell(
                              <DrillButton field={drill} item={item} isOpen={openDrills.has(`${itemIndex}.${drill.key}`)} onToggle={() => toggleDrill(`${itemIndex}.${drill.key}`)} />,
                              drill.key,
                           ))}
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
                        {drills.filter(drill => openDrills.has(`${itemIndex}.${drill.key}`)).map(drill => (
                           <tr key={`${itemIndex}.${drill.key}`}>
                              <td colSpan={entry.columns.length + drills.length + 2} className="border-b border-border/55 bg-control/30 py-1.5 pl-6 pr-2">
                                 <SampleGrid
                                    entry={drillEntry(entry, [...entry.steps, itemIndex], drill, item)}
                                    sample={sample}
                                    locale={locale}
                                    problemKeys={problemKeys}
                                    tools={tools}
                                    onWrite={onWrite}
                                 />
                              </td>
                           </tr>
                        ))}
                     </Fragment>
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
