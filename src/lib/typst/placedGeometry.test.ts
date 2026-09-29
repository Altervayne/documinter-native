import { describe, it, expect } from 'vitest'

import {
   anchorReference, drawnReference, flowItemReference, offsetsForRect, orientedFrameOf, overlappedTextRegions, pageItemReference,
   placedFrameRect, placedLayoutBox, placedReference, reanchorTarget, rotatedBounds, snapTargets, stackRegions, unrotatedRect,
} from './placedGeometry'
import { PT_PER_MM } from './pageContentArea'
import type { ClickRegion, TypstPageDescriptor } from './compilePreview'
import type { BlockNode, FlowNode, PlacedNode, TypstDocument } from './model/types'

const A4: TypstPageDescriptor = { hash: 'a', widthPt: 595.2756, heightPt: 841.8898 }
const round = (value: number): number => Number(value.toFixed(2))

function paragraph(id: string, extra: Partial<BlockNode> = {}): BlockNode {
   return { kind: 'block', id, type: 'p', richText: [{ text: id }], ...extra }
}

function region(id: string, page: number, x: number, y: number, width: number, height: number): ClickRegion {
   return { id, page, x, y, width, height }
}

/** Page one: intro, [seal] totals (right-aligned), a heading, body; page two: rest, which starts there. A page
 *  item "logo" in the top-right corner. */
function invoice(): TypstDocument {
   const seal: PlacedNode = { kind: 'placed', id: 'seal', dx: { unit: 'mm', value: -5 }, dy: { unit: 'mm', value: 2 }, body: [paragraph('seal-text')] }
   const logo: PlacedNode = {
      kind: 'placed', id: 'logo', align: 'top-right', dx: { unit: 'mm', value: -10 }, dy: { unit: 'mm', value: 10 },
      body: [{ kind: 'block', id: 'logo-image', type: 'image' }],
   }
   const flow: FlowNode[] = [
      paragraph('intro'), seal, paragraph('totals', { align: 'right' }),
      { kind: 'block', id: 'section', type: 'h2', richText: [{ text: 'Section' }] }, paragraph('body'), paragraph('rest'),
   ]
   return {
      styles:  { base: 'plain' },
      masters: [{ id: 'master', name: 'M', paper: 'a4', margins: { top: 20, right: 20, bottom: 20, left: 20 }, items: [logo] }],
      flow,
      assets:  {},
   }
}

const REGIONS: ClickRegion[] = [
   region('logo', 0, 480, 28, 60, 30),
   region('logo-image', 0, 480, 28, 60, 30),
   region('intro', 0, 57, 57, 481, 40),
   region('seal', 0, 440, 110, 80, 30),
   region('seal-text', 0, 440, 110, 80, 14),
   region('totals', 0, 338, 105, 200, 60),
   region('section', 0, 57, 200, 481, 20),
   region('body', 0, 57, 230, 481, 600),
   region('body', 1, 57, 57, 481, 100),
   region('rest', 1, 57, 170, 481, 40),
]

describe('references and frames', () => {
   it('puts a page item\'s aligned corner on the page and a flow item\'s on its anchor\'s top', () => {
      expect(pageItemReference('top-right', A4)).toEqual({ x: A4.widthPt, y: 0, fractionX: 1, fractionY: 0 })
      expect(pageItemReference('center', A4)).toEqual({ x: A4.widthPt / 2, y: A4.heightPt / 2, fractionX: 0.5, fractionY: 0.5 })
      expect(flowItemReference('right', { x: 338, y: 105, width: 200, height: 60 })).toEqual({ x: 538, y: 105, fractionX: 1, fractionY: 0 })
      expect(flowItemReference('center', { x: 100, y: 10, width: 200, height: 60 })).toEqual({ x: 200, y: 10, fractionX: 0.5, fractionY: 0 })
   })

   it('reads the reference of an item from the model and the boxes of a page', () => {
      const document = invoice()
      expect(placedReference(document, 'logo', 0, A4, REGIONS)).toEqual(pageItemReference('top-right', A4))
      expect(placedReference(document, 'seal', 0, A4, REGIONS)).toEqual({ x: 538, y: 105, fractionX: 1, fractionY: 0 })
      expect(placedReference(document, 'seal', 1, A4, REGIONS)).toBeNull()
      expect(placedReference(document, 'totals', 0, A4, REGIONS)).toBeNull()
   })

   it('turns offsets into a frame and a frame back into the same offsets', () => {
      const reference = pageItemReference('top-right', A4)
      const frame = placedFrameRect(reference, -10 * PT_PER_MM, 10 * PT_PER_MM, 60, 30)
      expect([round(frame.x), round(frame.y)]).toEqual([round(A4.widthPt - 10 * PT_PER_MM - 60), round(10 * PT_PER_MM)])
      expect(offsetsForRect(reference, frame)).toEqual({ dx: { unit: 'mm', value: -10 }, dy: { unit: 'mm', value: 10 } })
      const moved = offsetsForRect(flowItemReference('left', { x: 57, y: 105, width: 481, height: 60 }), { x: 57 + 20 * PT_PER_MM, y: 95, width: 40, height: 20 })
      expect(moved).toEqual({ dx: { unit: 'mm', value: 20 }, dy: { unit: 'mm', value: -3.5 } })
   })

   it('bounds a turned frame about its center', () => {
      const bounds = rotatedBounds({ x: 0, y: 0, width: 40, height: 20 }, 90)
      expect([round(bounds.x), round(bounds.y), round(bounds.width), round(bounds.height)]).toEqual([10, -10, 20, 40])
      expect(rotatedBounds({ x: 5, y: 5, width: 40, height: 20 }, 0)).toEqual({ x: 5, y: 5, width: 40, height: 20 })
   })
})

