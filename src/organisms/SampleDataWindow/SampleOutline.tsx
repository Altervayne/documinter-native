/*
 * An array whose items hold more items of their own kind, as the Sample data window draws it: an outline in the
 * columns of the page's table, one line per item with its outline number written as the page prints it (the table's
 * numbering) beside a level badge, its first cell stepped in 12 px per level down to the depth the page stops
 * indenting at (the badge shows the true depth). The number cell grows to the widest number, up to a limit, and its
 * tooltip carries the full number and the level. A line has the item's other fields, and buttons on the hovered or
 * selected line. The number cell takes the keys (Tab indents,
 * Shift+Tab outdents, Alt+Up and Alt+Down move among siblings,
 * Enter adds below, Delete removes) and nothing else does: in a text field Tab keeps moving between cells, and
 * Enter in the first text cell adds an item below. A chevron folds a parent's sub-items (view state, never an undo
 * step) and "+3" counts what it hides. Every edit is the sample tree's one rewrite (`useSampleTreeEdits`).
 */

// -- React Imports --
import { Fragment, useEffect, useRef, useState } from 'react'
import type { KeyboardEvent, MouseEvent, ReactNode } from 'react'

// -- Icon Imports --
import { ChevronDown, ChevronRight, CornerDownRight, Ellipsis, GripVertical, IndentDecrease, IndentIncrease, Plus, Trash2, ArrowDown, ArrowUp, TriangleAlert } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'
import { useToast } from '../../contexts/ToastContext'

// -- Lib Imports --
import { shortcutText } from '../../lib/shortcuts/shortcutText'
import { isJsonObject } from '../../lib/typst/model/jsonText'
import { TREE_INDENT_DEPTH_CAP } from '../../lib/typst/model/treeBinding'
import { itemCountLabel } from '../../lib/typst/press/dataLabels'
import { TREE_DEEP_WARNING_LEVEL } from '../../lib/typst/press/sampleProblems'
import { sampleTreeRows, treeItemSteps } from '../../lib/typst/press/sampleTree'
import { sampleInputId, sampleRoot, stepsKey } from '../../lib/typst/press/sampleValues'
import { outlineLines, remapFolded, remapFoldedByContent, sameTreeShape, trailKey, trailOfSteps, verbRefusal, withoutFoldsAbove } from '../../lib/typst/press/treeOutline'

// -- Component Imports --
import { Checkbox } from '../../atoms/Checkbox'
import { DataTypeIcon } from '../../atoms/DataTypeIcon'
import { Button } from '../../atoms/Button'
import { ContextMenu } from '../../molecules/ContextMenu'
import { COLUMN_MIN_WIDTH, drillColumnsOf, drillEntry } from './gridTools'
import { DrillButton, SampleGrid } from './SampleGrid'
import { ValueInput } from './SampleValueInput'

// -- Style Imports --
import './sampleOutline.css'

// -- Type Imports --
import type { JsonStep } from '../../lib/typst/model/jsonText'
import type { PressLocale } from '../../lib/typst/model/pressFormat'
import type { DataSample, TreeNumbering } from '../../lib/typst/model/types'
import type { SampleTreeProblem } from '../../lib/typst/press/sampleProblems'
import type { SampleTreeAt, SampleTreeEdit, SampleTreeRow } from '../../lib/typst/press/sampleTree'
import type { FoldRemap, OutlineLine, VerbRefusal } from '../../lib/typst/press/treeOutline'
import type { SampleTreeEdits } from '../../hooks/useSampleTreeEdits'
import type { ContextMenuEntry } from '../../molecules/ContextMenu'
import type { CellTools } from './cellTools'
import type { GridEntry } from './gridTools'
import type { WriteValue } from './SampleValueInput'

// #########
// # TYPES #
// #########

/** A value of the sample to bring into view in the outline: its item unfolds, is selected, scrolls into view and
 *  flashes. A new `serial` asks again. */
export interface OutlineReveal {
   steps:  readonly JsonStep[]
   serial: number
}

interface SampleOutlineProps {
   entry:       GridEntry
   /** The key each item holds its sub-items under. */
   childKey:    string
   /** How the page numbers the tree: what the number cells write. */
   numbering:   TreeNumbering
   sample:      DataSample
   locale:      PressLocale
   problemKeys: ReadonlySet<string>
   tools:       CellTools
   onWrite:     WriteValue
   problems:    readonly SampleTreeProblem[]
   edits:       SampleTreeEdits
   reveal:      OutlineReveal | null
}

