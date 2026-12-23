/*
 * Edits of a document's styles: one field of Body or of a named style, the accent, the heading numbering. Setting a
 * field to undefined makes it follow the base look again, and a look left with no field goes with it. An edit changing
 * nothing, or naming a field the style does not print, returns the document itself. Undo: each coalesces as a document
 * property, one kind per style and field.
 *
 * The author's paragraph styles are made, named, applied and deleted here too, each one step. Deleting one puts its
 * paragraphs back in Body, in the flow, the page templates and every container; a table cell holds text, not
 * paragraphs, and has none.
 */

// -- Utils Imports --
import { customStyleOf, freeStyleName } from './customStyles'
import { findNode } from './nodeIndex'
import { updateLeaf } from './operations'
import { MAX_CUSTOM_STYLES, namedStyleFields } from './styleFields'
import { mapEveryNode } from './treeUpdate'

// -- Type Imports --
import type { BodyLook, CustomStyle, HeadingLook, NamedLooks, NamedStyleId, NodeId, OperationResult, TextLook, TypstDocument, TypstStyles } from './types'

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

export function setCaptionNumbers(document: TypstDocument, numbers: TypstStyles['captionNumbers']): OperationResult {
   return withStyles(document, withField(document.styles, 'captionNumbers', numbers))
}

// ####################
// # PARAGRAPH STYLES #
// ####################

function withCustomStyle(document: TypstDocument, styleId: string, map: (style: CustomStyle) => CustomStyle): OperationResult {
   const style = customStyleOf(document.styles, styleId)
   if (style === undefined) return { document, touched: [] }
   const next = map(style)
   if (next === style) return { document, touched: [] }
   return withStyles(document, { ...document.styles, custom: document.styles.custom?.map(entry => (entry === style ? next : entry)) })
}

export function setCustomField<Field extends keyof TextLook>(
   document: TypstDocument, styleId: string, field: Field, value: TextLook[Field] | undefined,
): OperationResult {
   return withCustomStyle(document, styleId, style => {
      const look = withField(style.look, field, value)
      return look === style.look ? style : { ...style, look }
   })
}

/** Adds a style at the end of the list, `name` numbered when it is taken. Made from a paragraph, it starts from the
 *  look of the style the paragraph is in, takes the paragraph's own color over it, and the paragraph prints in it. */
export function createStyle(document: TypstDocument, styleId: string, name: string, paragraphId: NodeId | null = null): OperationResult {
   if (name.trim() === '' || customStyleOf(document.styles, styleId) !== undefined) return { document, touched: [] }
   if ((document.styles.custom?.length ?? 0) >= MAX_CUSTOM_STYLES) return { document, touched: [] }
   const node = paragraphId === null ? undefined : findNode(document, paragraphId)?.node
   const paragraph = node?.kind === 'block' && node.type === 'p' ? node : null
   const look: TextLook = {
      ...customStyleOf(document.styles, paragraph?.styleId)?.look,
      ...(paragraph?.color === undefined ? {} : { color: paragraph.color }),
   }
   const style: CustomStyle = { id: styleId, name: freeStyleName(document.styles, name), look }
   const added = withStyles(document, { ...document.styles, custom: [...document.styles.custom ?? [], style] })
   return paragraph === null ? added : updateLeaf(added.document, paragraph.id, { styleId, color: undefined })
}

/** An empty name leaves the style as it is, and a taken one is numbered. */
export function renameStyle(document: TypstDocument, styleId: string, name: string): OperationResult {
   if (name.trim() === '') return { document, touched: [] }
   return withCustomStyle(document, styleId, style => {
      const free = freeStyleName(document.styles, name, styleId)
      return free === style.name ? style : { ...style, name: free }
   })
}

/** Deletes a style and puts the paragraphs it had back in Body. */
export function deleteStyle(document: TypstDocument, styleId: string): OperationResult {
   if (customStyleOf(document.styles, styleId) === undefined) return { document, touched: [] }
   const back = mapEveryNode(document, node => {
      if (node.kind !== 'block' || node.styleId !== styleId) return node
      const { styleId: _deleted, ...rest } = node
      return rest
   })
   const kept = (document.styles.custom ?? []).filter(style => style.id !== styleId)
   return withStyles(back, withField(document.styles, 'custom', kept.length === 0 ? undefined : kept))
}

/** Puts a paragraph in a custom style, or back in Body for null. */
export function applyStyle(document: TypstDocument, nodeId: NodeId, styleId: string | null): OperationResult {
   const node = findNode(document, nodeId)?.node
   if (node?.kind !== 'block' || node.type !== 'p') return { document, touched: [] }
   if (styleId !== null && customStyleOf(document.styles, styleId) === undefined) return { document, touched: [] }
   return updateLeaf(document, nodeId, { styleId: styleId ?? undefined })
}
