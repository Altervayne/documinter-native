import { describe, it, expect } from 'vitest'
import { FIELD_CHIP_TEXT, fieldChipRun } from '../../inline'
import { buildPressFixture, buildTypstFixture, shownWhenPresent } from './fixtures'
import { findNode } from './nodeIndex'
import { toggleTextMark } from './textMarks'
import { editText, insertChipInContent, insertFieldChip, linkInlineContent, linkText, rebaseOffset, spliceInlineContent, spliceString } from './textEdits'
import type { InlineContent } from '../../../types'
import type { BlockNode, TypstDocument } from './types'

const E_ACUTE = '\u00e9'
// U+1F600 as a UTF-16 surrogate pair: two code units for one character.
const GRINNING_FACE = String.fromCodePoint(0x1F600)

const mixed: InlineContent = [{ text: 'Hello ' }, { text: 'bold', bold: true }, { text: ' end' }]

describe('spliceInlineContent', () => {
   it('inserts with the marks of the character before', () => {
      expect(spliceInlineContent(mixed, { offset: 8, deleteLength: 0, insert: 'XX' })).toEqual([
         { text: 'Hello ' }, { text: 'boXXld', bold: true }, { text: ' end' },
      ])
      expect(spliceInlineContent(mixed, { offset: 10, deleteLength: 0, insert: '!' })).toEqual([
         { text: 'Hello ' }, { text: 'bold!', bold: true }, { text: ' end' },
      ])
   })

   it('takes the first run marks at offset 0 and makes a plain run in empty content', () => {
      expect(spliceInlineContent([{ text: 'b', italic: true }], { offset: 0, deleteLength: 0, insert: 'a' })).toEqual([{ text: 'ab', italic: true }])
      expect(spliceInlineContent([], { offset: 0, deleteLength: 0, insert: 'new' })).toEqual([{ text: 'new' }])
   })

   it('deletes across runs and merges the runs that meet', () => {
      expect(spliceInlineContent(mixed, { offset: 5, deleteLength: 5, insert: '' })).toEqual([{ text: 'Hello end' }])
      expect(spliceInlineContent(mixed, { offset: 0, deleteLength: 14, insert: '' })).toEqual([])
   })

   it('counts UTF-16 code units, so accents are one unit and an emoji two', () => {
      const content: InlineContent = [{ text: `${E_ACUTE}t${GRINNING_FACE}x` }]
      expect(spliceInlineContent(content, { offset: 1, deleteLength: 1, insert: E_ACUTE })).toEqual([{ text: `${E_ACUTE}${E_ACUTE}${GRINNING_FACE}x` }])
      expect(spliceInlineContent(content, { offset: 2, deleteLength: 2, insert: '' })).toEqual([{ text: `${E_ACUTE}tx` }])
   })

   it('returns the content itself for a no-op and null for an out-of-range splice', () => {
      expect(spliceInlineContent(mixed, { offset: 3, deleteLength: 0, insert: '' })).toBe(mixed)
      expect(spliceInlineContent(mixed, { offset: 12, deleteLength: 5, insert: '' })).toBeNull()
      expect(spliceInlineContent(mixed, { offset: -1, deleteLength: 0, insert: 'a' })).toBeNull()
   })
})

describe('spliceString', () => {
   it('splices a plain string', () => {
      expect(spliceString('Tableau', { offset: 5, deleteLength: 2, insert: 'x' })).toBe('Tablex')
      expect(spliceString('abc', { offset: 4, deleteLength: 0, insert: 'x' })).toBeNull()
   })
})

