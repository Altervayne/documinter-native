/*
 * The recovery offer at the launch after a crash, as pure decisions over the copies kept: which copies belong
 * to the open Binder, what each holds against its file now, which reopen as tabs of their own, which tab a
 * copy belongs to, and when a copy has done its job and goes.
 *
 * A copy is deleted only when it is restored and that save lands, when its reopened draft is saved into the
 * Binder, when the writer discards it, or when it is identical to its file at launch. Never by age, by closing
 * a tab, or by switching Binders. Another Binder's copy is never put into the open one: saving it would write
 * into the wrong folder.
 */

// -- Utils Imports --
import { isSameBinderPath } from '../filesystem/binderPaths'
import { readMint, serializeStandaloneMint } from '../filesystem/mintFile'
import { mintBodyOfLoaded, tabFromLoaded, withCopiedContent } from '../openDocument'

// -- Type Imports --
import type { OpenDocument } from '../../types'
import type { LoadedDocument } from '../documentRecord'
import type { RecordOptions } from '../undoHistory'
import type { RecoveryCopy, RecoveryCopyStore, StoredRecoveryCopy } from './recoveryCopy'

// ####################
// # TYPES            #
// ####################

/** Where a copy stands against its file now. */
export type CopyStanding =
   /** The file is still the version the copy was made on: the copy only adds changes. */
   | { state: 'changes' }
   /** The file was saved again after the copy (a synced folder, another computer). */
   | { state: 'file-newer'; fileSavedAt: number | null }
   | { state: 'never-saved' }
   /** The document is no longer in this Binder (deleted, or moved out of it). */
   | { state: 'gone' }
   /** The copy belongs to another Binder; it waits until that Binder opens. */
   | { state: 'elsewhere' }

export interface KeptCopy {
   name:     string
   copy:     RecoveryCopy
   standing: CopyStanding
}

/** A document file as the comparison reads it. */
export interface FileVersion {
   updatedAt: string
   mint:      string
}

/** What a launch does with the copies. */
export interface RecoveryLaunch {
   /** Every copy kept after the launch check, newest first, whatever its Binder. */
   kept:      KeptCopy[]
   /** Copies identical to their file, deleted without a word. */
   identical: string[]
   /** Copies put in front of the writer by this launch: offered once, then they wait in the window. */
   offered:   string[]
   /** Tabs this launch opens for a copy. `fromCopy` marks a tab holding the copy itself (a never-saved
    *  document, a file no longer in the Binder); the others are the copy's file, opened so its bar shows. */
   reopened:  { name: string; tab: OpenDocument; fromCopy: boolean }[]
}

/** A restore whose save has not landed yet. */
export interface RestoreWatch {
   tabKey:          string
   /** The disk version the tab was on when the copy went in. */
   syncedAtRestore: string | null
   /** The file's content the restore replaced: undone back to it before the save, the copy stays. */
   fileContent:     unknown
}

// ####################
// # BINDER           #
// ####################

/** Whether a copy belongs to the open Binder. A copy without a Binder path is the open Binder's. */
export function belongsToBinder(copy: RecoveryCopy, activePath: string | null, ignoreCase: boolean): boolean {
   if (copy.binderPath === null || activePath === null) return true
   return isSameBinderPath(copy.binderPath, activePath, ignoreCase)
}

// ####################
// # COMPARE          #
// ####################

function sameInstant(first: string, second: string): boolean {
   if (first === second) return true
   const firstTime = Date.parse(first)
   return !Number.isNaN(firstTime) && firstTime === Date.parse(second)
}

/** A loaded document as the comparison reads it: the same standalone `.mint` text a copy holds. */
export function fileVersionOf(loaded: LoadedDocument): FileVersion {
   return { updatedAt: loaded.updatedAt, mint: serializeStandaloneMint(mintBodyOfLoaded(loaded)) }
}

/** What a copy of this Binder holds against its file (null when the file is no longer in the Binder), or
 *  'identical' when the file holds exactly the copy. */
export function compareWithFile(copy: RecoveryCopy, file: FileVersion | null): CopyStanding | 'identical' {
   if (copy.documentId === null) return { state: 'never-saved' }
   if (file === null) return { state: 'gone' }
   if (file.mint === copy.mint) return 'identical'
   if (copy.lastSavedAt !== null && sameInstant(copy.lastSavedAt, file.updatedAt)) return { state: 'changes' }
   const fileSavedAt = Date.parse(file.updatedAt)
   return { state: 'file-newer', fileSavedAt: Number.isNaN(fileSavedAt) ? null : fileSavedAt }
}

