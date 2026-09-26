import { describe, it, expect } from 'vitest'
import { buildTypstFixture, PNG_KEY } from './fixtures'
import { findNode } from './nodeIndex'
import { parseTypstDocument } from './parse'
import {
   insertMasterItem, isImageFrame, normalizedRotation, repositionPlaced, setPlacedFrame, setPlacedGeometry, setPlacedLayer,
   setPlacedLock,
} from './placedOperations'
import { serializeTypstDocument } from './serialize'
import type { BlockNode, FlowNode, Length, PlacedNode, TypstDocument } from './types'

const mm = (value: number): Length => ({ unit: 'mm', value })

function placedIn(document: TypstDocument, id: string): PlacedNode {
   const node = findNode(document, id)?.node
   if (node?.kind !== 'placed') throw new Error(`no placed node ${id}`)
   return node
}

function paragraph(id: string, extra: Partial<BlockNode> = {}): BlockNode {
   return { kind: 'block', id, type: 'p', richText: [{ text: id }], ...extra }
}

/** The fixture with a flow of its own: a, [seal] totals (right-aligned), a heading, body, b. */
function invoice(): TypstDocument {
   const seal: PlacedNode = { kind: 'placed', id: 'seal', dx: mm(4), dy: mm(2), body: [paragraph('seal-text')] }
   const flow: FlowNode[] = [
      paragraph('a'), seal, paragraph('totals', { align: 'right' }),
      { kind: 'block', id: 'section', type: 'h2', richText: [{ text: 'Section' }] }, paragraph('body'), paragraph('b'),
   ]
   return { ...buildTypstFixture(), flow }
}

/** Holds that the document reads back as it is after a save and a reopen, with no repair. Its flow references no
 *  image, so the save keeps no asset. */
function expectRoundTrip(document: TypstDocument): void {
   const result = parseTypstDocument(JSON.parse(JSON.stringify(serializeTypstDocument(document))))
   if (result.status !== 'ok') throw new Error(result.status)
   expect(result.notices).toEqual([])
   expect(result.document).toEqual({ ...document, assets: {} })
}

// ############
// # GEOMETRY #
// ############

describe('setPlacedGeometry', () => {
   it('moves, resizes and rotates in one step, and survives a save', () => {
      const result = setPlacedGeometry(invoice(), 'seal', { dx: mm(10), dy: mm(-3), width: mm(44), height: mm(20), rotation: -10 })
      expect(result.touched).toEqual(['seal'])
      expect(placedIn(result.document, 'seal')).toMatchObject({ dx: mm(10), dy: mm(-3), width: mm(44), height: mm(20), rotation: -10 })
      expectRoundTrip(result.document)
   })

   it('clears with null, stores no zero rotation and brings angles into (-180, 180]', () => {
      const sized = setPlacedGeometry(invoice(), 'seal', { width: mm(30), rotation: 90 }).document
      const cleared = setPlacedGeometry(sized, 'seal', { width: null, rotation: 360 }).document
      expect(placedIn(cleared, 'seal')).not.toHaveProperty('width')
      expect(placedIn(cleared, 'seal')).not.toHaveProperty('rotation')
      expect([normalizedRotation(190), normalizedRotation(-180), normalizedRotation(540), normalizedRotation(-30)]).toEqual([-170, 180, 180, -30])
   })

   it('returns the same document for no change, and refuses what does not fit', () => {
      const document = invoice()
      expect(setPlacedGeometry(document, 'seal', { dx: mm(4) }).document).toBe(document)
      expect(setPlacedGeometry(document, 'seal', { align: 'top-left' }).document).toBe(document)
      expect(setPlacedGeometry(document, 'seal', { width: mm(0) }).document).toBe(document)
      expect(setPlacedGeometry(document, 'seal', { dx: mm(Number.NaN) }).document).toBe(document)
      expect(setPlacedGeometry(document, 'totals', { dx: mm(1) }).document).toBe(document)
      expect(setPlacedGeometry(document, 'stamp', { align: 'bottom-left' }).touched).toEqual(['stamp'])
   })

   it('sizes an image frame by its width alone, clearing the image\'s own size in the same step', () => {
      const image: BlockNode = { kind: 'block', id: 'logo', type: 'image', asset: PNG_KEY, blockWidth: 50, imageHeight: 48 }
      const logo: PlacedNode = { kind: 'placed', id: 'logo-frame', dx: mm(0), dy: mm(0), body: [image] }
      const document = { ...invoice(), flow: [logo, paragraph('a')] }
      expect(isImageFrame(logo)).toBe(true)
      const result = setPlacedGeometry(document, 'logo-frame', { width: mm(40) })
      expect(result.touched).toEqual(['logo-frame', 'logo'])
      expect(findNode(result.document, 'logo')?.node).toEqual({ kind: 'block', id: 'logo', type: 'image', asset: PNG_KEY })
      expect(setPlacedGeometry(document, 'logo-frame', { height: mm(20) }).document).toBe(document)
   })
})

