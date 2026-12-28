// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { flowDocument, leaf, testMaster } from '../../lib/typst/emitTestDocuments'
import { insertCatalogNode, newCatalogNode } from '../../lib/typst/catalogInsertion'
import { placeOfDrop, type CatalogDropTarget, type ShapeCardDrop } from '../../lib/typst/catalogDropTarget'
import { PT_PER_MM } from '../../lib/typst/pageContentArea'
import { translations } from '../../lib/i18n'
import { catalogDropAt } from './useCatalogCardDrag'
import { holdOfDrop, readDropBodies, readShapeClickDrop, readShapeDrop } from './canvasGeometry'
import type { PlacedNode } from '../../lib/typst/model/types'

// A Shapes card held over a document of two A4 pages, each drawn 760 px wide one under the other, both laid out with
// the Letterhead template; the only paragraph starts on the first one. In content mode the shape anchors to the block
// under its top edge, and on a page no block starts on becomes a free item of the template, on the list of that page;
// with the template open, an item of its every-page list, position locked. Either way it lands behind the text, at its
// drop size centered on the pointer, and holds nothing.

const A4 = { widthPt: 595.28, heightPt: 841.89 }
const PAGE_LEFT = 120
const PAGE_TOP = 32
const PAGE_GAP = 24
const PAGE_WIDTH_PX = 760
const SCALE = PAGE_WIDTH_PX / A4.widthPt
const PAGE_HEIGHT_PX = A4.heightPt * SCALE

const stamp: PlacedNode = {
   kind: 'placed', id: 'stamp', align: 'top-left', dx: { unit: 'mm', value: 120 }, dy: { unit: 'mm', value: 120 }, width: { unit: 'mm', value: 40 },
   body: [leaf('stamp-text', 'p', { richText: [{ text: 'Paid' }] })],
}
const halo: PlacedNode = {
   kind: 'placed', id: 'halo', align: 'top-left', dx: { unit: 'mm', value: 120 }, dy: { unit: 'mm', value: 160 }, width: { unit: 'mm', value: 30 },
   height: { unit: 'mm', value: 30 }, layer: 'background', frame: { fill: '#ffffff33' }, shape: { kind: 'ellipse' }, body: [],
}
const document = flowDocument([leaf('intro', 'p', { richText: [{ text: 'The first paragraph.' }] })], {
   masters: [testMaster({ id: 'master', name: 'Letterhead', items: [stamp, halo] })],
})

let canvas: HTMLDivElement

function rect(left: number, top: number, width: number, height: number): DOMRect {
   return { left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) } as DOMRect
}

function pageTop(page: number): number {
   return PAGE_TOP + page * (PAGE_HEIGHT_PX + PAGE_GAP)
}

/** The screen point of a point on a page. */
function screen(page: number, x: number, y: number): [number, number] {
   return [PAGE_LEFT + x * SCALE, pageTop(page) + y * SCALE]
}

/** A region drawn over a page, as the canvas pads it, for a box in page points. */
function region(page: number, id: string, x: number, y: number, width: number, height: number): HTMLElement {
   const element = window.document.createElement('button')
   element.setAttribute('data-region-id', id)
   element.getBoundingClientRect = () => rect(PAGE_LEFT + x * SCALE - 4, pageTop(page) + y * SCALE - 4, width * SCALE + 8, height * SCALE + 8)
   return element
}

function shapeDrop(target: CatalogDropTarget | null): ShapeCardDrop {
   if (target?.kind !== 'shape') throw new Error(`a shape drop, not ${target?.kind ?? 'none'}`)
   return target.drop
}

type AnchoredShapeDrop = Extract<ShapeCardDrop, { kind: 'anchored' }>
type PageShapeDrop = Extract<ShapeCardDrop, { kind: 'page' }>

function anchoredDrop(drop: ShapeCardDrop | null): AnchoredShapeDrop {
   if (drop?.kind !== 'anchored') throw new Error('an anchored drop')
   return drop
}

function pageDrop(drop: ShapeCardDrop | null): PageShapeDrop {
   if (drop?.kind !== 'page') throw new Error('a page item drop')
   return drop
}

