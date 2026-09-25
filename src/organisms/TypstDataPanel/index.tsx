/*
 * The Data panel of a Typst document: the fields the data holds, each with its type and the active sample's
 * value, one opened in place for its settings; then the named sample sets, the one the page shows tagged. A
 * field row drags onto a text as a chip (an array onto a table row, to repeat it) and onto a sibling to
 * reorder. A document with no field shows how to start: add a field, or read the fields from a JSON file.
 */

// -- React Imports --
import { useState } from 'react'
import type { DragEvent, MouseEvent } from 'react'

// -- Icon Imports --
import { Plus, Search } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'
import { useTypstEditing } from '../../contexts/TypstEditingContext'
import { useSampleWindow } from '../../contexts/SampleWindowContext'
import { FIELD_ARRAY_DRAG_TYPE, FIELD_CHIP_DRAG_TYPE, FIELD_CONTAINER_DRAG_TYPE } from '../../contexts/FieldChipContext'
import { useToast } from '../../contexts/ToastContext'

// -- Lib Imports --
import { fieldAt } from '../../lib/typst/model/dataPath'
import { newFieldPath } from '../../lib/typst/model/pressFieldSeeding'
import { resolveFields } from '../../lib/typst/model/pressData'
import { holdsFields } from '../../lib/typst/model/pressFields'
import { pressLocaleOf } from '../../lib/typst/model/pressFormat'
import { isChipPath } from '../../lib/typst/model/pressScope'
import { dataFieldRows, fieldCount } from '../../lib/typst/press/dataPanelRows'
import { itemCountLabel, placeName } from '../../lib/typst/press/dataLabels'
import { fieldUses } from '../../lib/typst/press/fieldUses'
import { countedArrayOf, displayValueAt, itemCountAt, missingValueCount } from '../../lib/typst/press/sampleValues'
import { findNode } from '../../lib/typst/model/nodeIndex'

// -- Hook Imports --
import { usePressActions } from '../../hooks/usePressActions'

// -- Component Imports --
import { Button } from '../../atoms/Button'
import { ConfirmDialog } from '../../molecules/ConfirmDialog'
import { ContextMenu } from '../../molecules/ContextMenu'
import { PromptDialog } from '../../molecules/PromptDialog'
import { DataEmptyState } from './DataEmptyState'
import { FieldEditor } from './FieldEditor'
import { FieldRow } from './FieldRow'
import { SampleRow } from './SampleRow'

// -- Type Imports --
import type { ResolvedField } from '../../lib/typst/model/pressData'
import type { DataPath, SampleId } from '../../lib/typst/model/types'

// #############
// # CONSTANTS #
// #############

/** Past this many fields, a search field sits above the list. */
const SEARCH_THRESHOLD = 12

// ###########
// # HELPERS #
// ###########

function requiredByPath(fields: readonly ResolvedField[], into = new Map<DataPath, boolean>()): Map<DataPath, boolean> {
   for (const resolved of fields) {
      into.set(resolved.path, resolved.required)
      if (resolved.fields !== undefined) requiredByPath(resolved.fields, into)
   }
   return into
}

// #############
// # COMPONENT #
// #############

