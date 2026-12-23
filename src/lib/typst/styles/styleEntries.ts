/*
 * A style field as a control shows it: what prints, and what it goes back to once the style no longer sets it. Both
 * come from the resolver, so a control and its reset never name a value the page would not print.
 */

// -- Utils Imports --
import { customStyleOf } from '../model/customStyles'
import { customStyleIdOf, isCustomCard, resolvedBody, resolvedCustomLook, resolvedStyle, type ResolvedBody, type ResolvedLook, type StyleCardId } from './resolve'

// -- Type Imports --
import type { TypstStyles } from '../model/types'

export interface StyleEntry<Resolved> {
   shown:   Resolved
   /** The field with nothing set on this style. */
   follows: Resolved
}

export function bodyEntry<Field extends keyof ResolvedBody>(styles: TypstStyles, field: Field): StyleEntry<ResolvedBody[Field]> {
   const without = { ...styles, text: { ...styles.text, [field]: undefined } }
   return { shown: resolvedBody({ styles })[field], follows: resolvedBody({ styles: without })[field] }
}

/** A style's field; Body's as a paragraph prints it. */
export function namedEntry<Field extends keyof ResolvedLook>(styles: TypstStyles, styleId: StyleCardId, field: Field): StyleEntry<ResolvedLook[Field]> {
   if (styleId === 'body' || isCustomCard(styleId)) {
      const look = styleId === 'body' ? {} : customStyleOf(styles, customStyleIdOf(styleId))?.look ?? {}
      return { shown: resolvedCustomLook({ styles }, look)[field], follows: resolvedCustomLook({ styles }, { ...look, [field]: undefined })[field] }
   }
   const without = { ...styles, named: { ...styles.named, [styleId]: { ...styles.named?.[styleId], [field]: undefined } } }
   return { shown: resolvedStyle({ styles }, styleId)[field], follows: resolvedStyle({ styles: without }, styleId)[field] }
}

/** Whether a style differs from what a new document has. The author's own has nothing to differ from. */
export function isStyleChanged(styles: TypstStyles, styleId: StyleCardId): boolean {
   if (isCustomCard(styleId)) return false
   if (styleId === 'body') return isNumbered(styles) || Object.values(resolvedBody({ styles })).some(field => field.source === 'set')
   return styles.named?.[styleId] !== undefined || (styleId === 'caption' && styles.captionNumbers === false)
}

export function isNumbered(styles: TypstStyles): boolean {
   return styles.headingNumbering !== undefined && styles.headingNumbering !== 'none'
}
