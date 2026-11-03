import { describe, it, expect } from 'vitest'
import { buildTypstFixture, PNG_KEY } from './fixtures'
import { findNode } from './nodeIndex'
import { parseTypstDocument } from './parse'
import { contentAlignOf, contentAlignReach, setPlacedContentAlign } from './placedContentAlign'
import { serializeTypstDocument } from './serialize'
import type { BlockNode, FlowNode, Length, PlacedContentAlign, PlacedNode, TypstDocument } from './types'

const mm = (value: number): Length => ({ unit: 'mm', value })

function placedIn(document: TypstDocument, id: string): PlacedNode {
   const node = findNode(document, id)?.node
   if (node?.kind !== 'placed') throw new Error(`no placed node ${id}`)
   return node
}

function picture(fit?: BlockNode['fit']): BlockNode {
   return { kind: 'block', id: 'picture', type: 'image', asset: PNG_KEY, ...(fit === undefined ? {} : { fit }) }
}

/** A document whose flow holds a page number box, a sized text frame and an image frame. */
function frames(): TypstDocument {
   const flow: FlowNode[] = [
      { kind: 'placed', id: 'number', dx: mm(0), dy: mm(0), width: mm(60), body: [{ kind: 'block', id: 'text', type: 'p', richText: [{ text: 'Page 9' }] }] },
      { kind: 'placed', id: 'window', dx: mm(0), dy: mm(0), width: mm(60), height: mm(20), body: [{ kind: 'block', id: 'address', type: 'p', richText: [{ text: 'A' }] }] },
      { kind: 'placed', id: 'logo', dx: mm(0), dy: mm(0), width: mm(60), height: mm(20), body: [picture('contain')] },
      { kind: 'block', id: 'anchor', type: 'p', richText: [{ text: 'Anchor' }] },
   ]
   return { ...buildTypstFixture(), flow }
}

describe('setPlacedContentAlign', () => {
   it('stores an alignment away from the top left in one step, and survives a save', () => {
      const result = setPlacedContentAlign(frames(), 'number', { horizontal: 'right', vertical: 'top' })
      expect(result.touched).toEqual(['number'])
      expect(placedIn(result.document, 'number').contentAlign).toEqual({ horizontal: 'right', vertical: 'top' })
      const reopened = parseTypstDocument(JSON.parse(JSON.stringify(serializeTypstDocument(result.document))))
      if (reopened.status !== 'ok') throw new Error(reopened.status)
      expect(reopened.notices).toEqual([])
      expect(placedIn(reopened.document, 'number').contentAlign).toEqual({ horizontal: 'right', vertical: 'top' })
   })

   it('clears the field back at the top left, and changes nothing when the alignment is the one in force', () => {
      const document = frames()
      expect(setPlacedContentAlign(document, 'number', { horizontal: 'left', vertical: 'top' })).toEqual({ document, touched: [] })
      const aligned = setPlacedContentAlign(document, 'window', { horizontal: 'center', vertical: 'bottom' }).document
      expect(setPlacedContentAlign(aligned, 'window', { horizontal: 'center', vertical: 'bottom' }).touched).toEqual([])
      const cleared = setPlacedContentAlign(aligned, 'window', { horizontal: 'left', vertical: 'top' })
      expect(cleared.touched).toEqual(['window'])
      expect('contentAlign' in placedIn(cleared.document, 'window')).toBe(false)
   })

   it('keeps the vertical part of a frame with no height for when a height comes back', () => {
      const result = setPlacedContentAlign(frames(), 'number', { horizontal: 'center', vertical: 'bottom' })
      expect(contentAlignOf(placedIn(result.document, 'number'))).toEqual({ horizontal: 'center', vertical: 'bottom' })
   })

   it('refuses an image frame, a node that is not placed and a value out of the alignments', () => {
      const document = frames()
      expect(setPlacedContentAlign(document, 'logo', { horizontal: 'right', vertical: 'bottom' }).touched).toEqual([])
      expect(setPlacedContentAlign(document, 'anchor', { horizontal: 'right', vertical: 'top' }).touched).toEqual([])
      const unknown = { horizontal: 'start', vertical: 'top' } as unknown as PlacedContentAlign
      expect(setPlacedContentAlign(document, 'number', unknown).touched).toEqual([])
   })
})

describe('contentAlignReach', () => {
   it('moves a frame\'s content across always, down only once the frame has a height, and never an image frame\'s', () => {
      const document = frames()
      expect(contentAlignReach(placedIn(document, 'number'))).toBe('horizontal')
      expect(contentAlignReach(placedIn(document, 'window'))).toBe('both')
      expect(contentAlignReach(placedIn(document, 'logo'))).toBe('none')
   })
})

describe('a shape item', () => {
   it('has no content to align, and refuses an alignment', () => {
      const band: PlacedNode = {
         kind: 'placed', id: 'band', align: 'top-left', dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 0 }, width: { unit: 'mm', value: 210 },
         height: { unit: 'mm', value: 30 }, frame: { fill: '#1f3a5f' }, shape: { kind: 'rectangle' }, body: [],
      }
      const document = { ...frames(), masters: [{ ...frames().masters[0], items: [band] }] }
      expect(contentAlignReach(band)).toBe('none')
      expect(setPlacedContentAlign(document, 'band', { horizontal: 'center', vertical: 'horizon' }).touched).toEqual([])
   })
})
