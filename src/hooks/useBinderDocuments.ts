import { useEffect, useEffectEvent, useState, useCallback } from 'react'
import type { BinderDocumentRecord } from '../types'
import { parseDocumentBackup } from '../lib/documentBackupFile'
import { splitLoadedDocument } from '../lib/documentRecord'
import type { DocumentListFilter } from '../lib/binderSearch'
import { downloadHTML } from '../lib/exportLayout'
import { exportMarkdownFile } from '../lib/markdown'
import { useToast } from '../contexts/ToastContext'
import { useLang } from '../contexts/LangContext'
import { useBinderBackend } from '../contexts/BinderBackendContext'
import { fillShown, reportError } from '../lib/errors'
import { reportImportFailures } from '../lib/importFailures'
import type { LoadedDocument } from '../lib/documentRecord'
import type { T } from '../lib/i18n'

/** A Binder document's title for a failure line, from the records on screen. */
function recordTitle(documents: readonly BinderDocumentRecord[], id: string, t: T): string {
   return documents.find(record => record.id === id)?.meta.title || t.untitledDoc
}

/**
 * Loads the filtered/sorted document list for the current binder view (lightweight records
 * only, no sections/base64) and exposes the card actions: delete (with undo), duplicate,
 * the exports, move, and reorder. Mutations bump the shared data version (onChanged)
 * so the nav and grid refresh together. Re-reads when the filter or data version changes.
 */
