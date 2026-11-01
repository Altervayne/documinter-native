// -- React Imports --
import { useSyncExternalStore } from 'react'

// -- Lib Imports --
import { getAppPalette, subscribeToAppPalette, type AppPaletteSnapshot } from '../lib/palette'

/** The app palette's inputs and the surface tone. */
export function useAppPalette(): AppPaletteSnapshot {
   return useSyncExternalStore(subscribeToAppPalette, getAppPalette)
}
