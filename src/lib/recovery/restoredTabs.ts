/*
 * The open-tab set App restores, one per Binder: the documents that had a tab, in tab order, and the active one.
 * A Binder is a workspace of its own, so opening it brings back its own tabs. The documents themselves stay in
 * the Binder. Without a Binder (the web build) the one set lives under the key every set used before Binders
 * kept their own; the first Binder opened after that adopts it once.
 *
 * Also the way a crash screen starts the next launch with no document open, when a reopened document is what
 * crashes the app. Starting with no document open holds back the recovery offer too (no recovery tab reopens,
 * no tab is activated for a copy): the copies wait in the Recovery copies section.
 */

// -- Utils Imports --
import { isSameBinderPath } from '../filesystem/binderPaths'

// ####################
// # TYPES            #
// ####################

/** Which documents had open tabs, in tab order, plus which was active. Only tabs bound to a Binder record. */
export interface RestoredTabSet {
   documentIds:      string[]
   activeDocumentId: string | null
}

/** The part of `Storage` the sets are kept in. */
export type TabSetStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

// ####################
// # KEYS             #
// ####################

/** The set kept with no Binder, and the one set kept before each Binder had its own. */
export const OPEN_DOCUMENTS_KEY = 'documinter-open-documents'

/** Every Binder's set, by Binder path. */
export const BINDER_TABS_KEY = 'documinter-binder-tabs'

/** The single open document of the oldest sessions, read when nothing newer is kept. */
export const CURRENT_DOCUMENT_ID_KEY = 'documinter-current-document-id'

/** Set by "Reload with no documents open"; read and cleared by the next launch that offers the copies. */
const RECOVERY_HOLD_KEY = 'documinter-recovery-hold'

const EMPTY_TAB_SET: RestoredTabSet = { documentIds: [], activeDocumentId: null }

// ####################
// # PARSE            #
// ####################

/** A stored tab set, or null for a value that is not one. Ids that are not strings are dropped. */
export function parseTabSet(value: unknown): RestoredTabSet | null {
   if (typeof value !== 'object' || value === null) return null
   const candidate = value as Record<string, unknown>
   if (!Array.isArray(candidate.documentIds)) return null
   return {
      documentIds:      candidate.documentIds.filter((id: unknown): id is string => typeof id === 'string'),
      activeDocumentId: typeof candidate.activeDocumentId === 'string' ? candidate.activeDocumentId : null,
   }
}

/** Every Binder's set from the stored text; a malformed text or entry reads as absent. */
export function parseTabSets(text: string | null): Record<string, RestoredTabSet> {
   if (text === null) return {}
   let value: unknown
   try {
      value = JSON.parse(text)
   } catch {
      // Malformed: every Binder starts with no tab rather than the app failing to start.
      return {}
   }
   if (typeof value !== 'object' || value === null || Array.isArray(value)) return {}
   const sets: Record<string, RestoredTabSet> = {}
   for (const [path, entry] of Object.entries(value)) {
      const set = parseTabSet(entry)
      if (set !== null) sets[path] = set
   }
   return sets
}

/** The key a Binder's set is kept under: an existing key naming the same folder, else the path itself. */
export function tabSetKey(sets: Readonly<Record<string, RestoredTabSet>>, binderPath: string, ignoreCase: boolean): string {
   return Object.keys(sets).find(path => isSameBinderPath(path, binderPath, ignoreCase)) ?? binderPath
}

// ####################
// # READ AND WRITE   #
// ####################

function parseStored(storage: TabSetStorage, key: string): unknown {
   try {
      const text = storage.getItem(key)
      return text === null ? null : JSON.parse(text)
   } catch {
      // Malformed or unreadable: read as absent.
      return null
   }
}

/** The set kept with no Binder, else the oldest single-document pointer, else null when neither is kept. */
function readUnboundSet(storage: TabSetStorage): RestoredTabSet | null {
   const kept = parseTabSet(parseStored(storage, OPEN_DOCUMENTS_KEY))
   if (kept !== null) return kept
   const pointer = storage.getItem(CURRENT_DOCUMENT_ID_KEY)
   return pointer ? { documentIds: [pointer], activeDocumentId: pointer } : null
}

/** Moves the set kept before Binders had their own into `binderPath`'s, once: the old keys go only after the
 *  Binder's set reads back, so a failed write leaves them for the next start. */
function adoptUnboundSet(storage: TabSetStorage, binderPath: string, set: RestoredTabSet, ignoreCase: boolean): void {
   const sets = parseTabSets(storage.getItem(BINDER_TABS_KEY))
   sets[tabSetKey(sets, binderPath, ignoreCase)] = set
   storage.setItem(BINDER_TABS_KEY, JSON.stringify(sets))
   const written = parseTabSets(storage.getItem(BINDER_TABS_KEY))[tabSetKey(sets, binderPath, ignoreCase)]
   if (written === undefined) return
   storage.removeItem(OPEN_DOCUMENTS_KEY)
   storage.removeItem(CURRENT_DOCUMENT_ID_KEY)
}

