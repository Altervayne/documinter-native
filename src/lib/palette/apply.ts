/*
 * Puts a palette on the app: one generated `<style id="app-palette">` at the end of <head>, after index.css, that
 * overrides the role variables with the same selectors index.css uses, so the later rule wins: dark on :root, light
 * on html[data-theme="light"], each theme's Accent tint under html[data-tone="accent"], and the Mono band under
 * html[data-band="mono"] for each theme. Plus the Mono mark on html[data-band]; the tone mark is the app setting's
 * (`applySurfaceTone`). The default palette removes the style, so index.css's hand-checked values apply.
 * Only `--color-*` roles change: the document page and every export read their own colors, never these.
 */

// -- Lib Imports --
import { applyBandMode } from '../appSettings'
import { isDefaultPalette, type PaletteInputs } from './inputs'
import { BAND_ROLES, ROLES, roleVariable, type Role, type RoleTable } from './roles'
import { solvePalette } from './solver'

// #############
// # CONSTANTS #
// #############

export const PALETTE_STYLE_ID = 'app-palette'

/** The Accent tint rules of index.css. The dark one excludes light, so it never outranks the light base rule. */
export const ACCENT_TONE_SELECTORS = {
   dark:  'html[data-tone="accent"]:not([data-theme="light"])',
   light: 'html[data-theme="light"][data-tone="accent"]',
} as const

// The tone rules outrank html[data-band="mono"], so they leave the band to the Mono and base rules. The tone never
// changes the band.
const TONE_RULE_ROLES: readonly Role[] = ROLES.filter(role => !(BAND_ROLES as readonly Role[]).includes(role))

// ##########
// # STYLE  #
// ##########

function rule(selector: string, table: RoleTable, roles: readonly Role[]): string {
   const declarations = roles.map(role => `  ${roleVariable(role)}: ${table[role]};`).join('\n')
   return `${selector} {\n${declarations}\n}`
}

/** The style sheet text of a palette, or null for the default one. Both band modes and both surface tones are
 *  written, so switching either is only its mark on html. */
export function paletteStyleText(inputs: PaletteInputs): string | null {
   if (isDefaultPalette(inputs)) return null
   const color = { ...inputs, mono: false }
   const mono = { ...inputs, mono: true }
   return [
      rule(':root', solvePalette(color, 'dark').table, ROLES),
      rule('html[data-theme="light"]', solvePalette(color, 'light').table, ROLES),
      rule(ACCENT_TONE_SELECTORS.dark, solvePalette(color, 'dark', 'accent').table, TONE_RULE_ROLES),
      rule(ACCENT_TONE_SELECTORS.light, solvePalette(color, 'light', 'accent').table, TONE_RULE_ROLES),
      rule('html[data-band="mono"]', solvePalette(mono, 'dark').table, BAND_ROLES),
      rule('html[data-theme="light"][data-band="mono"]', solvePalette(mono, 'light').table, BAND_ROLES),
   ].join('\n')
}

/** Applies a palette to a document: the generated style and the Mono mark. */
export function applyPalette(inputs: PaletteInputs, target: Document = document): void {
   applyBandMode(inputs.mono ? 'mono' : 'color', target.documentElement)
   const text = paletteStyleText(inputs)
   const existing = target.getElementById(PALETTE_STYLE_ID)
   if (text === null) {
      existing?.remove()
      return
   }
   const element = existing ?? target.createElement('style')
   element.id = PALETTE_STYLE_ID
   element.textContent = text
   // Always the last style in <head>, so it follows index.css whatever was injected since.
   target.head.appendChild(element)
}
