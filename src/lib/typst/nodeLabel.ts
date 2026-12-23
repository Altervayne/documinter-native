/*
 * The localized display name of a Typst node: a leaf reads as its block type, the structured and special
 * nodes by their own names.
 */

// -- Utils Imports --
import { blockTypeLabel } from '../blockTypeLabel'

// -- Type Imports --
import type { FlowNode } from './model/types'
import type { T } from '../i18n'

export function typstNodeLabel(node: FlowNode, t: T): string {
   switch (node.kind) {
      case 'block':      return blockTypeLabel(node.type, t)
      case 'grid':       return t.typstNodeGrid
      case 'columns':    return t.typstNodeColumns
      case 'repeat':     return t.typstNodeRepeat
      case 'placed':     return t.typstNodePlaced
      case 'break':      return t.typstNodeBreak
      case 'contents':   return t.typstCatalogContents
      case 'raw':        return t.typstNodeRaw
      case 'pageNumber': return t.typstNodePageNumber
      case 'title':      return t.typstNodeTitle
   }
}
