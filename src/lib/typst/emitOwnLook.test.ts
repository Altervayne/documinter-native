import { describe, it, expect } from 'vitest'

import { typstDocumentSource } from './emitDocument'
import { flowDocument, leaf, TEST_ENVELOPE } from './emitTestDocuments'
import type { FlowNode, TypstStyles } from './model/types'

// A block's and the title's own look in the source: where their color stands among the other looks, what their layout
// writes, and that a document setting none of it emits as before.

const STYLES: TypstStyles = { base: 'plain', named: { quote: { color: '#111111' } } }

function emit(flow: FlowNode[], styles: TypstStyles = STYLES): string {
   const press = { fields: [{ key: 'status', type: 'string' as const }], samples: [] }
   return typstDocumentSource({ ...flowDocument(flow, { styles }), press }, TEST_ENVELOPE)
}

const at = (source: string, needle: string): number => {
   const index = source.indexOf(needle)
   expect(index, needle).toBeGreaterThanOrEqual(0)
   return index
}

describe('a block\'s own color', () => {
   it('goes over its style, under its rules, and under the words\' own color', () => {
      const rules = { styles: [{ condition: { join: 'all' as const, terms: [{ path: 'status', operator: 'present' as const }] }, effects: { color: '#333333' } }] }
      const source = emit([leaf('quote', 'quote', {
         color: '#222222', richText: [{ text: 'Base ' }, { text: 'Word', color: '#444444' }], rules,
      })])
      const order = ['#111111', '#222222', '#333333', '#444444'].map(color => at(source, color))
      expect(order).toEqual([...order].sort((first, second) => first - second))
   })

   it('writes the accent by its name, on a block and on words', () => {
      const source = emit([leaf('text', 'p', { color: 'accent', richText: [{ text: 'Word', color: 'accent' }] })])
      expect(source).toContain('#text(fill: accent)[#text(fill: accent)[')
   })
})

describe('a title\'s own look', () => {
   const title = (extra: object = {}): FlowNode => ({ kind: 'title', id: 'title', richText: [{ text: 'Invoice' }], ...extra })

   it('puts its layout on the one block around it, and its color inside its style', () => {
      const source = emit([title({ color: '#222222', align: 'center', blockWidth: 50, spaceAbovePt: 3, spaceBelowPt: 5, keepWithNext: true, keepTogether: true })])
      expect(source).toContain('#block(sticky: true, breakable: false, width: 100%, above: 3pt, below: 5pt)[#align(center)[#block(width: 50%)[')
      at(source, '#text(fill: rgb("#222222"))[')
   })

   it('justifies its own lines', () => {
      expect(emit([title({ align: 'justify' })])).toContain('#set par(justify: true)\n#align(left)[')
   })
})

describe('a leaf kept', () => {
   const text = (extra: object): FlowNode => leaf('text', 'p', { richText: [{ text: 'Word' }], ...extra })

   it('gets one outer block for its keeps, around its alignment and width', () => {
      expect(emit([text({ keepWithNext: true, keepTogether: true })])).toContain('#block(sticky: true, breakable: false, width: 100%)[')
      expect(emit([text({ keepTogether: true, spaceAbovePt: 4, align: 'right', blockWidth: 60 })]))
         .toContain('#block(breakable: false, width: 100%, above: 4pt)[#align(right)[#block(width: 60%)[')
   })

   it('writes nothing where neither is set', () => {
      const source = emit([text({})])
      expect(source).not.toContain('sticky')
      expect(source).not.toContain('breakable')
   })
})
