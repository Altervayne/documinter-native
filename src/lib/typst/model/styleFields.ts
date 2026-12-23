/*
 * What a style can set, shared by the strict reader and the operations: the named styles, the fields each one prints
 * in each base, and the limits of a value.
 */

// -- Utils Imports --
import { FONT_FACES, WEIGHT_VALUES } from '../styles/fontFaces'

// -- Type Imports --
import type { HeadingLook, NamedStyleId, TextLook, TypstStyles } from './types'

/** A field of any named look; a style takes the ones `namedStyleFields` lists. */
export type NamedStyleField = keyof HeadingLook

export const NAMED_STYLE_IDS = ['title', 'h1', 'h2', 'h3', 'caption', 'quote'] as const satisfies readonly NamedStyleId[]

export const STYLE_FONTS:   ReadonlySet<string> = new Set(Object.keys(FONT_FACES))
export const STYLE_WEIGHTS: ReadonlySet<string> = new Set(Object.keys(WEIGHT_VALUES))

/** The most custom styles a stored document holds, and the longest name of one. */
export const MAX_CUSTOM_STYLES = 200
export const MAX_STYLE_NAME_LENGTH = 80

/** Under about 0.6 the gap between lines turns negative and they overlap. */
export const MIN_LINE_SPACING = 0.7

/** The fields a custom style sets, and the ones every named style has. */
export const TEXT_LOOK_FIELDS = ['font', 'sizePt', 'weight', 'italic', 'color', 'spaceAbovePt', 'spaceBelowPt'] as const satisfies readonly (keyof TextLook)[]

/** The fields a named style prints in `base`: a heading's line, and the side bar and the capitals only where the
 *  Documint look draws them. */
export function namedStyleFields(styleId: NamedStyleId, base: TypstStyles['base']): readonly NamedStyleField[] {
   if (styleId === 'title' || styleId === 'quote' || styleId === 'caption') return TEXT_LOOK_FIELDS
   const fields: NamedStyleField[] = [...TEXT_LOOK_FIELDS, 'lineBelow']
   if (base === 'documint' && styleId === 'h1') fields.push('sideBar')
   if (base === 'documint' && styleId === 'h3') fields.push('capitals')
   return fields
}

/** The line weights a divider takes, in points. */
export const MIN_DIVIDER_WEIGHT_PT = 0.1
export const MAX_DIVIDER_WEIGHT_PT = 20