describe('editText', () => {
   it('edits a paragraph body and touches the node', () => {
      const result = editText(buildTypstFixture(), { nodeId: 'paragraph', field: { kind: 'richText' }, splice: { offset: 0, deleteLength: 7, insert: 'Salut' } })
      expect(result.touched).toEqual(['paragraph'])
      expect((findNode(result.document, 'paragraph')?.node as BlockNode).richText).toEqual([{ text: 'Salut ' }, { text: 'monde', bold: true }])
   })

   it('edits the title, a slot paragraph, a caption, a nested list item and table cells', () => {
      let document = buildTypstFixture()
      document = editText(document, { nodeId: 'title', field: { kind: 'title' }, splice: { offset: 0, deleteLength: 7, insert: 'Bilan' } }).document
      document = editText(document, { nodeId: 'slot', field: { kind: 'richText' }, splice: { offset: 0, deleteLength: 0, insert: 'ACME' } }).document
      document = editText(document, { nodeId: 'table', field: { kind: 'caption' }, splice: { offset: 7, deleteLength: 0, insert: ' 1' } }).document
      document = editText(document, { nodeId: 'columns-list', field: { kind: 'listItem', itemId: 'list-a-1' }, splice: { offset: 2, deleteLength: 0, insert: '.' } }).document
      document = editText(document, { nodeId: 'table', field: { kind: 'tableHeader', column: 1 }, splice: { offset: 1, deleteLength: 1, insert: 'Z' } }).document
      document = editText(document, { nodeId: 'table', field: { kind: 'tableCell', row: 0, column: 0 }, splice: { offset: 1, deleteLength: 0, insert: 'a' } }).document
      expect(findNode(document, 'title')?.node).toMatchObject({ richText: [{ text: expect.stringMatching(/^Bilan/) }] })
      expect(findNode(document, 'slot')?.node).toMatchObject({ richText: [{ text: 'ACME' }] })
      const table = findNode(document, 'table')?.node as BlockNode
      expect(table.caption).toBe('Tableau 1')
      expect(table.richHeaders?.[1]).toEqual([{ text: 'HZ' }])
      expect(table.richRows?.[0][0]).toEqual([{ text: 'aa' }])
      const list = findNode(document, 'columns-list')?.node as BlockNode
      expect(list.items?.[0].children[0].richText).toEqual([{ text: 'A1.' }])
   })

   it('keeps the title on one line, a line end typed or pasted into it becoming a space', () => {
      const document = buildTypstFixture()
      const result = editText(document, { nodeId: 'title', field: { kind: 'title' }, splice: { offset: 0, deleteLength: 0, insert: 'a\r\nb\nc' } })
      expect(findNode(result.document, 'title')?.node).toMatchObject({ richText: [{ text: expect.stringMatching(/^a b c/) }] })
   })

   it('puts a line break typed in a table cell in its text', () => {
      const result = editText(buildTypstFixture(), { nodeId: 'table', field: { kind: 'tableCell', row: 0, column: 0 }, splice: { offset: 1, deleteLength: 0, insert: '\n' } })
      expect((findNode(result.document, 'table')?.node as BlockNode).richRows?.[0][0]).toEqual([{ text: 'a\n' }])
   })

   it('returns the same document for a no-op, a wrong field, a missing target or a bad range', () => {
      const document = buildTypstFixture()
      const noOp = { offset: 0, deleteLength: 0, insert: '' }
      expect(editText(document, { nodeId: 'paragraph', field: { kind: 'richText' }, splice: noOp }).document).toBe(document)
      expect(editText(document, { nodeId: 'columns-list', field: { kind: 'listItem', itemId: 'list-a-1' }, splice: noOp }).document).toBe(document)
      const insert = { offset: 0, deleteLength: 0, insert: 'x' }
      expect(editText(document, { nodeId: 'paragraph', field: { kind: 'title' }, splice: insert }).document).toBe(document)
      expect(editText(document, { nodeId: 'grid', field: { kind: 'richText' }, splice: insert }).document).toBe(document)
      expect(editText(document, { nodeId: 'table', field: { kind: 'tableCell', row: 4, column: 0 }, splice: insert }).document).toBe(document)
      expect(editText(document, { nodeId: 'columns-list', field: { kind: 'listItem', itemId: 'ghost' }, splice: insert }).document).toBe(document)
      expect(editText(document, { nodeId: 'nope', field: { kind: 'richText' }, splice: insert }).touched).toEqual([])
      expect(editText(document, { nodeId: 'paragraph', field: { kind: 'richText' }, splice: { offset: 50, deleteLength: 0, insert: 'x' } }).document).toBe(document)
   })
})