export function TypstDataPanel() {
   const { t } = useLang()
   const editing = useTypstEditing()
   const actions = usePressActions()
   const sampleWindow = useSampleWindow()
   const { showToast } = useToast()
   const [expanded, setExpanded] = useState<DataPath | null>(null)
   const [collapsed, setCollapsed] = useState<ReadonlySet<DataPath>>(new Set())
   const [search, setSearch] = useState('')
   const [dragging, setDragging] = useState<DataPath | null>(null)
   const [pendingDelete, setPendingDelete] = useState<DataPath | null>(null)
   const [isReading, setIsReading] = useState(false)
   const [sampleMenu, setSampleMenu] = useState<{ sampleId: SampleId; x: number; y: number } | null>(null)
   const [renaming, setRenaming] = useState<SampleId | null>(null)

   const { document } = editing
   const press = document.press
   const fields = press?.fields ?? []
   const samples = press?.samples ?? []
   const locale = pressLocaleOf(document.styles)

   async function readFile(withFields: boolean): Promise<void> {
      setIsReading(true)
      try {
         const result = await actions.importSampleFile(withFields)
         if (result === 'refused') showToast(t.typstDataImportFailed, { type: 'error' })
         else if (result !== null && !withFields) sampleWindow.open(result, { problemsOpen: true })
      } finally {
         setIsReading(false)
      }
   }

   if (fields.length === 0 && samples.length === 0) {
      return (
         <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
            <DataEmptyState
               isReading={isReading}
               onAddField={() => setExpanded(actions.addField(null))}
               onReadJson={() => void readFile(true)}
            />
         </div>
      )
   }

   const rows = dataFieldRows(fields, collapsed, search)
   const required = press === undefined ? new Map<DataPath, boolean>() : requiredByPath(resolveFields(press))
   const countedArray = countedArrayOf(fields)
   const expandedField = expanded === null ? null : fieldAt(fields, expanded)

   function addField(): void {
      // Beside the field whose settings are open, or inside it when it holds fields.
      const parentPath = expanded === null || expandedField === null ? null
         : holdsFields(expandedField) ? expanded
         : rows.find(row => row.path === expanded)?.parentPath ?? null
      const key = actions.addField(parentPath)
      setExpanded(newFieldPath(document, parentPath, key))
   }

   function requestDelete(path: DataPath): void {
      const uses = fieldUses(document, path)
      if (uses.places.length === 0 && uses.rules.length === 0) {
         actions.deleteField(path)
         setExpanded(null)
      } else {
         setPendingDelete(path)
      }
   }

   function toggleCollapse(path: DataPath): void {
      setCollapsed(current => {
         const next = new Set(current)
         if (next.has(path)) next.delete(path)
         else next.add(path)
         return next
      })
   }

   function handleDragStart(event: DragEvent<HTMLDivElement>, path: DataPath, isArray: boolean): void {
      setDragging(path)
      event.dataTransfer.effectAllowed = 'copyMove'
      event.dataTransfer.setData(isChipPath(press, path) ? FIELD_CHIP_DRAG_TYPE : FIELD_CONTAINER_DRAG_TYPE, path)
      if (isArray) event.dataTransfer.setData(FIELD_ARRAY_DRAG_TYPE, path)
      event.dataTransfer.setData('text/plain', `{${path}}`)
   }

   function siblingDropTarget(parentPath: DataPath | null, path: DataPath): boolean {
      if (dragging === null || dragging === path) return false
      return rows.find(row => row.path === dragging)?.parentPath === parentPath
   }

   return (
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-2 pb-3 pt-1.5">
         {fieldCount(fields) > SEARCH_THRESHOLD && (
            <label className="mb-1.5 mt-0.5 flex h-[30px] items-center gap-1.5 rounded-md border border-border bg-el px-2 text-muted focus-within:border-accent/60">
               <Search size={14} className="shrink-0" />
               <input
                  type="text"
                  value={search}
                  placeholder={t.typstDataSearch}
                  aria-label={t.typstDataSearch}
                  spellCheck={false}
                  autoComplete="off"
                  onChange={event => setSearch(event.target.value)}
                  className="min-w-0 flex-1 bg-transparent text-xs text-text outline-none placeholder:text-muted/70"
               />
            </label>
         )}

         <SectionHead label={t.typstDataFields} actionLabel={t.typstDataAddField} onAction={addField} />
         <div className="mt-0.5 flex flex-col">
            {rows.map(row => {
               const isArray = row.field.type === 'array'
               const count = isArray && press !== undefined ? itemCountAt(samples.find(sample => sample.id === press.activeSample)?.json ?? '{}', row.path) : 0
               const value = isArray ? itemCountLabel(count, t) : row.isContainer ? '' : press === undefined ? '' : displayValueAt(press, locale, row.path)
               return (
                  <div key={row.path}>
                     <FieldRow
                        row={row}
                        value={value}
                        isOptional={required.get(row.path) === false}
                        isExpanded={expanded === row.path}
                        isCollapsed={collapsed.has(row.path)}
                        isDragging={dragging === row.path}
                        onToggleCollapse={() => toggleCollapse(row.path)}
                        onToggleExpand={() => setExpanded(current => current === row.path ? null : row.path)}
                        onDragStart={event => handleDragStart(event, row.path, isArray)}
                        onDragEnd={() => setDragging(null)}
                        onDragOver={event => {
                           if (!siblingDropTarget(row.parentPath, row.path)) return
                           event.preventDefault()
                           event.dataTransfer.dropEffect = 'move'
                        }}
                        onDrop={event => {
                           if (dragging === null || !siblingDropTarget(row.parentPath, row.path)) return
                           event.preventDefault()
                           actions.moveField(dragging, row.index)
                           setDragging(null)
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
                           onDelete={() => requestDelete(row.path)}
                        />
                     )}
                  </div>
               )
            })}
         </div>

         <div className="h-2.5" />
         <SectionHead label={t.typstDataSamples} actionLabel={t.typstDataAddSample} onAction={() => sampleWindow.open(actions.newSample())} />
         <div className="mt-0.5 flex flex-col">
            {samples.map(sample => (
               <SampleRow
                  key={sample.id}
                  name={sample.name}
                  countText={countedArray === null ? '' : itemCountLabel(itemCountAt(sample.json, countedArray), t)}
                  isActive={press?.activeSample === sample.id}
                  missing={press === undefined ? 0 : missingValueCount(press, sample.json)}
                  onShow={() => actions.showSample(sample.id)}
                  onOpen={() => sampleWindow.open(sample.id)}
                  onContextMenu={(event: MouseEvent<HTMLDivElement>) => {
                     event.preventDefault()
                     setSampleMenu({ sampleId: sample.id, x: event.clientX, y: event.clientY })
                  }}
               />
            ))}
         </div>

         {sampleMenu !== null && (
            <ContextMenu
               position={{ x: sampleMenu.x, y: sampleMenu.y }}
               onClose={() => setSampleMenu(null)}
               entries={[
                  { label: t.typstDataSampleRename,    onSelect: () => setRenaming(sampleMenu.sampleId) },
                  { label: t.typstDataSampleDuplicate, onSelect: () => { actions.duplicateSample(sampleMenu.sampleId) } },
                  { label: t.typstDataExport,          onSelect: () => void actions.exportSampleFile(sampleMenu.sampleId) },
                  { type: 'separator' },
                  { label: t.typstDataSampleDelete, danger: true, disabled: samples.length <= 1, onSelect: () => actions.deleteSample(sampleMenu.sampleId) },
               ]}
            />
         )}

         {renaming !== null && (
            <PromptDialog
               title={t.typstDataSampleRename.replace(/\.+$/, '')}
               label={t.typstDataSampleNamePrompt}
               initialValue={samples.find(sample => sample.id === renaming)?.name ?? ''}
               confirmLabel={t.typstDataSampleRename.replace(/\.+$/, '')}
               cancelLabel={t.binderUnsavedCancel}
               onConfirm={name => { actions.renameSample(renaming, name); setRenaming(null) }}
               onCancel={() => setRenaming(null)}
            />
         )}

         {pendingDelete !== null && (
            <DeleteFieldDialog
               path={pendingDelete}
               onConfirm={() => {
                  actions.deleteField(pendingDelete)
                  setPendingDelete(null)
                  setExpanded(null)
               }}
               onCancel={() => setPendingDelete(null)}
            />
         )}
      </div>
   )
}

