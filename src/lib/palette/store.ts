/*
 * The app palette as app state: the inputs, stored as their share string under one localStorage key and applied
 * to the document on every change (the surface tone is one of the inputs). Module-level, so the boot can apply
 * them before React renders and any surface can read them through `useAppPalette`.
 */

// -- Utils Imports --
import { readStoredChoice, writeStoredChoice, type StoredChoice } from '../panelSettings'

// -- Lib Imports --
import { applyPalette } from './apply'
import { DEFAULT_INPUTS, type PaletteInputs } from './inputs'
import { decodePalette, encodePalette } from './shareString'

// #########
// # TYPES #
// #########

export interface AppPaletteSnapshot {
   inputs: PaletteInputs
}

// ###########
// # STORAGE #
// ###########

export const APP_PALETTE_CHOICE: StoredChoice<PaletteInputs> = {
   key:       'documinter-app-palette',
   fallback:  DEFAULT_INPUTS,
   parse:     raw => typeof raw === 'string' ? decodePalette(raw) : null,
   serialize: encodePalette,
}

// #########
// # STORE #
// #########

let snapshot: AppPaletteSnapshot = { inputs: DEFAULT_INPUTS }
const listeners = new Set<() => void>()

function publish(next: AppPaletteSnapshot): void {
   snapshot = next
   for (const listener of listeners) listener()
}

export function getAppPalette(): AppPaletteSnapshot {
   return snapshot
}

export function subscribeToAppPalette(listener: () => void): () => void {
   listeners.add(listener)
   return () => listeners.delete(listener)
}

/** Reads the stored palette and applies it, marks included. Called by main.tsx before the first render, so
 *  Welcome, the app and the crash screens all open in it with no flash of the default colors. */
export function bootAppPalette(): void {
   const inputs = readStoredChoice(APP_PALETTE_CHOICE)
   applyPalette(inputs)
   publish({ inputs })
}

/** Applies, stores and publishes new inputs. */
export function setAppPalette(inputs: PaletteInputs): void {
   applyPalette(inputs)
   writeStoredChoice(APP_PALETTE_CHOICE, inputs)
   publish({ inputs })
}
