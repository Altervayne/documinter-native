import { describe, it, expect } from 'vitest'
import { buildTypstFixture, PNG_DATA_URL, PNG_KEY } from './fixtures'
import { findNode } from './nodeIndex'
import { updateLeaf } from './operations'
import { parseTypstDocument } from './parse'
import {
   convertShapeToPath, fitFrameToImage, frameFitRefusal, imageFrameAspect, imageFrameHolding, insertAnchoredShape, insertMasterItem, insertMasterShape,
   isImageFrame,
   normalizedRotation, placedPathOf, repositionPlaced, setImageFit, setPlacedFrame, setPlacedGeometry, setPlacedLayer, setPlacedLock,
   setPlacedOpacity, setPlacedPath, setPlacedShape, settleImageFrames,
} from './placedOperations'
import { editablePath, flattenedPath, framePointToPage, pathFromStar } from './pathModel'
import { lengthToPt } from '../pageContentArea'
import { placedFractions } from '../placedGeometry'
import { serializeTypstDocument } from './serialize'
import { insertCatalogNode } from '../catalogInsertion'
import { moveNodeInto } from '../nodeMoves'
import type { BlockNode, FlowNode, Length, PlacedNode, PlacedShape, TypstDocument } from './types'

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

// ##########
// # SHAPES #
// ##########

/** The invoice with a shape item of `shape` on its main template, behind the text. */
function withShape(shape: PlacedShape): TypstDocument {
   const height = shape.kind === 'line' ? undefined : mm(20)
   return insertMasterShape(invoice(), 'master-main', null, 'decor', {
      shape, at: { dx: mm(10), dy: mm(12) }, width: mm(40), ...(height === undefined ? {} : { height }),
      frame: { fill: '#1b365d80', stroke: { widthPt: 1.5, color: '#e5b84c', dash: 'dashed', cap: 'round', join: 'round' } },
   }).document
}

describe('insertMasterShape', () => {
   it('adds a bodiless page item behind the text, last on the named list, with its paint, and survives a save', () => {
      const result = insertMasterShape(invoice(), 'master-main', null, 'band', {
         shape: { kind: 'rectangle' }, at: { dx: mm(0), dy: mm(0) }, width: mm(210), height: mm(30), frame: { fill: '#1b365d' }, lock: 'position',
      })
      expect(result.touched).toEqual(['band'])
      expect(result.document.masters[0].items.map(node => node.id)).toEqual(['stamp', 'band'])
      expect(placedIn(result.document, 'band')).toEqual({
         kind: 'placed', id: 'band', align: 'top-left', dx: mm(0), dy: mm(0), width: mm(210), height: mm(30), layer: 'background', lock: 'position',
         frame: { fill: '#1b365d' }, shape: { kind: 'rectangle' }, body: [],
      })
      expectRoundTrip(result.document)
      const free = insertMasterShape(invoice(), 'master-wide', 'first', 'dot', { shape: { kind: 'ellipse' }, at: { align: 'center', dx: mm(0), dy: mm(0) }, width: mm(5), height: mm(5) })
      expect(free.document.masters[1].first?.items?.map(node => node.id)).toEqual(['dot'])
      expect(placedIn(free.document, 'dot')).not.toHaveProperty('lock')
   })

   it('gives a line a width and no height, and keeps the parts of a stroke in their order', () => {
      const document = withShape({ kind: 'line' })
      expect(placedIn(document, 'decor')).not.toHaveProperty('height')
      expect(Object.keys(placedIn(document, 'decor').frame?.stroke ?? {})).toEqual(['widthPt', 'color', 'dash', 'cap', 'join'])
      expectRoundTrip(document)
   })

   it('refuses a missing size, a height on a line, a bad shape or paint, padding, a reused id and a missing master', () => {
      const document = invoice()
      const at = { dx: mm(0), dy: mm(0) }
      const rectangle: PlacedShape = { kind: 'rectangle' }
      expect(insertMasterShape(document, 'master-main', null, 'fresh', { shape: rectangle, at, width: mm(10) }).document).toBe(document)
      expect(insertMasterShape(document, 'master-main', null, 'fresh', { shape: rectangle, at, width: mm(0), height: mm(10) }).document).toBe(document)
      expect(insertMasterShape(document, 'master-main', null, 'fresh', { shape: { kind: 'line' }, at, width: mm(10), height: mm(1) }).document).toBe(document)
      expect(insertMasterShape(document, 'master-main', null, 'fresh', { shape: { kind: 'polygon', sides: 2 }, at, width: mm(10), height: mm(10) }).document).toBe(document)
      expect(insertMasterShape(document, 'master-main', null, 'fresh', { shape: { kind: 'star', points: 5, innerRatio: 1 }, at, width: mm(10), height: mm(10) }).document).toBe(document)
      expect(insertMasterShape(document, 'master-main', null, 'fresh', { shape: rectangle, at, width: mm(10), height: mm(10), frame: { fill: '#fff' } }).document).toBe(document)
      expect(insertMasterShape(document, 'master-main', null, 'fresh', { shape: rectangle, at, width: mm(10), height: mm(10), frame: { inset: mm(1) } }).document).toBe(document)
      expect(insertMasterShape(document, 'master-main', null, 'fresh', { shape: rectangle, at, width: mm(10), height: mm(10), frame: {} }).document).toBe(document)
      expect(insertMasterShape(document, 'master-main', null, 'seal', { shape: rectangle, at, width: mm(10), height: mm(10) }).document).toBe(document)
      expect(insertMasterShape(document, 'ghost', null, 'fresh', { shape: rectangle, at, width: mm(10), height: mm(10) }).document).toBe(document)
   })
})

