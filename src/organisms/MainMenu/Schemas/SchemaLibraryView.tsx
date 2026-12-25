/*
 * The schemas of the Binder as cards, or what a schema is while there is none. Renaming, duplicating and deleting are
 * done here, never on a schema that is open: the editor takes the page's place.
 */

// -- React Imports --
import { useState } from 'react'

// -- Library Imports --
import { FileJson, Plus, TableProperties } from 'lucide-react'

// -- Atom Imports --
import { Button } from '../../../atoms/Button'

// -- Molecule Imports --
import { ConfirmDialog } from '../../../molecules/ConfirmDialog'
import { PromptDialog } from '../../../molecules/PromptDialog'

// -- Context Imports --
import { useLang } from '../../../contexts/LangContext'

// -- Utils Imports --
import { fillCounted } from '../../../lib/errors'
import { isBehind, matchingSchemas } from '../../../lib/typst/schemas/schemaLibrary'

// -- Component Imports --
import { SchemaListFailure } from '../../../molecules/SchemaListFailure'
import { SectionContent, SectionStrip, StripSearch } from '../SectionParts'
import { SchemaCard } from './SchemaCard'

// -- Type Imports --
import type { SchemaLibrary } from '../../../hooks/useSchemaLibrary'
import type { SchemaRecord } from '../../../lib/schemaRecord'

const GRID_STYLE = { gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))' }

interface SchemaLibraryViewProps {
   library:    SchemaLibrary
   onOpen:     (schema: SchemaRecord) => void
   onNew:      () => void
   onReadJson: () => void
   onReview:   (schema: SchemaRecord) => void
}

export function SchemaLibraryView({ library, onOpen, onNew, onReadJson, onReview }: SchemaLibraryViewProps) {
   const { t } = useLang()
   const [query, setQuery] = useState('')
   const [renamed, setRenamed] = useState<SchemaRecord | null>(null)
   const [deleted, setDeleted] = useState<SchemaRecord | null>(null)
   const followerCount = (schema: SchemaRecord): number => library.followers.get(schema.id)?.length ?? 0
   const matches = matchingSchemas(library.schemas, query)
   const isEmpty = library.schemas.length === 0

   return (
      <>
         <SectionStrip>{!isEmpty && <StripSearch value={query} onChange={setQuery} placeholder={t.schemasSearch} />}</SectionStrip>
         <SectionContent>
            {library.isLoading ? null : isEmpty && library.hasFailed ? <SchemaListFailure onRetry={library.refresh} /> : isEmpty ? <EmptyLibrary onNew={onNew} onReadJson={onReadJson} /> : (
               <>
                  <p className="mb-4 max-w-[680px] text-[12.5px] text-muted">{t.schemasIntro}</p>
                  <div className="grid gap-3" style={GRID_STYLE}>
                     {matches.map(match => (
                        <SchemaCard
                           key={match.schema.id}
                           match={match}
                           followerCount={followerCount(match.schema)}
                           behindCount={(library.followers.get(match.schema.id) ?? []).filter(follower => isBehind(follower, match.schema)).length}
                           onOpen={() => onOpen(match.schema)}
                           onRename={() => setRenamed(match.schema)}
                           onDuplicate={() => void library.duplicate(match.schema)}
                           onDelete={() => setDeleted(match.schema)}
                           onReview={() => onReview(match.schema)}
                        />
                     ))}
                  </div>
                  {matches.length === 0 && <p className="p-10 text-center text-xs text-muted">{t.schemasNoResults}</p>}
               </>
            )}
         </SectionContent>

         {renamed !== null && (
            <PromptDialog
               title={t.schemaRenameTitle}
               label={t.schemaName}
               initialValue={renamed.name}
               confirmLabel={t.schemaRenameConfirm}
               cancelLabel={t.binderUnsavedCancel}
               problemOf={name => (library.isNameTaken(name, renamed.id) ? t.schemaNameTaken : null)}
               onConfirm={name => { setRenamed(null); void library.rename(renamed, name) }}
               onCancel={() => setRenamed(null)}
            />
         )}
         {deleted !== null && (
            <ConfirmDialog
               title={t.schemaDeleteTitle.replace('{name}', () => (deleted.name === '' ? t.schemaNew : deleted.name))}
               message={followerCount(deleted) === 0 ? t.schemaDeleteNone : fillCounted(followerCount(deleted), t.schemaDeleteOne, t.schemaDeleteMany, {})}
               confirmLabel={t.schemaDeleteConfirm}
               cancelLabel={t.binderUnsavedCancel}
               danger
               onConfirm={() => { setDeleted(null); void library.remove(deleted) }}
               onCancel={() => setDeleted(null)}
            />
         )}
      </>
   )
}

function EmptyLibrary({ onNew, onReadJson }: { onNew: () => void; onReadJson: () => void }) {
   const { t } = useLang()
   return (
      <div className="mx-auto mt-[70px] flex max-w-[470px] flex-col items-center gap-2.5 px-3.5 text-center text-[12.5px] leading-[19px]">
         <TableProperties size={24} className="text-faint" />
         <b className="font-semibold text-text">{t.schemasEmptyTitle}</b>
         <span className="text-muted">{t.schemasEmptyText}</span>
         <div className="mt-1 flex flex-col gap-1.5">
            <Button size="sm" onClick={onNew}><Plus size={13} />{t.schemaNew}</Button>
            <Button size="sm" variant="ghost" onClick={onReadJson}><FileJson size={13} />{t.typstDataReadFromJson}</Button>
         </div>
      </div>
   )
}
