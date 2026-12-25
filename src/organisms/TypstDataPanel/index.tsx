/*
 * The Data panel of a Typst document: the fields the data holds, each with its type and the active sample's
 * value, one opened in place for its settings; then the named sample sets, the one the page shows tagged. A
 * field row drags within the list to move the field (FieldList.tsx), onto a text as a chip and, for an array,
 * onto a table row to repeat it. A document with no field shows how to start: add a field, take those of a
 * schema, or read them from a JSON file. Samples left after the last field is deleted stay listed under it, since they hold data. Under
 * the samples, the sample images every sample names (Import..., or image files dropped on the panel).
 */

// -- React Imports --
import { useEffect, useRef, useState } from 'react'
import type { DragEvent, MouseEvent } from 'react'

// -- Icon Imports --
import { Plus, Search } from 'lucide-react'

// -- Context Imports --
import { useDocumentSchema } from '../../contexts/DocumentSchemaContext'
import { useLang } from '../../contexts/LangContext'
import { useTypstEditing } from '../../contexts/TypstEditingContext'
import { useSampleWindow } from '../../contexts/SampleWindowContext'
import { useToast } from '../../contexts/ToastContext'

// -- Lib Imports --
import { fieldAt } from '../../lib/typst/model/dataPath'
import { newFieldPath } from '../../lib/typst/model/pressFieldSeeding'
import { resolveFields, validateSample } from '../../lib/typst/model/pressData'
import { holdsFields } from '../../lib/typst/model/pressFields'
import { dataFieldRows, fieldCount } from '../../lib/typst/press/dataPanelRows'
import { placeName, sampleCountLabel } from '../../lib/typst/press/dataLabels'
import { sampleTreeProblems } from '../../lib/typst/press/sampleProblems'
import { fieldUses } from '../../lib/typst/press/fieldUses'
import { findNode } from '../../lib/typst/model/nodeIndex'
import { DATA_FOLDS_CHOICE } from '../../lib/panelSettings'

// -- Hook Imports --
import { usePressActions } from '../../hooks/usePressActions'
import { useSampleImageImport } from '../../hooks/useSampleImageImport'
import { useStoredChoice } from '../../hooks/useStoredChoice'

// -- Component Imports --
import { ConfirmDialog } from '../../molecules/ConfirmDialog'
import { ContextMenu } from '../../molecules/ContextMenu'
import { PromptDialog } from '../../molecules/PromptDialog'
import { SaveAsSchemaDialog } from '../SaveAsSchemaDialog'
import { AddFromSchema } from './AddFromSchema'
import { DataEmptyState } from './DataEmptyState'
import { FieldList } from './FieldList'
import { FieldsMenu } from './FieldsMenu'
import { SampleImagesSection } from './SampleImagesSection'
import { SampleRow } from './SampleRow'
import { SchemaLine } from './SchemaLine'
import { SectionHead } from './SectionHead'

// -- Type Imports --
import type { ResolvedField } from '../../lib/typst/model/pressData'
import type { DataPath, SampleId } from '../../lib/typst/model/types'

// #############
// # CONSTANTS #
// #############