beforeEach(() => {
   // jsdom has no CSS.escape; the fixture's ids need no escaping.
   Object.assign(globalThis, { CSS: { escape: (value: string) => value } })
   canvas = window.document.createElement('div')
   canvas.setAttribute('data-typst-canvas', '')
   canvas.getBoundingClientRect = () => rect(0, 0, 2000, 4000)
   for (const index of [0, 1]) {
      const page = window.document.createElement('div')
      page.setAttribute('data-page-index', String(index))
      page.setAttribute('data-page-width-pt', String(A4.widthPt))
      page.setAttribute('data-page-height-pt', String(A4.heightPt))
      page.setAttribute('data-page-master', 'master')
      page.getBoundingClientRect = () => rect(PAGE_LEFT, pageTop(index), PAGE_WIDTH_PX, PAGE_HEIGHT_PX)
      canvas.append(page)
   }
   const first = canvas.querySelector('[data-page-index="0"]') as HTMLElement
   first.append(region(0, 'intro', 20 * PT_PER_MM, 20 * PT_PER_MM, 170 * PT_PER_MM, 14))
   first.append(region(0, 'stamp', 120 * PT_PER_MM, 120 * PT_PER_MM, 40 * PT_PER_MM, 20))
   first.append(region(0, 'halo', 120 * PT_PER_MM, 160 * PT_PER_MM, 30 * PT_PER_MM, 30 * PT_PER_MM))
   window.document.body.append(canvas)
})

afterEach(() => {
   canvas.remove()
})

describe('a Shapes card held over a document page', () => {
   it('lands at its drop size centered on the pointer, anchored to the block under its top edge', () => {
      const first = anchoredDrop(shapeDrop(catalogDropAt(document, null, 'star', ...screen(0, 300, 500), true)))
      expect(first.framePt.width).toBeCloseTo(30 * PT_PER_MM)
      expect(first.framePt.height).toBeCloseTo(28.5 * PT_PER_MM)
      expect(first.framePt.x + first.framePt.width / 2).toBeCloseTo(300, 1)
      expect(first.framePt.y + first.framePt.height / 2).toBeCloseTo(500, 1)
      expect([first.anchorId, first.bands]).toEqual(['intro', null])
      expect(first.dx.value).toBeCloseTo(first.framePt.x / PT_PER_MM - 20, 0)
      expect(first.anchorBox.left).toBeCloseTo(PAGE_LEFT + 20 * PT_PER_MM * SCALE, 3)
      expect(first.anchorPoint.x).toBeCloseTo(first.anchorBox.left, 3)
   })

   it('anchors to a block starting on the later page it is held over', () => {
      const longer = { ...document, flow: [...document.flow, leaf('later', 'p', { richText: [{ text: 'On page two.' }] })] }
      canvas.querySelector('[data-page-index="1"]')?.append(region(1, 'later', 20 * PT_PER_MM, 20 * PT_PER_MM, 170 * PT_PER_MM, 14))
      const later = anchoredDrop(shapeDrop(catalogDropAt(longer, null, 'ellipse', ...screen(1, 300, 500), true)))
      expect([later.page, later.anchorId]).toEqual([1, 'later'])
      const inserted = insertCatalogNode(longer, newCatalogNode('ellipse', translations.en, () => 'halo-two'), placeOfDrop({ kind: 'shape', drop: later }))
      expect(inserted.document.flow.map(node => node.id)).toEqual(['intro', 'halo-two', 'later'])
   })

   it('is a free page item, on the list of that page, where no block starts on it', () => {
      const following = pageDrop(shapeDrop(catalogDropAt(document, null, 'ellipse', ...screen(1, 300, 500), true)))
      expect([following.page, following.masterId, following.pages, following.lock, following.bands]).toEqual([1, 'master', 'following', null, null])
      const first = pageDrop(shapeDrop(catalogDropAt({ ...document, flow: [] }, null, 'star', ...screen(0, 300, 500), true)))
      expect([first.pages, first.lock]).toEqual(['first', null])
   })

   it('holds its outline exactly where it was held until the page shows it', () => {
      const target = catalogDropAt(document, null, 'star', ...screen(0, 300, 500), true) as CatalogDropTarget
      expect(holdOfDrop(canvas, target)).toEqual({ page: 0, shape: { kind: 'outline', box: shapeDrop(target).framePt } })
   })

   it('lands as a line with no height', () => {
      const line = readShapeDrop(document, canvas, null, 'line', ...screen(0, 300, 400), true)
      expect(line?.framePt.height).toBe(0)
      expect(line?.framePt.width).toBeCloseTo(60 * PT_PER_MM)
   })

   it('snaps to the page\'s center line', () => {
      const held = readShapeDrop(document, canvas, null, 'rectangle', ...screen(0, A4.widthPt / 2 + 3, 500), false)
      expect((held?.framePt.x ?? 0) + (held?.framePt.width ?? 0) / 2).toBeCloseTo(A4.widthPt / 2, 1)
      expect(held?.guides.some(guide => guide.orientation === 'vertical')).toBe(true)
   })

   it('makes an item behind the text right before its anchor, holding nothing, with no alignment', () => {
      const target = catalogDropAt(document, null, 'star', ...screen(0, 300, 500), true)
      const inserted = insertCatalogNode(document, newCatalogNode('star', translations.en, () => 'seal'), placeOfDrop(target as CatalogDropTarget))
      expect(inserted.touched).toEqual(['seal'])
      expect(inserted.document.masters).toBe(document.masters)
      expect(inserted.document.flow.map(node => node.id)).toEqual(['seal', 'intro'])
      expect(inserted.document.flow[0]).toMatchObject({ layer: 'background', body: [], shape: { kind: 'star', points: 5, innerRatio: 0.45 } })
      expect(inserted.document.flow[0]).not.toHaveProperty('align')
   })

   it('makes a page item behind the text, holding nothing, on a page with nothing to anchor to', () => {
      const target = catalogDropAt(document, null, 'star', ...screen(1, 300, 500), true)
      const node = newCatalogNode('star', translations.en, () => 'seal')
      const inserted = insertCatalogNode(document, node, placeOfDrop(target as CatalogDropTarget))
      expect(inserted.touched).toEqual(['seal'])
      const seal = inserted.document.masters[0].following?.items?.[0]
      expect(seal?.layer).toBe('background')
      expect(seal?.lock).toBeUndefined()
      expect(seal?.body).toEqual([])
      expect(seal?.shape).toEqual({ kind: 'star', points: 5, innerRatio: 0.45 })
   })
})