describe('insertAnchoredShape', () => {
   const at = { dx: mm(4), dy: mm(-2) }
   const card = { shape: { kind: 'rectangle' } as PlacedShape, at, width: mm(80), height: mm(20), frame: { fill: '#e8eef6' } }

   it('adds a bodiless item behind the text right before its anchor, in front of the items already there, and survives a save', () => {
      const result = insertAnchoredShape(invoice(), 'totals', 'card', card)
      expect(result.touched).toEqual(['card'])
      expect(result.document.flow.map(node => node.id)).toEqual(['a', 'seal', 'card', 'totals', 'section', 'body', 'b'])
      expect(placedIn(result.document, 'card')).toEqual({
         kind: 'placed', id: 'card', dx: mm(4), dy: mm(-2), width: mm(80), height: mm(20), layer: 'background', frame: { fill: '#e8eef6' }, shape: { kind: 'rectangle' }, body: [],
      })
      expectRoundTrip(result.document)
   })

   it('takes a line, an open and a closed path, each read back from a save', () => {
      const nodes = [{ x: 0, y: 0 }, { x: 1, y: 0.5 }, { x: 0, y: 1 }]
      const stroke = { widthPt: 1, color: '#7d8a9c' }
      const line = insertAnchoredShape(invoice(), 'a', 'line', { shape: { kind: 'line' }, at, width: mm(60), frame: { stroke } }).document
      const open = insertAnchoredShape(line, 'a', 'open', { shape: { kind: 'path', closed: false, nodes }, at, width: mm(30), height: mm(10), frame: { stroke } }).document
      const all = insertAnchoredShape(open, 'b', 'closed', { shape: { kind: 'path', closed: true, nodes }, at, width: mm(30), height: mm(10), frame: { fill: '#e8eef6' } }).document
      expect(all.flow.map(node => node.id)).toEqual(['line', 'open', 'a', 'seal', 'totals', 'section', 'body', 'closed', 'b'])
      expect(placedIn(all, 'line')).not.toHaveProperty('height')
      expect(placedIn(all, 'open').shape).toMatchObject({ kind: 'path', closed: false })
      expectRoundTrip(all)
   })

   it('refuses what a page item refuses, and an anchor that cannot carry it', () => {
      const document = invoice()
      expect(insertAnchoredShape(document, 'totals', 'fresh', { ...card, height: undefined }).document).toBe(document)
      expect(insertAnchoredShape(document, 'totals', 'fresh', { ...card, frame: { inset: mm(1) } }).document).toBe(document)
      expect(insertAnchoredShape(document, 'totals', 'fresh', { ...card, shape: { kind: 'polygon', sides: 2 } }).document).toBe(document)
      expect(insertAnchoredShape(document, 'totals', 'a', card).document).toBe(document)
      for (const anchorId of ['section', 'seal', 'stamp', 'gone']) expect(insertAnchoredShape(document, anchorId, 'fresh', card).document, anchorId).toBe(document)
   })

   it('moves to another anchor, and stays on the page as any placed item does', () => {
      const document = insertAnchoredShape(invoice(), 'totals', 'card', card).document
      const moved = repositionPlaced(document, 'card', { kind: 'anchor', anchorId: 'b' }, at).document
      expect(moved.flow.map(node => node.id)).toEqual(['a', 'seal', 'totals', 'section', 'body', 'card', 'b'])
      const onPage = repositionPlaced(document, 'card', { kind: 'page', masterId: 'master-main', pages: null }, at).document
      expect(onPage.masters[0].items.at(-1)).toMatchObject({ id: 'card', align: 'top-left', lock: 'position', shape: { kind: 'rectangle' } })
   })

   it('keeps a path\'s points where they are when its frame changes under a right-aligned anchor', () => {
      const nodes = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }]
      const document = insertAnchoredShape(invoice(), 'totals', 'path', { ...card, shape: { kind: 'path', closed: true, nodes } }).document
      const current = placedPathOf(placedIn(document, 'path'))
      if (current === null) throw new Error('no path')
      // The left point pulled out by a quarter of the width: the right edge, which the offsets count from, stays.
      const edited = setPlacedPath(document, 'path', { ...current, nodes: [{ x: -0.25, y: 0 }, ...nodes.slice(1)] }).document
      expect(placedIn(edited, 'path').width?.value).toBeCloseTo(100, 3)
      expect(placedIn(edited, 'path').dx.value).toBeCloseTo(4, 3)
      expect(placedIn(edited, 'path').dy.value).toBeCloseTo(-2, 3)
   })
})

