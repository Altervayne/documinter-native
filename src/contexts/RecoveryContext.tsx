/*
 * The recovery offer as the screens use it: the bar of the active tab, the tab marks, the status item's count,
 * the Recovery copies section's rows, and every action they take. App provides it; outside App (the Welcome
 * screen, the tests of a single surface) there is none and the recovery screens draw nothing.
 */

// -- React Imports --
import { createContext, useContext } from 'react'

// -- Type Imports --
import type { CopyRow, RecoveryBarModel } from '../lib/recovery/recoveryView'

export interface RecoveryControls {
   /** Every copy kept, whatever its Binder. */
   copyCount:       number
   /** The bar under the tab strip, for the active tab. */
   bar:             RecoveryBarModel | null
   /** The tabs holding a copy that waits. */
   tabMarks:        ReadonlySet<string>
   /** The read-only tabs showing a copy, with the title of the document copied. */
   copyTabTitles:   ReadonlyMap<string, string>
   rows:            { here: CopyRow[]; elsewhere: CopyRow[] }
   /** Opens the Recovery copies section of the Main menu. */
   openCopies:    () => void
   restore:       (name: string) => void
   showCopy:      (name: string) => void
   takeCopy:      () => void
   closeCopy:     () => void
   askDiscard:    (name: string) => void
   cancelDiscard: () => void
   discard:       (name: string) => void
   discardAll:    () => void
   later:         (name: string) => void
   dismissRestored: () => void
   saveDraft:     () => void
   open:          (name: string) => void
   openBinder:    ((path: string) => void) | null
}

export const RecoveryContext = createContext<RecoveryControls | null>(null)

export function useRecovery(): RecoveryControls | null {
   return useContext(RecoveryContext)
}