interface AssessOptions {
   stored:        readonly StoredRecoveryCopy[]
   activePath:    string | null
   ignoreCase:    boolean
   /** Documents already read by this launch (the restored tabs), by id. */
   preloaded:     ReadonlyMap<string, LoadedDocument>
   /** Reads a document of the open Binder; null when it is no longer there. */
   load:          (documentId: string) => Promise<LoadedDocument | null>
   /** A file that could not be read: its copy is kept and offered as it stands. */
   onLoadFailure: (failure: unknown, copy: RecoveryCopy) => void
}

/** Every copy against the open Binder: another Binder's copies wait untouched, this Binder's are compared with
 *  their files. Also returns the files read, by document id. */
export async function assessCopies(options: AssessOptions): Promise<{
   kept:      KeptCopy[]
   identical: string[]
   files:     Map<string, LoadedDocument>
}> {
   const { stored, activePath, ignoreCase, preloaded, load, onLoadFailure } = options
   const files = new Map(preloaded)
   const unreadable = new Set<string>()
   const kept: KeptCopy[] = []
   const identical: string[] = []
   for (const { name, copy } of stored) {
      if (!belongsToBinder(copy, activePath, ignoreCase)) {
         kept.push({ name, copy, standing: { state: 'elsewhere' } })
         continue
      }
      const documentId = copy.documentId
      if (documentId !== null && !files.has(documentId) && !unreadable.has(documentId)) {
         try {
            const loaded = await load(documentId)
            if (loaded !== null) files.set(documentId, loaded)
         } catch (failure) {
            unreadable.add(documentId)
            onLoadFailure(failure, copy)
         }
      }
      if (documentId !== null && unreadable.has(documentId)) {
         kept.push({ name, copy, standing: { state: 'changes' } })
         continue
      }
      const loaded = documentId === null ? undefined : files.get(documentId)
      const standing = compareWithFile(copy, loaded === undefined ? null : fileVersionOf(loaded))
      if (standing === 'identical') identical.push(name)
      else kept.push({ name, copy, standing })
   }
   return { kept, identical, files }
}

// ####################
// # TABS             #
// ####################

/** The content reference an edit replaces: what tells a later edit apart from the restored version. */
export function tabContent(document: OpenDocument): unknown {
   return document.kind === 'typst' ? document.typst : document.sections
}

/** The document a copy holds, or null when its text cannot be read. */
export function contentOfCopy(copy: RecoveryCopy): LoadedDocument | null {
   const read = readMint(copy.mint)
   return read.status === 'ok' ? read.parsed.loaded : null
}

/** A tab holding a copy itself: no Binder record, so no autosave, clean until edited. */
export function tabFromCopy(copy: RecoveryCopy, tabKey: string): OpenDocument | null {
   const loaded = contentOfCopy(copy)
   if (loaded === null) return null
   return {
      ...mintBodyOfLoaded(loaded),
      tabKey,
      documentId:            null,
      saveStatus:            'clean',
      pendingNewDocFolderId: null,
      syncedUpdatedAt:       null,
   }
}

/** Whether a tab may be written to the Binder: a copy shown to compare never is, whatever saves it. */
export function canSaveTab(tabKey: string, readOnlyTabs: ReadonlySet<string>): boolean {
   return !readOnlyTabs.has(tabKey)
}

function isFileCopy(kept: KeptCopy): boolean {
   return kept.standing.state === 'changes' || kept.standing.state === 'file-newer'
}

/** The copy a tab holds: the copy it was reopened from, else the newest copy of its document in this Binder. */
export function copyForTab(
   tab:          Pick<OpenDocument, 'tabKey' | 'documentId'>,
   kept:         readonly KeptCopy[],
   reopenedFrom: Readonly<Record<string, string>>,
): KeptCopy | null {
   const reopened = reopenedFrom[tab.tabKey]
   if (reopened !== undefined) return kept.find(candidate => candidate.name === reopened) ?? null
   if (tab.documentId === null) return null
   return kept.find(candidate => isFileCopy(candidate) && candidate.copy.documentId === tab.documentId) ?? null
}

interface PlanOptions {
   kept:            readonly KeptCopy[]
   files:           ReadonlyMap<string, LoadedDocument>
   openDocumentIds: ReadonlySet<string>
   /** The last launch ended on "Reload with no documents open": nothing reopens. */
   hold:            boolean
   newTabKey:       () => string
}

/** What this launch puts in front of the writer: every copy of the open Binder not offered before. A draft or a
 *  copy whose file left the Binder reopens as its own tab; a copy whose file is not open yet opens that file;
 *  a held launch reopens nothing and the copies wait in the window. */
