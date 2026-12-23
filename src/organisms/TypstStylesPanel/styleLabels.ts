/* The names and value texts of the Styles panel, in the app's language. */

// -- Utils Imports --
import { FONT_FACES, type StyleFont, type StyleWeight } from '../../lib/typst/styles/fontFaces'
import { styleName } from '../../lib/typst/styles/styleName'

// -- Type Imports --
import type { T } from '../../lib/i18n'
import type { NamedStyleId, TypstStyles } from '../../lib/typst/model/types'
import type { StyleCardId, StyleSource } from '../../lib/typst/styles/resolve'

export { styleName }
export type { StyleCardId }

const GENERIC_FAMILY: Record<StyleFont, string> = { serif: 'serif', sans: 'sans-serif', mono: 'monospace' }

export function usesText(t: T, styleId: 'body' | NamedStyleId, styles: TypstStyles): string {
   if (styleId === 'body') return t.typstStyleUsesBody
   if (styleId === 'title') return t.typstStyleUsesTitle
   if (styleId === 'caption') return t.typstStyleUsesCaption
   return t.typstStyleUsesNamed.replace('{style}', styleName(t, styleId, styles))
}

/** A sentence naming a count: `one` for exactly one, else `many` with its {count}. */
export function countText(one: string, many: string, count: number): string {
   return count === 1 ? one : many.replace('{count}', String(count))
}

export function fontName(t: T, font: StyleFont): string {
   return { serif: t.typstStyleSerif, sans: t.typstStyleSans, mono: t.typstStyleMono }[font]
}

export function weightName(t: T, weight: StyleWeight): string {
   return { regular: t.typstStyleRegular, medium: t.typstStyleMedium, semibold: t.typstStyleSemibold, bold: t.typstStyleBold }[weight]
}

/** Where a value that a style does not set comes from. */
export function sourceName(t: T, source: StyleSource): string {
   return source === 'body' ? t.typstStyleBody : t.typstStyleDefault
}

/** A face as a CSS font family, for a sample of it. */
export function cssFamily(font: StyleFont): string {
   return `'${FONT_FACES[font].family}', ${GENERIC_FAMILY[font]}`
}

/** Points a style follows, to one decimal: a base size times a factor has more than its field has room for. */
export function followedPoints(points: number): number {
   return Math.round(points * 10) / 10
}

/** A line spacing multiple: one decimal when that is exact, else two. */
export function spacingText(multiple: number): string {
   const tenths = multiple * 10
   return multiple.toFixed(Math.abs(tenths - Math.round(tenths)) < 1e-9 ? 1 : 2)
}
