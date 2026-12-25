/*
 * The Data panel's field rows, with everything that moves them: the pointer drag (a line or a ring in the list,
 * the lifted copy over the app, a chip on a text outside the panel), Alt+Up and Alt+Down on the row or the open
 * field, and the right-click menu. A move is one undo step; a move to another parent says where the field went
 * and what followed it, and the row lands with a short tint.
 */

// -- React Imports --
import { useEffect, useRef, useState } from 'react'
import type { Dispatch, KeyboardEvent, RefObject, SetStateAction } from 'react'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'
import { useToast } from '../../contexts/ToastContext'
import { useTypstEditing } from '../../contexts/TypstEditingContext'

// -- Lib Imports --
import { isPathAtOrUnder, replacePathPrefix } from '../../lib/typst/model/dataPath'
import { fieldUsages } from '../../lib/typst/model/pressFieldOperations'
import { planFieldMove } from '../../lib/typst/model/pressFieldMoves'
import { pressLocaleOf } from '../../lib/typst/model/pressFormat'
import { itemCountLabel } from '../../lib/typst/press/dataLabels'
import { messageText, movedMessage, usageCounts } from '../../lib/typst/press/fieldMoveText'
import { displayValueAt, itemCountAt } from '../../lib/typst/press/sampleValues'

// -- Hook Imports --
import { usePressActions } from '../../hooks/usePressActions'
import { useFieldRowDrag } from './useFieldRowDrag'

// -- Component Imports --
import { ContextMenu } from '../../molecules/ContextMenu'
import { FieldDragOverlay } from './FieldDragOverlay'
import { FieldDropMarks } from './FieldDropMarks'
import { FieldEditor } from './FieldEditor'
import { FieldRow } from './FieldRow'
import { fieldRowMenuEntries } from './fieldRowMenuEntries'

// -- Type Imports --
import type { FieldMovePlan } from '../../lib/typst/model/pressFieldMoves'
import type { DataPath } from '../../lib/typst/model/types'
import type { DataFieldRow } from '../../lib/typst/press/dataPanelRows'
import type { FieldRowDragEnd } from './useFieldRowDrag'

// -- Style Imports --
import './dataPanel.css'

// How long a moved row keeps its landing tint.
const LANDED_MS = 1400

interface FieldListProps {
   rows:        DataFieldRow[]
   required:    ReadonlyMap<DataPath, boolean>
   /** The fields a schema has just added. */
   added:       ReadonlySet<DataPath>
   expanded:    DataPath | null
   setExpanded: Dispatch<SetStateAction<DataPath | null>>
   collapsed:   ReadonlySet<DataPath>
   setCollapsed: Dispatch<SetStateAction<ReadonlySet<DataPath>>>
   isSearching: boolean
   /** The panel's scrolling body: the drag scrolls it near its edges and moves fields only over it. */
   scrollRef:   RefObject<HTMLDivElement | null>
   onToggleCollapse: (path: DataPath) => void
   onRequestDelete:  (path: DataPath) => void
}

