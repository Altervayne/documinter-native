import { describe, it, expect } from 'vitest'

import { keepsItsAnchor, planPlacedDrop, planPlacedMove, planPlacedResize, planShapeDrop, placedDropFrame } from './placedCommit'
import { PT_PER_MM, ptToMm } from './pageContentArea'
import type { ClickRegion } from './compilePreview'
import type { BlockNode, FlowNode, PlacedNode, TypstDocument } from './model/types'
import type { PlacedReference } from './placedGeometry'

// The flow's text is 11 pt, whose line top sits this far below the top of its glyph box.
const LINE_TOP = 0.242 * 11

function paragraph(id: string, extra: Partial<BlockNode> = {}): BlockNode {
   return { kind: 'block', id, type: 'p', richText: [{ text: id }], ...extra }
}

function region(id: string, page: number, x: number, y: number, width: number, height: number): ClickRegion {
   return { id, page, x, y, width, height }
}

/** Page one: intro, [seal] totals (right-aligned), a heading, body running onto page two; page two: rest. A page
 *  item "logo". */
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
   region('intro', 0, 57, 57, 481, 40),
   region('seal', 0, 440, 110, 80, 30),
   region('seal-text', 0, 440, 110, 80, 14),
   region('totals', 0, 338, 105, 200, 60),
   region('section', 0, 57, 200, 481, 20),
   region('body', 0, 57, 230, 481, 600),
   region('body', 1, 57, 57, 481, 100),
   region('rest', 1, 57, 170, 481, 40),
]

// The seal as drawn: its frame at (440, 110), its reference the totals' right edge at its line top.
const SEAL_REFERENCE: PlacedReference = { x: 520 + 5 * PT_PER_MM, y: 110 - 2 * PT_PER_MM, fractionX: 1, fractionY: 0 }

function move(droppedRect: { x: number; y: number }, dropPage = 0) {
   return planPlacedMove(invoice(), 'seal', {
      droppedRect:      { ...droppedRect, width: 80, height: 30 },
      dropPage,
      currentPage:      0,
      currentReference: SEAL_REFERENCE,
      regions:          REGIONS,
   })
}