describe('setPlacedShape', () => {
   it('switches between a rectangle, an ellipse, a polygon and a star, keeping the paint and opacity', () => {
      const translucent = setPlacedOpacity(withShape({ kind: 'rectangle' }), 'decor', 0.5).document
      const star = setPlacedShape(translucent, 'decor', { kind: 'star', points: 6, innerRatio: 0.4 })
      expect(star.touched).toEqual(['decor'])
      expect(placedIn(star.document, 'decor')).toMatchObject({ shape: { kind: 'star', points: 6, innerRatio: 0.4 }, opacity: 0.5, frame: placedIn(translucent, 'decor').frame })
      const polygon = setPlacedShape(star.document, 'decor', { kind: 'polygon', sides: 8 }).document
      expect(placedIn(polygon, 'decor').shape).toEqual({ kind: 'polygon', sides: 8 })
      expectRoundTrip(polygon)
   })

   it('never makes or unmakes a line, and refuses a bad shape, an item with no shape and a no-op', () => {
      const document = withShape({ kind: 'ellipse' })
      expect(setPlacedShape(document, 'decor', { kind: 'line' }).document).toBe(document)
      expect(setPlacedShape(document, 'decor', { kind: 'ellipse' }).document).toBe(document)
      expect(setPlacedShape(document, 'decor', { kind: 'polygon', sides: 3.5 }).document).toBe(document)
      expect(setPlacedShape(document, 'seal', { kind: 'ellipse' }).document).toBe(document)
      const line = withShape({ kind: 'line' })
      expect(setPlacedShape(line, 'decor', { kind: 'rectangle' }).document).toBe(line)
   })
})

describe('setPlacedOpacity', () => {
   it('stores an opacity in (0, 1) on a shape item and clears it at 1 or null', () => {
      const translucent = setPlacedOpacity(withShape({ kind: 'ellipse' }), 'decor', 0.4).document
      expect(placedIn(translucent, 'decor').opacity).toBe(0.4)
      expectRoundTrip(translucent)
      expect(placedIn(setPlacedOpacity(translucent, 'decor', 1).document, 'decor')).not.toHaveProperty('opacity')
      expect(placedIn(setPlacedOpacity(translucent, 'decor', null).document, 'decor')).not.toHaveProperty('opacity')
   })

   it('refuses an item with no shape, an opacity out of range and a no-op', () => {
      const document = withShape({ kind: 'ellipse' })
      expect(setPlacedOpacity(document, 'seal', 0.5).document).toBe(document)
      expect(setPlacedOpacity(document, 'decor', 0).document).toBe(document)
      expect(setPlacedOpacity(document, 'decor', 1.2).document).toBe(document)
      expect(setPlacedOpacity(document, 'decor', Number.NaN).document).toBe(document)
      expect(setPlacedOpacity(document, 'decor', 1).document).toBe(document)
   })
})

