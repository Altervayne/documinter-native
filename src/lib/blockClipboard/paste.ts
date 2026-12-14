/*
 * Paste: a verified payload landing in a Documint document as one operation. Paste is Duplicate from somewhere else:
 * every block, container child and list item gets a fresh id, and the references a block holds are kept as
 * Duplicate keeps them. An anchor another block already uses stays, and the block shows its duplicate-anchor warning;
 * a chart linked to a table the document does not hold stays linked and draws its last data. Both are counted for
 * the author. A refused paste returns the sections unchanged.
 */

// -- Utils Imports --
import { collectTableSources } from '../graphTableData'

// -- Type Imports --
import type { Block, ListItem, Section } from '../../types'
import type { VerifiedBlocksPayload } from './verifyImages'

// #########
// # TYPES #
// #########

/** Where a paste lands: right after a block (in its column when it sits in a container), or at the end of a section. */
export type BlocksPlace =
   | { kind: 'after'; blockId: string }
   | { kind: 'sectionEnd'; sectionId: string }

export type BlocksPasteRefusal =
   /** The block or section the place names is gone. */
   | 'placeGone'
   /** A container cannot sit in a column of another one. */
   | 'containerInColumn'
   /** Every block was left out, its picture unreadable. */
   | 'nothingToPaste'

export interface BlocksPasteResult {
   sections:         Section[]
   /** The ids of the pasted blocks in order; empty when nothing landed. */
   pasted:           string[]
   refusal:          BlocksPasteRefusal | null
   /** Image blocks left out because their picture could not be read. */
   skippedImages:    number
   /** Pasted blocks whose anchor another block of the document also uses. */
   duplicateAnchors: number
   /** Pasted charts linked to a table anchor the document does not hold. */
   unlinkedCharts:   number
   /** The anchors counted in `duplicateAnchors`, one per block, so a note can name one. */
   duplicateHandles: string[]
   /** The table anchors counted in `unlinkedCharts`, one per chart. */
   unlinkedHandles:  string[]
}

// ###########
// # HELPERS #
// ###########

function freshItems(items: ListItem[], newId: () => string): ListItem[] {
   return items.map(item => {
      const id = newId()
      return { ...item, id, children: freshItems(item.children, newId) }
   })
}

/** The block and the inner blocks of a container, outer first. */
function withInner(block: Block): Block[] {
   return [block, ...(block.left ?? []), ...(block.right ?? [])]
}

function insertAfter(blocks: Block[], blockId: string, inserted: Block[]): Block[] | null {
   const index = blocks.findIndex(block => block.id === blockId)
   return index === -1 ? null : [...blocks.slice(0, index + 1), ...inserted, ...blocks.slice(index + 1)]
}

/** The sections with `inserted` at the place, or the refusal. */
function landed(sections: Section[], place: BlocksPlace, inserted: Block[]): Section[] | BlocksPasteRefusal {
   if (place.kind === 'sectionEnd') {
      if (!sections.some(section => section.id === place.sectionId)) return 'placeGone'
      return sections.map(section => (section.id === place.sectionId ? { ...section, blocks: [...section.blocks, ...inserted] } : section))
   }
   for (const section of sections) {
      const topLevel = insertAfter(section.blocks, place.blockId, inserted)
      if (topLevel !== null) return sections.map(candidate => (candidate === section ? { ...section, blocks: topLevel } : candidate))
      for (const container of section.blocks) {
         for (const side of ['left', 'right'] as const) {
            const column = insertAfter(container[side] ?? [], place.blockId, inserted)
            if (column === null) continue
            if (inserted.some(block => block.type === 'container')) return 'containerInColumn'
            const blocks = section.blocks.map(block => (block === container ? { ...container, [side]: column } : block))
            return sections.map(candidate => (candidate === section ? { ...section, blocks } : candidate))
         }
      }
   }
   return 'placeGone'
}

// ##############
// # PUBLIC API #
// ##############

/** A deep copy of a block with a fresh id on it, its list items and its container children. `newId` is called in
 *  document order (the block, its items depth first, then the left column, then the right), so tests can predict it. */
export function withFreshIds(block: Block, newId: () => string): Block {
   const copy: Block = { ...block, id: newId() }
   if (block.items !== undefined) copy.items = freshItems(block.items, newId)
   if (block.left !== undefined) copy.left = block.left.map(inner => withFreshIds(inner, newId))
   if (block.right !== undefined) copy.right = block.right.map(inner => withFreshIds(inner, newId))
   return copy
}

/** Pastes a verified payload at a place. The result holds the sections as they are when nothing landed. */
export function pasteBlocks(sections: Section[], payload: VerifiedBlocksPayload, place: BlocksPlace, newId: () => string): BlocksPasteResult {
   const nothing = (refusal: BlocksPasteRefusal): BlocksPasteResult => ({
      sections, pasted: [], refusal, skippedImages: payload.skippedImages, duplicateAnchors: 0, unlinkedCharts: 0, duplicateHandles: [], unlinkedHandles: [],
   })
   if (payload.blocks.length === 0) return nothing('nothingToPaste')
   const inserted = payload.blocks.map(block => withFreshIds(block, newId))
   const next = landed(sections, place, inserted)
   if (typeof next === 'string') return nothing(next)

   const everyBlock = next.flatMap(section => section.blocks.flatMap(withInner))
   const handleUses = new Map<string, number>()
   for (const block of everyBlock) {
      if (block.handle) handleUses.set(block.handle, (handleUses.get(block.handle) ?? 0) + 1)
   }
   const tables = collectTableSources(next.flatMap(section => section.blocks))
   const pastedBlocks = inserted.flatMap(withInner)
   const duplicateHandles = pastedBlocks.flatMap(block => (block.handle && (handleUses.get(block.handle) ?? 0) > 1 ? [block.handle] : []))
   const unlinkedHandles = pastedBlocks.flatMap(block => {
      const source = block.graph?.source
      return source !== undefined && !tables.has(source.handle) ? [source.handle] : []
   })
   return {
      sections:         next,
      pasted:           inserted.map(block => block.id),
      refusal:          null,
      skippedImages:    payload.skippedImages,
      duplicateAnchors: duplicateHandles.length,
      unlinkedCharts:   unlinkedHandles.length,
      duplicateHandles,
      unlinkedHandles,
   }
}
