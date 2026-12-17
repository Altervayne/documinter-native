/*
 * Reading order of the blocks of a Documint document, for the keyboard walk and the selection that follows a removal.
 * Top-level blocks run through the sections in order (an empty section adds none); a block in a container column
 * stays in its column, and a container counts as one block. Plain data in, ids out.
 */

// -- Type Imports --
import type { Block, Section } from '../../types'

// #########
// # TYPES #
// #########

/** The run of blocks a block sits in, and its place there. */
interface BlockRun {
   run:   Block[]
   index: number
}

// ###########
// # HELPERS #
// ###########

function columnsOf(container: Block): Block[][] {
   return [container.left ?? [], container.right ?? []]
}

/** The blocks a block walks among: every top-level block in document order, or the column it sits in. */
function runOf(sections: Section[], blockId: string): BlockRun | null {
   const topLevel = sections.flatMap(section => section.blocks)
   const topIndex = topLevel.findIndex(block => block.id === blockId)
   if (topIndex !== -1) return { run: topLevel, index: topIndex }
   for (const block of topLevel) {
      for (const column of columnsOf(block)) {
         const index = column.findIndex(inner => inner.id === blockId)
         if (index !== -1) return { run: column, index }
      }
   }
   return null
}

// ##############
// # PUBLIC API #
// ##############

/** The block after this one at its level, or null at the end or for an unknown id. */
export function nextBlockId(sections: Section[], blockId: string): string | null {
   const found = runOf(sections, blockId)
   return found?.run[found.index + 1]?.id ?? null
}

/** The block before this one at its level, or null at the start or for an unknown id. */
export function previousBlockId(sections: Section[], blockId: string): string | null {
   const found = runOf(sections, blockId)
   return found === null || found.index === 0 ? null : found.run[found.index - 1].id
}

/** The container a column block sits in; null for a top-level block or an unknown id. */
export function parentBlockId(sections: Section[], blockId: string): string | null {
   for (const section of sections) {
      for (const block of section.blocks) {
         if (columnsOf(block).some(column => column.some(inner => inner.id === blockId))) return block.id
      }
   }
   return null
}

/** The block to select once this one is removed: the next at its level, else the previous, else null. */
export function neighbourAfterRemoval(sections: Section[], blockId: string): string | null {
   return nextBlockId(sections, blockId) ?? previousBlockId(sections, blockId)
}
