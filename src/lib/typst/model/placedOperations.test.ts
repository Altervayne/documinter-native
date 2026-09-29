import { describe, it, expect } from 'vitest'
import { buildTypstFixture, PNG_DATA_URL, PNG_KEY } from './fixtures'
import { findNode } from './nodeIndex'
import { updateLeaf } from './operations'
import { parseTypstDocument } from './parse'
import {
   fitFrameToImage, frameFitRefusal, imageFrameAspect, imageFrameHolding, insertMasterItem, isImageFrame, normalizedRotation, repositionPlaced,
   setImageFit, setPlacedFrame, setPlacedGeometry, setPlacedLayer, setPlacedLock, settleImageFrames,
} from './placedOperations'
import { serializeTypstDocument } from './serialize'
import { insertCatalogNode } from '../catalogInsertion'
import { moveNodeInto } from '../nodeMoves'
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

   it('gives an image frame any shape, a new width clearing the image\'s own size in the same step', () => {
      const image: BlockNode = { kind: 'block', id: 'logo', type: 'image', asset: PNG_KEY, blockWidth: 50, imageHeight: 48 }
      const logo: PlacedNode = { kind: 'placed', id: 'logo-frame', dx: mm(0), dy: mm(0), body: [image] }
      const document = { ...invoice(), flow: [logo, paragraph('a')] }
      expect(isImageFrame(logo)).toBe(true)
      const result = setPlacedGeometry(document, 'logo-frame', { width: mm(40), height: mm(12) })
      expect(result.touched).toEqual(['logo-frame', 'logo'])
      expect(placedIn(result.document, 'logo-frame')).toMatchObject({ width: mm(40), height: mm(12) })
      expect(findNode(result.document, 'logo')?.node).toEqual({ kind: 'block', id: 'logo', type: 'image', asset: PNG_KEY })
      const taller = setPlacedGeometry(result.document, 'logo-frame', { height: mm(30) })
      expect(taller.touched).toEqual(['logo-frame'])
      expect(placedIn(taller.document, 'logo-frame').height).toEqual(mm(30))
   })
})

// ################
// # IMAGE FRAMES #
// ################

// A picture four times as wide as it is tall, its size recorded with its bytes; and a 1 x 1 PNG sized from its header.
const WIDE_KEY = 'b'.repeat(32)
const HEADER_KEY = 'c'.repeat(32)

function withPictures(document: TypstDocument): TypstDocument {
   return {
      ...document,
      assets: { ...document.assets, [WIDE_KEY]: { src: PNG_DATA_URL, widthPx: 400, heightPx: 100 }, [HEADER_KEY]: { src: PNG_DATA_URL } },
   }
}

function imageLeaf(id: string, asset?: string): BlockNode {
   return asset === undefined ? { kind: 'block', id, type: 'image' } : { kind: 'block', id, type: 'image', asset }
}

/** The invoice with a frame (60 x 40 mm unless given) holding `body`, and the wide picture loose in the flow. */
function framed(body: FlowNode[], size: { width?: Length; height?: Length } = { width: mm(60), height: mm(40) }): TypstDocument {
   const frame: PlacedNode = { kind: 'placed', id: 'frame', dx: mm(0), dy: mm(0), ...size, body }
   return withPictures({ ...invoice(), flow: [frame, paragraph('a'), imageLeaf('loose', WIDE_KEY), paragraph('b')] })
}