// #########
// # FRAME #
// #########

describe('setPlacedFrame', () => {
   it('sets and clears each part, dropping an emptied frame', () => {
      const framed = setPlacedFrame(invoice(), 'seal', { stroke: { widthPt: 2, color: '#b3261e' }, radius: mm(2), fill: '#fff4f2', inset: mm(3) })
      expect(framed.touched).toEqual(['seal'])
      expect(placedIn(framed.document, 'seal').frame).toEqual({ stroke: { widthPt: 2, color: '#b3261e' }, radius: mm(2), fill: '#fff4f2', inset: mm(3) })
      expectRoundTrip(framed.document)
      const cleared = setPlacedFrame(framed.document, 'seal', { stroke: null, radius: null, fill: null, inset: null })
      expect(placedIn(cleared.document, 'seal')).not.toHaveProperty('frame')
   })

   it('refuses a bad stroke, a negative radius and a color it cannot print, and a no-op', () => {
      const document = invoice()
      expect(setPlacedFrame(document, 'seal', { stroke: { widthPt: 0, color: '#000000' } }).document).toBe(document)
      expect(setPlacedFrame(document, 'seal', { stroke: { widthPt: 1, color: 'red' } }).document).toBe(document)
      expect(setPlacedFrame(document, 'seal', { radius: mm(-1) }).document).toBe(document)
      expect(setPlacedFrame(document, 'seal', { fill: '#fff' }).document).toBe(document)
      expect(setPlacedFrame(document, 'seal', { fill: null }).document).toBe(document)
   })
})

// ##################
// # LAYER AND LOCK #
// ##################

describe('layer and lock', () => {
   it('puts a page item behind the text or in front, never a flow item', () => {
      const document = invoice()
      expect(placedIn(setPlacedLayer(document, 'stamp', 'foreground').document, 'stamp')).not.toHaveProperty('layer')
      expect(setPlacedLayer(document, 'stamp', 'background').document).toBe(document)
      expect(setPlacedLayer(document, 'seal', 'background').document).toBe(document)
   })

   it('locks page template content only', () => {
      const document = invoice()
      expect(placedIn(setPlacedLock(document, 'stamp', 'locked').document, 'stamp').lock).toBe('locked')
      expect(placedIn(setPlacedLock(document, 'stamp', null).document, 'stamp')).not.toHaveProperty('lock')
      expect(setPlacedLock(document, 'seal', 'position').document).toBe(document)
   })
})

// #########
// # PLACE #
// #########

