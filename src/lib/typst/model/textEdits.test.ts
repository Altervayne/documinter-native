import { describe, it, expect } from 'vitest'
import { buildTypstFixture } from './fixtures'
import { findNode } from './nodeIndex'
import { editText, rebaseOffset, spliceInlineContent, spliceString } from './textEdits'
import type { InlineContent } from '../../../types'
import type { BlockNode } from './types'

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

   it('edits the title, a slot, a caption, a nested list item and table cells', () => {
      let document = buildTypstFixture()
      document = editText(document, { nodeId: 'title', field: { kind: 'title' }, splice: { offset: 0, deleteLength: 7, insert: 'Bilan' } }).document
      document = editText(document, { nodeId: 'slot', field: { kind: 'slot' }, splice: { offset: 0, deleteLength: 0, insert: 'ACME' } }).document
      document = editText(document, { nodeId: 'table', field: { kind: 'caption' }, splice: { offset: 7, deleteLength: 0, insert: ' 1' } }).document
      document = editText(document, { nodeId: 'columns-list', field: { kind: 'listItem', itemId: 'list-a-1' }, splice: { offset: 2, deleteLength: 0, insert: '.' } }).document
      document = editText(document, { nodeId: 'table', field: { kind: 'tableHeader', column: 1 }, splice: { offset: 1, deleteLength: 1, insert: 'Z' } }).document
      document = editText(document, { nodeId: 'table', field: { kind: 'tableCell', row: 0, column: 0 }, splice: { offset: 1, deleteLength: 0, insert: 'a' } }).document
      expect(findNode(document, 'title')?.node).toMatchObject({ text: expect.stringMatching(/^Bilan/) })
      expect(findNode(document, 'slot')?.node).toMatchObject({ richText: [{ text: 'ACME' }] })
      const table = findNode(document, 'table')?.node as BlockNode
      expect(table.caption).toBe('Tableau 1')
      expect(table.richHeaders?.[1]).toEqual([{ text: 'HZ' }])
      expect(table.richRows?.[0][0]).toEqual([{ text: 'aa' }])
      const list = findNode(document, 'columns-list')?.node as BlockNode
      expect(list.items?.[0].children[0].richText).toEqual([{ text: 'A1.' }])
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