/** Past this many fields, a search field sits above the list. */
const SEARCH_THRESHOLD = 12
/** How long the fields a schema added stand out: about as long as the notice that takes them back. */
const ADDED_MS = 6000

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
   const schemaControls = useDocumentSchema()
   const [isSavingSchema, setIsSavingSchema] = useState(false)
   const [isPickingSchema, setIsPickingSchema] = useState(false)
   const [added, setAdded] = useState<ReadonlySet<DataPath>>(new Set())
   const [expanded, setExpanded] = useState<DataPath | null>(null)
   const [collapsed, setCollapsed] = useStoredChoice(DATA_FOLDS_CHOICE)
   const [search, setSearch] = useState('')
   const [pendingDelete, setPendingDelete] = useState<DataPath | null>(null)
   const [isReading, setIsReading] = useState(false)
   const [sampleMenu, setSampleMenu] = useState<{ sampleId: SampleId; x: number; y: number } | null>(null)
   const [renaming, setRenaming] = useState<SampleId | null>(null)
   const [isDroppingFiles, setIsDroppingFiles] = useState(false)
   const imageImport = useSampleImageImport()
   const scrollRef = useRef<HTMLDivElement>(null)

   useEffect(() => {
      if (added.size === 0) return
      const timer = window.setTimeout(() => setAdded(new Set()), ADDED_MS)
      return () => window.clearTimeout(timer)
   }, [added])

   const takesSchema = schemaControls !== null && !schemaControls.isReadOnly
   const pickSchema = takesSchema ? () => setIsPickingSchema(true) : null
   const schemaPicker = takesSchema && isPickingSchema && (
      <AddFromSchema
         controls={schemaControls}
         onAdded={paths => setAdded(new Set(paths))}
         onSaveFields={() => setIsSavingSchema(true)}
         onClose={() => setIsPickingSchema(false)}
      />
   )

   const { document } = editing
   const press = document.press
   const fields = press?.fields ?? []
   const samples = press?.samples ?? []

   async function readFile(withFields: boolean): Promise<void> {
      setIsReading(true)
      const result = await actions.importSampleFile(withFields).finally(() => setIsReading(false))
      if (result === 'refused') showToast(t.typstDataImportFailed, { type: 'error' })
      else if (result !== null && !withFields) sampleWindow.open(result, { problemsOpen: true })
   }

   const emptyState = (
      <DataEmptyState
         isReading={isReading}
         onAddField={() => setExpanded(actions.addField(null))}
         onStartFromSchema={pickSchema}
         onReadJson={() => void readFile(true)}
      />
   )

   if (fields.length === 0 && samples.length === 0) {
      return <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">{emptyState}{schemaPicker}</div>
   }

   const rows = dataFieldRows(fields, collapsed, search)
   const required = press === undefined ? new Map<DataPath, boolean>() : requiredByPath(resolveFields(press))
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
      if (uses.places.length === 0 && uses.rules.length === 0 && uses.bindings.length === 0) {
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

   // Image files dropped anywhere on the panel join the sample images.
   function holdsFiles(event: DragEvent<HTMLDivElement>): boolean {
      return Array.from(event.dataTransfer.types).includes('Files')
   }

   const link = press?.schema

   return (
      <>
      {schemaControls !== null && link !== undefined && fields.length > 0 && (
         // Read again after a save or an undo gives the document another version.
         <SchemaLine key={`${link.id} ${link.revision}`} controls={schemaControls} />
      )}
      <div
         ref={scrollRef}
         className="flex min-h-0 flex-1 flex-col overflow-y-auto px-2 pb-3 pt-1.5"
         onDragOver={event => {
            if (!holdsFiles(event)) return
            event.preventDefault()
            setIsDroppingFiles(true)
         }}
         onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setIsDroppingFiles(false) }}
         onDrop={event => {
            if (!holdsFiles(event)) return
            event.preventDefault()
            setIsDroppingFiles(false)
            void imageImport.importFiles(Array.from(event.dataTransfer.files))
         }}
      >
         {fieldCount(fields) > SEARCH_THRESHOLD && (
            <label className="mb-1.5 mt-0.5 flex h-[30px] shrink-0 items-center gap-1.5 rounded-md border border-border bg-control px-2 text-muted focus-within:border-accent-fill/60">
               <Search size={14} className="shrink-0" />
               <input
                  type="text"
                  value={search}
                  placeholder={t.typstDataSearch}
                  aria-label={t.typstDataSearch}
                  spellCheck={false}
                  autoComplete="off"
                  onChange={event => setSearch(event.target.value)}
                  className="min-w-0 flex-1 bg-transparent text-xs text-text outline-none placeholder:text-faint"
               />
            </label>
         )}

         {fields.length === 0 ? emptyState : (
            <>
               <SectionHead
                  label={t.typstDataFields}
                  actionLabel={t.typstDataAddField}
                  actionIcon={<Plus size={13} />}
                  onAction={addField}
                  menu={
                     <FieldsMenu
                        onSaveAsSchema={takesSchema ? () => setIsSavingSchema(true) : null}
                        onAddFromSchema={pickSchema}
                        onReadJson={() => void readFile(true)}
                     />
                  }
               />
               <FieldList
                  rows={rows}
                  required={required}
                  added={added}
                  expanded={expanded}
                  setExpanded={setExpanded}
                  collapsed={collapsed}
                  setCollapsed={setCollapsed}
                  isSearching={search.trim() !== ''}
                  scrollRef={scrollRef}
                  onToggleCollapse={toggleCollapse}
                  onRequestDelete={requestDelete}
               />
            </>
         )}

         <div className="h-2.5 shrink-0" />
         <SectionHead label={t.typstDataSamples} actionLabel={t.typstDataAddSample} actionIcon={<Plus size={13} />} onAction={() => sampleWindow.open(actions.newSample())} />
         <div className="mt-0.5 flex flex-col">
            {samples.map(sample => {
               const found = press === undefined ? [] : validateSample(press, sample.json)
               return (
                  <SampleRow
                     key={sample.id}
                     name={sample.name}
                     countText={press === undefined ? '' : sampleCountLabel(press, sample.json, t)}
                     isActive={press?.activeSample === sample.id}
                     missing={found.filter(problem => problem.kind === 'missing').length}
                     problems={found.filter(problem => problem.kind === 'type' || problem.kind === 'unknownImage').length}
                     warnings={press === undefined ? 0 : sampleTreeProblems(press, sample.json).length}
                     onShow={() => actions.showSample(sample.id)}
                     onOpen={() => sampleWindow.open(sample.id)}
                     onContextMenu={(event: MouseEvent<HTMLDivElement>) => {
                        event.preventDefault()
                        setSampleMenu({ sampleId: sample.id, x: event.clientX, y: event.clientY })
                     }}
                  />
               )
            })}
         </div>

         <div className="h-2.5 shrink-0" />
         <SampleImagesSection imageImport={imageImport} isDropTarget={isDroppingFiles} />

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

         {isSavingSchema && schemaControls !== null && <SaveAsSchemaDialog controls={schemaControls} onClose={() => setIsSavingSchema(false)} />}
         {schemaPicker}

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
      </>
   )
}

