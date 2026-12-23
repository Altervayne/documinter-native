/* The name of each style, in the app's language. */

// -- Type Imports --
import type { T } from '../../i18n'
import type { StyleCardId } from './resolve'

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