describe('links', () => {
   it('links a range, cut at its edges, and leaves a chip and a link already there alone', () => {
      const chip = fieldChipRun('client.name')
      const content: InlineContent = [{ text: 'Voir ' }, { text: 'www.a.fr', bold: true }, chip, { text: ' x' }]
      expect(linkInlineContent(content, 5, 14, 'https://www.a.fr')).toEqual([
         { text: 'Voir ' }, { text: 'www.a.fr', bold: true, link: 'https://www.a.fr' }, chip, { text: ' x' },
      ])
      const linked = [{ text: 'a', link: 'https://b.fr' }]
      expect(linkInlineContent(linked, 0, 1, 'https://c.fr')).toBe(linked)
      expect(linkInlineContent(content, 3, 3, 'https://a.fr')).toBeNull()
      expect(linkInlineContent(content, 0, 99, 'https://a.fr')).toBeNull()
   })

   it('typed text joins a link only between two of its characters, and keeps bold as before', () => {
      const href = 'https://a.fr'
      const content: InlineContent = [{ text: 'ab' }, { text: 'link', bold: true, link: href }, { text: 'cd' }]
      const typed = (offset: number, insert = 'X'): InlineContent | null => spliceInlineContent(content, { offset, deleteLength: 0, insert })
      expect(typed(2)).toEqual([{ text: 'abX' }, { text: 'link', bold: true, link: href }, { text: 'cd' }])
      expect(typed(6)).toEqual([{ text: 'ab' }, { text: 'link', bold: true, link: href }, { text: 'X', bold: true }, { text: 'cd' }])
      expect(typed(4)).toEqual([{ text: 'ab' }, { text: 'liXnk', bold: true, link: href }, { text: 'cd' }])
      expect(typed(4, 'a b c')?.[1]).toEqual({ text: 'lia b cnk', bold: true, link: href })
      const linkFirst: InlineContent = [{ text: 'go', link: href }]
      expect(spliceInlineContent(linkFirst, { offset: 0, deleteLength: 0, insert: 'X' })).toEqual([{ text: 'X' }, { text: 'go', link: href }])
   })

   it('refuses a link or a mark on the title, which carries none', () => {
      const document = buildTypstFixture()
      expect(linkText(document, 'title', { kind: 'title' }, 0, 3, 'https://a.fr').touched).toEqual([])
      expect(toggleTextMark(document, 'title', { kind: 'title' }, 0, 3, 'bold').touched).toEqual([])
   })

   it('links a paragraph body and refuses a caption', () => {
      const document = buildTypstFixture()
      const result = linkText(document, 'paragraph', { kind: 'richText' }, 0, 7, 'https://a.fr')
      expect(result.touched).toEqual(['paragraph'])
      expect((findNode(result.document, 'paragraph')?.node as BlockNode).richText?.[0]).toEqual({ text: 'Bonjour', link: 'https://a.fr' })
      expect(linkText(document, 'table', { kind: 'caption' }, 0, 2, 'https://a.fr').touched).toEqual([])
   })
})

describe('rebaseOffset', () => {
   it('keeps positions before the edit, collapses deleted ones and shifts later ones', () => {
      const splice = { offset: 4, deleteLength: 3, insert: 'abcde' }
      expect(rebaseOffset(2, splice)).toBe(2)
      expect(rebaseOffset(4, splice)).toBe(4)
      expect(rebaseOffset(5, splice)).toBe(4)
      expect(rebaseOffset(7, splice)).toBe(9)
      expect(rebaseOffset(10, splice)).toBe(12)
   })
})

