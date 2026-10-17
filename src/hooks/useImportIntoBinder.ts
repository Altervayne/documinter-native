// -- Lib Imports --
import { readDocumentFile } from '../lib/documentBackupFile'
import { refusalMessage } from '../lib/refusalMessage'
import { DEFAULT_DOC_ACCENT } from '../lib/documentTemplate'
import { importMarkdownFile } from '../lib/markdown'
import { openTextFile } from '../lib/platform/fileTransfer'
import { fileExtensionOf, fillShown, reportError } from '../lib/errors'

// -- Context Imports --
import { useLang } from '../contexts/LangContext'
import { useToast } from '../contexts/ToastContext'
import { useBinderBackend } from '../contexts/BinderBackendContext'

// -- Type Imports --
import type { DocState } from '../types'

// ====================
//  Open format sniffing
// ====================

// Route a picked file to the right loader. Extension decides when known; otherwise the content is
// sniffed (`{` -> JSON backup, else Markdown). HTML is export-only and never routed here.
export type OpenFormat = 'backup' | 'markdown'

export function detectOpenFormat(fileName: string, text: string): OpenFormat {
   const lowerName = fileName.toLowerCase()
   if (lowerName.endsWith('.mint') || lowerName.endsWith('.json')) return 'backup'
   if (lowerName.endsWith('.md') || lowerName.endsWith('.markdown')) return 'markdown'
   // Ambiguous / unknown extension (.txt, none, or anything else): sniff the content.
   const trimmed = text.trimStart()
   if (trimmed.startsWith('{'))   return 'backup'
   return 'markdown'
}

// Everything detectOpenFormat can route; shared by Open (new tab) and Import (new binder record). A
// `.mint` is the native document; `.json` still loads a legacy web-era backup.
export const OPEN_FILE_FILTERS = [{ name: 'Documinter document', extensions: ['mint', 'json', 'md', 'markdown', 'txt'] }]

// #########
// # HOOK  #
// #########

/**
 * Binder Import: one picker, the file's format detected, and the loaded document stored as a new Binder record (no
 * existing id) instead of opening in a tab. It never touches the open tabs or leaves the screen it is on; `onImported`
 * lets the caller bump the Binder list so the card shows up right away. With a folder id the record is filed there,
 * without one it lands in the root. Used by File > Import... (root) and the Binder section's Import... verb (the
 * folder being browsed).
 */
export function useImportIntoBinder(onImported: () => void): (folderId?: string) => Promise<void> {
   const { t } = useLang()
   const { showToast } = useToast()
   const backend = useBinderBackend()

   return async function importIntoBinder(folderId?: string): Promise<void> {
      let picked
      try {
         picked = await openTextFile({ filters: OPEN_FILE_FILTERS })
      } catch (error) {
         reportError('import.binder', error, { trigger: 'menu' }, { shown: t.readFileFailed })
         return
      }
      if (!picked) return
      try {
         const format = detectOpenFormat(picked.name, picked.text)
         if (format === 'backup') {
            const read = readDocumentFile(picked.text)
            if (read.status === 'refused') { showToast(refusalMessage(read.reason, t), { type: 'error' }); return }
            await backend.saveDocument(read.state, read.presentation, undefined, folderId)
         } else {
            const loaded = importMarkdownFile(picked.text)
            const state: DocState = { kind: 'documint', meta: loaded.meta, sections: loaded.sections }
            await backend.saveDocument(state, { docTheme: 'light', docAccent: DEFAULT_DOC_ACCENT }, undefined, folderId)
         }
         onImported()
         showToast(t.binderImportSuccess, { type: 'success' })
      } catch (error) {
         reportError('import.binder', error, { trigger: 'menu', fileExtension: fileExtensionOf(picked.name) }, {
            shown: fillShown(t.importFileFailed, { name: picked.name }),
         })
      }
   }
}
