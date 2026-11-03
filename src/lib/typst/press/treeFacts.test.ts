import { describe, expect, it } from 'vitest'

import { stopNesting } from '../model/bindingOperations'
import { buildTreeInvoiceDocument, CUSTOM_NUMBERING, TREE_TABLE_ID } from '../pressGate/invoiceTreeDocument'
import { treeNumberingFor } from './treeFacts'
import type { BlockNode, FlowNode, TypstDocument } from '../model/types'

// ############
// # FIXTURES #
// ############

const SECOND_TABLE_ID = 'second-lines'

/** The tree invoice with a second table walking the same tree after the first, numbered in letters. */
function twoTables(): TypstDocument {
   const base = buildTreeInvoiceDocument({ numbering: CUSTOM_NUMBERING })
   const table = base.flow.find((node): node is BlockNode => node.id === TREE_TABLE_ID)!
   const second: FlowNode = { ...table, id: SECOND_TABLE_ID, rowBindings: table.rowBindings!.map(binding => ({ ...binding, numbering: 'letters' as const })) }
   return { ...base, flow: [...base.flow, second] }
}

// ##########
// # CHECKS #
// ##########

describe('the numbering the sample outline follows', () => {
   it('is the selected tree table\'s when it prints the array', () => {
      const document = twoTables()
      expect(treeNumberingFor(document, 'lines', SECOND_TABLE_ID)).toBe('letters')
      expect(treeNumberingFor(document, 'lines', TREE_TABLE_ID)).toEqual(CUSTOM_NUMBERING)
   })

   it('is the first tree table\'s in document order when nothing selected prints the array', () => {
      const document = twoTables()
      expect(treeNumberingFor(document, 'lines', null)).toEqual(CUSTOM_NUMBERING)
      expect(treeNumberingFor(document, 'lines', 'title')).toEqual(CUSTOM_NUMBERING)
      expect(treeNumberingFor(document, 'lines', 'no-such-node')).toEqual(CUSTOM_NUMBERING)
   })

   it('is the numbers for a table that sets none, an array no tree table prints, and a document without a tree table', () => {
      const plain = buildTreeInvoiceDocument()
      expect(treeNumberingFor(plain, 'lines', TREE_TABLE_ID)).toBe('numbers')
      expect(treeNumberingFor(twoTables(), 'other', SECOND_TABLE_ID)).toBe('numbers')
      const stopped = stopNesting(buildTreeInvoiceDocument({ numbering: CUSTOM_NUMBERING }), TREE_TABLE_ID).document
      expect(treeNumberingFor(stopped, 'lines', TREE_TABLE_ID)).toBe('numbers')
   })
})