describe('chips in text', () => {
   const name = fieldChipRun('client.name', { bold: true })
   const withChip: InlineContent = [{ text: 'Nom ', bold: true }, name, { text: ' fin', bold: true }]

   it('types after a chip in its marks without extending it', () => {
      expect(spliceInlineContent(withChip, { offset: 5, deleteLength: 0, insert: 'X' })).toEqual([
         { text: 'Nom ', bold: true }, name, { text: 'X fin', bold: true },
      ])
      expect(spliceInlineContent([name], { offset: 1, deleteLength: 0, insert: '!' })).toEqual([name, { text: '!', bold: true }])
      expect(spliceInlineContent([name], { offset: 0, deleteLength: 0, insert: '>' })).toEqual([{ text: '>', bold: true }, name])
   })

   it('deletes a chip whole, as one unit, and merges the text around it', () => {
      expect(spliceInlineContent(withChip, { offset: 4, deleteLength: 1, insert: '' })).toEqual([{ text: 'Nom  fin', bold: true }])
      expect(spliceInlineContent(withChip, { offset: 3, deleteLength: 3, insert: '-' })).toEqual([{ text: 'Nom-fin', bold: true }])
   })

   it('keeps two adjacent chips of one path apart', () => {
      const twice = insertChipInContent([name], 1, 'client.name')
      expect(twice).toEqual([name, name])
      expect(spliceInlineContent(twice!, { offset: 2, deleteLength: 0, insert: 'a' })).toEqual([name, name, { text: 'a', bold: true }])
   })

   it('inserts a chip with the marks of the character before it, at any UTF-16 position', () => {
      expect(insertChipInContent([{ text: 'ab', italic: true }], 1, 'total')).toEqual([
         { text: 'a', italic: true }, { text: FIELD_CHIP_TEXT, italic: true, field: 'total' }, { text: 'b', italic: true },
      ])
      expect(insertChipInContent([], 0, 'total')).toEqual([{ text: FIELD_CHIP_TEXT, field: 'total' }])
      expect(insertChipInContent([{ text: 'ab' }], 3, 'total')).toBeNull()
   })

   it('shifts later positions by one per chip', () => {
      expect(rebaseOffset(6, { offset: 4, deleteLength: 0, insert: FIELD_CHIP_TEXT })).toBe(7)
   })
})

describe('insertFieldChip', () => {
   it('inserts a declared field into a paragraph and touches it', () => {
      const result = insertFieldChip(buildPressFixture(), 'bill-to', { kind: 'richText' }, 0, 'invoice.number')
      expect(result.touched).toEqual(['bill-to'])
      expect((findNode(result.document, 'bill-to')?.node as BlockNode).richText?.[0]).toEqual({ text: FIELD_CHIP_TEXT, field: 'invoice.number' })
   })

   it('reads an item or the row number only in a row repeating over that list', () => {
      const document = buildPressFixture()
      const repeatedCell = { kind: 'tableCell', row: 0, column: 1 } as const
      expect(insertFieldChip(document, 'items-table', repeatedCell, 0, 'items[].quantity').touched).toEqual(['items-table'])
      expect(insertFieldChip(document, 'items-table', repeatedCell, 0, 'items[].#').touched).toEqual(['items-table'])
      expect(insertFieldChip(document, 'items-table', { kind: 'tableCell', row: 1, column: 1 }, 0, 'items[].quantity').document).toBe(document)
      expect(insertFieldChip(document, 'items-table', { kind: 'tableHeader', column: 0 }, 0, 'items[].#').document).toBe(document)
      expect(insertFieldChip(document, 'bill-to', { kind: 'richText' }, 0, 'items[].quantity').document).toBe(document)
   })

   it('reads the item itself of an array of plain values only in a row repeating over it', () => {
      const fixture = buildPressFixture()
      const table = findNode(fixture, 'items-table')!.node as BlockNode
      const document = {
         ...fixture,
         press: { ...fixture.press!, fields: [...fixture.press!.fields, { key: 'rates', type: 'array' as const, itemType: 'number' as const }] },
         flow: fixture.flow.map(node => (node.id === 'items-table' ? { ...table, rowBindings: [{ row: 0, repeat: 'rates' }] } : node)),
      }
      const repeatedCell = { kind: 'tableCell', row: 0, column: 1 } as const
      expect(insertFieldChip(document, 'items-table', repeatedCell, 0, 'rates[]').touched).toEqual(['items-table'])
      expect(insertFieldChip(document, 'bill-to', { kind: 'richText' }, 0, 'rates[]').document).toBe(document)
      expect(insertFieldChip(document, 'items-table', repeatedCell, 0, 'items[]').document).toBe(document)
   })

   it('refuses an undeclared path, a group, a list and a plain-text field', () => {
      const document = buildPressFixture()
      const body = { kind: 'richText' } as const
      expect(insertFieldChip(document, 'bill-to', body, 0, 'client.phone').document).toBe(document)
      expect(insertFieldChip(document, 'bill-to', body, 0, 'client').document).toBe(document)
      expect(insertFieldChip(document, 'bill-to', body, 0, 'items').document).toBe(document)
      expect(insertFieldChip(document, 'items-table', { kind: 'caption' }, 0, 'total').document).toBe(document)
      expect(insertFieldChip(buildTypstFixture(), 'paragraph', body, 0, 'total').touched).toEqual([])
   })

   it('inserts a chip into the title, which is rich text', () => {
      const result = insertFieldChip(buildPressFixture(), 'title', { kind: 'title' }, 0, 'total')
      expect(result.touched).toEqual(['title'])
      expect(findNode(result.document, 'title')?.node).toMatchObject({ richText: [{ field: 'total' }, { text: 'Facture ' }, { field: 'invoice.number' }] })
   })
})

