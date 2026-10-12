/*
 * The Binder's recent documents for the start surface, read on mount, whenever `refreshToken` changes and on every
 * external change to the Binder. A list that cannot be read leaves the last one shown and is logged.
 */

// -- React Imports --
import { useEffect, useState } from 'react'

// -- Context Imports --
import { useBinderBackend } from '../contexts/BinderBackendContext'

// -- Utils Imports --
import { reportError } from '../lib/errors'
import { recentDocuments, type RecentDocument } from '../lib/recentDocuments'

export interface RecentDocumentsState {
   documents: RecentDocument[]
   /** The first read has not answered yet. */
   loading:   boolean
}

export function useRecentDocuments(refreshToken: number): RecentDocumentsState {
   const backend = useBinderBackend()
   const [state, setState] = useState<RecentDocumentsState>({ documents: [], loading: true })
   const [changeCount, setChangeCount] = useState(0)

   useEffect(() => backend.subscribe(() => setChangeCount(count => count + 1)), [backend])

   useEffect(() => {
      let cancelled = false
      Promise.all([backend.listDocuments(), backend.listAllFolders()])
         .then(([records, folders]) => {
            if (!cancelled) setState({ documents: recentDocuments(records, folders), loading: false })
         })
         .catch(error => {
            reportError('binder.list-documents', error, { surface: 'binder' }, { kind: 'degraded' })
            if (!cancelled) setState(current => ({ ...current, loading: false }))
         })
      return () => { cancelled = true }
   }, [backend, refreshToken, changeCount])

   return state
}
