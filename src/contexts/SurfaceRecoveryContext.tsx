/*
 * What the surface boundaries inside App need from it: the key that resets every crashed surface (the active
 * tab: a surface crashed on one document starts fresh on the next), the document facts a report carries, and
 * what the page view's recovery card offers (where the work stands, Save now, undo, the Typst source). Null
 * outside App, where a boundary resets only on its own Reload.
 */

import { createContext, useContext } from 'react'

// -- Type Imports --
import type { ErrorContext } from '../lib/errors'
import type { SaveStatus } from '../types'

// ####################
// # TYPES            #
// ####################

/** Where the active document stands, and the ways out the page view's card offers. */
export interface PageRecovery {
   saveStatus:   SaveStatus
   neverSaved:   boolean
   /** Epoch milliseconds of the last save, or null. */
   lastSavedAt:  number | null
   /** Edits since that save. */
   changeCount:  number
   onSaveNow:    () => void
   /** Undoes the last change, or null when there is none. */
   onUndo:       (() => void) | null
   /** Opens the Typst source pane beside the page, or null when it is open or the document has none. */
   onShowSource: (() => void) | null
}

export interface SurfaceRecovery {
   resetKey:     string
   errorContext: ErrorContext
   page:         PageRecovery
}

export const SurfaceRecoveryContext = createContext<SurfaceRecovery | null>(null)

export function useSurfaceRecovery(): SurfaceRecovery | null {
   return useContext(SurfaceRecoveryContext)
}
