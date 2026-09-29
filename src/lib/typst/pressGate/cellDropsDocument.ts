/*
 * The document of the cell drops pass test: a new Typst document as the app creates it, holding an opening
 * paragraph, a Grid row card as the catalog inserts it (two empty cells), a second grid whose left cell holds text
 * and whose right cell is empty, a row whose two cells the writer emptied with the Delete key and one whose right
 * cell they emptied, a Placed item card anchored to the closing paragraph, and that paragraph. Ids are
 * fixed, so the checked-in bundle, the native click map compiled from it and the DOM test all name the same nodes.
 * Test support only.
 */

// -- Utils Imports --
import { newCatalogNode } from '../catalogInsertion'
import { blankTypstDocument } from '../model/blank'
import { removeNodes } from '../model/operations'
import { translations, type T } from '../../i18n'

// -- Type Imports --
import type { FlowNode, NodeId, TypstDocument } from '../model/types'

const t = translations.en as T

/** An id source handing out `names` in order. */
function namedIds(names: readonly NodeId[]): () => NodeId {
   let position = 0
   return () => {
      const name = names[position]
      if (name === undefined) throw new Error('the fixture ran out of ids')
      position += 1
      return name
   }
}

function paragraph(id: NodeId, text: string): FlowNode {
   return { kind: 'block', id, type: 'p', richText: [{ text }] }
}

export function cellDropsDocument(): TypstDocument {
   const blank = blankTypstDocument({ format: { kind: 'a4-portrait' }, masterName: 'Default page', newId: namedIds(['master', 'unused']) })
   const emptyRow = newCatalogNode('grid-row', t, namedIds(['row', 'row-left', 'row-left-text', 'row-right', 'row-right-text']))
   const filledRow = newCatalogNode('grid-row', t, namedIds(['pair', 'pair-left', 'pair-left-text', 'pair-right', 'pair-right-text']))
   if (filledRow.kind !== 'grid') throw new Error('a Grid row card makes a grid')
   const pair: FlowNode = {
      ...filledRow,
      cells: [
         { ...filledRow.cells[0], body: [paragraph('pair-left-text', 'Revenue rose in every region.'), paragraph('pair-left-more', 'Costs held.')] },
         filledRow.cells[1],
      ],
   }
   const hollowRow = newCatalogNode('grid-row', t, namedIds(['hollow', 'hollow-left', 'hollow-left-text', 'hollow-right', 'hollow-right-text']))
   const halfRow = newCatalogNode('grid-row', t, namedIds(['half', 'half-left', 'half-left-text', 'half-right', 'half-right-text']))
   if (hollowRow.kind !== 'grid' || halfRow.kind !== 'grid') throw new Error('a Grid row card makes a grid')
   const hollow: FlowNode = {
      ...hollowRow,
      cells: [
         { ...hollowRow.cells[0], body: [paragraph('hollow-left-text', 'Draft.')] },
         { ...hollowRow.cells[1], body: [paragraph('hollow-right-text', 'Draft.')] },
      ],
   }
   const half: FlowNode = {
      ...halfRow,
      cells: [
         { ...halfRow.cells[0], body: [paragraph('half-left-text', 'Margins widened.')] },
         { ...halfRow.cells[1], body: [paragraph('half-right-text', 'Draft.')] },
      ],
   }
   const stamp = newCatalogNode('placed', t, namedIds(['stamp', 'stamp-text']))
   if (stamp.kind !== 'placed') throw new Error('a Placed item card makes a placed item')
   const built: TypstDocument = {
      ...blank,
      flow: [
         paragraph('intro', 'Quarterly letter to the board.'),
         emptyRow,
         pair,
         hollow,
         half,
         { ...stamp, dx: { unit: 'mm', value: 90 }, dy: { unit: 'mm', value: 12 } },
         paragraph('closing', 'The figures follow.'),
      ],
   }
   // The writer deletes what the cells of one row hold and what the right cell of the other holds, with the Delete
   // key's own operation: those cells hold nothing.
   return removeNodes(built, ['hollow-left-text', 'hollow-right-text', 'half-right-text']).document
}