describe('repositionPlaced', () => {
   it('puts a flow item on the page with its alignment, position locked, in one step', () => {
      const result = repositionPlaced(invoice(), 'seal', { kind: 'page', masterId: 'master-main', pages: 'following' }, { dx: mm(150), dy: mm(200) })
      expect(result.touched).toEqual(['seal'])
      expect(findNode(result.document, 'seal')?.parent).toEqual({ kind: 'masterRegion', masterId: 'master-main', region: 'items', pages: 'following' })
      expect(placedIn(result.document, 'seal')).toMatchObject({ align: 'top-left', dx: mm(150), dy: mm(200), lock: 'position' })
      expect(result.document.masters[0].following?.items?.map(node => node.id)).toEqual(['folio', 'seal'])
      expectRoundTrip(result.document)
   })

   it('anchors a page item right before a node, leaving its alignment, layer and lock behind', () => {
      const result = repositionPlaced(invoice(), 'stamp', { kind: 'anchor', anchorId: 'b' }, { dx: mm(1), dy: mm(2) })
      expect(result.document.flow.map(node => node.id)).toEqual(['a', 'seal', 'totals', 'section', 'body', 'stamp', 'b'])
      const stamp = placedIn(result.document, 'stamp')
      expect(stamp).toMatchObject({ dx: mm(1), dy: mm(2), frame: { fill: '#fff4f2' } })
      for (const field of ['align', 'layer', 'lock']) expect(stamp).not.toHaveProperty(field)
      expect(result.document.masters[0].items).toEqual([])
      expectRoundTrip(result.document)
   })

   it('re-anchors a flow item and changes the pages a page item shows on', () => {
      const moved = repositionPlaced(invoice(), 'seal', { kind: 'anchor', anchorId: 'body' }, { dx: mm(0), dy: mm(0) })
      expect(moved.document.flow.map(node => node.id)).toEqual(['a', 'totals', 'section', 'seal', 'body', 'b'])
      const shown = repositionPlaced(invoice(), 'stamp', { kind: 'page', masterId: 'master-main', pages: 'first' }, { align: 'top-right', dx: mm(0), dy: mm(0) })
      expect(shown.document.masters[0].items).toEqual([])
      expect(placedIn(shown.document, 'stamp')).toMatchObject({ align: 'top-right', layer: 'background', lock: 'position' })
      expect(findNode(shown.document, 'stamp')?.parent).toEqual({ kind: 'masterRegion', masterId: 'master-main', region: 'items', pages: 'first' })
   })

   it('refuses an anchor that cannot carry it, a missing master and an unknown item', () => {
      const document = invoice()
      const origin = { dx: mm(0), dy: mm(0) }
      expect(repositionPlaced(document, 'seal', { kind: 'anchor', anchorId: 'section' }, origin).document).toBe(document)
      expect(repositionPlaced(document, 'seal', { kind: 'anchor', anchorId: 'seal-text' }, origin).document).toBe(document)
      expect(repositionPlaced(document, 'seal', { kind: 'anchor', anchorId: 'folio' }, origin).document).toBe(document)
      expect(repositionPlaced(document, 'seal', { kind: 'page', masterId: 'ghost', pages: null }, origin).document).toBe(document)
      expect(repositionPlaced(document, 'totals', { kind: 'page', masterId: 'master-main', pages: null }, origin).document).toBe(document)
   })
})

describe('insertMasterItem', () => {
   it('wraps dropped nodes in a position-locked page item, last on the named list', () => {
      const result = insertMasterItem(invoice(), 'master-main', null, 'dropped', [paragraph('dropped-text')], { dx: mm(20), dy: mm(30), width: mm(60) })
      expect(result.touched).toEqual(['dropped'])
      expect(result.document.masters[0].items.map(node => node.id)).toEqual(['stamp', 'dropped'])
      expect(placedIn(result.document, 'dropped')).toEqual({
         kind: 'placed', id: 'dropped', align: 'top-left', dx: mm(20), dy: mm(30), lock: 'position', width: mm(60), body: [paragraph('dropped-text')],
      })
      const number: FlowNode = { kind: 'pageNumber', id: 'mark-number', style: 'plain' }
      const firstOnly = insertMasterItem(invoice(), 'master-wide', 'first', 'mark', [number], { align: 'bottom', dx: mm(0), dy: mm(-5) })
      expect(firstOnly.document.masters[1].first?.items?.map(node => node.id)).toEqual(['mark'])
   })

   it('refuses a reused id, an empty body, a bad size and a missing master', () => {
      const document = invoice()
      const at = { dx: mm(0), dy: mm(0) }
      expect(insertMasterItem(document, 'master-main', null, 'seal', [paragraph('fresh')], at).document).toBe(document)
      expect(insertMasterItem(document, 'master-main', null, 'fresh', [], at).document).toBe(document)
      expect(insertMasterItem(document, 'master-main', null, 'fresh', [paragraph('fresh-text')], { ...at, width: mm(-1) }).document).toBe(document)
      expect(insertMasterItem(document, 'ghost', null, 'fresh', [paragraph('fresh-text')], at).document).toBe(document)
   })
})