/** The tab set to restore for a Binder (null: no Binder). A Binder with no set of its own adopts the set kept
 *  before Binders had their own, when there is one. Never throws: unreadable storage restores nothing. */
export function readRestoredTabs(binderPath: string | null, ignoreCase: boolean, storage: TabSetStorage = localStorage): RestoredTabSet {
   try {
      if (binderPath === null) return readUnboundSet(storage) ?? EMPTY_TAB_SET
      const sets = parseTabSets(storage.getItem(BINDER_TABS_KEY))
      const own = sets[tabSetKey(sets, binderPath, ignoreCase)]
      if (own !== undefined) return own
      const unbound = readUnboundSet(storage)
      if (unbound === null) return EMPTY_TAB_SET
      adoptUnboundSet(storage, binderPath, unbound, ignoreCase)
      return unbound
   } catch (failure) {
      console.error('Could not read the open tabs', failure)
      return EMPTY_TAB_SET
   }
}

/** Keeps a Binder's tab set (null: no Binder). Retires the oldest single-document pointer. */
export function writeRestoredTabs(binderPath: string | null, set: RestoredTabSet, ignoreCase: boolean, storage: TabSetStorage = localStorage): void {
   try {
      if (binderPath === null) {
         storage.setItem(OPEN_DOCUMENTS_KEY, JSON.stringify(set))
      } else {
         const sets = parseTabSets(storage.getItem(BINDER_TABS_KEY))
         sets[tabSetKey(sets, binderPath, ignoreCase)] = set
         storage.setItem(BINDER_TABS_KEY, JSON.stringify(sets))
      }
      storage.removeItem(CURRENT_DOCUMENT_ID_KEY)
   } catch (failure) {
      console.error('Could not keep the open tabs', failure)
   }
}

/** A Binder's own set as kept, or null when it has none. Unlike `readRestoredTabs`, never adopts the set kept
 *  before Binders had their own: a peek at another Binder's tabs must not move them. */
export function peekRestoredTabs(binderPath: string, ignoreCase: boolean, storage: TabSetStorage = localStorage): RestoredTabSet | null {
   try {
      const sets = parseTabSets(storage.getItem(BINDER_TABS_KEY))
      return sets[tabSetKey(sets, binderPath, ignoreCase)] ?? null
   } catch {
      // Unreadable storage peeks at nothing.
      return null
   }
}

/** Moves a Binder's set to the path its folder has now. A set already kept at the new path is replaced; a
 *  Binder with no set moves nothing. */
export function moveRestoredTabs(fromPath: string, toPath: string, ignoreCase: boolean, storage: TabSetStorage = localStorage): void {
   try {
      const sets = parseTabSets(storage.getItem(BINDER_TABS_KEY))
      const fromKey = tabSetKey(sets, fromPath, ignoreCase)
      const set = sets[fromKey]
      if (set === undefined) return
      delete sets[fromKey]
      sets[tabSetKey(sets, toPath, ignoreCase)] = set
      storage.setItem(BINDER_TABS_KEY, JSON.stringify(sets))
   } catch (failure) {
      console.error('Could not move the open tabs', failure)
   }
}

/** Forgets a Binder's set for good, once its folder is deleted. */
export function dropRestoredTabs(binderPath: string, ignoreCase: boolean, storage: TabSetStorage = localStorage): void {
   try {
      const sets = parseTabSets(storage.getItem(BINDER_TABS_KEY))
      const key = tabSetKey(sets, binderPath, ignoreCase)
      if (sets[key] === undefined) return
      delete sets[key]
      storage.setItem(BINDER_TABS_KEY, JSON.stringify(sets))
   } catch (failure) {
      console.error('Could not forget the open tabs', failure)
   }
}

// ####################
// # RECOVERY HOLD    #
// ####################

/** Forgets a Binder's open tabs, so the next launch opens none and puts no recovery copy in front. An empty set
 *  rather than no set: a missing one sends App to the set kept before Binders had their own. */
export function forgetRestoredTabs(binderPath: string | null, ignoreCase: boolean, storage: TabSetStorage = localStorage): void {
   writeRestoredTabs(binderPath, EMPTY_TAB_SET, ignoreCase, storage)
   try {
      storage.setItem(RECOVERY_HOLD_KEY, '1')
   } catch (failure) {
      console.error('Could not forget the open tabs', failure)
   }
}

/** True when the last launch ended on "Reload with no documents open". */
export function isRecoveryOfferHeld(): boolean {
   try {
      return localStorage.getItem(RECOVERY_HOLD_KEY) === '1'
   } catch {
      // Unreadable storage holds nothing back.
      return false
   }
}

export function releaseRecoveryOfferHold(): void {
   try {
      localStorage.removeItem(RECOVERY_HOLD_KEY)
   } catch (failure) {
      console.error('Could not release the recovery hold', failure)
   }
}
