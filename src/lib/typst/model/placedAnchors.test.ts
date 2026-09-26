import { describe, it, expect } from 'vitest'
import { buildTypstFixture } from './fixtures'
import { anchorIndexIn, anchoredIndicesIn, anchoredRunOf, anchorOf, flowItemSide, siblingList } from './placedAnchors'
import type { BlockNode, FlowNode, PlacedNode, TypstDocument } from './types'

function paragraph(id: string, extra: Partial<BlockNode> = {}): BlockNode {
   return { kind: 'block', id, type: 'p', richText: [{ text: id }], ...extra }
}

function heading(id: string): BlockNode {
   return { kind: 'block', id, type: 'h2', richText: [{ text: id }] }
}

function item(id: string): PlacedNode {
   return { kind: 'placed', id, dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 0 }, body: [paragraph(`${id}-text`)] }
}

function documentOf(flow: FlowNode[]): TypstDocument {
   return {
      styles:  { base: 'plain' },
      masters: [{ id: 'master', name: 'M', paper: 'a4', margins: { top: 20, right: 20, bottom: 20, left: 20 }, items: [] }],
      flow,
      assets:  {},
   }
}

describe('the anchor of a flow placed item', () => {
   it('is the next node that can anchor, past other items and headings', () => {
      const list = [paragraph('a'), item('p'), item('q'), heading('h'), paragraph('b')]
      expect(anchorIndexIn(list, 1)).toBe(4)
      expect(anchorIndexIn(list, 2)).toBe(4)
      expect(anchoredIndicesIn(list, 4)).toEqual([1, 2])
      expect(anchoredIndicesIn(list, 3)).toEqual([])
      expect(anchoredIndicesIn(list, 0)).toEqual([])
   })

   it('is nothing past a page break or at the end of the list', () => {
      const list = [item('p'), { kind: 'break', id: 'break', break: 'page' } as FlowNode, paragraph('a'), item('q')]
      expect(anchorIndexIn(list, 0)).toBeNull()
      expect(anchorIndexIn(list, 3)).toBeNull()
      expect(anchoredIndicesIn(list, 2)).toEqual([])
   })

   it('reads by id, in any list, and never for a page item', () => {
      const document = documentOf([item('p'), paragraph('a'), item('q')])
      expect(anchorOf(document, 'p')).toBe('a')
      expect(anchorOf(document, 'q')).toBeNull()
      expect(anchoredRunOf(document, 'a')).toEqual(['p'])
      expect(anchoredRunOf(document, 'p')).toEqual([])
      const fixture = buildTypstFixture()
      expect(anchorOf(fixture, 'placed')).toBeNull()
      expect(anchorOf(fixture, 'stamp')).toBeNull()
      expect(siblingList(fixture, 'folio').map(node => node.id)).toEqual(['folio'])
      expect(siblingList(fixture, 'ghost')).toEqual([])
   })

   it('counts its horizontal offset from its anchor\'s side, an image centered by default', () => {
      const document = documentOf([
         item('left'), paragraph('plain'),
         item('right'), paragraph('totals', { align: 'right' }),
         item('center'), { kind: 'block', id: 'logo', type: 'image' },
         item('loose'),
      ])
      expect(['left', 'right', 'center', 'loose'].map(id => flowItemSide(document, id))).toEqual(['left', 'right', 'center', 'left'])
      expect(flowItemSide(buildTypstFixture(), 'stamp')).toBeNull()
   })
})
