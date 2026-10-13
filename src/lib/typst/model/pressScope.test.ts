import { describe, expect, it } from 'vitest'
import { FIELD_CHIP_TEXT } from '../../inline'
import { setRowBinding } from './bindingOperations'
import { buildRepeatFixture, compare, shownWhenPresent, visibility } from './fixtures'
import { findNode } from './nodeIndex'
import {
   enclosingArray, isPathInScope, outOfScopeChipCountIn, pruneOutOfScopeChips, repeatSourcesAt,
} from './pressScope'
import { setVisibility } from './ruleOperations'
import { documentRuleSites } from './ruleSites'
import { targetOutcomes } from './ruleEvaluation'
import { insertFieldChip } from './textEdits'
import type { BlockNode, ColumnsNode, RepeatNode, TypstDocument } from './types'

const ITEMS_SOURCE = { nodeId: 'cards', array: 'items', itemRules: visibility('showWhen', compare('items[].amount', 'greater', 100)) }

function node<Kind>(document: TypstDocument, id: string): Kind {
   return findNode(document, id)?.node as Kind
}

/** The Repeat fixture with its cards' template holding a table whose first row is static and carries a chip of
 *  the item. */
function withTableInCards(): TypstDocument {
   const document = buildRepeatFixture()
   const cards = node<RepeatNode>(document, 'cards')
   const table: BlockNode = {
      kind: 'block', id: 'card-table', type: 'table',
      richHeaders: [[{ text: 'A' }]],
      richRows: [[[{ text: FIELD_CHIP_TEXT, field: 'items[].description' }]], [[]]],
   }
   return { ...document, flow: document.flow.map(entry => (entry.id === 'cards' ? { ...cards, body: [...cards.body, table] } : entry)) }
}

// ############
// # RESOLVER #
// ############

describe('repeatSourcesAt', () => {
   const document = buildRepeatFixture()

   it('gives a table cell the row range it sits in, and nothing to a static row', () => {
      expect(repeatSourcesAt(document, 'items-table', { kind: 'tableCell', row: 0, column: 1 })).toEqual([{ nodeId: 'items-table', array: 'items' }])
      expect(repeatSourcesAt(document, 'items-table', { kind: 'tableCell', row: 1, column: 1 })).toEqual([])
   })

   it('gives a node at any depth in a Repeat its Repeat, and the Repeat itself none', () => {
      expect(repeatSourcesAt(document, 'card-name')).toEqual([ITEMS_SOURCE])
      expect(repeatSourcesAt(document, 'card-columns')).toEqual([ITEMS_SOURCE])
      expect(repeatSourcesAt(document, 'card-deep', { kind: 'richText' })).toEqual([ITEMS_SOURCE])
      expect(repeatSourcesAt(document, 'cards')).toEqual([])
   })

   it('gives a node in a cell of a repeated grid row its grid', () => {
      expect(repeatSourcesAt(document, 'paper-name-text')).toEqual([{ nodeId: 'papers', array: 'items' }])
   })

   it('gives page template content and a Repeat with no array none', () => {
      expect(repeatSourcesAt(document, 'footer-text', { kind: 'richText' })).toEqual([])
      const cards = node<RepeatNode>(document, 'cards')
      const { array: _array, ...unchosen } = cards
      const withoutArray = { ...document, flow: document.flow.map(entry => (entry.id === 'cards' ? unchosen : entry)) }
      expect(repeatSourcesAt(withoutArray, 'card-deep')).toEqual([])
   })

   it('reads the chain outermost first, one array per level', () => {
      expect(isPathInScope('client.name', null)).toBe(true)
      expect(isPathInScope('items[].amount', 'items')).toBe(true)
      expect(isPathInScope('items[].amount', null)).toBe(false)
      expect(isPathInScope('payments[].amount', 'items')).toBe(false)
      expect(isPathInScope('items[].lines[].amount', 'items')).toBe(false)
      expect(isPathInScope('items[].lines[].amount', 'items[].lines')).toBe(true)
      expect(isPathInScope('items[].amount', 'items[].lines')).toBe(true)
   })
})

// #########
// # CHIPS #
// #########

describe('chips in a template', () => {
   it('take an item path inside a Repeat and a repeated grid row, never outside', () => {
      const document = buildRepeatFixture()
      expect(insertFieldChip(document, 'card-name', { kind: 'richText' }, 0, 'items[].quantity').touched).toEqual(['card-name'])
      expect(insertFieldChip(document, 'paper-name-text', { kind: 'richText' }, 0, 'items[].quantity').touched).toEqual(['paper-name-text'])
      expect(insertFieldChip(document, 'bill-to', { kind: 'richText' }, 0, 'items[].quantity').touched).toEqual([])
   })

   it('prune over a subtree with the scope around it', () => {
      const document = buildRepeatFixture()
      const cards = node<RepeatNode>(document, 'cards')
      const columns = node<ColumnsNode>(document, 'card-columns')
      expect(pruneOutOfScopeChips(cards, null)).toBe(cards)
      expect(outOfScopeChipCountIn(columns, 'items')).toBe(0)
      expect(outOfScopeChipCountIn(columns, null)).toBe(1)
      const pruned = pruneOutOfScopeChips(columns, null).body[0] as BlockNode
      expect(pruned.richText?.map(run => run.field ?? run.text)).toEqual([' ', 'client.name'])
   })

   it('stay in a table inside a Repeat when its rows change', () => {
      const document = withTableInCards()
      const bound = setRowBinding(document, 'card-table', { row: 1, rules: shownWhenPresent('total') }).document
      expect(node<BlockNode>(bound, 'card-table').richRows?.[0][0][0].field).toBe('items[].description')
      expect(enclosingArray(bound, 'card-table')).toBe('items')
   })
})

// #########
// # RULES #
// #########

describe('rules in a template', () => {
   it('read the numbered items of the Repeat around them', () => {
      const document = buildRepeatFixture()
      const ruled = setVisibility(document, { kind: 'node', nodeId: 'card-name' }, visibility('showWhen', compare('items[].quantity', 'greater', 1)).visibility!).document
      const site = documentRuleSites(ruled).find(entry => entry.target.kind === 'node' && entry.target.nodeId === 'card-name')
      expect(site?.scope).toEqual({ array: 'items', numbered: true })
      const sample = JSON.stringify({ items: [
         { description: 'a', quantity: 3, amount: 300 },
         { description: 'b', quantity: 1, amount: 500 },
         { description: 'c', quantity: 5, amount: 50 },
      ] })
      const outcome = targetOutcomes(ruled, sample)?.find(entry => entry.site.target.kind === 'node' && entry.site.target.nodeId === 'card-name')
      // Two items print (amount above 100); one of them has a quantity above 1.
      expect(outcome?.visibility).toEqual({ matches: 1, of: 2, incomplete: false })
   })

   it('refuse an item path outside every template', () => {
      const document = buildRepeatFixture()
      const rule = visibility('showWhen', compare('items[].quantity', 'greater', 1)).visibility!
      expect(setVisibility(document, { kind: 'node', nodeId: 'bill-to' }, rule).document).toBe(document)
   })
})