/** What takes the focus once an edit has drawn: the number cell of the item, or its first cell. */
interface FocusRequest {
   trail:  number[]
   target: 'number' | 'label'
}

const FLASH_MS = 1300

// The number cell: 108 px holds a number like 1.2.1; a longer number widens it, up to the limit, and the tooltip carries
// the rest. The fixed part is the padding, grip, level badge and gaps; a deep line adds its warning icon.
const NUMBER_CELL_MIN_PX = 108
const NUMBER_CELL_MAX_PX = 170
const NUMBER_CELL_FIXED_PX = 52
const NUMBER_CHARACTER_PX = 7
const NUMBER_WARNING_PX = 14
// The cell sits in a table cell with 4 px of padding on each side.
const NUMBER_COLUMN_PADDING_PX = 8

const ACTION_CLASS = 'inline-flex h-[22px] w-[22px] cursor-pointer items-center justify-center rounded-[5px] text-muted hover:bg-hover hover:text-text disabled:cursor-default disabled:text-faint disabled:hover:bg-transparent'

// #############
// # COMPONENT #
// #############

export function SampleOutline({ entry, childKey, numbering, sample, locale, problemKeys, tools, onWrite, problems, edits, reveal }: SampleOutlineProps) {
   const { t } = useLang()
   const toast = useToast()
   const tableRef = useRef<HTMLTableElement>(null)
   const focusRequest = useRef<FocusRequest | null>(null)
   const [folded, setFolded] = useState<ReadonlySet<string>>(new Set())
   const [selected, setSelected] = useState<string | null>(null)
   const [menu, setMenu] = useState<{ key: string; x: number; y: number } | null>(null)
   const [flash, setFlash] = useState<{ key: string; serial: number } | null>(null)
   const [revealSeen, setRevealSeen] = useState(0)
   const [openDrills, setOpenDrills] = useState<ReadonlySet<string>>(new Set())
   // The sample text this window's own last structural edit wrote, and the text and rows it was last drawn from.
   const [ownJson, setOwnJson] = useState<string | null>(null)

   const tree: SampleTreeAt = { array: entry.steps, childKey }
   const itemFields = entry.field.fields ?? []
   const drills = drillColumnsOf(entry.field)
   const rows = sampleTreeRows(sampleRoot(sample.json), tree, numbering)
   const [seen, setSeen] = useState({ json: sample.json, sampleId: sample.id, rows })

   // Items moved by a change that is not this window's edit (an undo, a redo): the folds follow what the items hold.
   if (seen.json !== sample.json) {
      setSeen({ json: sample.json, sampleId: sample.id, rows })
      if (ownJson !== null) setOwnJson(null)
      if (seen.sampleId === sample.id && ownJson !== sample.json && !sameTreeShape(seen.rows, rows)) setFolded(remapFoldedByContent(folded, seen.rows, rows, childKey))
   }
   const lines = outlineLines(rows, folded)
   const levels = rows.reduce((deepest, row) => Math.max(deepest, row.depth + 1), 0)
   const labelColumn = entry.columns[0]
   const numberWidth = numberCellWidth(rows)

   // The totals the warnings ring: "<trail>|<field key>".
   const ringed = new Set<string>()
   for (const problem of problems) {
      const trail = problem.kind === 'treeSum' ? trailOfSteps(tree, problem.steps) : null
      if (trail !== null && problem.kind === 'treeSum') ringed.add(`${trailKey(trail)}|${problem.steps[problem.steps.length - 1]}`)
   }

   // A value brought into view: its item unfolds and is selected, and flashes once drawn.
   if (reveal !== null && reveal.serial !== revealSeen) {
      setRevealSeen(reveal.serial)
      const trail = trailOfSteps(tree, reveal.steps)
      if (trail !== null) {
         setFolded(withoutFoldsAbove(folded, trail))
         setSelected(trailKey(trail))
         setFlash({ key: trailKey(trail), serial: reveal.serial })
      }
   }

   // After an edit has drawn, the item it acted on takes the focus.
   useEffect(() => {
      const request = focusRequest.current
      if (request === null) return
      focusRequest.current = null
      const key = trailKey(request.trail)
      const target = request.target === 'label' && labelColumn !== undefined
         ? document.getElementById(sampleInputId(sample.id, [...treeItemSteps(tree, request.trail), labelColumn.key]))
         : tableRef.current?.querySelector<HTMLElement>(`tr[data-trail="${key}"] [data-outline-number]`)
      if (target === null || target === undefined) return
      target.focus()
      if (target instanceof HTMLInputElement) target.select()
      if (typeof target.scrollIntoView === 'function') target.scrollIntoView({ block: 'nearest' })
   })

   useEffect(() => {
      if (flash === null) return
      const row = tableRef.current?.querySelector<HTMLElement>(`tr[data-trail="${flash.key}"]`)
      if (row !== null && row !== undefined && typeof row.scrollIntoView === 'function') row.scrollIntoView({ block: 'nearest' })
      const timer = window.setTimeout(() => setFlash(null), FLASH_MS)
      return () => window.clearTimeout(timer)
   }, [flash])

   // ==== Edits ====

   function finish(plan: SampleTreeEdit, remap: FoldRemap | null, target: FocusRequest['target']): void {
      setOwnJson(plan.json)
      setFolded(current => withoutFoldsAbove(remap === null ? current : remapFolded(current, remap), plan.trail))
      setSelected(trailKey(plan.trail))
      setMenu(null)
      focusRequest.current = { trail: plan.trail, target }
   }

   function refusalText(refusal: VerbRefusal): string {
      switch (refusal) {
         case 'needsAbove': return t.typstTreeNeedsAbove
         case 'topLevel':   return t.typstTreeTopLevel
         case 'firstHere':  return t.typstTreeFirstHere
         case 'lastHere':   return t.typstTreeLastHere
      }
   }

   function addBelow(line: OutlineLine): void {
      const plan = edits.addBelow(tree, itemFields, line.row.trail)
      if (plan !== null) finish(plan, { kind: 'insert', at: plan.trail }, 'label')
   }

   function addSub(line: OutlineLine): void {
      const plan = edits.addSub(tree, itemFields, line.row.trail)
      if (plan !== null) finish(plan, null, 'label')
   }

   function addLast(): void {
      const plan = edits.addBelow(tree, itemFields, null)
      if (plan !== null) finish(plan, null, 'label')
   }

   /** Indent or outdent; from a key, a refused verb says why. */
   function relocate(verb: 'indent' | 'outdent', line: OutlineLine, fromKey: boolean): void {
      const refusal = verbRefusal(verb, line)
      if (refusal !== null) {
         if (fromKey) toast.showToast(refusalText(refusal), { type: 'warning' })
         return
      }
      const plan = verb === 'indent' ? edits.indent(tree, line.row.trail) : edits.outdent(tree, line.row.trail)
      if (plan !== null) finish(plan, { kind: 'relocate', from: line.row.trail, to: plan.trail }, 'number')
   }

   function move(line: OutlineLine, delta: -1 | 1, fromKey: boolean): void {
      const refusal = verbRefusal(delta < 0 ? 'up' : 'down', line)
      if (refusal !== null) {
         if (fromKey) toast.showToast(refusalText(refusal), { type: 'warning' })
         return
      }
      const index = line.index + delta
      const plan = edits.move(tree, line.row.trail, index)
      if (plan !== null) finish(plan, { kind: 'move', parent: line.row.trail.slice(0, -1), from: line.index, to: index }, 'number')
   }

   function remove(line: OutlineLine): void {
      const item = line.row.item
      const named = isJsonObject(item) ? entry.columns.map(column => item[column.key]).find((value): value is string => typeof value === 'string' && value !== '') : undefined
      const plan = edits.remove(tree, line.row.trail, named ?? line.row.outline)
      if (plan === null) return
      setOwnJson(plan.json)
      const parent = line.row.trail.slice(0, -1)
      const neighbour = line.index < line.siblings - 1 ? line.row.trail : line.index > 0 ? [...parent, line.index - 1] : parent.length > 0 ? parent : null
      setFolded(current => remapFolded(current, { kind: 'remove', at: line.row.trail }))
      setSelected(neighbour === null ? null : trailKey(neighbour))
      setMenu(null)
      focusRequest.current = neighbour === null ? null : { trail: neighbour, target: 'number' }
   }

   function toggleFold(line: OutlineLine): void {
      setFolded(current => {
         const next = new Set(current)
         if (!next.delete(line.key)) next.add(line.key)
         return next
      })
   }

   function toggleDrill(key: string): void {
      setOpenDrills(current => {
         const next = new Set(current)
         if (!next.delete(key)) next.add(key)
         return next
      })
   }

   function numberKey(event: KeyboardEvent<HTMLElement>, line: OutlineLine): void {
      if (event.target !== event.currentTarget || event.ctrlKey || event.metaKey) return
      if (event.key === 'Tab' && !event.altKey) {
         // A Tab the verb refuses says why and then moves on as any Tab does, so the number cells never trap the focus.
         const verb = event.shiftKey ? 'outdent' : 'indent'
         if (verbRefusal(verb, line) === null) event.preventDefault()
         relocate(verb, line, true)
      } else if (event.key === 'Enter') {
         event.preventDefault()
         addBelow(line)
      } else if (event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
         event.preventDefault()
         move(line, event.key === 'ArrowUp' ? -1 : 1, true)
      } else if (event.key === 'Delete' || event.key === 'Backspace') {
         event.preventDefault()
         remove(line)
      }
   }

   function menuEntries(line: OutlineLine): ContextMenuEntry[] {
      const verb = (name: 'indent' | 'outdent' | 'up' | 'down'): { disabled: boolean; hint?: string } => {
         const refusal = verbRefusal(name, line)
         return refusal === null ? { disabled: false } : { disabled: true, hint: refusalText(refusal) }
      }
      return [
         { label: t.typstTreeAddBelow, icon: <Plus size={13} />, shortcut: shortcutText('sampleAddBelow', t), onSelect: () => addBelow(line) },
         { label: t.typstTreeAddSub, icon: <CornerDownRight size={13} />, onSelect: () => addSub(line) },
         { type: 'separator' },
         { label: t.typstTreeIndentAction, icon: <IndentIncrease size={13} />, shortcut: shortcutText('sampleIndent', t), ...verb('indent'), onSelect: () => relocate('indent', line, false) },
         { label: t.typstTreeOutdentAction, icon: <IndentDecrease size={13} />, shortcut: shortcutText('sampleOutdent', t), ...verb('outdent'), onSelect: () => relocate('outdent', line, false) },
         { label: t.typstTreeMoveUp, icon: <ArrowUp size={13} />, shortcut: shortcutText('sampleMoveUp', t), ...verb('up'), onSelect: () => move(line, -1, false) },
         { label: t.typstTreeMoveDown, icon: <ArrowDown size={13} />, shortcut: shortcutText('sampleMoveDown', t), ...verb('down'), onSelect: () => move(line, 1, false) },
         { type: 'separator' },
         {
            label: line.descendants === 0 ? t.typstTreeDeleteOne : t.typstTreeDeleteMany.replace('{count}', String(line.descendants)),
            icon: <Trash2 size={13} />,
            danger: true,
            shortcut: shortcutText('sampleDelete', t),
            onSelect: () => remove(line),
         },
      ]
   }

   function openMenu(event: MouseEvent<HTMLButtonElement>, line: OutlineLine): void {
      const rect = event.currentTarget.getBoundingClientRect()
      setSelected(line.key)
      setMenu(current => current?.key === line.key ? null : { key: line.key, x: rect.left, y: rect.bottom + 4 })
   }

   // ==== Drawing ====

   const menuLine = menu === null ? undefined : lines.find(line => line.key === menu.key)
   const columnCount = entry.columns.length + drills.length + 2

   return (
      <div className="mt-2.5" style={{ marginLeft: entry.depth * 12 }}>
         <div className="mb-1.5 flex items-baseline gap-2 border-b border-border pb-1 text-[0.66rem] font-semibold uppercase tracking-[0.08em] text-muted">
            {entry.field.key}
            <span className="font-mono font-medium normal-case tracking-normal">
               {levels > 1 ? t.typstTreeSampleLevels.replace('{count}', String(rows.length)).replace('{levels}', String(levels)) : itemCountLabel(rows.length, t)}
            </span>
         </div>
         <div className="overflow-x-auto rounded-md border border-border">
            <table ref={tableRef} className="w-full border-collapse text-xs">
               <thead>
                  <tr>
                     <th className="sticky top-0 z-[1] border-b border-border bg-panel-head" style={{ width: numberWidth + NUMBER_COLUMN_PADDING_PX }} />
                     {[...entry.columns, ...drills].map(column => (
                        <th
                           key={column.key}
                           className={`sticky top-0 z-[1] whitespace-nowrap border-b border-border bg-panel-head px-1.5 py-1 font-mono text-[11px] font-medium leading-[14px] text-muted ${column.type === 'number' ? 'text-right' : 'text-left'}`}
                        >
                           <DataTypeIcon type={column.type} size={11} className="mr-[3px] inline align-[-2px]" />
                           {column.key}
                        </th>
                     ))}
                     <th className="sticky top-0 z-[1] w-[96px] border-b border-border bg-panel-head" />
                  </tr>
               </thead>
               <tbody>
                  {lines.map(line => {
                     const isSelected = selected === line.key
                     const isDeep = line.row.depth >= TREE_DEEP_WARNING_LEVEL
                     const isRinged = entry.columns.some(column => ringed.has(`${line.key}|${column.key}`))
                     const isFolded = folded.has(line.key) && line.row.childCount > 0
                     const levelTip = t.typstTreeLevelTip.replace('{level}', String(line.row.depth + 1))
                     const numberTip = line.row.outline === '' ? levelTip : `${line.row.outline}, ${levelTip}`
                     const indentRefusal = verbRefusal('indent', line)
                     const outdentRefusal = verbRefusal('outdent', line)
                     return (
                        <Fragment key={line.key}>
                           <tr
                              data-trail={line.key}
                              className={`group ${isSelected ? 'bg-selected' : ''} ${flash?.key === line.key ? 'sample-row-flash' : ''}`}
                              onFocusCapture={() => setSelected(line.key)}
                           >
                              <Cell className={isDeep || isRinged ? 'shadow-[inset_2px_0_0_var(--color-yellow)]' : ''}>
                                 <div
                                    role="button"
                                    tabIndex={0}
                                    data-outline-number
                                    title={numberTip}
                                    aria-label={numberTip}
                                    onClick={() => setSelected(line.key)}
                                    onKeyDown={event => numberKey(event, line)}
                                    style={{ width: numberWidth }}
                                    className="flex h-[26px] cursor-pointer items-center gap-[3px] rounded-[5px] pl-0.5 pr-1 font-mono text-[11px] text-muted outline-none focus:bg-raised focus:text-text focus:shadow-[0_0_0_2px_var(--color-accent-fill)]"
                                 >
                                    <GripVertical size={12} className="shrink-0 text-faint group-hover:text-muted" />
                                    <span
                                       data-level-badge
                                       className={`shrink-0 rounded border px-1 text-[10px] leading-[14px] ${isDeep ? 'border-yellow/45 text-yellow' : 'border-border bg-control text-muted'}`}
                                    >
                                       {t.typstTreeLevelBadge.replace('{level}', String(line.row.depth + 1))}
                                    </span>
                                    <span data-outline-text className={`min-w-0 flex-1 truncate text-right ${isDeep ? 'text-yellow' : ''}`}>{line.row.outline}</span>
                                    {isDeep && <TriangleAlert size={11} className="shrink-0 text-yellow" />}
                                 </div>
                              </Cell>
                              {entry.columns.map((column, columnIndex) => {
                                 const steps = [...line.row.steps, column.key]
                                 const value = isJsonObject(line.row.item) ? line.row.item[column.key] : undefined
                                 const isProblem = problemKeys.has(stepsKey(steps)) || ringed.has(`${line.key}|${column.key}`)
                                 const input = column.type === 'boolean' ? (
                                    <div className="flex justify-center">
                                       <Checkbox checked={value === true} ariaLabel={column.key} onChange={checked => onWrite(steps, String(checked))} />
                                    </div>
                                 ) : (
                                    <ValueInput
                                       field={column}
                                       value={value}
                                       steps={steps}
                                       id={sampleInputId(sample.id, steps)}
                                       isProblem={isProblem}
                                       locale={locale}
                                       tools={tools}
                                       onWrite={onWrite}
                                       compact
                                       revertsInvalid
                                       onEnter={columnIndex === 0 && column.type === 'string' ? () => addBelow(line) : undefined}
                                    />
                                 )
                                 if (columnIndex > 0) return <Cell key={column.key} className={COLUMN_MIN_WIDTH[column.type] ?? 'min-w-[96px]'}>{input}</Cell>
                                 return (
                                    <Cell key={column.key} className="min-w-[150px]">
                                       <div className="flex items-center" style={{ paddingLeft: Math.min(line.row.depth, TREE_INDENT_DEPTH_CAP) * 12 }}>
                                          {line.row.childCount > 0 ? (
                                             <button
                                                type="button"
                                                title={isFolded ? t.typstTreeUnfold : t.typstTreeFold}
                                                aria-label={isFolded ? t.typstTreeUnfold : t.typstTreeFold}
                                                aria-expanded={!isFolded}
                                                onClick={() => toggleFold(line)}
                                                className="inline-flex h-[22px] w-[18px] shrink-0 cursor-pointer items-center justify-center rounded text-muted hover:bg-hover hover:text-text"
                                             >
                                                {isFolded ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
                                             </button>
                                          ) : (
                                             <span className="w-[18px] shrink-0" />
                                          )}
                                          <div className="min-w-[110px] flex-1">{input}</div>
                                          {isFolded && <span className="ml-1.5 shrink-0 rounded bg-control px-[5px] font-mono text-[10.5px] leading-4 text-muted">{`+${line.descendants}`}</span>}
                                       </div>
                                    </Cell>
                                 )
                              })}
                              {drills.map(drill => (
                                 <Cell key={drill.key}>
                                    <DrillButton field={drill} item={line.row.item} isOpen={openDrills.has(`${line.key}|${drill.key}`)} onToggle={() => toggleDrill(`${line.key}|${drill.key}`)} />
                                 </Cell>
                              ))}
                              <Cell className="w-[96px]">
                                 <div className={`flex items-center justify-end gap-px ${isSelected ? 'opacity-100' : 'opacity-0 focus-within:opacity-100 group-hover:opacity-100'}`}>
                                    <button type="button" className={ACTION_CLASS} title={`${t.typstTreeOutdentAction} (Shift+Tab)`} aria-label={t.typstTreeOutdentAction} disabled={outdentRefusal !== null} onClick={() => relocate('outdent', line, false)}>
                                       <IndentDecrease size={13} />
                                    </button>
                                    <button type="button" className={ACTION_CLASS} title={`${t.typstTreeIndentAction} (Tab)`} aria-label={t.typstTreeIndentAction} disabled={indentRefusal !== null} onClick={() => relocate('indent', line, false)}>
                                       <IndentIncrease size={13} />
                                    </button>
                                    <button type="button" className={ACTION_CLASS} title={t.typstTreeAddSub} aria-label={t.typstTreeAddSub} onClick={() => addSub(line)}>
                                       <CornerDownRight size={13} />
                                    </button>
                                    <button
                                       type="button"
                                       className={ACTION_CLASS}
                                       title={t.typstTreeRowMenu}
                                       aria-label={t.typstTreeRowMenu}
                                       aria-haspopup="menu"
                                       aria-expanded={menu?.key === line.key}
                                       onPointerDown={event => event.stopPropagation()}
                                       onClick={event => openMenu(event, line)}
                                    >
                                       <Ellipsis size={14} />
                                    </button>
                                 </div>
                              </Cell>
                           </tr>
                           {drills.filter(drill => openDrills.has(`${line.key}|${drill.key}`)).map(drill => (
                              <tr key={drill.key}>
                                 <td colSpan={columnCount} className="border-b border-border/55 bg-control/30 py-1.5 pl-6 pr-2">
                                    <SampleGrid
                                       entry={drillEntry(entry, line.row.steps, drill, line.row.item)}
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
                     )
                  })}
               </tbody>
            </table>
         </div>
         <Button variant="ghost" size="sm" className="mt-1" onClick={addLast}>
            <Plus size={13} />{t.typstDataAddItem}
         </Button>
         {menu !== null && menuLine !== undefined && (
            <ContextMenu position={{ x: menu.x, y: menu.y }} entries={menuEntries(menuLine)} onClose={() => setMenu(null)} />
         )}
      </div>
   )
}

/** The width of the number cells: the widest number of the tree, between the limits, so the column stays put while lines
 *  fold. */
function numberCellWidth(rows: readonly SampleTreeRow[]): number {
   const widest = rows.reduce((width, row) => {
      const warning = row.depth >= TREE_DEEP_WARNING_LEVEL ? NUMBER_WARNING_PX : 0
      return Math.max(width, NUMBER_CELL_FIXED_PX + row.outline.length * NUMBER_CHARACTER_PX + warning)
   }, 0)
   return Math.min(NUMBER_CELL_MAX_PX, Math.max(NUMBER_CELL_MIN_PX, Math.ceil(widest)))
}

/** A table cell of an item's line. */
function Cell({ className = '', children }: { className?: string; children: ReactNode }) {
   return <td className={`border-b border-border/55 px-1 py-[2px] align-middle ${className}`}>{children}</td>
}
