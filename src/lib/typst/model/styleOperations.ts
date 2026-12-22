/*
 * Edits of a document's styles: one field of Body or of a named style, the accent, the heading numbering. Setting a
 * field to undefined makes it follow the base look again, and a look left with no field goes with it. An edit changing
 * nothing, or naming a field the style does not print, returns the document itself. Undo: each coalesces as a document
 * property, one kind per style and field.
 */

// -- Utils Imports --
import { namedStyleFields } from './styleFields'

// -- Type Imports --
import type { BodyLook, HeadingLook, NamedLooks, NamedStyleId, OperationResult, TypstDocument, TypstStyles } from './types'

/** `holder` with `key` set, or without it for undefined; the same reference when nothing changes. */
function withField<Holder extends object, Key extends keyof Holder>(holder: Holder, key: Key, value: Holder[Key] | undefined): Holder {
   if (holder[key] === value) return holder
   if (value !== undefined) return { ...holder, [key]: value }
   const { [key]: _removed, ...rest } = holder
   return rest as Holder
}

function orAbsent<Holder extends object>(holder: Holder): Holder | undefined {
   return Object.keys(holder).length === 0 ? undefined : holder
}

function withStyles(document: TypstDocument, styles: TypstStyles): OperationResult {
   return { document: styles === document.styles ? document : { ...document, styles }, touched: [] }
}

export function setBodyField<Field extends keyof BodyLook>(document: TypstDocument, field: Field, value: BodyLook[Field] | undefined): OperationResult {
   const text = document.styles.text ?? {}
   const next = withField(text, field, value)
   return withStyles(document, next === text ? document.styles : withField(document.styles, 'text', orAbsent(next)))
}

export function setNamedField<Field extends keyof HeadingLook>(
   document: TypstDocument, styleId: NamedStyleId, field: Field, value: HeadingLook[Field] | undefined,
): OperationResult {
   const { styles } = document
   if (!namedStyleFields(styleId, styles.base).includes(field)) return { document, touched: [] }
   const named: NamedLooks = styles.named ?? {}
   const look: HeadingLook = named[styleId] ?? {}
   const next = withField(look, field, value)
   if (next === look) return { document, touched: [] }
   return withStyles(document, withField(styles, 'named', orAbsent(withField(named, styleId, orAbsent(next)))))
}

export function setAccent(document: TypstDocument, accent: string | undefined): OperationResult {
   return withStyles(document, withField(document.styles, 'accent', accent))
}

export function setHeadingNumbering(document: TypstDocument, numbering: TypstStyles['headingNumbering']): OperationResult {
   return withStyles(document, withField(document.styles, 'headingNumbering', numbering))
}
