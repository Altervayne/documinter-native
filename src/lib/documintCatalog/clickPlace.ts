/*
 * Where a click on a Documint catalog card puts its new block, and the write that puts it there. The anchor is the
 * selected block; else the block holding the caret; else the last top-level block fully in view; else the end of the
 * last section, or a first section when the document has none. The new block lands right after its anchor, in the
 * anchor's own list: a section body, or a container column. A Two columns card never lands in a column: anchored there,
 * it lands after that column's container. Framework free.
 */

// -- Lib Imports --
import { mkSection, type BlockLoc } from '../document'

// -- Type Imports --
import type { Block, BlockType, Section } from '../../types'

// #########
// # TYPES #
// #########

/** Where a new block lands: in a list before a block of it (at its end when null), or in a first section. */
export type NewBlockPlace =
   | { kind: 'list'; loc: BlockLoc; beforeBlockId: string | null }
   | { kind: 'newSection' }

/** One rendered wrapper of a top-level block; a paragraph split across pages has one per fragment. */
export interface BlockBox {
   blockId: string
   top:     number
   bottom:  number
}

/** What the canvas shows at the click. */
export interface ClickFacts {
   selectedBlockId: string | null
   /** The innermost block of the focused text field, or null. */
   caretBlockId:    string | null
   boxes:           readonly BlockBox[]
   /** The visible band of the canvas scroll element. */
   viewTop:         number
   viewBottom:      number
}

// ###########
// # HELPERS #
// ###########

/** The place right after a block, or null when the document does not hold it. */
function placeAfter(sections: Section[], blockId: string, type: BlockType): NewBlockPlace | null {
   for (const section of sections) {
      const sectionLoc: BlockLoc = { kind: 'section', sectionId: section.id }
      for (const [index, block] of section.blocks.entries()) {
         const nextId = section.blocks[index + 1]?.id ?? null
         if (block.id === blockId) return { kind: 'list', loc: sectionLoc, beforeBlockId: nextId }
         if (block.type !== 'container') continue
         for (const side of ['left', 'right'] as const) {
            const column = block[side] ?? []
            const columnIndex = column.findIndex(inner => inner.id === blockId)
            if (columnIndex === -1) continue
            if (type === 'container') return { kind: 'list', loc: sectionLoc, beforeBlockId: nextId }
            const loc: BlockLoc = { kind: 'column', sectionId: section.id, blockId: block.id, side }
            return { kind: 'list', loc, beforeBlockId: column[columnIndex + 1]?.id ?? null }
         }
      }
   }
   return null
}

/** The last top-level block, in document order, whose every fragment sits inside the visible band. */
function lastFullyInView(sections: Section[], facts: ClickFacts): string | null {
   const fragments = new Map<string, BlockBox[]>()
   for (const box of facts.boxes) fragments.set(box.blockId, [...(fragments.get(box.blockId) ?? []), box])
   const isInView = (blockId: string): boolean => {
      const boxes = fragments.get(blockId)
      return boxes !== undefined && boxes.every(box => box.top >= facts.viewTop && box.bottom <= facts.viewBottom)
   }
   const order = sections.flatMap(section => section.blocks.map(block => block.id))
   return order.findLast(isInView) ?? null
}

// ##############
// # PUBLIC API #
// ##############

/** Where a card's click puts a block of `type`. */
export function clickPlace(sections: Section[], type: BlockType, facts: ClickFacts): NewBlockPlace {
   const anchors = [facts.selectedBlockId, facts.caretBlockId, lastFullyInView(sections, facts)]
   for (const anchor of anchors) {
      const place = anchor === null ? null : placeAfter(sections, anchor, type)
      if (place !== null) return place
   }
   const lastSection = sections.at(-1)
   if (lastSection === undefined) return { kind: 'newSection' }
   return { kind: 'list', loc: { kind: 'section', sectionId: lastSection.id }, beforeBlockId: null }
}

/** The sections with `block` at the place. A list the document no longer holds, or a container aimed at a column,
 *  leaves them as they are. A first section is titled `sectionTitle`; a document that has gained a section meanwhile
 *  takes the block at the end of its last one. */
export function withNewBlock(sections: Section[], place: NewBlockPlace, block: Block, sectionTitle: string): Section[] {
   if (place.kind === 'newSection') {
      const lastSection = sections.at(-1)
      if (lastSection === undefined) return [{ ...mkSection(sectionTitle), blocks: [block] }]
      return sections.map(section => (section === lastSection ? { ...section, blocks: [...section.blocks, block] } : section))
   }
   const { loc, beforeBlockId } = place
   const insert = (blocks: Block[]): Block[] => {
      const found = beforeBlockId === null ? -1 : blocks.findIndex(candidate => candidate.id === beforeBlockId)
      const index = found === -1 ? blocks.length : found
      return [...blocks.slice(0, index), block, ...blocks.slice(index)]
   }
   if (loc.kind === 'column' && block.type === 'container') return sections
   const section = sections.find(candidate => candidate.id === loc.sectionId)
   if (section === undefined) return sections
   if (loc.kind === 'section') return sections.map(candidate => (candidate === section ? { ...section, blocks: insert(section.blocks) } : candidate))
   const container = section.blocks.find(candidate => candidate.id === loc.blockId && candidate.type === 'container')
   if (container === undefined) return sections
   const blocks = section.blocks.map(candidate => (candidate === container ? { ...container, [loc.side]: insert(container[loc.side] ?? []) } : candidate))
   return sections.map(candidate => (candidate === section ? { ...section, blocks } : candidate))
}