describe('the geometry and paint of a shape item', () => {
   it('keeps the size of a shape, and the width of a line with no height, a zero height reading as none', () => {
      const rectangle = withShape({ kind: 'rectangle' })
      expect(setPlacedGeometry(rectangle, 'decor', { width: null }).document).toBe(rectangle)
      expect(setPlacedGeometry(rectangle, 'decor', { height: null }).document).toBe(rectangle)
      expect(placedIn(setPlacedGeometry(rectangle, 'decor', { width: mm(50), height: mm(5) }).document, 'decor')).toMatchObject({ width: mm(50), height: mm(5) })
      const line = withShape({ kind: 'line' })
      expect(setPlacedGeometry(line, 'decor', { height: mm(2) }).document).toBe(line)
      expect(setPlacedGeometry(line, 'decor', { width: null }).document).toBe(line)
      const turned = setPlacedGeometry(line, 'decor', { dx: mm(30), width: mm(80), height: mm(0), rotation: 45 }).document
      expect(placedIn(turned, 'decor')).toMatchObject({ dx: mm(30), width: mm(80), rotation: 45 })
      expect(placedIn(turned, 'decor')).not.toHaveProperty('height')
   })

   it('sets the dash, cap and join of a stroke and colors with alpha, and refuses padding on a shape', () => {
      const document = withShape({ kind: 'ellipse' })
      const restyled = setPlacedFrame(document, 'decor', { stroke: { widthPt: 2, color: '#00000080', join: 'bevel' }, fill: '#ffffff33' })
      expect(placedIn(restyled.document, 'decor').frame).toEqual({ fill: '#ffffff33', stroke: { widthPt: 2, color: '#00000080', join: 'bevel' } })
      expect(setPlacedFrame(document, 'decor', { inset: mm(2) }).document).toBe(document)
      expect(setPlacedFrame(document, 'decor', { stroke: { widthPt: 1, color: '#000000', dash: 'wavy' as 'dashed' } }).document).toBe(document)
      expect(setPlacedFrame(document, 'decor', { fill: '#0000008' }).document).toBe(document)
   })

   it('fills a shape with a gradient or a tiling, stored in a fixed order with a zero angle left out', () => {
      const document = withShape({ kind: 'rectangle' })
      const band = setPlacedFrame(document, 'decor', { fill: { angle: 0, stops: [{ at: 0, color: '#1b365d' }, { at: 1, color: '#3f8fb5' }], type: 'linear', kind: 'gradient' } })
      expect(band.touched).toEqual(['decor'])
      expect(JSON.stringify(placedIn(band.document, 'decor').frame?.fill)).toBe('{"kind":"gradient","type":"linear","stops":[{"color":"#1b365d","at":0},{"color":"#3f8fb5","at":1}]}')
      expectRoundTrip(band.document)
      const halo = setPlacedFrame(document, 'decor', { fill: { kind: 'gradient', type: 'conic', stops: [{ color: '#ffffff00', at: 0 }, { color: '#ffffff80', at: 1 }], angle: 90 } })
      expect(placedIn(halo.document, 'decor').frame?.fill).toMatchObject({ type: 'conic', angle: 90 })
      const strip = setPlacedFrame(document, 'decor', { fill: { spacing: mm(2.5), color: '#8fa9c7', preset: 'stripes', kind: 'tiling' } })
      expect(JSON.stringify(placedIn(strip.document, 'decor').frame?.fill)).toBe('{"kind":"tiling","preset":"stripes","color":"#8fa9c7","spacing":{"unit":"mm","value":2.5}}')
      expectRoundTrip(strip.document)
      const dropped = insertMasterShape(invoice(), 'master-main', null, 'band', {
         shape: { kind: 'rectangle' }, at: { dx: mm(0), dy: mm(0) }, width: mm(210), height: mm(30),
         frame: { fill: { stops: [{ at: 0, color: '#1b365d' }, { at: 1, color: '#3f8fb5' }], type: 'radial', kind: 'gradient' } },
      })
      expect(JSON.stringify(placedIn(dropped.document, 'band').frame?.fill)).toBe('{"kind":"gradient","type":"radial","stops":[{"color":"#1b365d","at":0},{"color":"#3f8fb5","at":1}]}')
   })

   it('refuses a gradient or a tiling off a shape, too few or unsorted stops, a radial angle and a spacing of zero', () => {
      const document = withShape({ kind: 'rectangle' })
      const stops = [{ color: '#000000', at: 0 }, { color: '#ffffff', at: 1 }]
      expect(setPlacedFrame(document, 'seal', { fill: { kind: 'gradient', type: 'linear', stops } }).document).toBe(document)
      expect(setPlacedFrame(document, 'seal', { fill: { kind: 'tiling', preset: 'dots', color: '#000000', spacing: mm(2) } }).document).toBe(document)
      expect(setPlacedFrame(document, 'decor', { fill: { kind: 'gradient', type: 'linear', stops: [stops[0]] } }).document).toBe(document)
      expect(setPlacedFrame(document, 'decor', { fill: { kind: 'gradient', type: 'linear', stops: [stops[1], stops[0]] } }).document).toBe(document)
      expect(setPlacedFrame(document, 'decor', { fill: { kind: 'gradient', type: 'linear', stops: [stops[0], { color: '#ffffff', at: 1.2 }] } }).document).toBe(document)
      expect(setPlacedFrame(document, 'decor', { fill: { kind: 'gradient', type: 'radial', stops, angle: 30 } }).document).toBe(document)
      expect(setPlacedFrame(document, 'decor', { fill: { kind: 'gradient', type: 'linear', stops, angle: Number.NaN } }).document).toBe(document)
      expect(setPlacedFrame(document, 'decor', { fill: { kind: 'tiling', preset: 'dots', color: '#000000', spacing: mm(0) } }).document).toBe(document)
      expect(setPlacedFrame(document, 'decor', { fill: { kind: 'tiling', preset: 'waves' as 'dots', color: '#000000', spacing: mm(2) } }).document).toBe(document)
   })
})

