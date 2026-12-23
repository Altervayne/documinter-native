/* The accent a Typst document prints in: its styles' own, else the one given with it, else the app's default. An accent
   read from the data takes the active sample's color on screen. A style color may name the accent instead of a hex,
   which only the emitter can write as it is. */

// -- Utils Imports --
import { DEFAULT_DOC_ACCENT } from '../../documentTemplate'
import { hexColorOf } from '../model/dataValues'
import { bindingPathProblem } from '../model/propertyBindings'
import { activeSampleOf, firstValueAt, sampleRoot } from '../press/sampleValues'

// -- Type Imports --
import type { PressLayer, StyleColor, TypstStyles } from '../model/types'

/** The colors offered under a style's or a text's color picker. */
export const STYLE_SWATCHES = ['#111827', '#6b7280', '#b91c1c', '#b45309', '#166534', '#1d4ed8', '#7c3aed']

export function documentAccent(styles: TypstStyles, fallback?: string): string {
   return styles.accent ?? (fallback || DEFAULT_DOC_ACCENT)
}

// What shownStyles gave, by the Press and the styles it read: a sample's text is read once, and the same document gives
// the same styles.
const shownByPress = new WeakMap<PressLayer, WeakMap<TypstStyles, TypstStyles>>()

/** The styles as the page prints them in the active sample: an accent read from the data in place of the stored one.
 *  The styles themselves when the accent reads nothing usable. */
export function shownStyles(styles: TypstStyles, press: PressLayer | undefined): TypstStyles {
   const path = styles.from?.accent
   if (path === undefined || press === undefined) return styles
   const byStyles = shownByPress.get(press) ?? new WeakMap<TypstStyles, TypstStyles>()
   shownByPress.set(press, byStyles)
   const known = byStyles.get(styles)
   if (known !== undefined) return known
   const reads = bindingPathProblem(press.fields, path, 'accent', [null]) === null
   const color = reads ? hexColorOf(firstValueAt(sampleRoot(activeSampleOf(press)?.json ?? ''), path)) : null
   const shown = color === null ? styles : { ...styles, accent: color }
   byStyles.set(styles, shown)
   return shown
}

/** A style's color as a hex, for the screen: the word `accent` means nothing to CSS or a canvas. */
export function styleColorHex(styles: TypstStyles, color: StyleColor): string {
   return color === 'accent' ? documentAccent(styles) : color
}