describe('a Shapes card held over the open template', () => {
   it('makes a position locked item of the every-page list, with the template\'s bands drawn', () => {
      const drop = pageDrop(shapeDrop(catalogDropAt(document, 'master', 'polygon', ...screen(0, 300, 30), true)))
      expect([drop.pages, drop.lock]).toEqual([null, 'position'])
      expect(drop.bands).not.toBeNull()
      const node = newCatalogNode('polygon', translations.en, () => 'hexagon')
      const inserted = insertCatalogNode(document, node, placeOfDrop({ kind: 'shape', drop }))
      const items = inserted.document.masters[0].items
      expect(items.map(item => item.id)).toEqual(['stamp', 'halo', 'hexagon'])
      expect(items[2].lock).toBe('position')
      expect(items[2].layer).toBe('background')
   })

   it('never drops into a band or into a page item\'s body, even held over one', () => {
      const overStamp = catalogDropAt(document, 'master', 'rectangle', ...screen(0, 120 * PT_PER_MM + 10, 120 * PT_PER_MM + 10), true)
      expect(overStamp?.kind).toBe('shape')
   })
})

describe('a shape item as a drop body', () => {
   it('is never one: a template\'s bodies leave it out', () => {
      const bodies = readDropBodies(document, canvas, 'template').map(body => (body.parent.kind === 'body' ? body.parent.nodeId : ''))
      expect(bodies).toContain('stamp')
      expect(bodies).not.toContain('halo')
   })
})

describe('a Shapes card clicked', () => {
   // The canvas column is 600 px tall from the top: page 0 fills it, page 1 starts below.
   beforeEach(() => {
      canvas.getBoundingClientRect = () => rect(0, 0, 2000, 600)
   })

   it('lands centered in the part of the page in view, anchored to the block under it, behind the text', () => {
      const drop = anchoredDrop(readShapeClickDrop(document, canvas, null, 'star'))
      expect([drop.page, drop.anchorId, drop.bands]).toEqual([0, 'intro', null])
      expect(drop.framePt.width).toBeCloseTo(30 * PT_PER_MM)
      expect(drop.framePt.x + drop.framePt.width / 2).toBeCloseTo(A4.widthPt / 2, 1)
      const node = newCatalogNode('star', translations.en, () => 'seal')
      const inserted = insertCatalogNode(document, node, placeOfDrop({ kind: 'shape', drop }))
      expect(inserted.touched).toEqual(['seal'])
      expect(inserted.document.flow[0]).toMatchObject({ id: 'seal', layer: 'background', body: [] })
   })

   it('lands as a free page item with nothing to anchor to', () => {
      expect(pageDrop(readShapeClickDrop({ ...document, flow: [] }, canvas, null, 'star'))).toMatchObject({ page: 0, masterId: 'master', pages: 'first', lock: null })
   })

   it('makes a position locked item of the every-page list while the template is open', () => {
      const drop = pageDrop(readShapeClickDrop(document, canvas, 'master', 'ellipse'))
      expect([drop.pages, drop.lock]).toEqual([null, 'position'])
      expect(drop.bands).not.toBeNull()
   })

   it('lands nowhere while no page of the open template is in view', () => {
      expect(readShapeClickDrop(document, canvas, 'other', 'rectangle')).toBeNull()
      canvas.getBoundingClientRect = () => rect(0, -5000, 2000, 600)
      expect(readShapeClickDrop(document, canvas, null, 'rectangle')).toBeNull()
   })
})
