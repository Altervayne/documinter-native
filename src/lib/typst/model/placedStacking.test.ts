import { describe, it, expect } from 'vitest'
import { flowDocument, testMaster } from '../emitTestDocuments'
import { movePlacedTo, restackPlaced } from './placedStacking'
import type { FlowNode, Length, PlacedNode, TypstDocument } from './types'

const mm = (value: number): Length => ({ unit: 'mm', value })

function item(id: string, layer?: 'background'): PlacedNode {
   return {
      kind: 'placed', id, align: 'top-left', dx: mm(0), dy: mm(0), width: mm(10), height: mm(10),
      ...(layer === undefined ? {} : { layer }), shape: { kind: 'rectangle' }, body: [],
   }
}

/** Every-page items a, b (behind), x (front), c (behind), y (front); first-page items f1, f2; a flow item. */
function stacked(): TypstDocument {
   const flowItem: PlacedNode = { kind: 'placed', id: 'flowing', dx: mm(0), dy: mm(0), body: [{ kind: 'block', id: 'flowing-text', type: 'p', richText: [{ text: 'F' }] }] }
   const flow: FlowNode[] = [flowItem, { kind: 'block', id: 'anchor', type: 'p', richText: [{ text: 'Anchor' }] }]
   return flowDocument(flow, {
      masters: [testMaster({
         items: [item('a', 'background'), item('b', 'background'), item('x'), item('c', 'background'), item('y')],
         first: { items: [item('f1'), item('f2')] },
      })],
   })
}

function everyPage(document: TypstDocument): string[] {
   return document.masters[0].items.map(node => node.id)
}

describe('restackPlaced', () => {
   it('brings an item forward past the next item of its layer, stepping over the other layer', () => {
      const result = restackPlaced(stacked(), 'b', 'forward')
      expect(everyPage(result.document)).toEqual(['a', 'x', 'c', 'b', 'y'])
      expect(result.touched).toEqual(['b'])
   })

   it('sends an item back past the previous item of its layer', () => {
      expect(everyPage(restackPlaced(stacked(), 'c', 'backward').document)).toEqual(['a', 'c', 'b', 'x', 'y'])
      expect(everyPage(restackPlaced(stacked(), 'y', 'backward').document)).toEqual(['a', 'b', 'y', 'x', 'c'])
   })

   it('moves an item to the front or the back of its layer', () => {
      expect(everyPage(restackPlaced(stacked(), 'a', 'front').document)).toEqual(['b', 'x', 'c', 'a', 'y'])
      expect(everyPage(restackPlaced(stacked(), 'c', 'back').document)).toEqual(['c', 'a', 'b', 'x', 'y'])
      expect(everyPage(restackPlaced(stacked(), 'y', 'back').document)).toEqual(['a', 'b', 'y', 'x', 'c'])
   })

   it('returns the same document at either end of the layer', () => {
      const document = stacked()
      expect(restackPlaced(document, 'c', 'forward').document).toBe(document)
      expect(restackPlaced(document, 'c', 'front').document).toBe(document)
      expect(restackPlaced(document, 'a', 'backward').document).toBe(document)
      expect(restackPlaced(document, 'a', 'back').document).toBe(document)
      expect(restackPlaced(document, 'y', 'forward').document).toBe(document)
      expect(restackPlaced(document, 'x', 'back').document).toBe(document)
   })

   it('refuses a flow item, whose order follows its anchor, and anything that is not placed', () => {
      const document = stacked()
      expect(restackPlaced(document, 'flowing', 'forward').document).toBe(document)
      expect(restackPlaced(document, 'anchor', 'forward').document).toBe(document)
      expect(restackPlaced(document, 'ghost', 'forward').document).toBe(document)
   })

   it('keeps a scoped list apart from the every-page list', () => {
      const result = restackPlaced(stacked(), 'f1', 'front')
      expect(result.document.masters[0].first?.items?.map(node => node.id)).toEqual(['f2', 'f1'])
      expect(everyPage(result.document)).toEqual(everyPage(stacked()))
   })
})

describe('movePlacedTo', () => {
   it('moves a page item to an index of its own list, the index it has once moved', () => {
      expect(everyPage(movePlacedTo(stacked(), 'a', 3).document)).toEqual(['b', 'x', 'c', 'a', 'y'])
      expect(everyPage(movePlacedTo(stacked(), 'y', 0).document)).toEqual(['y', 'a', 'b', 'x', 'c'])
   })

   it('returns the same document for its own index, an index out of the list, and a flow item', () => {
      const document = stacked()
      expect(movePlacedTo(document, 'b', 1).document).toBe(document)
      expect(movePlacedTo(document, 'b', 5).document).toBe(document)
      expect(movePlacedTo(document, 'b', -1).document).toBe(document)
      expect(movePlacedTo(document, 'b', 1.5).document).toBe(document)
      expect(movePlacedTo(document, 'f2', 0).document.masters[0].first?.items?.map(node => node.id)).toEqual(['f2', 'f1'])
      expect(movePlacedTo(document, 'flowing', 0).document).toBe(document)
   })
})
