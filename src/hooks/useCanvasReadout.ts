/*
 * Subscribes a component to a tab's canvas readout store: it renders when the readout changes, and only then.
 */

// -- React Imports --
import { useSyncExternalStore } from 'react'

// -- Type Imports --
import type { CanvasReadout, CanvasReadoutStore } from '../lib/typst/canvasReadout'

export function useCanvasReadout(store: CanvasReadoutStore): CanvasReadout {
   return useSyncExternalStore(store.subscribe, store.get)
}
