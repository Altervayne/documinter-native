/*
 * What the successful compiles of each tab leave for quarantining a failing node: the last good version of every
 * node and its last rendered height. The live compile writes it; the export check reads it, so a node an export
 * leaves out keeps the height the page shows for it. Kept per tab key for the session.
 */

// -- Utils Imports --
import { EMPTY_QUARANTINE_HISTORY, type QuarantineHistory } from './quarantineCompile'

// #########
// # TYPES #
// #########

/** A tab's history, without the editing state of the compile that reads it. */
export type TabQuarantineHistory = Pick<QuarantineHistory, 'lastGoodNodes' | 'heightsPt'>

// #########
// # STORE #
// #########

const histories = new Map<string, TabQuarantineHistory>()

/** The history of the tab `documentKey`, or undefined before its first successful compile. */
export function readQuarantineHistory(documentKey: string): TabQuarantineHistory | undefined {
   return histories.get(documentKey)
}

export function writeQuarantineHistory(documentKey: string, history: TabQuarantineHistory): void {
   histories.set(documentKey, history)
}

export function forgetQuarantineHistory(documentKey: string): void {
   histories.delete(documentKey)
}

/** The history an export of the tab `documentKey` compiles with: the tab's, settled, or the empty history for a
 *  tab that never compiled (or no tab). */
export function exportQuarantineHistory(documentKey: string | null): QuarantineHistory {
   const history = documentKey === null ? undefined : histories.get(documentKey)
   return history === undefined ? EMPTY_QUARANTINE_HISTORY : { ...history, isEditing: false }
}
