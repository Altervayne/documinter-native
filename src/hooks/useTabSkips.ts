/*
 * The schema versions not to mention to documents that have never been saved. A schema keeps its skips by document id,
 * which such a tab has not: the skip waits here, and goes into the schema with the first save.
 */

// -- React Imports --
import { useCallback, useEffect, useRef, useState } from 'react'

// -- Context Imports --
import { useBinderBackend } from '../contexts/BinderBackendContext'

// -- Utils Imports --
import { reportError } from '../lib/errors'
import { writeSkippedVersion } from '../lib/schemaReview'

// -- Type Imports --
import type { OpenDocument } from '../types'

const NO_SKIPS: ReadonlyMap<string, string> = new Map()

export interface TabSkips {
   /** By tab key. */
   revisions: ReadonlyMap<string, string>
   skip:      (tabKey: string, revision: string) => void
   /** A copy of a tab is not told of the version either. */
   copySkip:  (fromTabKey: string, toTabKey: string) => void
}

/** `onWritten` is called once a skip is in its schema's file. */
export function useTabSkips(openDocuments: readonly OpenDocument[], onWritten: () => void): TabSkips {
   const backend = useBinderBackend()
   const [revisions, setRevisions] = useState(NO_SKIPS)
   const writingRef = useRef(new Set<string>())
   const onWrittenRef = useRef(onWritten)
   useEffect(() => { onWrittenRef.current = onWritten })

   const drop = useCallback((tabKey: string) => setRevisions(current => new Map([...current].filter(([key]) => key !== tabKey))), [])

   useEffect(() => {
      for (const [tabKey, revision] of revisions) {
         const tab = openDocuments.find(document => document.tabKey === tabKey)
         const documentId = tab?.documentId ?? null
         const schemaId = tab?.kind === 'typst' ? tab.typst.press?.schema?.id : undefined
         if (tab !== undefined && documentId === null) continue
         if (writingRef.current.has(tabKey)) continue
         writingRef.current.add(tabKey)
         const write = documentId === null || schemaId === undefined ? Promise.resolve(false) : writeSkippedVersion(backend, schemaId, documentId, revision)
         void write
            .then(isWritten => { if (isWritten) onWrittenRef.current() })
            .catch(error => reportError('schema.save', error, { target: 'schema' }, { kind: 'degraded' }))
            .then(() => {
               writingRef.current.delete(tabKey)
               drop(tabKey)
            })
      }
   }, [openDocuments, revisions, backend, drop])

   const skip = useCallback((tabKey: string, revision: string) => setRevisions(current => new Map(current).set(tabKey, revision)), [])
   const copySkip = useCallback((fromTabKey: string, toTabKey: string) => setRevisions(current => {
      const revision = current.get(fromTabKey)
      return revision === undefined ? current : new Map(current).set(toTabKey, revision)
   }), [])
   return { revisions, skip, copySkip }
}
