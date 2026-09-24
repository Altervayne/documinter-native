/*
 * Undo coalescing keys for Typst edits. Two edits with the same key inside the history's coalescing window
 * merge into one step: typing in one field of one node, or dragging one property of one node. Structural
 * edits share one key but are recorded without coalescing, so a delete right after typing stays its own
 * step.
 */

// -- Type Imports --
import type { TextFieldRef } from './textEdits'
import type { NodeId } from './types'

export const TYPST_STRUCTURE_UNDO_KIND = 'typst-structure'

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

export function typstPropertyUndoKind(nodeId: NodeId, property: string): string {
   return `typst-prop:${nodeId}:${property}`
}
