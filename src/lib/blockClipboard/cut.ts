/*
 * Cut: copy, then the removal Delete does. The plan carries the payload to write and the removal to commit once the
 * write has succeeded, so a clipboard that refuses the write deletes nothing. The removal finds the block by id in
 * the sections as they are when it runs, a container column included; a block gone by then removes nothing.
 */

// -- Utils Imports --
import { buildBlocksPayload } from './payload'

// -- Type Imports --
import type { Section } from '../../types'
import type { DocumintBlocksPayload } from './payload'

export interface BlocksCutPlan {
   /** What to write to the clipboard. */
   payload: DocumintBlocksPayload
   /** The removal, run against the sections as they are when the write has resolved. */
   remove:  (sections: Section[]) => Section[]
}

/** The sections without the block, top level or in a column; the same array when no block has the id. */
export function withoutBlock(sections: Section[], blockId: string): Section[] {
   let removed = false
   const next = sections.map(section => {
      if (section.blocks.some(block => block.id === blockId)) {
         removed = true
         return { ...section, blocks: section.blocks.filter(block => block.id !== blockId) }
      }
      const holder = section.blocks.find(block => [...(block.left ?? []), ...(block.right ?? [])].some(inner => inner.id === blockId))
      if (holder === undefined) return section
      removed = true
      const emptied = {
         ...holder,
         ...(holder.left === undefined ? {} : { left: holder.left.filter(inner => inner.id !== blockId) }),
         ...(holder.right === undefined ? {} : { right: holder.right.filter(inner => inner.id !== blockId) }),
      }
      return { ...section, blocks: section.blocks.map(block => (block === holder ? emptied : block)) }
   })
   return removed ? next : sections
}

/** The cut of a block anywhere on the canvas, or null for an unknown id. */
export function planCut(sections: Section[], blockId: string): BlocksCutPlan | null {
   const payload = buildBlocksPayload(sections, blockId)
   if (payload === null) return null
   return { payload, remove: current => withoutBlock(current, blockId) }
}