describe('image frames', () => {
   it('reads the picture aspect from its recorded size, else from its header', () => {
      const document = framed([imageLeaf('picture', WIDE_KEY)])
      expect(imageFrameAspect(document, placedIn(document, 'frame'))).toBe(4)
      const headerOnly = framed([imageLeaf('picture', HEADER_KEY)])
      expect(imageFrameAspect(headerOnly, placedIn(headerOnly, 'frame'))).toBe(1)
      const empty = framed([imageLeaf('picture')])
      expect(imageFrameAspect(empty, placedIn(empty, 'frame'))).toBeNull()
      const text = framed([paragraph('p')])
      expect(imageFrameAspect(text, placedIn(text, 'frame'))).toBeNull()
   })

   it('finds the image frame from the frame and from its image, and nothing else', () => {
      const document = framed([imageLeaf('picture', WIDE_KEY)])
      expect(imageFrameHolding(document, 'frame')?.id).toBe('frame')
      expect(imageFrameHolding(document, 'picture')?.id).toBe('frame')
      expect(imageFrameHolding(document, 'loose')).toBeNull()
      expect(imageFrameHolding(framed([imageLeaf('picture', WIDE_KEY), paragraph('p')]), 'picture')).toBeNull()
   })

   it('fits the frame to its picture by clearing its height, keeping its width, one step', () => {
      const document = framed([imageLeaf('picture', WIDE_KEY)])
      expect(frameFitRefusal(placedIn(document, 'frame'))).toBeNull()
      const fitted = fitFrameToImage(document, 'frame')
      expect(fitted.touched).toEqual(['frame'])
      expect(placedIn(fitted.document, 'frame')).toMatchObject({ width: mm(60), dx: mm(0), dy: mm(0) })
      expect(placedIn(fitted.document, 'frame')).not.toHaveProperty('height')
      expect(frameFitRefusal(placedIn(fitted.document, 'frame'))).toBe('follows')
      expect(fitFrameToImage(fitted.document, 'frame').document).toBe(fitted.document)
      const heightOnly = framed([imageLeaf('picture', WIDE_KEY)], { height: mm(20) })
      const widened = placedIn(fitFrameToImage(heightOnly, 'frame').document, 'frame')
      expect(widened.width).toEqual(mm(80))
      expect(widened).not.toHaveProperty('height')
   })

   it('refuses a frame with no file, and one that follows its picture already', () => {
      const empty = framed([imageLeaf('picture')])
      expect(frameFitRefusal(placedIn(empty, 'frame'))).toBe('noFile')
      expect(fitFrameToImage(empty, 'frame').document).toBe(empty)
      const following = framed([imageLeaf('picture', WIDE_KEY)], { width: mm(60) })
      expect(fitFrameToImage(following, 'frame').document).toBe(following)
      const text = framed([paragraph('p')])
      expect(fitFrameToImage(text, 'frame').document).toBe(text)
   })

   it('keeps the top-left corner of a page item aligned by its bottom, its padding counted in the shape', () => {
      const document = withPictures(invoice())
      const [main, ...others] = document.masters
      const stamp: PlacedNode = { ...main.items[0], align: 'bottom-right', width: mm(60), height: mm(40), body: [imageLeaf('stamp-picture', WIDE_KEY)] }
      const stamped = { ...document, masters: [{ ...main, items: [stamp] }, ...others] }
      const fitted = placedIn(fitFrameToImage(stamped, 'stamp').document, 'stamp')
      // (60 - 2 x 3) / 4 + 2 x 3 = 19.5 mm tall: the bottom edge rises by 20.5 mm so the top edge stays.
      expect(fitted).not.toHaveProperty('height')
      expect(fitted.dy).toEqual(mm(-20.5))
   })

   it('sets the fit on an image only, stores Cover absent, and keeps it through a save', () => {
      const document = framed([imageLeaf('picture', WIDE_KEY)])
      const contained = setImageFit(document, 'picture', 'contain')
      expect(contained.touched).toEqual(['picture'])
      expect(findNode(contained.document, 'picture')?.node).toMatchObject({ fit: 'contain' })
      expect(setImageFit(contained.document, 'picture', 'contain').document).toBe(contained.document)
      expect(findNode(setImageFit(contained.document, 'picture', 'cover').document, 'picture')?.node).not.toHaveProperty('fit')
      expect(setImageFit(document, 'picture', 'cover').document).toBe(document)
      expect(setImageFit(document, 'a', 'stretch').document).toBe(document)

      const stretched = setImageFit(document, 'picture', 'stretch').document
      const reread = parseTypstDocument(JSON.parse(JSON.stringify(serializeTypstDocument(stretched))))
      if (reread.status !== 'ok') throw new Error(reread.status)
      expect(findNode(reread.document, 'picture')?.node).toMatchObject({ fit: 'stretch' })
   })

   it('refuses a fit the parser does not know, and a fit on anything but an image', () => {
      const payload = (node: FlowNode): unknown => JSON.parse(JSON.stringify(serializeTypstDocument({ ...invoice(), flow: [node] })))
      expect(parseTypstDocument(payload({ ...imageLeaf('picture', PNG_KEY), fit: 'fill' } as unknown as FlowNode)).status).not.toBe('ok')
      expect(parseTypstDocument(payload({ ...paragraph('p'), fit: 'contain' } as unknown as FlowNode)).status).not.toBe('ok')
      expect(parseTypstDocument(payload({ ...imageLeaf('picture', PNG_KEY), fit: 'contain' })).status).toBe('ok')
   })
})