export function FieldList({
   rows, required, added, expanded, setExpanded, collapsed, setCollapsed, isSearching, scrollRef, onToggleCollapse, onRequestDelete,
}: FieldListProps) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const actions = usePressActions()
   const { showToast } = useToast()
   const listRef = useRef<HTMLDivElement>(null)
   const [landed, setLanded] = useState<{ path: DataPath; stamp: number } | null>(null)
   const [menu, setMenu] = useState<{ path: DataPath; x: number; y: number } | null>(null)

   const { document } = editing
   const press = document.press
   const samples = press?.samples ?? []
   const locale = pressLocaleOf(document.styles)

   function refold(sprung: readonly DataPath[], landedPath: DataPath | null): void {
      const folding = sprung.filter(path => landedPath === null || !isPathAtOrUnder(landedPath, path))
      if (folding.length === 0) return
      setCollapsed(current => new Set([...current, ...folding]))
   }

   function land(path: DataPath): void {
      setLanded(current => ({ path, stamp: (current?.stamp ?? 0) + 1 }))
   }

   // A landed row keeps its tint for a moment, and the keyboard stays on it where it was rebuilt.
   useEffect(() => {
      if (landed === null) return
      const rowElements = listRef.current?.querySelectorAll<HTMLElement>('[data-field-row]') ?? []
      Array.from(rowElements).find(element => element.getAttribute('data-field-row') === landed.path)?.focus({ preventScroll: true })
      const timer = window.setTimeout(() => setLanded(null), LANDED_MS)
      return () => window.clearTimeout(timer)
   }, [landed])

   /** Runs a planned move in one undo step, then follows the field to its new path. */
   function commitMove(plan: FieldMovePlan, sprung: readonly DataPath[] = []): void {
      if (plan.problem !== null || plan.isNoop) return
      const uses = usageCounts(fieldUsages(document, plan.path))
      actions.moveField(plan.path, plan.parentPath, plan.dropIndex)
      const { path, newPath } = plan
      if (newPath !== path) {
         setExpanded(current => current === null ? null : replacePathPrefix(current, path, newPath))
         setCollapsed(current => new Set([...current].map(entry => replacePathPrefix(entry, path, newPath))))
         showToast(movedMessage(plan, uses, t), { type: 'success' })
      }
      refold(sprung, newPath)
      land(newPath)
   }

   function handleDragEnd(end: FieldRowDragEnd): void {
      if (end.kind === 'move') {
         commitMove(end.plan, end.sprung)
         return
      }
      refold(end.sprung, null)
      if (end.kind === 'refused' && end.message !== null) showToast(messageText(end.message), { type: 'warning' })
   }

   const rowDrag = useFieldRowDrag({
      document,
      isSearching,
      listRef,
      scrollRef,
      onSpringOpen: path => setCollapsed(current => {
         const next = new Set(current)
         next.delete(path)
         return next
      }),
      onEnd: handleDragEnd,
   })
   const { drag } = rowDrag

   /** Alt+Up and Alt+Down: one place among its siblings. */
   function nudge(row: DataFieldRow, direction: -1 | 1): void {
      const plan = planFieldMove(document, row.path, row.parentPath, direction < 0 ? row.index - 1 : row.index + 2)
      commitMove(plan)
   }

   function moveTo(path: DataPath, parentPath: DataPath | null, index: number): void {
      const plan = planFieldMove(document, path, parentPath, index)
      if (plan.problem !== null) return
      commitMove(plan)
   }

   function handleKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
      if (!event.altKey || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return
      const target = event.target instanceof Element ? event.target.closest('[data-field-block]')?.getAttribute('data-field-block') ?? null : null
      const row = rows.find(candidate => candidate.path === (target ?? expanded))
      if (row === undefined) return
      event.preventDefault()
      nudge(row, event.key === 'ArrowUp' ? -1 : 1)
   }

   const draggedRow = drag === null ? null : rows.find(row => row.path === drag.path) ?? null
   const menuRow = menu === null ? null : rows.find(row => row.path === menu.path) ?? null

   return (
      <div ref={listRef} className="relative mt-0.5 flex flex-col" onKeyDown={handleKeyDown}>
         {rows.map(row => {
            const isArray = row.field.type === 'array'
            const count = isArray && press !== undefined ? itemCountAt(samples.find(sample => sample.id === press.activeSample)?.json ?? '{}', row.path) : 0
            const value = isArray ? itemCountLabel(count, t) : row.isContainer ? '' : press === undefined ? '' : displayValueAt(press, locale, row.path)
            const mark = drag?.isOverPanel ? drag.mark : null
            const dropInto = mark !== null && mark.kind === 'into' && mark.rowPath === row.path ? { newPath: mark.newPath, isRefused: mark.isRefused } : null
            return (
               <div key={row.path} data-field-block={row.path}>
                  <FieldRow
                     row={row}
                     value={value}
                     isOptional={required.get(row.path) === false}
                     isAdded={added.has(row.path)}
                     isExpanded={expanded === row.path}
                     isCollapsed={collapsed.has(row.path)}
                     isDragging={drag?.path === row.path}
                     isSearching={isSearching}
                     landedStamp={landed?.path === row.path ? landed.stamp : null}
                     dropInto={dropInto}
                     onToggleCollapse={() => onToggleCollapse(row.path)}
                     onToggleExpand={() => {
                        if (rowDrag.takeDragClick()) return
                        setExpanded(current => current === row.path ? null : row.path)
                     }}
                     onPointerDown={event => rowDrag.beginDrag(row, event)}
                     onContextMenu={event => {
                        event.preventDefault()
                        setMenu({ path: row.path, x: event.clientX, y: event.clientY })
                     }}
                  />
                  {expanded === row.path && (
                     <FieldEditor
                        key={row.path}
                        path={row.path}
                        field={row.field}
                        isRequired={required.get(row.path) ?? true}
                        example={press === undefined || row.isContainer ? '' : displayValueAt(press, locale, row.path)}
                        onRenamed={setExpanded}
                        onDelete={() => onRequestDelete(row.path)}
                     />
                  )}
               </div>
            )
         })}

         {drag !== null && drag.isOverPanel && <FieldDropMarks drag={drag} />}
         {drag !== null && draggedRow !== null && <FieldDragOverlay drag={drag} name={draggedRow.field.key} type={draggedRow.field.type} />}

         {menu !== null && menuRow !== null && (
            <ContextMenu
               position={{ x: menu.x, y: menu.y }}
               onClose={() => setMenu(null)}
               className="min-w-[240px]"
               entries={fieldRowMenuEntries({
                  document,
                  row:      menuRow,
                  t,
                  onNudge:  direction => nudge(menuRow, direction),
                  onMoveTo: (parentPath, index) => moveTo(menuRow.path, parentPath, index),
                  onDelete: () => onRequestDelete(menuRow.path),
               })}
            />
         )}
      </div>
   )
}
