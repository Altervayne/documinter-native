/*
 * The words of the Recovery copies section's rows, in the app language: where a copy stands, and what deleting
 * it loses. Every count has its one form.
 */

// -- Utils Imports --
import { fillCounted, fillShown } from '../errors'
import { shortWhen } from '../shortDate'

// -- Type Imports --
import type { Lang, T } from '../i18n'
import type { CopyRow } from './recoveryView'

/** What deleting a copy loses, as its bin asks. */
export function discardConfirmText(row: CopyRow, t: T): string {
   const isDraft = row.standing.state === 'never-saved' || row.standing.state === 'gone'
   return isDraft ? t.recoveryDiscardDraftConfirm : fillCounted(row.changeCount, t.recoveryDiscardConfirmOne, t.recoveryDiscardConfirm)
}

/** Discard all asks for every copy; over a single copy it asks as that copy's own bin does. */
export function discardAllConfirmText(rows: readonly CopyRow[], t: T): string {
   return rows.length === 1 ? discardConfirmText(rows[0], t) : fillShown(t.recoveryDiscardAllConfirm, { count: rows.length })
}

/** Where a copy stands, in the row's second line. Times read against `now`. */
export function copyStandingText(row: CopyRow, t: T, lang: Lang, now: number): string {
   switch (row.standing.state) {
      case 'never-saved':
         return t.neverSaved
      case 'gone':
         return t.recoveryRowGone
      case 'elsewhere':
         return fillShown(t.recoveryRowOther, { binder: row.binder?.name ?? '' })
      default:
         return fillCounted(row.changeCount, t.recoveryRowChangesOne, t.recoveryRowChanges, {
            time: shortWhen(row.lastSavedAt ?? row.writtenAt, now, lang),
         })
   }
}
