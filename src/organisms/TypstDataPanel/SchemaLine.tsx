/*
 * The line above the fields of a document that follows a schema: its name and the version taken, and whether there is a
 * newer one or a difference. Nothing is drawn while the schema is not in the Binder.
 */

// -- React Imports --
import { useState } from 'react'

// -- Icon Imports --
import { ChevronDown, TableProperties } from 'lucide-react'

// -- Atom Imports --
import { Button } from '../../atoms/Button'

// -- Context / Hook Imports --
import { useBinderBackend } from '../../contexts/BinderBackendContext'
import { useLang } from '../../contexts/LangContext'
import { useTypstEditing } from '../../contexts/TypstEditingContext'
import { useBinderSchemas } from '../../hooks/useBinderSchemas'

// -- Utils Imports --
import { fillShown, reportError } from '../../lib/errors'
import { schemaLineState } from '../../lib/typst/schemas/schemaLineState'

// -- Component Imports --
import { SchemaDifferencePopover } from './SchemaDifferencePopover'

// -- Type Imports --
import type { DocumentSchemaControls } from '../../contexts/DocumentSchemaContext'
import type { SchemaRecord } from '../../lib/schemaRecord'
import type { T } from '../../lib/i18n'
import type { SchemaLineState } from '../../lib/typst/schemas/schemaLineState'

function stateWords(state: Exclude<SchemaLineState, { kind: 'newer' }>, t: T): string {
   if (state.kind === 'skipped') return fillShown(t.schemaLineSkipped, { version: state.version })
   const count = state.differences.length
   if (count === 0) return t.schemaLineUpToDate
   return count === 1 ? t.schemaLineOneDifference : fillShown(t.schemaLineDifferences, { count })
}

export function SchemaLine({ controls }: { controls: DocumentSchemaControls }) {
   const { t } = useLang()
   const backend = useBinderBackend()
   const { document } = useTypstEditing()
   const { schemas, refresh } = useBinderSchemas()
   const [anchor, setAnchor] = useState<DOMRect | null>(null)
   const link = document.press?.schema
   const schema = schemas.find(candidate => candidate.id === link?.id)
   const { documentId, isReadOnly, openSchema } = controls
   const state = schema === undefined ? null : schemaLineState(document, schema, documentId)
   if (link === undefined || schema === undefined || state === null) return null

   async function skip({ id, name, revision }: SchemaRecord, followerId: string): Promise<void> {
      if (revision === null) return
      const fail = (error: unknown): void => { reportError('schema.save', error, { target: 'schema' }, { shown: fillShown(t.schemaLineSkipFailed, { name }) }) }
      try {
         const result = await backend.updateSchema(id, current => ({ ...current, skipped: { ...current.skipped, [followerId]: revision } }))
         if (result.status === 'unreadable') fail(new Error(result.reason))
      } catch (error) {
         fail(error)
      }
      refresh()
   }

   if (state.kind === 'newer') {
      const [before, after] = t.schemaLineNewer.split('{name}')
      return (
         <div data-schema-line="newer" className="shrink-0 border-b border-border px-3 pt-[9px] pb-2.5 text-xs leading-4 text-text">
            <div className="flex items-center gap-1.5">
               <TableProperties size={14} className="shrink-0 text-muted" />
               <span className="min-w-0 flex-1">{before}<b className="font-semibold">{schema.name}</b>{after}</span>
            </div>
            {documentId !== null && !isReadOnly && (
               <div className="mt-[7px] ml-5 flex gap-1.5">
                  <Button size="sm" variant="ghost" onClick={() => void skip(schema, documentId)}>{t.schemaLineSkip}</Button>
               </div>
            )}
         </div>
      )
   }

   const hasDifference = state.kind === 'current' && state.differences.length > 0
   return (
      <>
         <button
            type="button"
            data-schema-line={state.kind}
            title={hasDifference ? t.schemaLineSeeDifference : t.schemaLineOpen}
            aria-expanded={hasDifference ? anchor !== null : undefined}
            onMouseDown={event => event.stopPropagation()}
            onClick={event => {
               if (!hasDifference) openSchema(schema.id, schema.name)
               else setAnchor(anchor === null ? event.currentTarget.getBoundingClientRect() : null)
            }}
            className="flex min-h-8 w-full shrink-0 cursor-pointer items-center gap-1.5 border-b border-border pr-2.5 pl-3 text-left text-xs leading-4 text-text hover:bg-hover"
         >
            <TableProperties size={14} className="shrink-0 text-muted" />
            <b className="min-w-[6ch] truncate font-semibold">{schema.name}</b>
            <span className="shrink-0 text-muted">{fillShown(t.schemaVersionOf, { version: link.version })}</span>
            <span className="ml-auto min-w-0 truncate text-muted">{stateWords(state, t)}</span>
            {hasDifference && <ChevronDown size={12} className="shrink-0 text-muted" />}
         </button>
         {anchor !== null && state.kind === 'current' && hasDifference && (
            <SchemaDifferencePopover
               anchor={anchor}
               schemaName={schema.name}
               differences={state.differences}
               onClose={() => setAnchor(null)}
               onOpenSchema={() => { setAnchor(null); openSchema(schema.id, schema.name) }}
            />
         )}
      </>
   )
}
