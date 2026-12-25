/*
 * An open tab's content, by kind, in the shapes the rest of the app takes: the undo snapshot, the state and
 * presentation a save writes, the body an export reads, and a tab built from (or refreshed by) a loaded
 * document. One place reads the kind union, so a Typst tab never gains Documint chrome by accident.
 */

// -- Utils Imports --
import { keepPressView } from './typst/model/pressSampleOperations'
import { settleImageFrames } from './typst/model/placedOperations'

// -- Type Imports --
import type { DocState, OpenDocument, SaveStatus } from '../types'
import type { NodeId, OperationResult, TypstDocument } from './typst/model/types'
import type { DocPresentation, LoadedDocument } from './documentRecord'
import type { DocSnapshot } from './undoHistory'
import type { MintBody } from './filesystem/mintFile'

/** The undoable slice of a tab. References the immutable model, so it is cheap and shares untouched
 *  subtrees with the live state. */
export function snapshotOf(document: OpenDocument): DocSnapshot {
   const theme = { meta: document.meta, docTheme: document.docTheme, docAccent: document.docAccent }
   if (document.kind === 'typst') return { ...theme, kind: 'typst', typst: document.typst }
   return { ...theme, kind: 'documint', sections: document.sections, presentation: document.presentation, format: document.format }
}

/** The tab with a snapshot's content in place of its own, its identity and save bookkeeping untouched. */
export function withSnapshot(document: OpenDocument, snapshot: DocSnapshot): OpenDocument {
   const identity = {
      tabKey:                document.tabKey,
      documentId:            document.documentId,
      saveStatus:            document.saveStatus,
      pendingNewDocFolderId: document.pendingNewDocFolderId,
      syncedUpdatedAt:       document.syncedUpdatedAt,
      ...(document.syncedTypst === undefined ? {} : { syncedTypst: document.syncedTypst }),
   }
   return { ...identity, ...snapshot }
}

/** The tab an undo or redo restores: the snapshot's content, the sample the tab shows and its table
 *  layouts kept as they are (view choices, never an undo step). */
export function withRestoredSnapshot(document: OpenDocument, snapshot: DocSnapshot): OpenDocument {
   if (document.kind === 'typst' && snapshot.kind === 'typst') {
      return withSnapshot(document, { ...snapshot, typst: keepPressView(snapshot.typst, document.typst) })
   }
   return withSnapshot(document, snapshot)
}

/** The tabs with one tab's save status set. The same list comes back when that status is already set (or the tab is
 *  gone), so a status written again on every edit renders nothing. */
export function withTabSaveStatus(documents: OpenDocument[], tabKey: string, status: SaveStatus): OpenDocument[] {
   if (!documents.some(document => document.tabKey === tabKey && document.saveStatus !== status)) return documents
   return documents.map(document => document.tabKey === tabKey ? { ...document, saveStatus: status } : document)
}

/** A node operation applied to a Typst tab: the tab holding the new document and the ids the operation
 *  touched, or null when the tab is not a Typst tab or the operation changes nothing. A placed item a picture has
 *  just landed in takes the picture's aspect in the same step, whichever operation put it there. */
export function applyTypstOperation(
   tab:       OpenDocument,
   operation: (document: TypstDocument) => OperationResult,
): { tab: OpenDocument; touched: readonly NodeId[] } | null {
   if (tab.kind !== 'typst') return null
   const result = settleImageFrames(tab.typst, operation(tab.typst))
   if (result.document === tab.typst) return null
   return { tab: { ...tab, typst: result.document }, touched: result.touched }
}

/** The state + presentation a save writes for the tab. */
export function saveArgumentsOf(document: OpenDocument): { state: DocState; presentation: DocPresentation } {
   const theme = { docTheme: document.docTheme, docAccent: document.docAccent }
   if (document.kind === 'typst') {
      return { state: { kind: 'typst', meta: document.meta, typst: document.typst }, presentation: theme }
   }
   return {
      state:        { kind: 'documint', meta: document.meta, sections: document.sections },
      presentation: { ...theme, presentation: document.presentation, format: document.format },
   }
}

/** The tab's body as the exports and the standalone `.mint` read it. */
export function mintBodyOf(document: OpenDocument): MintBody {
   return snapshotOf(document)
}

function syncedContent(content: LoadedDocument | OpenDocument): Pick<OpenDocument, 'syncedTypst'> {
   return content.kind === 'typst' ? { syncedTypst: content.typst } : {}
}

/** Whether two states of a tab hold the same content. An edit replaces what it changes, so references tell. */
export function holdsSameContent(document: OpenDocument, other: OpenDocument): boolean {
   const content = new Map<string, unknown>(Object.entries(snapshotOf(other)))
   return Object.entries(snapshotOf(document)).every(([key, value]) => content.get(key) === value)
}

/** The tab once `written`, a state it had, was saved: in sync with that version, and still unsaved when it was edited
 *  during the write. A record that could not be read back leaves the date as it was. A tab that took another file
 *  meanwhile is left as it is. */
export function withSavedVersion(document: OpenDocument, written: OpenDocument, savedId: string, updatedAt: string | undefined): OpenDocument {
   if (document.documentId !== null && document.documentId !== savedId) return document
   return {
      ...document,
      documentId:            savedId,
      saveStatus:            holdsSameContent(document, written) ? 'saved' : 'dirty',
      pendingNewDocFolderId: null,
      syncedUpdatedAt:       updatedAt ?? document.syncedUpdatedAt,
      ...syncedContent(written),
   }
}

/** A tab showing a loaded document: a fresh key, clean, in sync with the disk version it was read at. */
export function tabFromLoaded(loaded: LoadedDocument, documentId: string | null): OpenDocument {
   return {
      ...mintBodyOfLoaded(loaded),
      tabKey:                crypto.randomUUID(),
      documentId,
      saveStatus:            'clean',
      pendingNewDocFolderId: null,
      // A real load carries a non-empty ISO stamp; an empty one (a legacy autosave with no timestamp) means
      // never-synced, so it maps to null.
      syncedUpdatedAt:       loaded.updatedAt || null,
      ...syncedContent(loaded),
   }
}

/** The tab holding a loaded document's content in place of its own, identity and save bookkeeping untouched: an
 *  edit like any other, which autosave writes to the tab's file (a recovery copy restored into its file's tab). */
export function withCopiedContent(document: OpenDocument, loaded: LoadedDocument): OpenDocument {
   return withSnapshot(document, mintBodyOfLoaded(loaded))
}

/** The tab with a loaded document's content in place of its own, clean and synced to the loaded version. */
export function withLoadedContent(document: OpenDocument, loaded: LoadedDocument): OpenDocument {
   return {
      ...mintBodyOfLoaded(loaded),
      tabKey:                document.tabKey,
      documentId:            document.documentId,
      pendingNewDocFolderId: document.pendingNewDocFolderId,
      saveStatus:            'clean',
      syncedUpdatedAt:       loaded.updatedAt,
      ...syncedContent(loaded),
   }
}

/** A loaded document's body, in the shape a tab's content and the standalone `.mint` take. */
export function mintBodyOfLoaded(loaded: LoadedDocument): MintBody {
   const theme = { meta: loaded.meta, docTheme: loaded.docTheme, docAccent: loaded.docAccent }
   if (loaded.kind === 'typst') return { ...theme, kind: 'typst', typst: loaded.typst }
   return { ...theme, kind: 'documint', sections: loaded.sections, presentation: loaded.presentation, format: loaded.format }
}
