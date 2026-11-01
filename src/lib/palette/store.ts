/*
 * The app palette as app state: the inputs, stored as their share string under one localStorage key and applied
 * to the document on every change, plus the surface tone, stored under its own key because it is not a palette input
 * (the share string, the presets and Back to Mint leave it alone). Module-level, so the boot can apply both before
 * React renders and any surface can read them through `useAppPalette`.
 */

// -- Utils Imports --
import { readStoredChoice, writeStoredChoice, type StoredChoice } from '../panelSettings'

// -- Lib Imports --
import { SURFACE_TONE_CHOICE, applySurfaceTone, type SurfaceTone } from '../appSettings'
import { applyPalette } from './apply'
import { DEFAULT_INPUTS, type PaletteInputs } from './inputs'
import { decodePalette, encodePalette } from './shareString'

// #########
// # TYPES #
// #########

export interface AppPaletteSnapshot {
   inputs: PaletteInputs
   tone:   SurfaceTone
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

let snapshot: AppPaletteSnapshot = { inputs: DEFAULT_INPUTS, tone: SURFACE_TONE_CHOICE.fallback }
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

/** Reads the stored palette and surface tone and applies them. Called by main.tsx before the first render, so
 *  Welcome, the app and the crash screens all open in them with no flash of the default colors. */
export function bootAppPalette(): void {
   const inputs = readStoredChoice(APP_PALETTE_CHOICE)
   const tone = readStoredChoice(SURFACE_TONE_CHOICE)
   applyPalette(inputs)
   applySurfaceTone(tone)
   publish({ inputs, tone })
}

/** Applies, stores and publishes new inputs. */
export function setAppPalette(inputs: PaletteInputs): void {
   applyPalette(inputs)
   writeStoredChoice(APP_PALETTE_CHOICE, inputs)
   publish({ ...snapshot, inputs })
}

/** Applies, stores and publishes a new surface tone. Only the mark on html changes: the palette style already
 *  holds both tones. */
export function setSurfaceTone(tone: SurfaceTone): void {
   applySurfaceTone(tone)
   writeStoredChoice(SURFACE_TONE_CHOICE, tone)
   publish({ ...snapshot, tone })
}
