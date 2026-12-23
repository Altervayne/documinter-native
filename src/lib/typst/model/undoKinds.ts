/*
 * Undo coalescing keys for Typst edits. Two edits with the same key inside the history's coalescing window
 * merge into one step: typing in one field of one node, or dragging one property of one node. Structural
 * edits share one key but are recorded without coalescing, so a delete right after typing stays its own
 * step.
 */

// -- Type Imports --
import type { RuleTarget } from './ruleSites'
import type { TextFieldRef } from './textEdits'
import type { NamedStyleField } from './styleFields'
import type { CustomCardId } from '../styles/resolve'
import type { BodyLook, DataPath, NamedStyleId, NodeId, SampleId } from './types'

export const TYPST_STRUCTURE_UNDO_KIND = 'typst-structure'

/** Setting the document language. */
export const TYPST_DOCUMENT_LANGUAGE_UNDO_KIND = 'typst-document-language'

/** Setting the document accent. */
export const TYPST_ACCENT_UNDO_KIND = 'typst-style:accent'

/** Choosing which headings are numbered. */
export const TYPST_HEADING_NUMBERING_UNDO_KIND = 'typst-style:numbering'

/** Turning the numbers of the captions on or off. */
export const TYPST_CAPTION_NUMBERS_UNDO_KIND = 'typst-style:caption-numbers'

/** Making, renaming or deleting a custom style, or putting a paragraph in one: never coalesced. */
export const TYPST_CUSTOM_STYLES_UNDO_KIND = 'typst-custom-styles'

/** One field of Body: a held control is one step, two fields are two. */
export function typstBodyStyleUndoKind(field: keyof BodyLook): string {
   return `typst-style:body:${field}`
}

/** One field of a named style or of a custom one, as Body's. */
export function typstNamedStyleUndoKind(styleId: NamedStyleId | CustomCardId, field: NamedStyleField): string {
   return `typst-style:${styleId}:${field}`
}

function fieldKey(field: TextFieldRef): string {
   switch (field.kind) {
      case 'listItem':    return `listItem:${field.itemId}`
      case 'tableHeader': return `tableHeader:${field.column}`
      case 'tableCell':   return `tableCell:${field.row}:${field.column}`
      default:            return field.kind
   }
}

export function typstTextUndoKind(nodeId: NodeId, field: TextFieldRef): string {
   return `typst-text:${nodeId}:${fieldKey(field)}`
}

/** Whether an undo kind is text typed in a field (see typstTextUndoKind). */
export function isTypstTextUndoKind(kind: string): boolean {
   return kind.startsWith('typst-text:')
}

export function typstPropertyUndoKind(nodeId: NodeId, property: string): string {
   return `typst-prop:${nodeId}:${property}`
}

/** Binding a property to the data or clearing its binding: one step each. A grid cell's names its cell, a repeated
 *  table row's its range's first row. */
export function typstBindingUndoKind(nodeId: NodeId, property: string, holder?: NodeId | number): string {
   return typstPropertyUndoKind(nodeId, holder === undefined ? `from:${property}` : `from:${holder}:${property}`)
}

/** A placed item's frame moved, resized or rotated. A released drag records without coalescing, so two drags
 *  are two steps; arrow-key nudges coalesce, so a held key is one. */
export function typstPlacedFrameUndoKind(nodeId: NodeId): string {
   return typstPropertyUndoKind(nodeId, 'frame')
}

/** A grid's or a table's column widths, a divider drag or the widths control. */
export function typstColumnWidthsUndoKind(nodeId: NodeId): string {
   return typstPropertyUndoKind(nodeId, 'columns')
}

/** One setting of a page template: its name, paper, orientation, margins, first-page content start or guides (an add,
 *  a move, a delete or a clear, each recorded without coalescing). */
export function typstMasterUndoKind(
   masterId: NodeId,
   setting:  'name' | 'paper' | 'orientation' | 'margins' | 'firstContentTop' | 'guides',
): string {
   return `typst-master:${masterId}:${setting}`
}

/** One guide nudged by the arrow keys: the nudges coalesce, so a held key is one step. */
export function typstGuideUndoKind(masterId: NodeId, guideId: string): string {
   return `typst-guide:${masterId}:${guideId}`
}

/** One guide's own color: the changes coalesce while the picker drags. */
export function typstGuideColorUndoKind(masterId: NodeId, guideId: string): string {
   return `typst-guide-color:${masterId}:${guideId}`
}

/** Adding or deleting a guide category, never coalesced. */
export const TYPST_GUIDE_CATEGORIES_UNDO_KIND = 'typst-guide-categories'

/** One setting of a guide category, or of Uncategorized for null. The color coalesces while the picker drags; the
 *  others are recorded without coalescing. */
export function typstGuideCategoryUndoKind(categoryId: string | null, setting: 'name' | 'color' | 'shown' | 'locked'): string {
   // A category id is never empty, so the empty one stands for Uncategorized.
   return `typst-guide-category:${categoryId ?? ''}:${setting}`
}

/** Editing one property of one data field (its label, format, decimals...). */
export function typstPressFieldUndoKind(path: DataPath, property: string): string {
   return `typst-press-field:${path}:${property}`
}

function targetKey(target: RuleTarget): string {
   switch (target.kind) {
      case 'node':  return 'node'
      case 'rows':  return `rows:${target.row}`
      case 'cell':  return `cell:${target.row}:${target.column}`
      case 'chip':  return `chip:${fieldKey(target.field)}:${target.offset}`
      case 'range': return `range:${target.range}`
      case 'items': return 'items'
      case 'filter': return `filter:${target.row}`
   }
}

/** Editing one target's visibility ('visibility') or one of its style rules ('style:<index>'). */
export function typstRuleUndoKind(target: RuleTarget, part: 'visibility' | `style:${number}`): string {
   return `typst-rule:${target.nodeId}:${targetKey(target)}:${part}`
}

/** Editing the data of one sample. */
export function typstPressSampleUndoKind(sampleId: SampleId): string {
   return `typst-press-sample:${sampleId}`
}
