/*
 * What a Binder switch does with the tabs that have no file. A never-saved tab holding content is kept as a
 * recovery copy of the Binder it was written in, so it comes back as a draft the next time that Binder opens
 * (the launch offer reopens it). App remounts on a switch, so the line that says so is held here and shown by
 * the next Binder's App.
 */

// -- Utils Imports --
import { isEmptyDocument } from '../document'
import { buildRecoveryCopy } from './recoveryCopy'

// -- Type Imports --
import type { OpenDocument } from '../../types'
import type { RecoveryCopyStore } from './recoveryCopy'

// ####################
// # TYPES            #
// ####################

interface KeepOptions {
   store:        Pick<RecoveryCopyStore, 'write' | 'remove'>
   binderPath:   string
   now:          number
   /** The copy each tab was reopened from: rewritten in place, so a draft never has two copies. */
   reopenedFrom: Readonly<Record<string, string>>
   /** The edits each tab took since it opened. */
   changeCount:  (tabKey: string) => number
}

/** The copies a switch wrote. */
export interface KeptOnSwitch {
   names:   string[]
   /** The copies that did not exist before the switch: what an abandoned switch deletes. */
   created: string[]
}

/** What the next Binder's App says about the tabs the switch kept. */
export interface SwitchNotice {
   count:      number
   binderName: string
}

// ####################
// # KEEP             #
// ####################

/** The tabs a switch keeps: never saved, holding content, and editable (a copy shown to compare is not kept:
 *  its copy is already on disk). */
export function tabsKeptOnSwitch(documents: readonly OpenDocument[], readOnlyTabs: ReadonlySet<string>): OpenDocument[] {
   return documents.filter(document =>
      document.documentId === null && !readOnlyTabs.has(document.tabKey) && !isEmptyDocument(document))
}

/** Writes a recovery copy of each tab for the Binder being left. A failed write deletes the copies this call
 *  created and rejects: the switch must not go on with a tab that is not kept. */
export async function keepTabsAsCopies(tabs: readonly OpenDocument[], options: KeepOptions): Promise<KeptOnSwitch> {
   const { store, binderPath, now, reopenedFrom, changeCount } = options
   const names: string[] = []
   const created: string[] = []
   try {
      for (const document of tabs) {
         const copy = buildRecoveryCopy({ document, changeCount: changeCount(document.tabKey) }, now, null, binderPath)
         const reopened = reopenedFrom[document.tabKey]
         const name = reopened ?? copy.tabKey
         await store.write(name, JSON.stringify(copy))
         names.push(name)
         if (reopened === undefined) created.push(name)
      }
   } catch (failure) {
      await removeQuietly(store, created)
      throw failure
   }
   return { names, created }
}

/** Deletes copies a switch created; one that cannot be deleted stays and is offered like any other copy. */
export async function removeQuietly(store: Pick<RecoveryCopyStore, 'remove'>, names: readonly string[]): Promise<void> {
   await Promise.allSettled(names.map(name => store.remove(name)))
}

// ####################
// # NOTICE           #
// ####################

let heldNotice: SwitchNotice | null = null

/** Holds the notice for the next Binder's App; null drops it (the switch did not happen). */
export function holdSwitchNotice(notice: SwitchNotice | null): void {
   heldNotice = notice
}

/** The notice held for this App, once. */
export function takeSwitchNotice(): SwitchNotice | null {
   const notice = heldNotice
   heldNotice = null
   return notice
}