describe('planPlacedMove', () => {
   it('keeps the anchor and counts the new offsets from the reference the page was drawn from', () => {
      expect(move({ x: 400, y: 120 })).toEqual({
         kind:     'geometry',
         geometry: { dx: { unit: 'mm', value: ptToMm(480 - SEAL_REFERENCE.x) }, dy: { unit: 'mm', value: ptToMm(120 - SEAL_REFERENCE.y) } },
      })
   })

   it('re-anchors to the block under the item\'s top edge, from that block\'s line top on its side', () => {
      expect(move({ x: 100, y: 240 })).toEqual({
         kind:     'reposition',
         target:   { kind: 'anchor', anchorId: 'body' },
         position: { dx: { unit: 'mm', value: ptToMm(100 - 57) }, dy: { unit: 'mm', value: ptToMm(240 - 230 - LINE_TOP) } },
      })
   })

   it('passes a heading by for the node after it', () => {
      const plan = move({ x: 100, y: 205 })
      expect(plan.kind === 'reposition' ? plan.target : null).toEqual({ kind: 'anchor', anchorId: 'body' })
   })

   it('on another page, anchors to the first block that starts there', () => {
      const plan = move({ x: 100, y: 60 }, 1)
      expect(plan).toEqual({
         kind:     'reposition',
         target:   { kind: 'anchor', anchorId: 'rest' },
         position: { dx: { unit: 'mm', value: ptToMm(100 - 57) }, dy: { unit: 'mm', value: ptToMm(60 - 170 - LINE_TOP) } },
      })
   })

   it('refuses a page no block starts on, but keeps the anchor on the item\'s own page', () => {
      const withoutRest = REGIONS.filter(entry => entry.id !== 'rest')
      const plan = (dropPage: number) => planPlacedMove(invoice(), 'seal', {
         droppedRect: { x: 100, y: 60, width: 80, height: 30 }, dropPage, currentPage: dropPage, currentReference: SEAL_REFERENCE, regions: withoutRest,
      })
      expect(planPlacedMove(invoice(), 'seal', {
         droppedRect: { x: 100, y: 60, width: 80, height: 30 }, dropPage: 1, currentPage: 0, currentReference: SEAL_REFERENCE, regions: withoutRest,
      })).toEqual({ kind: 'refused' })
      expect(plan(1).kind).toBe('geometry')
   })

   it('moves a page item from its page corner, whatever lies under it', () => {
      const plan = planPlacedMove(invoice(), 'logo', {
         droppedRect: { x: 470, y: 240, width: 60, height: 30 }, dropPage: 0, currentPage: 0,
         currentReference: { x: 595, y: 0, fractionX: 1, fractionY: 0 }, regions: REGIONS,
      })
      expect(plan).toEqual({ kind: 'geometry', geometry: { dx: { unit: 'mm', value: ptToMm(-65) }, dy: { unit: 'mm', value: ptToMm(240) } } })
   })

   it('refuses an id that names no placed item', () => {
      expect(planPlacedMove(invoice(), 'totals', {
         droppedRect: { x: 0, y: 0, width: 1, height: 1 }, dropPage: 0, currentPage: 0, currentReference: SEAL_REFERENCE, regions: REGIONS,
      })).toEqual({ kind: 'refused' })
   })

   it('keeps an item of a repeat\'s template with its anchor wherever it lands on its page, and refuses another page', () => {
      const document = invoice()
      const seal = document.flow[1]
      const cards: TypstDocument = { ...document, flow: [document.flow[0], { kind: 'repeat', id: 'cards', array: 'items', body: [seal, document.flow[2]] }, ...document.flow.slice(3)] }
      const moveInCards = (droppedRect: { x: number; y: number }, dropPage: number) => planPlacedMove(cards, 'seal', {
         droppedRect: { ...droppedRect, width: 80, height: 30 }, dropPage, currentPage: 0, currentReference: SEAL_REFERENCE, regions: REGIONS,
      })
      expect(keepsItsAnchor(cards, 'seal')).toBe(true)
      expect(keepsItsAnchor(document, 'seal')).toBe(false)
      // Over the body, which would take a flow item: the template's item keeps the totals and writes its offsets.
      expect(moveInCards({ x: 100, y: 240 }, 0)).toEqual({
         kind:     'geometry',
         geometry: { dx: { unit: 'mm', value: ptToMm(180 - SEAL_REFERENCE.x) }, dy: { unit: 'mm', value: ptToMm(240 - SEAL_REFERENCE.y) } },
      })
      expect(moveInCards({ x: 100, y: 100 }, 1)).toEqual({ kind: 'refused' })
   })
})

describe('planPlacedDrop', () => {
   it('lands a Placed item card at the point, anchored to the block under its top edge', () => {
      const frame = placedDropFrame({ x: 300, y: 250 })
      expect(frame.width).toBeCloseTo(60 * PT_PER_MM)
      expect(frame.x + frame.width / 2).toBe(300)
      expect(frame.y + frame.height / 2).toBe(250)
      const drop = planPlacedDrop(invoice(), 0, frame, REGIONS)
      expect(drop?.anchorId).toBe('body')
      expect(drop?.dx).toEqual({ unit: 'mm', value: ptToMm(frame.x - 57) })
      expect(drop?.dy).toEqual({ unit: 'mm', value: ptToMm(frame.y - 230 - LINE_TOP) })
   })

   it('finds nothing to anchor on a page no block starts on', () => {
      expect(planPlacedDrop(invoice(), 1, placedDropFrame({ x: 300, y: 80 }), REGIONS.filter(entry => entry.id !== 'rest'))).toBeNull()
   })
})

