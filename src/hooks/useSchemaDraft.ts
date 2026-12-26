/*
 * The schema open for editing. App holds the session, so the open schema outlives the page; a view reads what it shows
 * from it, and App itself does not draw again at each letter.
 */

// -- React Imports --
import { useEffect, useEffectEvent, useState, useSyncExternalStore } from 'react'

// -- Context Imports --
import { useBinderBackend } from '../contexts/BinderBackendContext'

// -- Utils Imports --
import { fillShown, reportError } from '../lib/errors'
import { createSchemaSession } from '../lib/schemaSession'

// -- Type Imports --
import type { T } from '../lib/i18n'
import type { OpenSchema, SchemaFailure, SchemaSession } from '../lib/schemaSession'

/** The session of this Binder, for as long as App is mounted over it. App stands above the language context, so it
 *  hands its strings in. */
export function useSchemaSession(t: T): SchemaSession {
   const backend = useBinderBackend()
   const [session] = useState(() => createSchemaSession(backend))

   const report = useEffectEvent(({ operation, error, name, retry }: SchemaFailure) => {
      const shown = { save: t.schemaSaveFailed, version: t.schemaVersionFailed, delete: t.schemaDeleteFailed }[operation]
      reportError(operation === 'delete' ? 'schema.delete' : 'schema.save', error, { target: 'schema' }, {
         shown: fillShown(shown, { name: name === '' ? t.schemaNew : name }),
         ...(retry === null ? {} : { retry }),
      })
   })
   useEffect(() => session.connect(failure => report(failure)), [session])

   return session
}

/** Saves the open schema at once when the Schemas page is no longer the one shown. */
export function useSaveOnLeave(session: SchemaSession, isPageShown: boolean): void {
   useEffect(() => {
      if (!isPageShown) void session.leave()
   }, [session, isPageShown])
}

/** Null while no schema is open. */
export function useOpenSchema(session: SchemaSession): OpenSchema | null {
   return useSyncExternalStore(session.subscribe, session.getOpen)
}
