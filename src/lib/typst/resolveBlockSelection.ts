// -- Type Imports --
import type { Block, Section } from '../../types'

// #########
// # TYPES #
// #########

/** Where a selected block lives, resolved from its id so the canvas editor can target the right mutation.
 *  `container` is null for a block directly in a section body, or names the container block + column for a
 *  block nested in one of a container's two columns. */
export interface ResolvedBlockSelection {
   block:     Block
   sectionId: string
   container: { blockId: string; side: 'left' | 'right' } | null
}

// ############
// # RESOLVER #
// ############

/** Resolve a block id to its owning section (and container column, when nested). Returns null when no
 *  block matches, which happens transiently when a selection outlives the block it pointed at (for example
 *  right after a delete, before the click-map recompiles). A section-body block resolves before any
 *  container child, mirroring the document's own top-down order. */
export function resolveBlockSelection(sections: Section[], blockId: string): ResolvedBlockSelection | null {
   for (const section of sections) {
      for (const block of section.blocks) {
         if (block.id === blockId) {
            return { block, sectionId: section.id, container: null }
         }
         if (block.type === 'container') {
            const leftMatch = (block.left ?? []).find(child => child.id === blockId)
            if (leftMatch) {
               return { block: leftMatch, sectionId: section.id, container: { blockId: block.id, side: 'left' } }
            }
            const rightMatch = (block.right ?? []).find(child => child.id === blockId)
            if (rightMatch) {
               return { block: rightMatch, sectionId: section.id, container: { blockId: block.id, side: 'right' } }
            }
         }
      }
   }
   return null
}