describe('the source of a quote', () => {
   const source = { kind: 'attribution' } as const

   function withQuote(document: TypstDocument, quote: Partial<BlockNode> = {}): TypstDocument {
      return { ...document, flow: [...document.flow, { kind: 'block', id: 'quote', type: 'quote', richText: [{ text: 'Passage' }], ...quote }] }
   }

   function quoteOf(document: TypstDocument): BlockNode {
      return findNode(document, 'quote')!.node as BlockNode
   }

   it('types into an absent source, and removes a source cleared to nothing', () => {
      const typed = editText(withQuote(buildTypstFixture()), { nodeId: 'quote', field: source, splice: { offset: 0, deleteLength: 0, insert: 'Author' } })
      expect(typed.touched).toEqual(['quote'])
      expect(quoteOf(typed.document).richAttribution).toEqual([{ text: 'Author' }])
      expect(quoteOf(typed.document).richText).toEqual([{ text: 'Passage' }])
      const cleared = editText(typed.document, { nodeId: 'quote', field: source, splice: { offset: 0, deleteLength: 6, insert: '' } })
      expect(quoteOf(cleared.document)).not.toHaveProperty('richAttribution')
   })

   it('refuses the source field on any leaf but a quote', () => {
      const document = buildTypstFixture()
      expect(editText(document, { nodeId: 'paragraph', field: source, splice: { offset: 0, deleteLength: 0, insert: 'x' } }).document).toBe(document)
   })

   it('inserts a chip into the source', () => {
      const result = insertFieldChip(withQuote(buildPressFixture(), { richAttribution: [{ text: 'By ' }] }), 'quote', source, 3, 'client.name')
      expect(result.touched).toEqual(['quote'])
      expect(quoteOf(result.document).richAttribution).toEqual([{ text: 'By ' }, fieldChipRun('client.name')])
   })

   it('drops a text range whose text the edit deletes from the source', () => {
      const document = withQuote(buildPressFixture(), {
         richAttribution: [{ text: 'By ' }, { text: 'Name', range: 'source-range' }],
         ranges:          [{ id: 'source-range', rules: shownWhenPresent('client') }],
      })
      const result = editText(document, { nodeId: 'quote', field: source, splice: { offset: 3, deleteLength: 4, insert: '' } })
      expect(quoteOf(result.document).richAttribution).toEqual([{ text: 'By ' }])
      expect(quoteOf(result.document)).not.toHaveProperty('ranges')
   })
})