export function useBinderDocuments(filter: DocumentListFilter, dataVersion: number, onChanged: () => void) {
   const { showToast } = useToast()
   const { t, lang }   = useLang()
   const backend       = useBinderBackend()

   const { folderId, sortBy, sortDir, criteria } = filter
   // Serialize criteria for a stable effect dependency (the object identity changes each render).
   const criteriaKey = JSON.stringify(criteria ?? null)

   const [documents, setDocuments] = useState<BinderDocumentRecord[]>([])
   const [isLoading, setIsLoading] = useState(true)
   // Bumped by a failed list's Try again.
   const [listAttempt, setListAttempt] = useState(0)

   const listDocuments = useEffectEvent(() => backend.listDocuments({ folderId, sortBy, sortDir, criteria }))

   useEffect(() => {
      let active = true
      listDocuments()
         .then(records => { if (active) { setDocuments(records); setIsLoading(false) } })
         .catch(error => {
            if (!active) return
            setIsLoading(false)
            // Said out loud: the grid would otherwise just look empty.
            reportError('binder.list-documents', error, { surface: 'binder' }, { shown: t.listDocumentsFailed, retry: () => setListAttempt(attempt => attempt + 1) })
         })
      return () => { active = false }
   }, [folderId, sortBy, sortDir, criteriaKey, dataVersion, listAttempt, t, backend])

   // Puts a deleted document back from its snapshot, under its own id. Saving the same snapshot again is
   // harmless, so a failure offers Try again.
   const restoreDeleted = useCallback(async (id: string, snapshot: LoadedDocument): Promise<void> => {
      const { state, presentation } = splitLoadedDocument(snapshot)
      const attempt = async (): Promise<void> => {
         try {
            await backend.saveDocument(state, presentation, id)
            onChanged()
         } catch (error) {
            reportError('binder.document.delete-undo', error, { documentId: id, documentKind: snapshot.kind, documentTitle: snapshot.meta.title }, {
               shown: fillShown(t.restoreDeletedFailed, { title: snapshot.meta.title || t.untitledDoc }),
               retry: () => { void attempt() },
            })
         }
      }
      await attempt()
   }, [onChanged, t, backend])

   const handleDelete = useCallback(async (id: string) => {
      const undoOf = (snapshot: LoadedDocument | null) => (snapshot === null ? undefined : { label: t.undo, onClick: () => { void restoreDeleted(id, snapshot) } })
      try {
         // Snapshot the full document first so the toast can offer an undo (non-touching read).
         const snapshot = await backend.loadDocument(id, { touch: false })
         await backend.deleteDocument(id)
         onChanged()
         showToast(t.binderDocumentDeleted, { type: 'success', action: undoOf(snapshot) })
      } catch (error) {
         // No Try again: deleting is not repeated on the writer's behalf.
         reportError('binder.document.delete', error, { documentId: id }, { shown: fillShown(t.deleteDocumentFailed, { title: recordTitle(documents, id, t) }) })
         onChanged()
      }
   }, [onChanged, showToast, t, backend, restoreDeleted, documents])

   // Import dropped JSON files as new documents in targetFolderId; non-JSON and non-backup files are
   // skipped. Restored documents keep the theme + accent from their backup. One summary toast, and one
   // failure for the files that could not be read or written.
   const handleImportJSON = useCallback(async (files: File[], targetFolderId: string) => {
      const jsonFiles = files.filter(file => file.name.toLowerCase().endsWith('.json'))
      if (jsonFiles.length === 0) { showToast(t.binderImportInvalid, { type: 'error' }); return }
      let imported = 0
      let skipped = 0
      const failures: unknown[] = []
      for (const file of jsonFiles) {
         try {
            const parsed = parseDocumentBackup(await file.text())
            if (!parsed) { skipped++; continue }
            await backend.saveDocument(parsed.state, parsed.presentation, undefined, targetFolderId)
            imported++
         } catch (error) {
            failures.push(error)
         }
      }
      if (failures.length > 0) reportImportFailures('binder.import.json', failures, t)
      if (imported > 0) {
         onChanged()
         showToast(t.binderImportSuccess, { type: 'success' })
      } else if (skipped > 0) {
         showToast(t.binderImportInvalid, { type: 'error' })
      }
   }, [onChanged, showToast, t, backend])

   const handleDuplicate = useCallback(async (id: string) => {
      try {
         await backend.duplicateDocument(id)
         onChanged()
         showToast(t.binderDocumentDuplicated, { type: 'success' })
      } catch (error) {
         reportError('binder.document.duplicate', error, { documentId: id }, { shown: fillShown(t.duplicateFailed, { title: recordTitle(documents, id, t) }) })
      }
   }, [onChanged, showToast, t, backend, documents])

   const handleMove = useCallback(async (id: string, targetFolderId: string) => {
      try {
         await backend.moveDocument(id, targetFolderId)
         onChanged()
      } catch (error) {
         reportError('binder.document.move', error, { documentId: id }, { shown: fillShown(t.moveDocumentFailed, { title: recordTitle(documents, id, t) }) })
         onChanged()
      }
   }, [onChanged, t, backend, documents])

   const handleReorder = useCallback(async (orderedIds: string[]) => {
      // Optimistic: reflect the new order in the drop's frame. The persist + re-read are async, so
      // without this the grid flashes the old order and the drop animation lands on a stale slot.
      setDocuments(current => {
         const byId = new Map(current.map(record => [record.id, record]))
         const next = orderedIds
            .map(id => byId.get(id))
            .filter((record): record is BinderDocumentRecord => record !== undefined)
         return next.length === current.length ? next : current
      })
      try {
         await backend.reorderDocuments(orderedIds)
         onChanged()
      } catch (error) {
         reportError('binder.document.reorder', error, { surface: 'binder' }, { shown: t.reorderFailed })
         onChanged()   // re-read restores the persisted order on failure
      }
   }, [onChanged, t, backend])

   const handleExportHtml = useCallback(async (id: string): Promise<void> => {
      const attempt = async (): Promise<void> => {
         try {
            const loaded = await backend.loadDocument(id, { touch: false })
            if (!loaded) { showToast(t.binderOpenFailed, { type: 'error' }); return }
            if (loaded.kind === 'typst') { showToast(t.exportTypstUnavailable, { type: 'error' }); return }
            await downloadHTML(loaded.meta, loaded.sections, { theme: loaded.docTheme, accent: loaded.docAccent, lang })
            showToast(t.downloaded, { type: 'success' })
         } catch (error) {
            reportError('export.binder.html', error, { documentId: id, target: 'html' }, {
               shown: t.exportHtmlFailed,
               retry: () => { void attempt() },
            })
         }
      }
      await attempt()
   }, [showToast, t, lang, backend])

   const handleExportMarkdown = useCallback(async (id: string): Promise<void> => {
      const attempt = async (): Promise<void> => {
         try {
            const loaded = await backend.loadDocument(id, { touch: false })
            if (!loaded) { showToast(t.binderOpenFailed, { type: 'error' }); return }
            if (loaded.kind === 'typst') { showToast(t.exportTypstUnavailable, { type: 'error' }); return }
            await exportMarkdownFile(loaded.sections, loaded.meta)
            showToast(t.markdownExported, { type: 'success' })
         } catch (error) {
            reportError('export.binder.markdown', error, { documentId: id, target: 'markdown' }, {
               shown: t.exportMarkdownFailed,
               retry: () => { void attempt() },
            })
         }
      }
      await attempt()
   }, [showToast, t, backend])

   return {
      documents,
      isLoading,
      handleDelete,
      handleImportJSON,
      handleDuplicate,
      handleMove,
      handleReorder,
      handleExportHtml,
      handleExportMarkdown,
   }
}
