/* The accent a Typst document prints in: its styles' own, else the one given with it, else the app's default. A style
   color may name it instead of a hex, which only the emitter can write as it is. */

// -- Utils Imports --
import { DEFAULT_DOC_ACCENT } from '../../documentTemplate'

// -- Type Imports --
import type { StyleColor, TypstStyles } from '../model/types'

/** The colors offered under a style's or a text's color picker. */
export const STYLE_SWATCHES = ['#111827', '#6b7280', '#b91c1c', '#b45309', '#166534', '#1d4ed8', '#7c3aed']

export function documentAccent(styles: TypstStyles, fallback?: string): string {
   return styles.accent ?? (fallback || DEFAULT_DOC_ACCENT)
}

/** A style's color as a hex, for the screen: the word `accent` means nothing to CSS or a canvas. */
export function styleColorHex(styles: TypstStyles, color: StyleColor): string {
   return color === 'accent' ? documentAccent(styles) : color
}
