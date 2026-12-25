/*
 * The open tabs as the review of a schema's documents reads and changes them. An update waits until the last edit and
 * save of the tab have landed, checks that the file is still the one the tab was read from, then is one undo step of the
 * tab, unsaved edits kept, and is saved at once when the document has a file.
 */

// -- React Imports --
import { useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'

// -- Context Imports --
import { useBinderBackend } from '../contexts/BinderBackendContext'

// -- Utils Imports --
import { parseTypstDocument } from '../lib/typst/model/parse'
import { serializeTypstDocument } from '../lib/typst/model/serialize'
import { TYPST_STRUCTURE_UNDO_KIND } from '../lib/typst/model/undoKinds'

// -- Type Imports --
import type { OpenDocument, SaveStatus } from '../types'
import type { ReviewTab, ReviewTabs, TabUpdateResult } from '../lib/schemaReview'
import type { TypstDocument } from '../lib/typst/model/types'
import type { RecordOptions } from '../lib/undoHistory'

const SETTLE_TRIES = 120
const SETTLE_WAIT_MS = 25

interface ReviewTabsOptions {
   openDocumentsRef:     RefObject<OpenDocument[]>
   /** An edit was committed that `openDocumentsRef` does not hold yet. */
   hasUnmirroredEditRef: RefObject<boolean>
   readOnlyTabsRef:      RefObject<ReadonlySet<string>>
   /** Documents being loaded into a tab. */
   openingIdsRef:        RefObject<ReadonlySet<string>>
   commitTabEdit:        (tabKey: string, kind: string, produceNext: (document: OpenDocument) => OpenDocument, options?: RecordOptions & { mirrorsNow?: boolean }) => void
   persistTab:           (tabKey: string) => Promise<string | null>
   skippedRevision:      (tabKey: string) => string | undefined
   skip:                 (tabKey: string, revision: string) => void
}

type TypstTab = Extract<OpenDocument, { kind: 'typst' }>

function withChange(document: TypstTab, change: (typst: TypstDocument) => TypstDocument | null, saveStatus: SaveStatus): TypstTab {
   const typst = change(document.typst)
   return typst === null ? document : { ...document, typst, saveStatus }
}

/** What a document writes, its ids numbered in reading order: a file holding an id twice gets a new one for it at each
 *  read. */
function written(typst: TypstDocument): string {
   const serialized = serializeTypstDocument(typst)
   const numbers = new Map<string, string>()
   JSON.stringify(serialized, (key, value: unknown) => {
      if (key === 'id' && typeof value === 'string' && !numbers.has(value)) numbers.set(value, `#${numbers.size}`)
      return value
   })
   return JSON.stringify(serialized, (_key, value: unknown) => (typeof value === 'string' ? numbers.get(value) ?? value : value))
}

/** Whether the file still holds what the tab last read from it or wrote to it. A date alone can stay through an edit
 *  made by another program. What was written is compared as it reads back. */
function isAsSynced(stored: TypstDocument, synced: TypstDocument): boolean {
   const now = written(stored)
   if (now === written(synced)) return true
   const readBack = parseTypstDocument(JSON.parse(JSON.stringify(serializeTypstDocument(synced))))
   return readBack.status === 'ok' && written(readBack.document) === now
}

/** The same object for the life of App. */
export function useReviewTabs(options: ReviewTabsOptions): ReviewTabs {
   const backend = useBinderBackend()
   const latestRef = useRef(options)
   useEffect(() => { latestRef.current = options })

   const [tabs] = useState((): ReviewTabs => {
      const findTab = (tabKey: string): OpenDocument | undefined => latestRef.current.openDocumentsRef.current.find(document => document.tabKey === tabKey)

      /** Whether the mirror holds every edit of the tab, no save of it is under way, and `isReached` holds. */
      const settled = async (tabKey: string, isReached = (): boolean => true): Promise<boolean> => {
         for (let tries = 0; tries < SETTLE_TRIES; tries += 1) {
            if (!latestRef.current.hasUnmirroredEditRef.current && findTab(tabKey)?.saveStatus !== 'saving' && isReached()) return true
            await new Promise(resolve => setTimeout(resolve, SETTLE_WAIT_MS))
         }
         return false
      }

      const update = async (tabKey: string, change: (typst: TypstDocument) => TypstDocument | null): Promise<TabUpdateResult> => {
         if (!(await settled(tabKey))) return { status: 'busy' }
         const before = findTab(tabKey)
         if (before === undefined) return { status: 'closed' }
         if (before.documentId !== null) {
            const stored = await backend.readFollower({ kind: 'document', id: before.documentId })
            if (stored.status !== 'ok') return { status: 'gone' }
            // Saving the tab would write over what someone else wrote: the question about the two versions comes first.
            if (before.syncedUpdatedAt !== null && stored.updatedAt !== before.syncedUpdatedAt) return { status: 'changed' }
            if (before.syncedTypst !== undefined && !isAsSynced(stored.typst, before.syncedTypst)) return { status: 'changed' }
            if (!(await settled(tabKey))) return { status: 'busy' }
         }
         const tab = findTab(tabKey)
         if (tab === undefined || tab.kind !== 'typst') return { status: 'closed' }
         if (latestRef.current.readOnlyTabsRef.current.has(tabKey)) return { status: 'read-only' }
         const typst = change(tab.typst)
         if (typst === null) return { status: 'refused' }
         const revision = typst.press?.schema?.revision
         const isUpdated = (document: TypstDocument | undefined): boolean => document?.press?.schema?.revision === revision
         const isShown = (): boolean => {
            const shown = findTab(tabKey)
            return shown?.kind === 'typst' && isUpdated(shown.typst)
         }
         // Unsaved work until its save lands, also in a tab that is not shown and so has no autosave.
         const next: TypstTab = { ...tab, typst, saveStatus: tab.documentId === null ? tab.saveStatus : 'dirty' }
         latestRef.current.commitTabEdit(
            tabKey, TYPST_STRUCTURE_UNDO_KIND,
            document => (document === tab ? next : document.kind === 'typst' ? withChange(document, change, next.saveStatus) : document),
            { coalesce: false, mirrorsNow: true },
         )
         if (tab.documentId === null) return { status: 'updated', isSaved: false }
         // Once the edit is on screen its own autosave is set, which this save takes the place of.
         // An earlier render can put the list from before back in the mirror for a moment: only the updated text is saved.
         if (!(await settled(tabKey, isShown)) || (await latestRef.current.persistTab(tabKey)) === null) return { status: 'updated', isSaved: false }
         const saved = await backend.readFollower({ kind: 'document', id: tab.documentId }).catch(() => null)
         return { status: 'updated', isSaved: saved?.status === 'ok' && isUpdated(saved.typst) }
      }

      return {
         list: () => latestRef.current.openDocumentsRef.current.flatMap((document): ReviewTab[] => (document.kind !== 'typst' ? [] : [{
            tabKey:     document.tabKey,
            documentId: document.documentId,
            title:      document.meta.title,
            typst:      document.typst,
            hasEdits:   document.saveStatus === 'dirty' || document.saveStatus === 'saving',
            isReadOnly: latestRef.current.readOnlyTabsRef.current.has(document.tabKey),
         }])),
         isOpen: documentId => latestRef.current.openingIdsRef.current.has(documentId)
            || latestRef.current.openDocumentsRef.current.some(document => document.documentId === documentId),
         update,
         skippedRevision: tabKey => latestRef.current.skippedRevision(tabKey),
         skip:            (tabKey, revision) => latestRef.current.skip(tabKey, revision),
      }
   })
   return tabs
}
