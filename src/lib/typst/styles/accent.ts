/* The accent a Typst document prints in: its styles' own, else the one given with it, else the app's default. A style
   color may name it instead of a hex, which only the emitter can write as it is. */

// -- Utils Imports --
import { DEFAULT_DOC_ACCENT } from '../../documentTemplate'

// -- Type Imports --
import type { StyleColor, TypstStyles } from '../model/types'

export function documentAccent(styles: TypstStyles, fallback?: string): string {
   return styles.accent ?? (fallback || DEFAULT_DOC_ACCENT)
}

/** A style's color as a hex, for the screen: the word `accent` means nothing to CSS or a canvas. */
export function styleColorHex(styles: TypstStyles, color: StyleColor): string {
   return color === 'accent' ? documentAccent(styles) : color
}
