/*
 * A style field as a control shows it: what prints, and what it goes back to once the style no longer sets it. Both
 * come from the resolver, so a control and its reset never name a value the page would not print.
 */

// -- Utils Imports --
import { resolvedBody, resolvedStyle, type ResolvedBody, type ResolvedLook } from './resolve'

// -- Type Imports --
import type { NamedStyleId, TypstStyles } from '../model/types'

export interface StyleEntry<Resolved> {
   shown:   Resolved
   /** The field with nothing set on this style. */
   follows: Resolved
}

export function bodyEntry<Field extends keyof ResolvedBody>(styles: TypstStyles, field: Field): StyleEntry<ResolvedBody[Field]> {
   const without = { ...styles, text: { ...styles.text, [field]: undefined } }
   return { shown: resolvedBody({ styles })[field], follows: resolvedBody({ styles: without })[field] }
}

export function namedEntry<Field extends keyof ResolvedLook>(styles: TypstStyles, styleId: NamedStyleId, field: Field): StyleEntry<ResolvedLook[Field]> {
   const without = { ...styles, named: { ...styles.named, [styleId]: { ...styles.named?.[styleId], [field]: undefined } } }
   return { shown: resolvedStyle({ styles }, styleId)[field], follows: resolvedStyle({ styles: without }, styleId)[field] }
}

/** Whether a style sets anything a card shows. */
export function isStyleChanged(styles: TypstStyles, styleId: 'body' | NamedStyleId): boolean {
   if (styleId === 'body') return isNumbered(styles) || Object.values(resolvedBody({ styles })).some(field => field.source === 'set')
   return styles.named?.[styleId] !== undefined
}

export function isNumbered(styles: TypstStyles): boolean {
   return styles.headingNumbering !== undefined && styles.headingNumbering !== 'none'
}
