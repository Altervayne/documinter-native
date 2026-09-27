import { describe, it, expect } from 'vitest'

import { planMoveWithText, planStayOnPage } from './placedPosition'
import { placedCanvasTarget } from './placedCanvasTarget'
import { repositionPlaced } from './model/placedOperations'
import { findNode } from './model/nodeIndex'
import { offsetsForRect, pageItemReference } from './placedGeometry'
import { PT_PER_MM } from './pageContentArea'
import type { ClickRegion } from './compilePreview'
import type { BlockNode, PlacedNode, TypstDocument } from './model/types'

const A4 = { widthPt: 595.28, heightPt: 841.89 }

function paragraph(id: string, extra: Partial<BlockNode> = {}): BlockNode {
   return { kind: 'block', id, type: 'p', richText: [{ text: id }], ...extra }
}

/** A stamp anchored to the right-aligned totals on page two, a page item "seal" on the following pages. */
function invoice(): TypstDocument {
   const stamp: PlacedNode = { kind: 'placed', id: 'stamp', dx: { unit: 'mm', value: -10 }, dy: { unit: 'mm', value: 2 }, body: [paragraph('stamp-text')] }
   const seal: PlacedNode = {
      kind: 'placed', id: 'seal', align: 'top-left', dx: { unit: 'mm', value: 120 }, dy: { unit: 'mm', value: 60 }, lock: 'position',
      body: [paragraph('seal-text')],
   }
   return {
      styles:  { base: 'plain' },
      masters: [{ id: 'master', name: 'Invoice', paper: 'a4', margins: { top: 20, right: 20, bottom: 20, left: 20 }, items: [], following: { items: [seal] } }],
      flow:    [paragraph('intro'), stamp, paragraph('totals', { align: 'right' }), paragraph('terms')],
      assets:  {},
   }
}

const REGIONS: ClickRegion[] = [
   { id: 'intro', page: 0, x: 57, y: 57, width: 481, height: 700 },
   { id: 'totals', page: 1, x: 338, y: 100, width: 200, height: 60 },
   { id: 'stamp', page: 1, x: 400, y: 104, width: 80, height: 30 },
   { id: 'stamp-text', page: 1, x: 400, y: 104, width: 80, height: 14 },
   { id: 'terms', page: 1, x: 57, y: 200, width: 481, height: 40 },
   { id: 'seal', page: 1, x: 340, y: 170, width: 90, height: 30 },
   { id: 'seal-text', page: 1, x: 340, y: 170, width: 90, height: 14 },
]

describe('Stay on page', () => {
   it('makes a flow item a following-pages item of the template, where the page draws it', () => {
      const document = invoice()
      const item = placedCanvasTarget(document, document, 'stamp', 1, REGIONS, 'content')
      expect(item).not.toBeNull()
      if (item === null) return
      const plan = planStayOnPage(item, A4, 'master')
      expect(plan.target).toEqual({ kind: 'page', masterId: 'master', pages: 'following' })
      expect(plan.position).toEqual({ align: 'top-left', ...offsetsForRect(pageItemReference('top-left', A4), { x: 400, y: 104, width: 80, height: 30 }) })

      const moved = repositionPlaced(document, 'stamp', plan.target, plan.position).document
      const location = findNode(moved, 'stamp')
      expect(location?.parent).toEqual({ kind: 'masterRegion', masterId: 'master', region: 'items', pages: 'following' })
      expect(location?.node).toMatchObject({ align: 'top-left', lock: 'position', dx: { unit: 'mm', value: 141.1 }, dy: { unit: 'mm', value: 36.7 } })
   })

   it('goes on the first page list from document page one', () => {
      const document = invoice()
      const onFirst: ClickRegion[] = REGIONS.map(region => (region.id === 'stamp' ? { ...region, page: 0 } : region))
      const item = placedCanvasTarget(document, document, 'stamp', 0, onFirst, 'content')
      expect(item === null ? null : planStayOnPage(item, A4, 'master').target).toEqual({ kind: 'page', masterId: 'master', pages: 'first' })
   })
})

describe('Move with text', () => {
   it('anchors a page item to the block under its top edge on its page, offsets from that block', () => {
      const document = invoice()
      const item = placedCanvasTarget(document, document, 'seal', 1, REGIONS, 'template')
      expect(item).not.toBeNull()
      if (item === null) return
      const plan = planMoveWithText(document, item, REGIONS)
      expect(plan?.target).toEqual({ kind: 'anchor', anchorId: 'totals' })
      const moved = repositionPlaced(document, 'seal', plan!.target, plan!.position).document
      const location = findNode(moved, 'seal')
      expect(location?.region).toBe('flow')
      expect(location?.node).not.toHaveProperty('lock')
      expect(location?.node).not.toHaveProperty('align')
      expect(moved.masters[0].following).toBeUndefined()
      // The totals are right-aligned: the offsets count from their right edge, at their line top.
      const lineTop = 100 + 0.242 * 11
      expect(plan?.position.dx).toEqual({ unit: 'mm', value: Math.round((340 + 90 - 538) / PT_PER_MM * 10) / 10 })
      expect(plan?.position.dy).toEqual({ unit: 'mm', value: Math.round((170 - lineTop) / PT_PER_MM * 10) / 10 })
   })

   it('is refused on a page where no block starts', () => {
      const document = invoice()
      const noStart: ClickRegion[] = [
         { id: 'intro', page: 0, x: 57, y: 57, width: 481, height: 700 },
         { id: 'intro', page: 1, x: 57, y: 57, width: 481, height: 700 },
         { id: 'seal', page: 1, x: 340, y: 170, width: 90, height: 30 },
      ]
      const item = placedCanvasTarget(document, document, 'seal', 1, noStart, 'template')
      expect(item === null ? 'no item' : planMoveWithText(document, item, noStart)).toBeNull()
   })
})
