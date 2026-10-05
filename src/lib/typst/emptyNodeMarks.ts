/*
 * Where the canvas draws the placeholder of an empty node: over each box the compile gave it on a page. The box
 * exists because the emitter keeps a blank line or a blank box for every empty node, and both read emptiness
 * from the same predicate, so a placeholder never lands on a node that prints something. A grid cell holding
 * nothing is an empty node too, boxed under its own id; a grid whose cells all hold nothing shows theirs, not its
 * own.
 */

// -- Type Imports --
import type { ClickRegion } from './compilePreview'
import type { TypstBlockKind } from './blockKinds'
import type { NodeId, TypstDocument } from './model/types'

// -- Utils Imports --
import { kindOfNode } from './blockKinds'
import { isEmptyNode } from './emptyNodes'
import { findCell, findNode } from './model/nodeIndex'
import { slotOf } from './model/slotSetting'

// #########
// # TYPES #
// #########

/** One empty node's box on a page and what its placeholder says. `nodeId` is a grid cell's id for an empty cell. */
export interface EmptyNodeMark {
   nodeId:      NodeId
   kind:        TypstBlockKind | 'cell'
   /** An image with no file: its placeholder asks for a file rather than for text. */
   choosesFile: boolean
   /** Whether a double-click opens an editor for it, so the placeholder may promise one. */
   opensEditor: boolean
   /** A slot block's placeholder, else its label, said in place of its kind. Absent when it has neither. */
   placeholder?: string
   region:      ClickRegion
}

// ##############
// # PUBLIC API #
// ##############

/** The placeholders of the empty nodes boxed on one page, in click-map order. */
export function emptyNodeMarks(document: TypstDocument, clickMap: readonly ClickRegion[], page: number): EmptyNodeMark[] {
   const marks: EmptyNodeMark[] = []
   for (const region of clickMap) {
      if (region.page !== page) continue
      const node = findNode(document, region.id)?.node
      if (node === undefined) {
         if (findCell(document, region.id)?.cell.body.length === 0) {
            marks.push({ nodeId: region.id, kind: 'cell', choosesFile: false, opensEditor: false, region })
         }
         continue
      }
      if (!isEmptyNode(node) || (node.kind === 'grid' && node.cells.length > 0)) continue
      const slot = slotOf(node)
      // A slot is filled where it stands: its mark says its placeholder, else its label, and promises no editor.
      const placeholder = slot === undefined ? '' : slot.placeholder.trim() === '' ? slot.label.trim() : slot.placeholder.trim()
      marks.push({
         nodeId:      node.id,
         kind:        slot === undefined ? kindOfNode(node) : 'slot',
         choosesFile: node.kind === 'block' && node.type === 'image',
         opensEditor: slot === undefined && (node.kind === 'block' || node.kind === 'raw'),
         region,
         ...placeholder === '' ? {} : { placeholder },
      })
   }
   return marks
}
