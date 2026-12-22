/* The accent a Typst document prints in: its styles' own, else the one given with it, else the app's default. */

// -- Utils Imports --
import { DEFAULT_DOC_ACCENT } from '../../documentTemplate'

// -- Type Imports --
import type { TypstStyles } from '../model/types'

export function documentAccent(styles: TypstStyles, fallback?: string): string {
   return styles.accent ?? (fallback || DEFAULT_DOC_ACCENT)
}