describe('planShapeDrop', () => {
   const A4 = { widthPt: 595.28, heightPt: 841.89 }

   it('centers the frame on the point at the shape\'s size, a line with no height', () => {
      expect(placedDropFrame({ x: 300, y: 250 }, { widthPt: 100, heightPt: 0 })).toEqual({ x: 250, y: 250, width: 100, height: 0 })
   })

   const frameRect = { x: 10 * PT_PER_MM, y: 90 * PT_PER_MM, width: 30 * PT_PER_MM, height: 30 * PT_PER_MM }
   const input = { page: 0, frameRect, pageSize: A4, masterId: 'master', inTemplate: false, regions: REGIONS }

   it('anchors to the block under its top edge on a document page, as a Placed item card dropped there does', () => {
      const drop = planShapeDrop(invoice(), input)
      expect(drop).toEqual({ kind: 'anchored', ...planPlacedDrop(invoice(), 0, frameRect, REGIONS) })
      expect(drop).toMatchObject({ anchorId: 'body', anchorBox: { x: 57, y: 230 } })
   })

   it('anchors to the first block starting on a later page, not to one running onto it', () => {
      const drop = planShapeDrop(invoice(), { ...input, page: 1, frameRect: { ...frameRect, y: 60 } })
      expect(drop).toMatchObject({ kind: 'anchored', anchorId: 'rest', dy: { unit: 'mm', value: ptToMm(60 - 170 - LINE_TOP) } })
   })

   it('counts a line, which has no height, from its own y', () => {
      const drop = planShapeDrop(invoice(), { ...input, frameRect: { x: 57, y: 240, width: 100, height: 0 } })
      expect(drop).toMatchObject({ kind: 'anchored', anchorId: 'body', dx: { value: 0 }, dy: { value: ptToMm(240 - 230 - LINE_TOP) } })
   })

   it('makes a free item of the page\'s list on a page no block starts on', () => {
      const drop = planShapeDrop(invoice(), { ...input, regions: [] })
      expect(drop).toEqual({ kind: 'page', masterId: 'master', pages: 'first', dx: { unit: 'mm', value: 10 }, dy: { unit: 'mm', value: 90 }, lock: null })
      const withoutRest = REGIONS.filter(entry => entry.id !== 'rest')
      expect(planShapeDrop(invoice(), { ...input, page: 1, regions: withoutRest })).toMatchObject({ kind: 'page', pages: 'following', lock: null })
   })

   it('makes a position locked item of every page with the template open, whatever lies under it', () => {
      expect(planShapeDrop(invoice(), { ...input, inTemplate: true })).toMatchObject({ kind: 'page', pages: null, lock: 'position' })
   })
})

describe('planPlacedResize', () => {
   const reference: PlacedReference = { x: 100, y: 100, fractionX: 0, fractionY: 0 }
   const frame = { centerX: 100 + 30 * PT_PER_MM, centerY: 100 + 10 * PT_PER_MM, width: 60 * PT_PER_MM, height: 20 * PT_PER_MM, rotation: 0 }
   const item = (isImage: boolean, drawn: Partial<PlacedNode> = {}, holdsEmptyImage = false): Parameters<typeof planPlacedResize>[0] => ({
      reference, isImage, holdsEmptyImage, drawn: { kind: 'placed', id: 'item', dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 0 }, body: [], ...drawn },
   })

   it('writes the whole shape of an image frame from any handle, or no height when it ends up following its picture', () => {
      for (const handle of ['e', 'n', 'se'] as const) {
         expect(planPlacedResize(item(true), handle, frame, false)).toMatchObject({ width: { unit: 'mm', value: 60 }, height: { unit: 'mm', value: 20 } })
         expect(planPlacedResize(item(true), handle, frame, true)).toMatchObject({ width: { unit: 'mm', value: 60 }, height: null })
      }
   })

   it('leaves the height of a text frame fitting its content on a side drag, unless it already had one', () => {
      expect(planPlacedResize(item(false), 'e', frame, false)).not.toHaveProperty('height')
      expect(planPlacedResize(item(false), 's', frame, false)).toHaveProperty('height', { unit: 'mm', value: 20 })
      expect(planPlacedResize(item(false, { height: { unit: 'mm', value: 5 } }), 'e', frame, false)).toHaveProperty('height', { unit: 'mm', value: 20 })
      const { dx, dy } = planPlacedResize(item(false), 'e', frame, false)
      expect([dx?.value, dy?.value].map(value => Math.abs(value ?? 1))).toEqual([0, 0])
   })

   it('writes the height a frame whose image has no file is drawn at from any handle, so it never falls back to a shape', () => {
      for (const handle of ['e', 'n', 'se'] as const) {
         expect(planPlacedResize(item(false, {}, true), handle, frame, false)).toMatchObject({ width: { unit: 'mm', value: 60 }, height: { unit: 'mm', value: 20 } })
      }
   })
})
