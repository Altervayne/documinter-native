/*
 * The palette as one short line: `dmp1.<accent>.<dark accent or ->.<tint hue>.<tint strength %>.<contrast %>`,
 * plus `.m` when Mono is on and `.t` when the accent tint is on, in that order (`dmp1.1f8a96.3fb8c4.210.50.0.m.t`).
 * A string without the marks reads as Mono off and Neutral gray. Inputs only, never derived colors, and versioned,
 * so a later solver applies to an old string. The same line is what the app stores.
 */

// -- Lib Imports --
import { normalizeHex } from './color'
import type { ContrastStep, PaletteInputs } from './inputs'

// #############
// # CONSTANTS #
// #############

const VERSION = 'dmp1'
const NO_DARK_ACCENT = '-'
const MONO_MARK = 'm'
const ACCENT_TINT_MARK = 't'
const BARE_HEX = /^[0-9a-f]{6}$/i
const WHOLE_NUMBER = /^(?:0|[1-9]\d{0,2})$/

const CONTRAST_BY_PERCENT: Record<string, ContrastStep> = { '-100': -1, '0': 0, '100': 1 }

// ##########
// # ENCODE #
// ##########

export function encodePalette(inputs: PaletteInputs): string {
   const parts = [
      VERSION,
      inputs.accent.replace('#', ''),
      inputs.darkAccent === null ? NO_DARK_ACCENT : inputs.darkAccent.replace('#', ''),
      String(Math.round(inputs.tintHue)),
      String(Math.round(inputs.tintStrength)),
      String(inputs.contrast * 100),
   ]
   if (inputs.mono) parts.push(MONO_MARK)
   if (inputs.accentTint) parts.push(ACCENT_TINT_MARK)
   return parts.join('.')
}

// ##########
// # DECODE #
// ##########

function wholeNumberIn(text: string, min: number, max: number): number | null {
   if (!WHOLE_NUMBER.test(text)) return null
   const value = Number(text)
   return value >= min && value <= max ? value : null
}

/** The inputs a share string carries, or null when it is not a valid one (another version, a part missing or
 *  extra, a hex that is not six digits, a number out of range, not whole or written with a
 *  sign or a leading zero, a contrast other than -100, 0, 100, a mark other than `m` then `t`). */
export function decodePalette(text: string): PaletteInputs | null {
   const parts = text.trim().split('.')
   if (parts.length < 6) return null
   const [version, accentText, darkText, hueText, strengthText, contrastText, ...marks] = parts
   if (version !== VERSION) return null
   const hasMono = marks[0] === MONO_MARK
   const hasAccentTint = marks[hasMono ? 1 : 0] === ACCENT_TINT_MARK
   if (marks.length !== Number(hasMono) + Number(hasAccentTint)) return null
   if (!BARE_HEX.test(accentText)) return null
   if (darkText !== NO_DARK_ACCENT && !BARE_HEX.test(darkText)) return null
   const tintHue = wholeNumberIn(hueText, 0, 359)
   const tintStrength = wholeNumberIn(strengthText, 0, 100)
   const contrast = Object.hasOwn(CONTRAST_BY_PERCENT, contrastText) ? CONTRAST_BY_PERCENT[contrastText] : null
   if (tintHue === null || tintStrength === null || contrast === null) return null
   return {
      accent:     normalizeHex(accentText)!,
      darkAccent: darkText === NO_DARK_ACCENT ? null : normalizeHex(darkText)!,
      tintHue,
      tintStrength,
      contrast,
      mono:       hasMono,
      accentTint: hasAccentTint,
   }
}