export function planLaunch({ kept, files, openDocumentIds, hold, newTabKey }: PlanOptions): Pick<RecoveryLaunch, 'offered' | 'reopened'> {
   const fresh = kept.filter(candidate => candidate.standing.state !== 'elsewhere' && candidate.copy.offeredAt === null)
   const offered = fresh.map(candidate => candidate.name)
   if (hold) return { offered, reopened: [] }
   const reopened: RecoveryLaunch['reopened'] = []
   const opened = new Set(openDocumentIds)
   for (const candidate of [...fresh].reverse()) {
      const { copy } = candidate
      if (isFileCopy(candidate)) {
         const loaded = copy.documentId === null ? undefined : files.get(copy.documentId)
         if (copy.documentId === null || opened.has(copy.documentId) || loaded === undefined) continue
         opened.add(copy.documentId)
         reopened.push({ name: candidate.name, tab: tabFromLoaded(loaded, copy.documentId), fromCopy: false })
         continue
      }
      const tab = tabFromCopy(copy, newTabKey())
      if (tab !== null) reopened.push({ name: candidate.name, tab, fromCopy: true })
   }
   return { offered, reopened }
}

/** The tab a launch activates: the first tab, in tab order, holding a copy offered by this launch. */
export function firstTabHoldingOffer(
   tabs:         readonly OpenDocument[],
   kept:         readonly KeptCopy[],
   reopenedFrom: Readonly<Record<string, string>>,
   offered:      readonly string[],
): string | null {
   for (const tab of tabs) {
      const held = copyForTab(tab, kept, reopenedFrom)
      if (held !== null && offered.includes(held.name)) return tab.tabKey
   }
   return null
}

interface PrepareOptions extends Omit<AssessOptions, 'stored'>, Omit<PlanOptions, 'kept' | 'files'> {
   store:         RecoveryCopyStore
   /** The copies could not be read: nothing is offered this launch, and nothing is deleted. */
   onReadFailure: (failure: unknown) => void
}

/** Reads the copies kept, checks this Binder's against their files and plans what the launch reopens. */
export async function prepareRecoveryLaunch(options: PrepareOptions): Promise<RecoveryLaunch> {
   let stored: StoredRecoveryCopy[]
   try {
      stored = await options.store.read()
   } catch (failure) {
      options.onReadFailure(failure)
      return { kept: [], identical: [], offered: [], reopened: [] }
   }
   const { kept, identical, files } = await assessCopies({ ...options, stored })
   return { kept, identical, ...planLaunch({ ...options, kept, files }) }
}

// ####################
// # RESTORE          #
// ####################

export const RECOVERY_RESTORE_UNDO_KIND = 'recovery-restore'

/** Restoring a copy as one edit through the commit choke point: never coalesced, so one Ctrl+Z goes back to the
 *  file's version, and autosave writes it like any edit. `content` is the restored content reference. Null when
 *  the copy cannot be read. */
export function restoreEdit(copy: RecoveryCopy): {
   kind:    string
   produce: (document: OpenDocument) => OpenDocument
   options: RecordOptions
   content: unknown
} | null {
   const loaded = contentOfCopy(copy)
   if (loaded === null) return null
   return {
      kind:    RECOVERY_RESTORE_UNDO_KIND,
      produce: document => withCopiedContent(document, loaded),
      options: { coalesce: false },
      content: loaded.kind === 'typst' ? loaded.typst : loaded.sections,
   }
}

/** The restores whose save has landed (the tab is on a new disk version, nothing left to save, and it still
 *  holds an edit of the copy), and those that ended without it: the tab closed, or an undo went back to the
 *  file's version before the save. The copy of a landed restore goes; the others stay. */
export function settleRestores(
   watches:   Readonly<Record<string, RestoreWatch>>,
   documents: readonly OpenDocument[],
): { landed: string[]; dropped: string[] } {
   const landed: string[] = []
   const dropped: string[] = []
   for (const [name, watch] of Object.entries(watches)) {
      const tab = documents.find(document => document.tabKey === watch.tabKey)
      if (tab === undefined) { dropped.push(name); continue }
      const saved = tab.syncedUpdatedAt !== watch.syncedAtRestore && tab.saveStatus !== 'dirty' && tab.saveStatus !== 'saving'
      if (!saved) continue
      if (tabContent(tab) === watch.fileContent) dropped.push(name)
      else landed.push(name)
   }
   return { landed, dropped }
}

/** The tabs reopened from a copy that are now bound to a Binder record (the draft was saved: its copy goes),
 *  and those that closed (their copy waits in the window). */
export function settleReopened(
   reopenedFrom: Readonly<Record<string, string>>,
   documents:    readonly OpenDocument[],
): { saved: { tabKey: string; name: string }[]; closed: string[] } {
   const saved: { tabKey: string; name: string }[] = []
   const closed: string[] = []
   for (const [tabKey, name] of Object.entries(reopenedFrom)) {
      const tab = documents.find(document => document.tabKey === tabKey)
      if (tab === undefined) closed.push(tabKey)
      else if (tab.documentId !== null) saved.push({ tabKey, name })
   }
   return { saved, closed }
}
