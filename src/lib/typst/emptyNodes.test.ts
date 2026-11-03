import { describe, it, expect } from 'vitest'

import { isBlankText, isEmptyLeaf, isEmptyNode } from './emptyNodes'
import { leaf } from './emitTestDocuments'
import type { FlowNode } from './model/types'

const zero = { unit: 'mm', value: 0 } as const

describe('blank text', () => {
   it('is text with no chip and nothing but whitespace or a chip placeholder that lost its field', () => {
      expect(isBlankText(undefined)).toBe(true)
      expect(isBlankText([])).toBe(true)
      expect(isBlankText([{ text: '  ' }, { text: '\n' }])).toBe(true)
      expect(isBlankText([{ text: '\uFFFC' }])).toBe(true)
      expect(isBlankText([{ text: ' a ' }])).toBe(false)
      expect(isBlankText([{ text: '\uFFFC', field: 'client.name' }])).toBe(false)
   })
})

describe('an empty leaf', () => {
   it('is a text leaf with blank text', () => {
      for (const type of ['p', 'h2', 'h3', 'h4', 'callout'] as const) {
         expect(isEmptyNode(leaf('a', type, { richText: [] })), type).toBe(true)
         expect(isEmptyNode(leaf('b', type, { richText: [{ text: 'x' }] })), type).toBe(false)
      }
   })

   it('is a list or checklist whose every item, nested ones included, is blank', () => {
      const blank = { id: 'i', richText: [], children: [] }
      expect(isEmptyNode(leaf('a', 'list', { items: [] }))).toBe(true)
      expect(isEmptyNode(leaf('a', 'list', { items: [blank, blank] }))).toBe(true)
      expect(isEmptyNode(leaf('a', 'checklist', { items: [{ ...blank, children: [{ id: 'c', richText: [{ text: 'x' }], children: [] }] }] }))).toBe(false)
   })

   it('is code or an equation with no source in its language', () => {
      expect(isEmptyNode(leaf('a', 'code', { code: ' \n' }))).toBe(true)
      expect(isEmptyNode(leaf('a', 'code', { code: 'x' }))).toBe(false)
      expect(isEmptyNode(leaf('a', 'math', { mathLang: 'typst', typstMath: '', latex: 'x' }))).toBe(true)
      expect(isEmptyNode(leaf('a', 'math', { latex: '' }))).toBe(true)
      expect(isEmptyNode(leaf('a', 'math', { mathLang: 'typst', typstMath: 'x' }))).toBe(false)
   })

   it('is an image with no file and no markup, a graph or diagram with no spec, a table with no cell', () => {
      expect(isEmptyNode(leaf('a', 'image'))).toBe(true)
      expect(isEmptyNode(leaf('a', 'image', { asset: 'key' }))).toBe(false)
      expect(isEmptyNode(leaf('a', 'image', { imageMarkup: { width: 1, height: 1, elements: [] } }))).toBe(false)
      expect(isEmptyNode(leaf('a', 'graph'))).toBe(true)
      expect(isEmptyNode(leaf('a', 'diagram'))).toBe(true)
      expect(isEmptyNode(leaf('a', 'table', { richHeaders: [], richRows: [[]] }))).toBe(true)
      expect(isEmptyNode(leaf('a', 'table', { richHeaders: [], richRows: [[[]]] }))).toBe(false)
      expect(isEmptyNode(leaf('a', 'hr'))).toBe(false)
   })

   it('reads the same on the Block form, the image file given by its caller', () => {
      expect(isEmptyLeaf({ type: 'image' }, true)).toBe(false)
      expect(isEmptyLeaf({ type: 'image' }, false)).toBe(true)
      expect(isEmptyLeaf({ type: 'p', richText: [{ text: 'x' }] }, false)).toBe(false)
   })
})

describe('an empty node', () => {
   it('is a raw node, a slot or a title with nothing to print', () => {
      expect(isEmptyNode({ kind: 'raw', id: 'r', source: '  ' })).toBe(true)
      expect(isEmptyNode({ kind: 'raw', id: 'r', source: '#x' })).toBe(false)
      expect(isEmptyNode({ kind: 'block', id: 's', type: 'p', richText: [], slot: { label: 'Slot', placeholder: 'Your name' } })).toBe(true)
      expect(isEmptyNode({ kind: 'title', id: 't', richText: [{ text: 'T' }] })).toBe(false)
   })

   it('is a grid, columns or placed item with nothing in it, never one holding empty leaves', () => {
      const empty: FlowNode = leaf('p', 'p', { richText: [] })
      expect(isEmptyNode({ kind: 'grid', id: 'g', columns: [], cells: [] })).toBe(true)
      expect(isEmptyNode({ kind: 'grid', id: 'g', columns: [], cells: [{ id: 'c', body: [] }] })).toBe(true)
      expect(isEmptyNode({ kind: 'grid', id: 'g', columns: [], cells: [{ id: 'c', body: [] }, { id: 'd', body: [empty] }] })).toBe(false)
      expect(isEmptyNode({ kind: 'columns', id: 'c', count: 2, body: [] })).toBe(true)
      expect(isEmptyNode({ kind: 'placed', id: 'p', dx: zero, dy: zero, body: [empty] })).toBe(false)
   })

   it('is never a page break, a page number or a shape item, which holds no body and draws its shape', () => {
      expect(isEmptyNode({ kind: 'break', id: 'b', break: 'page' })).toBe(false)
      expect(isEmptyNode({ kind: 'pageNumber', id: 'n', style: 'plain' })).toBe(false)
      expect(isEmptyNode({ kind: 'placed', id: 's', dx: zero, dy: zero, shape: { kind: 'ellipse' }, body: [] })).toBe(false)
      expect(isEmptyNode({ kind: 'placed', id: 'p', dx: zero, dy: zero, body: [] })).toBe(true)
   })
})
