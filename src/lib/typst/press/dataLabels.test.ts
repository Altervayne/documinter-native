import { describe, expect, it } from 'vitest'

import { translations, type T } from '../../i18n'
import { nodeTextPreview } from '../blockKinds'
import { leaf } from '../emitTestDocuments'
import { setTableHeaderRow } from '../model/bindingOperations'
import { buildPressFixture } from '../model/fixtures'
import { findNode } from '../model/nodeIndex'
import { targetLabel } from '../rules/ruleTargets'
import { displayedRowNumber, placeName, tableSizeLabel, tableSizeOf } from './dataLabels'
import type { InlineContent } from '../../../types'
import type { BlockNode } from '../model/types'

// Rows as a person counts them: the header is not a data row, so data rows count from 1 with or without one, and a
// table's size counts its data rows and names its header apart.

const en = translations.en as T
const fr = translations.fr as T

function table(fields: Partial<BlockNode> = {}): BlockNode {
   return leaf('details', 'table', {
      richHeaders: [[], []],
      richRows:    [[[{ text: 'Invoice no.' }], []], [[{ text: 'Issue date' }], []]],
      ...fields,
   })
}

describe('row numbers', () => {
   it('counts data rows from 1, the header never counted', () => {
      expect(displayedRowNumber(0)).toBe(1)
      expect(displayedRowNumber(4)).toBe(5)
   })

   it('names the first data row Row 1 in a rule target, with or without a header row', () => {
      const document = buildPressFixture()
      const rowTarget = { kind: 'rows', nodeId: 'items-table', row: 0 } as const
      const cellTarget = { kind: 'cell', nodeId: 'items-table', row: 0, column: 0 } as const
      expect(targetLabel(document, rowTarget, en)).toMatch(/^Row 1/)
      expect(targetLabel(document, cellTarget, en)).toMatch(/^Cell: row 1, /)
      const headerless = setTableHeaderRow(document, 'items-table', false).document
      expect(targetLabel(headerless, rowTarget, en)).toBe(targetLabel(document, rowTarget, en))
   })
})

describe('placeName', () => {
   const named = (...richText: InlineContent): string => placeName(leaf('p', 'p', { richText }), en)
   const chip = (field: string) => ({ text: 'x', field })

   it('gives a name that fits as it is', () => {
      expect(named({ text: 'Bill to' })).toBe('Bill to')
      expect(named({ text: 'a'.repeat(28) })).toBe('a'.repeat(28))
      expect(named({ text: 'Ligne de paiement ' }, chip('payment'))).toBe('Ligne de paiement {payment}')
   })

   it('ends a cut name with an ellipsis, a space before it dropped', () => {
      expect(named({ text: 'a'.repeat(29) })).toBe(`${'a'.repeat(27)}\u2026`)
      expect(named({ text: `${'a'.repeat(26)} bcd` })).toBe(`${'a'.repeat(26)}\u2026`)
   })

   it('never cuts inside a field', () => {
      expect(named({ text: 'Ligne de paiement ' }, chip('due'), chip('iban'), { text: ' puis' })).toBe('Ligne de paiement {due}\u2026')
      expect(named(chip('client.address.street_and_number'), { text: ' et' })).toBe('{client.address.street_and_number}\u2026')
      expect(named(chip('client.address.street_and_number'))).toBe('{client.address.street_and_number}')
   })

   it('leaves the other previews of a text as they were', () => {
      expect(nodeTextPreview(leaf('p', 'p', { richText: [{ text: 'a'.repeat(40) }] }), 28)).toBe('a'.repeat(28))
   })
})

describe('tableSizeLabel', () => {
   it('counts the data rows and names the header apart', () => {
      expect(tableSizeLabel(tableSizeOf(table()), en)).toBe('2 col × 2 rows + header')
      expect(tableSizeLabel(tableSizeOf(table({ richRows: [[[], []]] })), en)).toBe('2 col × 1 row + header')
      expect(tableSizeLabel(tableSizeOf(table({ headerRow: false })), en)).toBe('2 col × 2 rows')
      expect(tableSizeLabel(tableSizeOf(table({ richHeaders: [], richRows: [[[], []]] })), en)).toBe('2 col × 1 row')
   })

   it('says it in French', () => {
      expect(tableSizeLabel(tableSizeOf(table()), fr)).toBe('2 col. × 2 lignes + en-tête')
      expect(tableSizeLabel(tableSizeOf(table({ headerRow: false, richRows: [[[], []]] })), fr)).toBe('2 col. × 1 ligne')
   })

   it('reads the size of a table in the document', () => {
      const node = findNode(buildPressFixture(), 'items-table')?.node as BlockNode
      expect(tableSizeOf(node)).toEqual({ columns: 3, rows: node.richRows?.length ?? 0, hasHeader: true })
   })
})