describe('settleImageFrames', () => {
   type Edit = (document: TypstDocument) => ReturnType<typeof settleImageFrames>
   const settled = (before: TypstDocument, edit: Edit): ReturnType<typeof settleImageFrames> => settleImageFrames(before, edit(before))
   const intoFrame = { kind: 'body', parent: { kind: 'body', nodeId: 'frame' }, index: 0, replaces: 'p' } as const

   const follows = (document: TypstDocument): boolean => placedIn(document, 'frame').height === undefined

   it('makes a frame an image is dropped into follow the picture, keeping its width, in the same step', () => {
      const before = framed([paragraph('p', { richText: [] })])
      const result = settled(before, document => insertCatalogNode(document, imageLeaf('dropped', WIDE_KEY), intoFrame))
      expect(placedIn(result.document, 'frame')).toMatchObject({ width: mm(60), body: [{ id: 'dropped' }] })
      expect(follows(result.document)).toBe(true)
      expect(result.touched).toContain('frame')
   })

   it('makes a frame an image is moved into by its grip follow the picture', () => {
      const before = framed([paragraph('p', { richText: [] })])
      const result = settled(before, document => moveNodeInto(document, 'loose', { kind: 'body', nodeId: 'frame' }, 0, 'p'))
      expect(placedIn(result.document, 'frame').body.map(node => node.id)).toEqual(['loose'])
      expect(follows(result.document)).toBe(true)
   })

   it('makes a frame follow its first file, and keeps a frame given a height when its file is replaced', () => {
      const emptied = framed([imageLeaf('picture')], { width: mm(60), height: mm(30) })
      expect(follows(settled(emptied, document => updateLeaf(document, 'picture', { asset: WIDE_KEY })).document)).toBe(true)
      const shaped = framed([imageLeaf('picture', HEADER_KEY)], { width: mm(60), height: mm(30) })
      const replaced = settled(shaped, document => updateLeaf(document, 'picture', { asset: WIDE_KEY }))
      expect(placedIn(replaced.document, 'frame').height).toEqual(mm(30))
      const resized = settled(shaped, document => setPlacedGeometry(document, 'frame', { height: mm(50) }))
      expect(placedIn(resized.document, 'frame').height).toEqual(mm(50))
   })

   it('makes a frame follow an empty image dropped into it, the fallback shape standing in', () => {
      const before = framed([paragraph('p', { richText: [] })])
      const result = settled(before, document => insertCatalogNode(document, imageLeaf('blank'), intoFrame))
      expect(follows(result.document)).toBe(true)
   })

   it('leaves a new frame, a frame holding more than the image and an edit that changes nothing as they are', () => {
      const before = framed([paragraph('p', { richText: [] })])
      const copy: PlacedNode = { kind: 'placed', id: 'copy', dx: mm(0), dy: mm(0), width: mm(50), height: mm(50), body: [imageLeaf('copy-picture', WIDE_KEY)] }
      const pasted = settled(before, document => insertCatalogNode(document, copy, { kind: 'flowIndex', index: 0 }))
      expect(placedIn(pasted.document, 'copy')).toMatchObject({ width: mm(50), height: mm(50) })
      const beside = settled(before, document => insertCatalogNode(document, imageLeaf('dropped', WIDE_KEY), { ...intoFrame, replaces: null }))
      expect(placedIn(beside.document, 'frame').height).toEqual(mm(40))
      const nothing = { document: before, touched: [] }
      expect(settleImageFrames(before, nothing)).toBe(nothing)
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
   it('puts a page item or a flow item of the main flow behind the text or in front', () => {
      const document = invoice()
      expect(placedIn(setPlacedLayer(document, 'stamp', 'foreground').document, 'stamp')).not.toHaveProperty('layer')
      expect(setPlacedLayer(document, 'stamp', 'background').document).toBe(document)
      const behind = setPlacedLayer(document, 'seal', 'background')
      expect(behind.touched).toEqual(['seal'])
      expect(placedIn(behind.document, 'seal').layer).toBe('background')
      expectRoundTrip(behind.document)
      expect(placedIn(setPlacedLayer(behind.document, 'seal', 'foreground').document, 'seal')).not.toHaveProperty('layer')
   })

   it('refuses a layer where it takes no effect: inside a placed body, in a header', () => {
      const inner: PlacedNode = { kind: 'placed', id: 'inner', dx: mm(0), dy: mm(0), body: [paragraph('inner-text')] }
      const nested = { ...invoice(), flow: [{ ...invoice().flow[1] as PlacedNode, body: [inner, paragraph('seal-text')] }, paragraph('after')] }
      expect(setPlacedLayer(nested, 'inner', 'background').document).toBe(nested)
      const base = invoice()
      const inHeader = { ...base, masters: [{ ...base.masters[0], header: [{ ...inner, id: 'in-header' }, paragraph('header-text')] }, ...base.masters.slice(1)] }
      expect(setPlacedLayer(inHeader, 'in-header', 'background').document).toBe(inHeader)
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

   it('anchors a page item right before a node, leaving its alignment and lock behind and keeping its layer', () => {
      const result = repositionPlaced(invoice(), 'stamp', { kind: 'anchor', anchorId: 'b' }, { dx: mm(1), dy: mm(2) })
      expect(result.document.flow.map(node => node.id)).toEqual(['a', 'seal', 'totals', 'section', 'body', 'stamp', 'b'])
      const stamp = placedIn(result.document, 'stamp')
      expect(stamp).toMatchObject({ dx: mm(1), dy: mm(2), frame: { fill: '#fff4f2' } })
      for (const field of ['align', 'lock']) expect(stamp).not.toHaveProperty(field)
      expect(stamp.layer).toBe('background')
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