describe('snapping and overlap', () => {
   const area = { x: 57, y: 57, width: 481, height: 728 }

   it('snaps to the content area, the page, the other items and the top-level blocks, never to itself', () => {
      const targets = snapTargets(invoice(), 'seal', 0, A4, area, REGIONS)
      expect(targets[0]).toEqual(area)
      expect(targets[1]).toEqual({ x: 0, y: 0, width: A4.widthPt, height: A4.heightPt })
      expect(targets.slice(2)).toEqual([
         { x: 480, y: 28, width: 60, height: 30 },
         { x: 57, y: 57, width: 481, height: 40 },
         { x: 338, y: 105, width: 200, height: 60 },
         { x: 57, y: 200, width: 481, height: 20 },
         { x: 57, y: 230, width: 481, height: 600 },
      ])
   })

   it('names the text a box covers, never an image or text inside a placed item', () => {
      const document = invoice()
      const covered = overlappedTextRegions(document, 'seal', { x: 440, y: 20, width: 80, height: 100 }, 0, REGIONS)
      expect(covered.map(entry => entry.id)).toEqual(['intro', 'totals'])
      expect(overlappedTextRegions(document, 'seal', { x: 440, y: 20, width: 80, height: 100 }, 1, REGIONS).map(entry => entry.id)).toEqual(['body'])
      expect(overlappedTextRegions(document, 'seal', { x: 440, y: 300, width: 80, height: 100 }, 1, REGIONS)).toEqual([])
   })
})

describe('reanchorTarget', () => {
   const document = invoice()

   it('anchors to the block under the item\'s top edge, or the nearest above it in a gap', () => {
      expect(reanchorTarget(document, 0, 60, REGIONS)).toBe('intro')
      expect(reanchorTarget(document, 0, 100, REGIONS)).toBe('intro')
      expect(reanchorTarget(document, 0, 120, REGIONS)).toBe('totals')
   })

   it('anchors to the node after a heading', () => {
      expect(reanchorTarget(document, 0, 205, REGIONS)).toBe('body')
   })

   it('anchors only to a block that starts on the drop page, else the first one that does', () => {
      expect(reanchorTarget(document, 1, 80, REGIONS)).toBe('rest')
      expect(reanchorTarget(document, 1, 200, REGIONS)).toBe('rest')
      expect(reanchorTarget(document, 2, 80, REGIONS)).toBeNull()
   })
})

