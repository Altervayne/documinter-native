/*
 * A Sample data table: an array of objects, one row per item and one column per plain field. Each column is as wide
 * as its committed content or the width the writer dragged it to, on a fixed layout, so a width change never lays the
 * cells out again. Text wraps to three lines; a row number drags the row; pinned columns stick to the left behind the
 * row number; an item's own array of objects opens under it as a table of its own, with its own remembered layout.
 */

// -- React Imports --
import { Fragment, useState } from 'react'

// -- Icon Imports --
import { ChevronDown, ChevronRight, MoveHorizontal, Plus, X } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Hook Imports --
import { useSampleTableLayout } from '../../hooks/useSampleTableLayout'

// -- Lib Imports --
import { isJsonObject } from '../../lib/typst/model/jsonText'
import { itemCountLabel } from '../../lib/typst/press/dataLabels'
import { arrayWithItemText, arrayWithMovedItemText, arrayWithoutItemText, sampleInputId, stepsKey } from '../../lib/typst/press/sampleValues'
import { GRIP_WIDTH, REMOVE_WIDTH } from '../../lib/typst/press/sampleTableLayout'
import { todayIso } from '../../lib/today'

// -- Component Imports --
import { Button } from '../../atoms/Button'
import { columnCellProps, drillColumnsOf, drillEntry, gripClassName } from './gridTools'
import { SampleGridHeader } from './SampleGridHeader'
import { ValueInput } from './SampleValueInput'
import './sampleGrid.css'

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
   const [isScrolled, setIsScrolled] = useState(false)
   const [scroller, setScroller] = useState<HTMLDivElement | null>(null)
   const drills = drillColumnsOf(entry.field)
   const sizing = useSampleTableLayout(entry.fieldPath, entry.columns, drills, entry.items, scroller)

   function toggleDrill(key: string): void {
      setOpenDrills(current => {
         const next = new Set(current)
         if (!next.delete(key)) next.add(key)
         return next
      })
   }

   // Enter in a text cell: the same column of the next item takes the focus, when there is one.
   function focusBelow(itemIndex: number, key: string): void {
      document.getElementById(sampleInputId(sample.id, [...entry.steps, itemIndex + 1, key]))?.focus()
   }

   return (
      <>
         <div
            ref={setScroller}
            data-sample-grid-scroll=""
            className={`sample-grid-scroll ${isScrolled ? 'is-scrolled' : ''}`}
            onScroll={event => setIsScrolled(event.currentTarget.scrollLeft > 0)}
         >
            <table className="sample-grid" style={{ width: sizing.width }}>
               <colgroup>
                  <col style={{ width: GRIP_WIDTH }} />
                  {sizing.order.map(key => <col key={key} style={{ width: sizing.widths[key] }} />)}
                  <col style={{ width: REMOVE_WIDTH }} />
               </colgroup>
               <SampleGridHeader columns={[...entry.columns, ...drills]} sizing={sizing} />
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
                           <td className={gripClassName(sizing)}>
                              <span draggable onDragStart={() => setDraggedRow(itemIndex)} onDragEnd={() => setDraggedRow(null)}>
                                 {itemIndex + 1}
                              </span>
                           </td>
                           {sizing.order.map(key => {
                              const cell = columnCellProps(sizing, key)
                              const drill = drills.find(candidate => candidate.key === key)
                              if (drill !== undefined) {
                                 return (
                                    <td key={key} className={cell.className} style={cell.style}>
                                       <div className="sample-grid-control">
                                          <DrillButton field={drill} item={item} isOpen={openDrills.has(`${itemIndex}.${key}`)} onToggle={() => toggleDrill(`${itemIndex}.${key}`)} />
                                       </div>
                                    </td>
                                 )
                              }
                              const column = entry.columns.find(candidate => candidate.key === key)
                              if (column === undefined) return null
                              const steps = [...entry.steps, itemIndex, key]
                              const input = (
                                 <ValueInput
                                    field={column}
                                    value={isJsonObject(item) ? item[key] : undefined}
                                    steps={steps}
                                    id={sampleInputId(sample.id, steps)}
                                    isProblem={problemKeys.has(stepsKey(steps))}
                                    locale={locale}
                                    tools={tools}
                                    onWrite={onWrite}
                                    onEnter={() => focusBelow(itemIndex, key)}
                                    compact
                                    wraps
                                 />
                              )
                              return <td key={key} className={cell.className} style={cell.style}>{column.type === 'string' ? input : <div className="sample-grid-control">{input}</div>}</td>
                           })}
                           <td className="sample-grid-remove">
                              <button
                                 type="button"
                                 title={t.typstDataRemoveItem}
                                 aria-label={t.typstDataRemoveItem}
                                 onClick={() => onWrite(entry.steps, arrayWithoutItemText(entry.items, itemIndex))}
                                 className="hidden h-5 w-5 cursor-pointer items-center justify-center rounded text-muted hover:bg-red/10 hover:text-red group-hover:inline-flex"
                              >
                                 <X size={12} />
                              </button>
                           </td>
                        </tr>
                        {drills.filter(drill => openDrills.has(`${itemIndex}.${drill.key}`)).map(drill => (
                           <tr key={`${itemIndex}.${drill.key}`}>
                              <td colSpan={entry.columns.length + drills.length + 2} className="sample-grid-drill">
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
         <div className="mt-1.5 flex items-center justify-between gap-2">
            <Button variant="ghost" size="sm" onClick={() => onWrite(entry.steps, arrayWithItemText(entry.items, entry.columns, todayIso()))}>
               <Plus size={13} />{t.typstDataAddItem}
            </Button>
            <Button variant="ghost" size="sm" onClick={sizing.fitAll}>
               <MoveHorizontal size={13} />{t.typstDataFitColumns}
            </Button>
         </div>
      </>
   )
}