// #########
// # PARTS #
// #########

function SectionHead({ label, actionLabel, onAction }: { label: string; actionLabel: string; onAction: () => void }) {
   return (
      <div className="flex items-center justify-between gap-2 px-1 pb-1 pt-1.5">
         <span className="text-[0.6rem] font-semibold uppercase tracking-wider text-muted/60">{label}</span>
         <Button variant="ghost" size="sm" className="px-2 py-0.5" onClick={onAction}><Plus size={13} />{actionLabel}</Button>
      </div>
   )
}

/** Asks before deleting a field that prints somewhere or that a rule reads, naming where. */
function DeleteFieldDialog({ path, onConfirm, onCancel }: { path: DataPath; onConfirm: () => void; onCancel: () => void }) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const uses = fieldUses(editing.document, path)
   const nameOf = (nodeId: string): string => {
      const node = findNode(editing.document, nodeId)?.node
      return node === undefined ? '' : placeName(node, t)
   }
   const places = uses.places.map(nameOf).join(', ')
   const rules = uses.rules.map(target => nameOf(target.nodeId)).join(', ')
   const lines: string[] = []
   if (uses.places.length > 0) lines.push(t.typstDataDeleteBody.replace('{count}', String(uses.places.length)).replace('{places}', () => places))
   if (uses.rules.length === 1) lines.push(t.typstDataDeleteRuleLine.replace('{places}', () => rules))
   if (uses.rules.length > 1) lines.push(t.typstDataDeleteRulesLine.replace('{count}', String(uses.rules.length)).replace('{places}', () => rules))
   return (
      <ConfirmDialog
         title={t.typstDataDeleteTitle.replace('{name}', () => path)}
         message={lines.join(' ')}
         confirmLabel={t.typstDataDeleteField}
         cancelLabel={t.binderUnsavedCancel}
         danger
         onConfirm={onConfirm}
         onCancel={onCancel}
      />
   )
}
