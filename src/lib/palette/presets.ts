// -- Lib Imports --
import { DEFAULT_INPUTS, type PaletteInputs } from './inputs'

// #########
// # TYPES #
// #########

export type PresetId = 'mint' | 'sage' | 'graphite' | 'rose' | 'forest' | 'high'

export interface PalettePreset {
   id:     PresetId
   inputs: Omit<PaletteInputs, 'mono'>
}

// ###########
// # PRESETS #
// ###########

/** Inputs only; a preset keeps the band mode the user chose and sets Neutral gray. Mint is the default. */
export const PRESETS: readonly PalettePreset[] = [
   { id: 'mint',     inputs: { accent: DEFAULT_INPUTS.accent, darkAccent: null, tintHue: 170, tintStrength: 0, contrast: 0, accentTint: false } },
   { id: 'sage',     inputs: { accent: '#2dcea8', darkAccent: null, tintHue: 165, tintStrength: 50, contrast: 0, accentTint: false } },
   { id: 'graphite', inputs: { accent: '#7c8798', darkAccent: '#a3adbd', tintHue: 250, tintStrength: 35, contrast: 0, accentTint: false } },
   { id: 'rose',     inputs: { accent: '#d9468f', darkAccent: null, tintHue: 350, tintStrength: 25, contrast: 0, accentTint: false } },
   { id: 'forest',   inputs: { accent: '#4c9a2a', darkAccent: null, tintHue: 135, tintStrength: 40, contrast: 0, accentTint: false } },
   { id: 'high',     inputs: { accent: DEFAULT_INPUTS.accent, darkAccent: null, tintHue: 170, tintStrength: 0, contrast: 1, accentTint: false } },
]
