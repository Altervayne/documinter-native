/* The name of each style, in the app's language, or the one its author gave it. */

// -- Utils Imports --
import { customStyleOf } from '../model/customStyles'
import { customStyleIdOf } from './resolve'

// -- Type Imports --
import type { T } from '../../i18n'
import type { TypstStyles } from '../model/types'
import type { StyleCardId } from './resolve'

export function styleName(t: T, styleId: StyleCardId, styles: TypstStyles): string {
   switch (styleId) {
      case 'body':  return t.typstStyleBody
      case 'title': return t.typstStyleTitle
      case 'h1':    return t.typstStyleHeading1
      case 'h2':    return t.typstStyleHeading2
      case 'h3':    return t.typstStyleHeading3
      case 'caption': return t.typstStyleCaption
      case 'quote': return t.typstStyleQuote
      default:      return customStyleOf(styles, customStyleIdOf(styleId))?.name ?? t.typstStyleBody
   }
}
