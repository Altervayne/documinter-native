/*
 * The open-tab set App restores on launch, as far as a crash screen needs it: the storage key, and a way to
 * start the next launch with no document open when a reopened document is what crashes the app. The
 * documents themselves stay in the Binder. Starting with no document open also holds back the recovery offer
 * (no recovery tab reopens, no tab is activated for a copy): the copies wait in the Recovery copies window.
 */

/** The open-tab set + active tab, for reload restore. */
export const OPEN_DOCUMENTS_KEY = 'documinter-open-documents'

/** Set by "Reload with no documents open"; read and cleared by the next launch that offers the copies. */
const RECOVERY_HOLD_KEY = 'documinter-recovery-hold'

/** Forgets the open tabs, so the next launch opens none and puts no recovery copy in front. An empty set
 *  rather than no key: a missing key sends App to the legacy single-document pointer. */
export function forgetRestoredTabs(): void {
   try {
      localStorage.setItem(OPEN_DOCUMENTS_KEY, JSON.stringify({ documentIds: [], activeDocumentId: null }))
      localStorage.setItem(RECOVERY_HOLD_KEY, '1')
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
