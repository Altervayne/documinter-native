import { describe, expect, it } from 'vitest'

import { documintDropAt, dropLineKey, endLineKey, type CanvasDropBoxes, type DropListBoxes } from './dropTarget'
import type { BlockLoc } from '../document'

// The hit test of a catalog card held over the Documint canvas, over boxes laid out as the canvas draws them: one
// section on a 600 px wide sheet with three blocks and a two-column container, and a paged layout whose second
// sheet opens with the rest of a split paragraph.

const SECTION: BlockLoc = { kind: 'section', sectionId: 'section' }
const LEFT: BlockLoc = { kind: 'column', sectionId: 'section', blockId: 'box', side: 'left' }
const RIGHT: BlockLoc = { kind: 'column', sectionId: 'section', blockId: 'box', side: 'right' }

const area = (left: number, top: number, right: number, bottom: number) => ({ left, top, right, bottom })
const block = (blockId: string, top: number, bottom: number) => ({ blockId, top, bottom })

// Blocks at 100-140, 160-200, a container at 220-400 and a last block at 420-460; the Add block row at 480.
const SECTION_LIST: DropListBoxes = {
   loc:    SECTION,
   areas:  [area(100, 60, 700, 540)],
   blocks: [block('para', 100, 140), block('image', 160, 200), block('box', 220, 400), block('last', 420, 460)],
   endTop: 480,
}

const COLUMNS: DropListBoxes[] = [
   { loc: LEFT, areas: [area(100, 220, 390, 400)], blocks: [block('boxP', 250, 290), block('boxL', 310, 350)], endTop: 370 },
   { loc: RIGHT, areas: [area(410, 220, 700, 400)], blocks: [], endTop: 250 },
]

const FLAT: CanvasDropBoxes = { sections: [SECTION_LIST], columns: COLUMNS }

describe('documintDropAt', () => {
   it('lands before the block nearest the pointer', () => {
      expect(documintDropAt(FLAT, 'graph', 300, 165)).toEqual({ kind: 'list', loc: SECTION, beforeBlockId: 'image' })
      expect(documintDropAt(FLAT, 'graph', 300, 105)).toEqual({ kind: 'list', loc: SECTION, beforeBlockId: 'para' })
   })

   it('lands at the end of the section below its last block, on the Add block row', () => {
      expect(documintDropAt(FLAT, 'graph', 300, 470)).toEqual({ kind: 'list', loc: SECTION, beforeBlockId: null })
      expect(documintDropAt(FLAT, 'graph', 300, 530)).toEqual({ kind: 'list', loc: SECTION, beforeBlockId: null })
   })

   it('lands in a column over it, before the section around it', () => {
      expect(documintDropAt(FLAT, 'graph', 200, 305)).toEqual({ kind: 'list', loc: LEFT, beforeBlockId: 'boxL' })
      expect(documintDropAt(FLAT, 'graph', 200, 365)).toEqual({ kind: 'list', loc: LEFT, beforeBlockId: null })
   })

   it('lands at the end of an empty column', () => {
      expect(documintDropAt(FLAT, 'p', 500, 300)).toEqual({ kind: 'list', loc: RIGHT, beforeBlockId: null })
   })

   it('counts a container as one block of its section', () => {
      // Between the columns, inside the container but in no column: before or after the container as a whole.
      expect(documintDropAt(FLAT, 'graph', 400, 225)).toEqual({ kind: 'list', loc: SECTION, beforeBlockId: 'box' })
      expect(documintDropAt(FLAT, 'graph', 400, 395)).toEqual({ kind: 'list', loc: SECTION, beforeBlockId: 'last' })
   })

   it('refuses a Two columns card over a column, and takes it in the section', () => {
      expect(documintDropAt(FLAT, 'container', 200, 305)).toEqual({ kind: 'refused', reason: 'nest' })
      expect(documintDropAt(FLAT, 'container', 300, 165)).toEqual({ kind: 'list', loc: SECTION, beforeBlockId: 'image' })
   })

   it('lands nowhere off the sheets', () => {
      expect(documintDropAt(FLAT, 'graph', 40, 165)).toBeNull()
      expect(documintDropAt(FLAT, 'graph', 300, 20)).toBeNull()
      expect(documintDropAt(FLAT, 'graph', 300, 600)).toBeNull()
      expect(documintDropAt({ sections: [], columns: [] }, 'graph', 300, 165)).toBeNull()
   })

   describe('on paged sheets', () => {
      // Page 1 holds the section's first slice (60-1000): 'intro' and the first fragment of 'split'. Page 2 (1100-2000)
      // holds the rest of 'split', then 'p2' and the Add block row.
      const PAGED: CanvasDropBoxes = {
         sections: [{
            loc:    SECTION,
            areas:  [area(100, 60, 700, 1000), area(100, 1100, 700, 2000)],
            blocks: [block('intro', 100, 400), block('split', 420, 1000), block('split', 1100, 1300), block('p2', 1320, 1400)],
            endTop: 1420,
         }],
         columns: [],
      }

      it('merges a split block\'s fragments into one, its gap on top of the first fragment', () => {
         expect(documintDropAt(PAGED, 'graph', 300, 430)).toEqual({ kind: 'list', loc: SECTION, beforeBlockId: 'split' })
         // Just under the top of the second fragment there is no gap: the nearest is the one before 'p2'.
         expect(documintDropAt(PAGED, 'graph', 300, 1110)).toEqual({ kind: 'list', loc: SECTION, beforeBlockId: 'p2' })
      })

      it('lands before the first block of page 2', () => {
         expect(documintDropAt(PAGED, 'graph', 300, 1325)).toEqual({ kind: 'list', loc: SECTION, beforeBlockId: 'p2' })
      })

      it('follows the pointer across the gap between the sheets', () => {
         expect(documintDropAt(PAGED, 'graph', 300, 1050)).not.toBeNull()
      })
   })
})

describe('the drop line keys', () => {
   it('names the block a drop goes before, or the end of its list', () => {
      expect(dropLineKey({ kind: 'list', loc: SECTION, beforeBlockId: 'image' })).toBe('image')
      expect(dropLineKey({ kind: 'list', loc: SECTION, beforeBlockId: null })).toBe(endLineKey(SECTION))
      expect(endLineKey(SECTION)).toBe('end:section')
      expect(endLineKey(LEFT)).toBe('end:box:left')
      expect(endLineKey(LEFT)).not.toBe(endLineKey(RIGHT))
   })
})