// #########
// # PARTS #
// #########

/** Asks before deleting a field that prints somewhere or that a rule reads, naming where. */
function DeleteFieldDialog({ path, onConfirm, onCancel }: { path: DataPath; onConfirm: () => void; onCancel: () => void }) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const uses = fieldUses(editing.document, path)
   const nameOf = (nodeId: string | null): string => {
      if (nodeId === null) return t.accent
      const node = findNode(editing.document, nodeId)?.node
      return node === undefined ? '' : placeName(node, t)
   }
   const places = uses.places.map(nameOf).join(', ')
   const rules = uses.rules.map(target => nameOf(target.nodeId)).join(', ')
   const bound = [...new Set(uses.bindings)].map(nameOf).join(', ')
   const lines: string[] = []
   if (uses.places.length > 0) lines.push(t.typstDataDeleteBody.replace('{count}', String(uses.places.length)).replace('{places}', () => places))
   if (uses.rules.length === 1) lines.push(t.typstDataDeleteRuleLine.replace('{places}', () => rules))
   if (uses.rules.length > 1) lines.push(t.typstDataDeleteRulesLine.replace('{count}', String(uses.rules.length)).replace('{places}', () => rules))
   if (uses.bindings.length === 1) lines.push(t.typstDataDeleteBindingLine.replace('{places}', () => bound))
   if (uses.bindings.length > 1) lines.push(t.typstDataDeleteBindingsLine.replace('{count}', String(uses.bindings.length)).replace('{places}', () => bound))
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
