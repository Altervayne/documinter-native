/*
 * The schemas of the Binder with who follows them, read again when something changes on disk. Followers come from the
 * index and the templates: no document is opened for them.
 */

// -- React Imports --
import { useEffect, useReducer, useState } from 'react'

// -- Context Imports --
import { useBinderBackend } from '../contexts/BinderBackendContext'
import { useLang } from '../contexts/LangContext'

// -- Utils Imports --
import { fillShown, reportError } from '../lib/errors'
import { isSameSchemaName } from '../lib/schemaRecord'
import { followersBySchema } from '../lib/typst/schemas/schemaLibrary'

// -- Type Imports --
import type { SchemaRecord } from '../lib/schemaRecord'
import type { SchemaFollower } from '../lib/typst/schemas/schemaLibrary'

export interface SchemaLibrary {
   schemas:   SchemaRecord[]
   followers: ReadonlyMap<string, SchemaFollower[]>
   isLoading: boolean
   /** The last reading failed. */
   hasFailed: boolean
   /** Whether another schema than `ownId` has this name. */
   isNameTaken: (name: string, ownId: string) => boolean
   refresh:   () => void
   rename:    (schema: SchemaRecord, name: string) => Promise<void>
   duplicate: (schema: SchemaRecord) => Promise<void>
   remove:    (schema: SchemaRecord) => Promise<void>
}

/** `refreshToken` changes when something else than this page wrote to the Binder. */
export function useSchemaLibrary(refreshToken: number | string): SchemaLibrary {
   const { t } = useLang()
   const backend = useBinderBackend()
   const [schemas, setSchemas] = useState<SchemaRecord[]>([])
   const [followers, setFollowers] = useState<ReadonlyMap<string, SchemaFollower[]>>(new Map())
   const [isLoading, setIsLoading] = useState(true)
   const [hasFailed, setHasFailed] = useState(false)
   const [version, refresh] = useReducer((current: number) => current + 1, 0)

   useEffect(() => backend.subscribe(refresh), [backend, refresh])

   useEffect(() => {
      let isCurrent = true
      const read = async (): Promise<void> => {
         try {
            const [list, documents, templates] = await Promise.all([backend.listSchemas(), backend.listDocuments(), backend.listTemplates()])
            if (!isCurrent) return
            setSchemas(list)
            setFollowers(followersBySchema(documents, templates))
            setHasFailed(false)
         } catch (error) {
            if (!isCurrent) return
            setHasFailed(true)
            reportError('schema.list', error, { surface: 'binder' }, { shown: t.schemaListFailed, retry: refresh })
         }
         if (isCurrent) setIsLoading(false)
      }
      void read()
      return () => { isCurrent = false }
   }, [backend, version, refreshToken, refresh, t])

   function isNameTaken(name: string, ownId: string): boolean {
      return schemas.some(schema => schema.id !== ownId && isSameSchemaName(schema.name, name))
   }

   const shownName = (schema: SchemaRecord): string => (schema.name === '' ? t.schemaNew : schema.name)

   async function rename(schema: SchemaRecord, name: string): Promise<void> {
      const fail = (error: unknown): void => { reportError('schema.rename', error, { target: 'schema' }, { shown: fillShown(t.schemaRenameFailed, { name }) }) }
      try {
         const result = await backend.updateSchema(schema.id, current => ({ ...current, name }))
         if (result.status === 'unreadable') fail(new Error(result.reason))
      } catch (error) {
         fail(error)
      }
      refresh()
   }

   async function duplicate(schema: SchemaRecord): Promise<void> {
      try {
         await backend.duplicateSchema(schema.id, t.typstDataSampleCopyName.replace('{name}', () => shownName(schema)))
      } catch (error) {
         reportError('schema.duplicate', error, { target: 'schema' }, { shown: fillShown(t.schemaDuplicateFailed, { name: shownName(schema) }) })
      }
      refresh()
   }

   async function remove(schema: SchemaRecord): Promise<void> {
      try {
         await backend.deleteSchema(schema.id)
      } catch (error) {
         reportError('schema.delete', error, { target: 'schema' }, { shown: fillShown(t.schemaDeleteFailed, { name: shownName(schema) }) })
      }
      refresh()
   }

   return { schemas, followers, isLoading, hasFailed, isNameTaken, refresh, rename, duplicate, remove }
}