// #########
// # PATHS #
// #########

describe('convertShapeToPath', () => {
   it('turns a star into the closed path of its points in one step, its frame, paint and opacity kept', () => {
      const star = setPlacedOpacity(withShape({ kind: 'star', points: 5, innerRatio: 0.45 }), 'decor', 0.4).document
      const result = convertShapeToPath(star, 'decor')
      expect(result.touched).toEqual(['decor'])
      const { shape, ...rest } = placedIn(result.document, 'decor')
      const { shape: _star, ...before } = placedIn(star, 'decor')
      expect(rest).toEqual(before)
      expect(shape).toEqual(pathFromStar(5, 0.45))
      expectRoundTrip(result.document)
   })

   it('turns a polygon into its corners and refuses every other kind and an item with no shape', () => {
      const polygon = convertShapeToPath(withShape({ kind: 'polygon', sides: 6 }), 'decor').document
      expect(placedIn(polygon, 'decor').shape).toMatchObject({ kind: 'path', closed: true })
      for (const shape of [{ kind: 'rectangle' }, { kind: 'ellipse' }, { kind: 'line' }] as PlacedShape[]) {
         const document = withShape(shape)
         expect(convertShapeToPath(document, 'decor').document).toBe(document)
      }
      expect(convertShapeToPath(polygon, 'decor').document).toBe(polygon)
      const document = invoice()
      expect(convertShapeToPath(document, 'seal').document).toBe(document)
   })

   it('leaves a path out of the kind switch, both ways', () => {
      const path = convertShapeToPath(withShape({ kind: 'polygon', sides: 5 }), 'decor').document
      expect(setPlacedShape(path, 'decor', { kind: 'rectangle' }).document).toBe(path)
      const rectangle = withShape({ kind: 'rectangle' })
      expect(setPlacedShape(rectangle, 'decor', pathFromStar(5, 0.5)).document).toBe(rectangle)
   })
})

