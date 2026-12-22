/* The names and value texts of the Styles panel, in the app's language. */

// -- Utils Imports --
import { FONT_FACES, type StyleFont, type StyleWeight } from '../../lib/typst/styles/fontFaces'

// -- Type Imports --
import type { T } from '../../lib/i18n'
import type { NamedStyleId } from '../../lib/typst/model/types'
import type { StyleSource } from '../../lib/typst/styles/resolve'

export type StyleCardId = 'body' | NamedStyleId

const GENERIC_FAMILY: Record<StyleFont, string> = { serif: 'serif', sans: 'sans-serif', mono: 'monospace' }

export function styleName(t: T, styleId: StyleCardId): string {
   switch (styleId) {
      case 'body':  return t.typstStyleBody
      case 'title': return t.typstStyleTitle
      case 'h1':    return t.typstStyleHeading1
      case 'h2':    return t.typstStyleHeading2
      case 'h3':    return t.typstStyleHeading3
      case 'quote': return t.typstStyleQuote
   }
}

export function usesText(t: T, styleId: StyleCardId): string {
   if (styleId === 'body') return t.typstStyleUsesBody
   if (styleId === 'title') return t.typstStyleUsesTitle
   return t.typstStyleUsesNamed.replace('{style}', styleName(t, styleId))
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