describe('the drawn frame and its reference', () => {
   it('reads an upright item\'s frame off its box, less the outer half of its border', () => {
      const seal = findPlaced(invoice(), 'seal')
      expect(placedLayoutBox(seal, region('seal', 0, 440, 110, 80, 30))).toEqual(orientedFrameOf({ x: 440, y: 110, width: 80, height: 30 }, 0))
      const bordered = { ...seal, frame: { stroke: { widthPt: 2, color: '#c1272d' } } }
      expect(unrotatedRect(placedLayoutBox(bordered, region('seal', 0, 439, 109, 82, 32)))).toEqual({ x: 440, y: 110, width: 80, height: 30 })
      const sized = { ...seal, width: { unit: 'pt' as const, value: 80 }, height: { unit: 'pt' as const, value: 20 } }
      expect(unrotatedRect(placedLayoutBox(sized, region('seal', 0, 440, 110, 80, 45)))).toEqual({ x: 440, y: 110, width: 80, height: 20 })
   })

   it('takes a turned item\'s own frame as it is', () => {
      const frame = { centerX: 480, centerY: 125, width: 80, height: 30, rotation: -10 }
      expect(placedLayoutBox(findPlaced(invoice(), 'seal'), { ...region('seal', 0, 436, 102, 88, 46), frame })).toBe(frame)
   })

   it('reads the reference back off the drawn item: its frame less its offsets, on its anchor\'s side', () => {
      const reference = drawnReference(invoice(), 'seal', orientedFrameOf({ x: 440, y: 110, width: 80, height: 30 }, 0))
      expect(reference === null ? null : [round(reference.x), round(reference.y), reference.fractionX, reference.fractionY])
         .toEqual([round(520 + 5 * PT_PER_MM), round(110 - 2 * PT_PER_MM), 1, 0])
      const logo = drawnReference(invoice(), 'logo', orientedFrameOf({ x: 480, y: 28, width: 60, height: 30 }, 0))
      expect(logo === null ? null : [round(logo.x), round(logo.y)]).toEqual([round(540 + 10 * PT_PER_MM), round(28 - 10 * PT_PER_MM)])
   })

   it('counts a new anchor from its line top on its aligned side', () => {
      const reference = anchorReference(invoice(), 'totals', { x: 338, y: 105, width: 200, height: 60 })
      expect(reference === null ? null : [reference.x, round(reference.y), reference.fractionX]).toEqual([538, round(105 + 0.242 * 11), 1])
      const table: TypstDocument = { ...invoice(), flow: [{ kind: 'block', id: 'grid', type: 'table' }] }
      expect(anchorReference(table, 'grid', { x: 57, y: 300, width: 481, height: 60 })?.y).toBe(300)
   })
})

describe('stackRegions', () => {
   it('stacks page items behind the text, then the flow, the bands, page items in front and flow items in front', () => {
      const base = invoice()
      const back: PlacedNode = { kind: 'placed', id: 'watermark', align: 'center', dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 0 }, layer: 'background', body: [paragraph('watermark-text')] }
      const document: TypstDocument = {
         ...base,
         masters: [{ ...base.masters[0], header: [paragraph('head')], items: [...base.masters[0].items, back] }],
      }
      const order = stackRegions(document, [
         region('logo', 0, 0, 0, 1, 1), region('logo-image', 0, 0, 0, 1, 1), region('seal', 0, 0, 0, 1, 1), region('seal-text', 0, 0, 0, 1, 1),
         region('totals', 0, 0, 0, 1, 1), region('head', 0, 0, 0, 1, 1), region('watermark-text', 0, 0, 0, 1, 1), region('intro', 0, 0, 0, 1, 1),
      ]).map(entry => entry.id)
      expect(order).toEqual(['watermark-text', 'totals', 'intro', 'head', 'logo', 'logo-image', 'seal', 'seal-text'])
   })

   it('stacks a flow item behind the text under the flow, and in front while it or its content is selected', () => {
      const base = invoice()
      const document: TypstDocument = { ...base, flow: base.flow.map(node => node.id === 'seal' ? { ...node, layer: 'background' } as PlacedNode : node) }
      const regions = [region('seal', 0, 0, 0, 1, 1), region('seal-text', 0, 0, 0, 1, 1), region('totals', 0, 0, 0, 1, 1), region('logo', 0, 0, 0, 1, 1)]
      expect(stackRegions(document, regions).map(entry => entry.id)).toEqual(['seal', 'seal-text', 'totals', 'logo'])
      expect(stackRegions(document, regions, 'seal').map(entry => entry.id)).toEqual(['totals', 'logo', 'seal', 'seal-text'])
      expect(stackRegions(document, regions, 'seal-text').map(entry => entry.id)).toEqual(['totals', 'logo', 'seal', 'seal-text'])
      expect(stackRegions(document, regions, 'totals').map(entry => entry.id)).toEqual(['seal', 'seal-text', 'totals', 'logo'])
   })
})

function findPlaced(document: TypstDocument, id: string): PlacedNode {
   const found = [...document.flow, ...document.masters[0].items].find(node => node.id === id)
   if (found === undefined || found.kind !== 'placed') throw new Error(`no placed item ${id}`)
   return found
}