describe('setPlacedPath', () => {
   /** A converted star on the page, centered and turned, so its offsets count from the middle of its frame. */
   function turnedPath(): TypstDocument {
      const placed = insertMasterShape(invoice(), 'master-main', null, 'decor', {
         shape: pathFromStar(5, 0.45), at: { align: 'center', dx: mm(12.5), dy: mm(-20) }, width: mm(40), height: mm(30), frame: { fill: '#e5b84c' },
      }).document
      return setPlacedGeometry(placed, 'decor', { rotation: 35 }).document
   }

   /** The item's frame on a page whose reference point is the origin: its top left is its offsets less the alignment's
    *  share of its size. */
   function pageFrameOf(document: TypstDocument): { centerX: number; centerY: number; width: number; height: number; rotation: number } {
      const node = placedIn(document, 'decor')
      const [fractionX, fractionY] = placedFractions(document, 'decor') ?? [0, 0]
      const width = lengthToPt(node.width ?? mm(0))
      const height = lengthToPt(node.height ?? mm(0))
      return {
         centerX:  lengthToPt(node.dx) - fractionX * width + width / 2,
         centerY:  lengthToPt(node.dy) - fractionY * height + height / 2,
         width,
         height,
         rotation: node.rotation ?? 0,
      }
   }

   function currentPath(document: TypstDocument) {
      const path = placedPathOf(placedIn(document, 'decor'))
      if (path === null) throw new Error('no path')
      return path
   }

   it('fits the frame to an edit and moves the offsets so every point stays on the page within 0.01 pt', () => {
      const document = turnedPath()
      const current = currentPath(document)
      // The top point pulled up and out to the right, past the frame.
      const edited = { ...current, nodes: current.nodes.map((node, index) => (index === 0 ? { x: 1.3, y: -0.4 } : node)) }
      const result = setPlacedPath(document, 'decor', edited)
      expect(result.touched).toEqual(['decor'])
      const before = pageFrameOf(document)
      const after = pageFrameOf(result.document)
      expect(after.width).toBeGreaterThan(before.width)
      const shape = placedIn(result.document, 'decor').shape
      if (shape?.kind !== 'path') throw new Error('no path')
      const from = flattenedPath(edited.nodes, true, 1).map(point => framePointToPage(before, point))
      const to = flattenedPath(shape.nodes, true, 1).map(point => framePointToPage(after, point))
      from.forEach((point, index) => expect(Math.hypot(point.x - to[index].x, point.y - to[index].y)).toBeLessThan(0.01))
      expectRoundTrip(result.document)
   })

   it('is one result: committing the path it gave changes nothing', () => {
      const document = turnedPath()
      const current = currentPath(document)
      const once = setPlacedPath(document, 'decor', { ...current, nodes: current.nodes.map((node, index) => (index === 3 ? { x: 0.9, y: 1.2 } : node)) }).document
      expect(setPlacedPath(once, 'decor', currentPath(once)).document).toBe(once)
   })

   it('gives a path flattened onto a line a zero height, which a resize keeps and a save reads back', () => {
      const document = turnedPath()
      const flat = setPlacedPath(document, 'decor', { ...currentPath(document), closed: false, nodes: [{ x: 0, y: 0.5 }, { x: 1, y: 0.5 }] }).document
      expect(placedIn(flat, 'decor').height).toEqual(mm(0))
      expectRoundTrip(flat)
      const resized = setPlacedGeometry(flat, 'decor', { width: mm(60), height: mm(0) }).document
      expect(placedIn(resized, 'decor')).toMatchObject({ width: mm(60), height: mm(0) })
      const editable = editablePath(currentPath(flat))
      const raised = setPlacedPath(flat, 'decor', { ...editable, nodes: editable.nodes.map((node, index) => (index === 1 ? { ...node, y: 0 } : node)) }).document
      expect(lengthToPt(placedIn(raised, 'decor').height ?? mm(0))).toBeGreaterThan(0)
   })

   it('refuses an item that draws no path, too few nodes and a frame that is not finite', () => {
      const document = turnedPath()
      const current = currentPath(document)
      expect(setPlacedPath(document, 'seal', current).document).toBe(document)
      expect(setPlacedPath(document, 'decor', { ...current, nodes: current.nodes.slice(0, 1) }).document).toBe(document)
      expect(setPlacedPath(document, 'decor', { ...current, frame: { ...current.frame, width: Number.NaN } }).document).toBe(document)
   })
})
