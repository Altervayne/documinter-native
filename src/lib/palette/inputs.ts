/*
 * What the user chooses for the app palette, and nothing derived: the stored value, the share string and the
 * presets all carry these inputs only, so a later solver improves an old palette.
 */

// #########
// # TYPES #
// #########

/** Soft, Standard, High. */
export type ContrastStep = -1 | 0 | 1

export const CONTRAST_STEPS: readonly ContrastStep[] = [-1, 0, 1]

export interface PaletteInputs {
   /** `#rrggbb`, lower case. Light uses it, and dark too unless `darkAccent` is set. */
   accent:       string
   /** A separate accent for the dark theme, for a color that does not suit both. */
   darkAccent:   string | null
   /** The hue the neutrals lean to, 0 to 359 degrees. */
   tintHue:      number
   /** How far they lean, 0 (pure gray) to 100 (the cap: a hint, never more). */
   tintStrength: number
   contrast:     ContrastStep
   /** The title bar, tab strip and window headers neutral instead of in the accent's deep shade. */
   mono:         boolean
   /** Fields, hover and hairlines leaned to the accent's hue instead of the plain grays, with the panels in light and
    *  the bars and cards in dark. */
   accentTint:   boolean
}

// #############
// # CONSTANTS #
// #############

export const DEFAULT_ACCENT = '#2dcea8'

/** Mint: today's accent on neutral grays, the band in color. */
export const DEFAULT_INPUTS: PaletteInputs = {
   accent: DEFAULT_ACCENT, darkAccent: null, tintHue: 170, tintStrength: 0, contrast: 0, mono: false, accentTint: false,
}

// ###########
// # HELPERS #
// ###########

/** True when the inputs give the hand-checked default tables (Mint on Neutral gray, at any band mode). The tint hue
 *  does not count while the strength is zero. */
export function isDefaultPalette(inputs: PaletteInputs): boolean {
   return inputs.accent === DEFAULT_ACCENT && inputs.darkAccent === null && inputs.tintStrength === 0 && inputs.contrast === 0
      && !inputs.accentTint
}

/** True when two palettes give the same colors, the band mode aside. */
export function sameColors(first: Omit<PaletteInputs, 'mono'>, second: Omit<PaletteInputs, 'mono'>): boolean {
   return first.accent === second.accent
      && first.darkAccent === second.darkAccent
      && first.tintStrength === second.tintStrength
      && (first.tintStrength === 0 || first.tintHue === second.tintHue)
      && first.contrast === second.contrast
      && first.accentTint === second.accentTint
}
