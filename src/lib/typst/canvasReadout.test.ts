import { describe, expect, it, vi } from 'vitest'

import { canvasReadoutOf, createCanvasReadoutStore, EMPTY_CANVAS_READOUT, footerSelectionOf, type CanvasReadout, type CanvasReadoutInput } from './canvasReadout'
import { buildTypstFixture } from './model/fixtures'
import { PT_PER_MM } from './pageContentArea'
import { translations } from '../i18n'
import type { ClickRegion } from './compilePreview'
import type { BlockNode, FlowNode, TypstDocument } from './model/types'

// The position footer's readout: the store hands its subscribers a new object only when something changed, and the
// selection reads as the frame its offsets place (unrotated for a turned item) or as the box the flow drew.

const t = translations.en

const A4 = { widthPt: 210 * PT_PER_MM, heightPt: 297 * PT_PER_MM }

/** The fixture with a width on its table. */
function documentWithTableWidth(): TypstDocument {
   const document = buildTypstFixture()
   const flow: FlowNode[] = document.flow.map(node => (node.id === 'table' ? { ...(node as BlockNode), blockWidth: 50 } : node))
   return { ...document, flow }
}

function input(overrides: Partial<CanvasReadoutInput> = {}): CanvasReadoutInput {
   const document = overrides.document ?? documentWithTableWidth()
   return {
      document,
      drawnDocument: document,
      pages:         [A4, A4],
      regions:       [],
      pageMasters:   [document.masters[0], document.masters[1]],
      mode:          'content',
      selectedId:    null,
      selectedPage:  null,
      selectedCopy:  null,
      movingFrames:  new Map(),
      pageInView:    0,
      zoomPercent:   53,
      isSettling:    false,
      ...overrides,
   }
}

describe('createCanvasReadoutStore', () => {
   it('keeps its object and notifies nobody when a set changes nothing', () => {
      const store = createCanvasReadoutStore()
      const listener = vi.fn()
      store.subscribe(listener)
      const first = canvasReadoutOf(input(), t)
      store.set(first)
      expect(listener).toHaveBeenCalledTimes(1)
      store.set(canvasReadoutOf(input(), t))
      expect(store.get()).toBe(first)
      expect(listener).toHaveBeenCalledTimes(1)
   })

   it('hands out the new readout and notifies once when something changed', () => {
      const store = createCanvasReadoutStore()
      expect(store.get()).toBe(EMPTY_CANVAS_READOUT)
      const listener = vi.fn()
      const unsubscribe = store.subscribe(listener)
      const next: CanvasReadout = { ...EMPTY_CANVAS_READOUT, zoomPercent: 80 }
      store.set(next)
      expect(store.get()).toBe(next)
      expect(listener).toHaveBeenCalledTimes(1)
      unsubscribe()
      store.set({ ...next, isSettling: true })
      expect(listener).toHaveBeenCalledTimes(1)
   })
})

describe('footerSelectionOf', () => {
   it('reads a turned placed item as its unrotated frame', () => {
      const regions: ClickRegion[] = [{
         id: 'placed', page: 1, x: 90, y: 180, width: 140, height: 100,
         frame: { centerX: 160, centerY: 230, width: 100, height: 40, rotation: 30 },
      }]
      const selection = footerSelectionOf(input({ regions, selectedId: 'placed' }))
      expect(selection).toMatchObject({
         nodeId: 'placed', kind: 'placed', page: 1, box: { x: 110, y: 210, width: 100, height: 40 },
         drawnOffsets: { dx: { unit: 'mm', value: 5 }, dy: { unit: 'pt', value: 3 } }, canMove: true, canResize: true, flowWidth: null,
      })
      expect(selection?.paperMm.width).toBeCloseTo(210)
   })

   it('reads a carried item as the frame inside the ring it is carried to', () => {
      const regions: ClickRegion[] = [{ id: 'stamp', page: 0, x: 400, y: 20, width: 120, height: 50 }]
      const moving = new Map([[0, { centerX: 300, centerY: 100, width: 122, height: 52, rotation: 0 }]])
      const selection = footerSelectionOf(input({ regions, selectedId: 'stamp', mode: 'template', movingFrames: moving }))
      // The stamp's 2 pt stroke: the ring is the frame with a point on each side.
      expect(selection?.box).toEqual({ x: 240, y: 75, width: 120, height: 50 })
      expect(selection?.canMove).toBe(true)
   })

   it('reads a locked page item as read-only outside template mode', () => {
      const regions: ClickRegion[] = [{ id: 'stamp', page: 0, x: 400, y: 20, width: 120, height: 50 }]
      const selection = footerSelectionOf(input({ regions, selectedId: 'stamp' }))
      expect(selection).toMatchObject({ canMove: false, canResize: false })
   })

   it('reads a flow block as its drawn box, with its width when one is set', () => {
      const regions: ClickRegion[] = [
         { id: 'paragraph', page: 0, x: 57, y: 160, width: 481, height: 18, containerWidth: 481 },
         { id: 'table', page: 1, x: 57, y: 60, width: 240, height: 80, containerWidth: 480 },
      ]
      const paragraph = footerSelectionOf(input({ regions, selectedId: 'paragraph' }))
      expect(paragraph).toMatchObject({ kind: 'flow', box: { x: 57, y: 160, width: 481, height: 18 }, drawnOffsets: null, canMove: false, flowWidth: 'auto' })
      const table = footerSelectionOf(input({ regions, selectedId: 'table' }))
      expect(table?.flowWidth).toEqual({ percent: 50, columnPt: 480 })
   })

   it('has nothing to read for a node the page does not draw, or with nothing selected', () => {
      expect(footerSelectionOf(input({ selectedId: 'paragraph' }))).toBeNull()
      expect(footerSelectionOf(input())).toBeNull()
   })
})

describe('canvasReadoutOf', () => {
   it('reads the paper of the page in view, the page and the zoom', () => {
      const readout = canvasReadoutOf(input({ pageInView: 1 }), t)
      expect(readout.paper).toEqual({ name: 'A4', widthMm: 297, heightMm: 210 })
      expect(readout.page).toEqual({ number: 2, count: 2, masterId: input().pageMasters[1].id })
      expect(readout.zoomPercent).toBe(53)
   })

   it('reads the first template\'s paper before a page is in view', () => {
      const readout = canvasReadoutOf(input({ pages: [], pageMasters: [], pageInView: null }), t)
      expect(readout.paper).toEqual({ name: 'A4', widthMm: 210, heightMm: 297 })
      expect(readout.page).toBeNull()
   })
})
