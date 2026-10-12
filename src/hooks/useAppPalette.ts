// -- React Imports --
import { useSyncExternalStore } from 'react'

// -- Lib Imports --
import { getAppPalette, subscribeToAppPalette, type AppPaletteSnapshot } from '../lib/palette'

/** The app palette's inputs and whether the App colors window is open. */
export function useAppPalette(): AppPaletteSnapshot {
   return useSyncExternalStore(subscribeToAppPalette, getAppPalette)
}
