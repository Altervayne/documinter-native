// -- React Imports --
import { useEffect, useReducer, useState } from 'react'

// -- Context Imports --
import { useBinderBackend } from '../contexts/BinderBackendContext'
import { useLang } from '../contexts/LangContext'

// -- Utils Imports --
import { reportError } from '../lib/errors'

// -- Type Imports --
import type { SchemaRecord } from '../lib/schemaRecord'

/** The schemas of the Binder, read once and again when something changes on disk. `refresh` reads them after a write
 *  the app made itself; `refreshToken` changes after one made elsewhere. */
export function useBinderSchemas(refreshToken: number): { schemas: SchemaRecord[]; refresh: () => void } {
   const { t } = useLang()
   const backend = useBinderBackend()
   const [schemas, setSchemas] = useState<SchemaRecord[]>([])
   const [version, refresh] = useReducer((current: number) => current + 1, 0)

   useEffect(() => backend.subscribe(refresh), [backend, refresh])

   useEffect(() => {
      let isCurrent = true
      backend.listSchemas().then(
         list => { if (isCurrent) setSchemas(list) },
         error => { if (isCurrent) reportError('schema.list', error, { target: 'schema' }, { shown: t.schemaListFailed, retry: refresh }) },
      )
      return () => { isCurrent = false }
   }, [backend, version, refreshToken, refresh, t])

   return { schemas, refresh }
}
