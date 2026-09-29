import { describe, it, expect } from 'vitest'

import { placedCanvasTarget } from './placedCanvasTarget'
import { placedChromeViews, type PlacedChromeInput, type PlacedGestureState } from './placedChromeView'
import { IMAGE_FRAME_HANDLES, TEXT_FRAME_HANDLES } from './placedTransform'
import type { ClickRegion, TypstPageDescriptor } from './compilePreview'
import type { BlockNode, FlowNode, PlacedNode, TypstDocument } from './model/types'
import type { LiftedPixels } from './pageLift'

const A4: TypstPageDescriptor = { hash: 'a', widthPt: 595.2756, heightPt: 841.8898 }

function paragraph(id: string, extra: Partial<BlockNode> = {}): BlockNode {
   return { kind: 'block', id, type: 'p', richText: [{ text: id }], ...extra }
}

function region(id: string, page: number, x: number, y: number, width: number, height: number): ClickRegion {
   return { id, page, x, y, width, height }
}

/** Page one: intro, [seal] totals (right-aligned); page two: rest. A locked page item "logo". */
function invoice(): TypstDocument {
   const seal: PlacedNode = { kind: 'placed', id: 'seal', dx: { unit: 'mm', value: -5 }, dy: { unit: 'mm', value: 2 }, body: [paragraph('seal-text')] }
   const logo: PlacedNode = {
      kind: 'placed', id: 'logo', align: 'top-right', dx: { unit: 'mm', value: -10 }, dy: { unit: 'mm', value: 10 }, lock: 'position',
      body: [{ kind: 'block', id: 'logo-image', type: 'image' }],
   }
   const flow: FlowNode[] = [paragraph('intro'), seal, paragraph('totals', { align: 'right' }), paragraph('rest')]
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
   region('rest', 1, 57, 170, 481, 40),
]

const PIXELS: LiftedPixels = { baseUrl: 'base', layerUrl: 'layer', layer: { x: 438, y: 108, width: 84, height: 34 } }

function input(gesture: PlacedGestureState | null, pixels: LiftedPixels | null = PIXELS): PlacedChromeInput {
   const document = invoice()
   const target = placedCanvasTarget(document, document, 'seal', null, REGIONS)
   if (target === null) throw new Error('the seal is a target')
   return {
      drawnDocument: document,
      target,
      gesture,
      pixels,
      regions:       REGIONS,
      pages:         [A4, A4],
      contentAreas:  [{ x: 57, y: 57, width: 481, height: 728 }, { x: 57, y: 57, width: 481, height: 728 }],
      canResize:     true,
      canRotate:     true,
      isInner:       false,
      words:         { anchorChip: 'Anchor: {name}', offsetsReadout: 'X {x}  Y {y} mm', gapReadout: '{mm} mm', sizeReadout: '{width} x {height} mm', angleReadout: '{angle} deg', decimalSeparator: '.' },
      nameOf:        nodeId => nodeId,
   }
}

describe('placedCanvasTarget', () => {
   it('is the selected item, or the item a selected node sits in', () => {
      const document = invoice()
      expect(placedCanvasTarget(document, document, 'seal', null, REGIONS)?.id).toBe('seal')
      const inner = placedCanvasTarget(document, document, 'seal-text', 0, REGIONS)
      expect(inner?.id).toBe('seal')
      expect(inner?.anchorId).toBe('totals')
      expect(inner?.isImage).toBe(false)
   })

   it('is nothing for a flow block, a page item its lock holds, or an item the page does not draw', () => {
      const document = invoice()
      expect(placedCanvasTarget(document, document, 'totals', null, REGIONS)).toBeNull()
      expect(placedCanvasTarget(document, document, 'logo-image', null, REGIONS)).toBeNull()
      expect(placedCanvasTarget(document, document, 'seal', null, REGIONS.filter(entry => entry.id !== 'seal'))).toBeNull()
      expect(placedCanvasTarget(document, null, 'seal', null, REGIONS)).toBeNull()
   })
})

