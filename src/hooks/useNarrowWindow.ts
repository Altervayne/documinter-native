// -- React Imports --
import { useSyncExternalStore } from 'react'

/** The window width at and below which the Main menu folds: its rail to icons and Back to documents to its arrow.
 *  The drawn state is the 800 px window minimum; the fold starts a little above it so a window dragged near the
 *  minimum is already folded. */
export const MAIN_MENU_FOLD_MAX_PX = 899

function subscribe(listener: () => void): () => void {
   window.addEventListener('resize', listener)
   return () => window.removeEventListener('resize', listener)
}

function isNarrow(): boolean {
   return window.innerWidth <= MAIN_MENU_FOLD_MAX_PX
}

/** Whether the window is narrow enough for the Main menu to fold. */
export function useNarrowWindow(): boolean {
   return useSyncExternalStore(subscribe, isNarrow, () => false)
}
