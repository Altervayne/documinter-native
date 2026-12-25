/*
 * The page of an open schema: the strip, what the last save did, and the view its draft is edited in. The draft, its
 * undo and its saves are the session's; this page only draws them and asks before a version is saved.
 */

// -- React Imports --
import { useState } from 'react'

// -- Utils Imports --
import { pressOf } from '../../lib/typst/model/pressLayer'
import { unsavedChanges } from '../../lib/typst/schemas/saveVersion'
import { highestUses, isBehind } from '../../lib/typst/schemas/schemaLibrary'

// -- Molecule Imports --
import { createMapStage } from '../../molecules/SchemaMapStage/mapStage'

// -- Component Imports --
import { CasesView } from './CasesView'
import { EditorStrip } from './EditorStrip'
import { MapView } from './MapView'
import { SavedNotice } from './SavedNotice'
import { SaveVersionDialog } from './SaveVersionDialog'
import { WrittenView } from './WrittenView'

// -- Type Imports --
import type { OpenSchema, SchemaSession } from '../../lib/schemaSession'
import type { SchemaFollower } from '../../lib/typst/schemas/schemaLibrary'

interface SchemaEditorProps {
   session:     SchemaSession
   open:        OpenSchema
   followers:   readonly SchemaFollower[]
   /** Whether another schema of the Binder has this name. */
   isNameTaken: (name: string) => boolean
   onReadJson:  () => void
   /** Opens the review of the documents behind this schema. */
   onReview:    () => void
}

export function SchemaEditor({ session, open, followers, isNameTaken, onReadJson, onReview }: SchemaEditorProps) {
   const { record, draft } = open
   const [isSaving, setIsSaving] = useState(false)
   const [savedVersion, setSavedVersion] = useState<number | null>(null)
   const layer = pressOf(draft.document)
   const sample = layer.samples.find(({ id }) => id === layer.activeSample) ?? layer.samples[0] ?? null
   const press = sample === null ? layer : { ...layer, activeSample: sample.id }
   const changes = unsavedChanges(record)
   const canSave = record.draft.length > 0 && (record.version === 0 || changes.length > 0)
   const { view } = record
   const [stage] = useState(createMapStage)
   const uses = highestUses(followers)
   // The field being looked at goes from one view to the other. An undo lets go of it.
   const [selection, setSelection] = useState<{ id: string; replaced: number } | null>(null)
   const selectedId = selection !== null && selection.replaced === open.replaced ? selection.id : null
   const select = (id: string | null): void => {
      const replaced = session.getOpen()?.replaced ?? open.replaced
      setSelection(current => (id === null ? null : current?.id === id && current.replaced === replaced ? current : { id, replaced }))
   }

   return (
      <div data-schema-editor={record.id} className="flex min-h-0 flex-1 flex-col bg-panel">
         <EditorStrip
            schema={record}
            sample={sample}
            changes={changes}
            followers={followers}
            canSave={canSave}
            isNameTaken={isNameTaken}
            view={view}
            onView={session.setView}
            onRename={session.setName}
            onShowSample={session.showSample}
            onBack={() => void session.close()}
            onSave={() => setIsSaving(true)}
         />
         {savedVersion !== null && (
            <SavedNotice
               version={savedVersion}
               behindCount={followers.filter(follower => isBehind(follower, record)).length}
               onClose={() => setSavedVersion(null)}
               onReview={onReview}
            />
         )}
         {view === 'cases'
            ? <CasesView session={session} open={open} press={layer} changes={changes} uses={uses} selectedId={selectedId} onSelect={select} onReadJson={onReadJson} />
            : view === 'map'
            ? <MapView session={session} open={open} stage={stage} press={press} changes={changes} uses={uses} selectedId={selectedId} onSelect={select} onReadJson={onReadJson} />
            : <WrittenView session={session} open={open} press={press} changes={changes} uses={uses} selectedId={selectedId} onSelect={select} onReadJson={onReadJson} />}
         {isSaving && (
            <SaveVersionDialog
               schema={record}
               isNameTaken={isNameTaken}
               onCancel={() => setIsSaving(false)}
               onSave={async (name, renumbered) => {
                  const outcome = await session.saveVersion(name, renumbered)
                  if (outcome === 'saved') {
                     setIsSaving(false)
                     setSavedVersion(session.getOpen()?.record.version ?? null)
                  }
                  return outcome
               }}
            />
         )}
      </div>
   )
}
