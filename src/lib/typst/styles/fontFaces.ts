/*
 * The faces a style can name, and what each one really has: its weights, whether it has an italic, and the two
 * metrics line spacing is converted with. The figures live in fontFaces.json, which the native suite holds against
 * the bundled font files. Line spacing is stored as the multiple of the face's single line; Typst takes the gap
 * between one line's baseline and the next line's cap height.
 */

// -- Utils Imports --
import faces from './fontFaces.json'

export type StyleFont = 'serif' | 'sans' | 'mono'
export type StyleWeight = 'regular' | 'medium' | 'semibold' | 'bold'

export interface FontFaceFacts {
   family:     string
   /** The weights the face's files hold, lightest first. */
   weights:    readonly StyleWeight[]
   /** Typst does not fake a slant, so a face without an italic file has none. */
   hasItalic:  boolean
   /** In em, as Typst reads it from the font. */
   capHeight:  number
   /** In em, from the font's ascender to its descender. */
   singleLine: number
}

export const FONT_FACES = faces as Record<StyleFont, FontFaceFacts>

export const WEIGHT_VALUES: Record<StyleWeight, number> = { regular: 400, medium: 500, semibold: 600, bold: 700 }

/** The gap Typst leaves between lines when a document sets none, in em. */
export const UNSET_LINE_GAP_EM = 0.65

function rounded(value: number, decimals: number): number {
   const scale = 10 ** decimals
   // The nudge keeps a half that float arithmetic left just under it rounding up.
   return Math.round(value * scale + 1e-9) / scale
}

/** The gap in em that sets lines of `font` at `multiple` of its single line. */
export function lineGapEm(font: StyleFont, multiple: number): number {
   const { capHeight, singleLine } = FONT_FACES[font]
   return rounded(multiple * singleLine - capHeight, 3)
}

/** The multiple of the single line of `font` that a gap in em amounts to. */
export function lineSpacingMultiple(font: StyleFont, gapEm: number = UNSET_LINE_GAP_EM): number {
   const { capHeight, singleLine } = FONT_FACES[font]
   return rounded((gapEm + capHeight) / singleLine, 2)
}

/** The weight `font` prints for `weight`: itself, else the closest one it has, the lighter of two as close. */
export function nearestWeight(font: StyleFont, weight: StyleWeight): StyleWeight {
   const distance = (candidate: StyleWeight): number => Math.abs(WEIGHT_VALUES[candidate] - WEIGHT_VALUES[weight])
   return FONT_FACES[font].weights.reduce((nearest, candidate) => (distance(candidate) < distance(nearest) ? candidate : nearest))
}