describe('placedChromeViews', () => {
   it('draws the handles and the pin to the anchor\'s line top while selected, and the hatch over the text it covers', () => {
      const view = placedChromeViews(input(null)).get(0)
      expect(view?.handles?.handles).toEqual(TEXT_FRAME_HANDLES)
      expect(view?.handles?.canRotate).toBe(true)
      expect(view?.pin?.label).toBe('Anchor: totals')
      expect(view?.pin?.side).toBe('right')
      expect(view?.pin?.anchorPoint.x).toBeCloseTo(520 + 5 * 72 / 25.4)
      expect(view?.overlaps.map(overlap => overlap.clip)).toEqual([{ x: 338, y: 105, width: 200, height: 60 }])
      expect(view?.lifted).toBeNull()
   })

   it('moves the lifted pixels on the item\'s page and draws the rest on the page under the pointer', () => {
      const gesture: PlacedGestureState = {
         kind: 'move', shift: { x: 0, y: 700 }, dropPage: 1, dropRect: { x: 440, y: 60, width: 80, height: 30 },
         guides: [{ orientation: 'vertical', position: 538 }], wouldAnchor: 'rest',
      }
      const views = placedChromeViews(input(gesture))
      expect(views.get(0)?.lifted?.layer).toEqual({ x: 438, y: 808, width: 84, height: 34 })
      expect(views.get(0)?.handles).toBeNull()
      expect(views.get(0)?.ring).toBeNull()
      expect(views.get(1)?.ring).toEqual({ centerX: 480, centerY: 75, width: 80, height: 30, rotation: 0 })
      expect(views.get(1)?.guides).toEqual(gesture.guides)
      expect(views.get(1)?.pin?.label).toBe('Anchor: rest')
      expect(views.get(1)?.measure).toMatchObject({ axis: 'y', start: 90, end: 170, text: '28.2 mm' })
   })

   it('carries the frame\'s ring with the lifted pixels, so an item with no ink of its own still shows where it goes', () => {
      const gesture: PlacedGestureState = { kind: 'move', shift: { x: 10, y: 0 }, dropPage: 0, dropRect: { x: 450, y: 110, width: 80, height: 30 }, guides: [], wouldAnchor: 'totals' }
      const view = placedChromeViews(input(gesture)).get(0)
      expect(view?.lifted?.layer).toEqual({ x: 448, y: 108, width: 84, height: 34 })
      expect(view?.ring).toEqual({ centerX: 490, centerY: 125, width: 80, height: 30, rotation: 0 })
   })

   it('carries the ring alone when there are no lifted pixels, the item left drawn in place', () => {
      const gesture: PlacedGestureState = { kind: 'move', shift: { x: 10, y: 0 }, dropPage: 0, dropRect: { x: 450, y: 110, width: 80, height: 30 }, guides: [], wouldAnchor: 'totals' }
      const view = placedChromeViews(input(gesture, null)).get(0)
      expect(view?.lifted).toBeNull()
      expect(view?.ring).toEqual({ centerX: 490, centerY: 125, width: 80, height: 30, rotation: 0 })
   })

   it('turns the ring of a turned item with its frame', () => {
      const base = input({ kind: 'move', shift: { x: 0, y: 20 }, dropPage: 0, dropRect: { x: 440, y: 130, width: 80, height: 30 }, guides: [], wouldAnchor: 'totals' })
      const turned = { ...base, target: { ...base.target, box: { ...base.target.box, rotation: -10 } } }
      expect(placedChromeViews(turned).get(0)?.ring).toEqual({ centerX: 480, centerY: 145, width: 80, height: 30, rotation: -10 })
   })

   it('turns the lifted pixels about the frame\'s center, with the angle beside it', () => {
      const view = placedChromeViews(input({ kind: 'rotate', rotation: -10 })).get(0)
      expect(view?.lifted?.rotation).toBe(-10)
      expect(view?.lifted?.pivot).toEqual({ x: 480, y: 125 })
      expect(view?.handles?.frame.rotation).toBe(-10)
      expect(view?.ring).toEqual({ centerX: 480, centerY: 125, width: 80, height: 30, rotation: -10 })
      expect(placedChromeViews(input({ kind: 'rotate', rotation: -10 }, null)).get(0)?.ring?.rotation).toBe(-10)
      expect(view?.readout?.text).toBe('-10 deg')
   })

   it('draws a resized text frame dashed with its size, and scales an image frame\'s pixels', () => {
      const frame = { centerX: 490, centerY: 125, width: 100, height: 30, rotation: 0 }
      const text = placedChromeViews(input({ kind: 'resize', handle: 'e', frame, guides: [] })).get(0)
      expect(text?.outline).toEqual(frame)
      expect(text?.lifted).toBeNull()
      expect(text?.readout?.text).toBe('35.3 x 10.6 mm')

      const base = input({ kind: 'resize', handle: 'se', frame, guides: [] })
      const image = placedChromeViews({ ...base, target: { ...base.target, isImage: true } }).get(0)
      expect(image?.lifted?.layer.width).toBeCloseTo(84 * 100 / 80)
   })

   it('offers an image frame its four corners only', () => {
      const base = input(null)
      expect(placedChromeViews({ ...base, target: { ...base.target, isImage: true } }).get(0)?.handles?.handles).toEqual(IMAGE_FRAME_HANDLES)
   })
})
