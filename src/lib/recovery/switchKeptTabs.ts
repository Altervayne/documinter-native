/*
 * What a Binder switch does with the tabs that have no file. A never-saved tab holding content is kept as a
 * recovery copy of the Binder it was written in, so it comes back as a draft the next time that Binder opens
 * (the launch offer reopens it). App remounts on a switch, so the line that says so is held here and shown by
 * the next Binder's App.
 */

// -- Utils Imports --
import { isEmptyDocument } from '../document'

// -- Type Imports --
import type { OpenDocument } from '../../types'

// ####################
// # TYPES            #
// ####################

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
