import { describe, it, expect } from 'vitest'

import { placedCanvasTarget } from './placedCanvasTarget'
import { placedChromeViews, resizedLayer, type PlacedChromeInput, type PlacedGestureState } from './placedChromeView'
import { FRAME_HANDLES } from './placedTransform'
import { placedLayoutBox } from './placedGeometry'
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
      mode:          'content',
      isInner:       false,
      words:         {
         anchorChip: 'Anchor: {name}', offsetsReadout: 'X {x}  Y {y} {unit}', gapReadout: '{length}', sizeReadout: '{size}',
         pictureReadout: '{size}, picture', angleReadout: '{angle} deg', imageCornerHandle: 'Corner', imageSideHandle: 'Side',
         lengthFormat: { unit: 'mm', decimalSeparator: '.', inchSymbol: 'in' },
      },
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
      expect(view?.handles?.handles).toEqual(FRAME_HANDLES)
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

   it('draws a resized text frame dashed with its size, and scales an image frame\'s pixels while its shape holds', () => {
      const frame = { centerX: 490, centerY: 125, width: 100, height: 30, rotation: 0 }
      const text = placedChromeViews(input({ kind: 'resize', handle: 'e', frame, guides: [], followsPicture: false })).get(0)
      expect(text?.outline).toEqual(frame)
      expect(text?.lifted).toBeNull()
      expect(text?.readout?.text).toBe('35.3 x 10.6 mm')

      const even = { ...frame, height: 37.5 }
      const base = input({ kind: 'resize', handle: 'se', frame: even, guides: [], followsPicture: true })
      const image = placedChromeViews({ ...base, target: { ...base.target, isImage: true } }).get(0)
      expect(image?.lifted?.layer.width).toBeCloseTo(84 * 100 / 80)
      expect(image?.lifted?.layer.height).toBeCloseTo(34 * 100 / 80)
      expect(image?.lifted?.fit).toBeUndefined()
      expect(image?.outline).toEqual(even)
      expect(image?.readout?.text).toBe('35.3 x 13.2 mm, picture')
   })

   it('outlines a bordered frame on the box the compile will give it, the outer half of its border included', () => {
      const base = input(null)
      const bordered: PlacedNode = { ...base.target.drawn, width: { unit: 'pt', value: 80 }, frame: { stroke: { widthPt: 2, color: '#000000' } } }
      const target = { ...base.target, drawn: bordered }
      const frame = { centerX: 490, centerY: 125, width: 100, height: 30, rotation: 0 }
      const resized = placedChromeViews({ ...base, target, gesture: { kind: 'resize', handle: 'e', frame, guides: [], followsPicture: false } }).get(0)
      const ringBox = { centerX: 490, centerY: 125, width: 102, height: 32, rotation: 0 }
      expect(resized?.outline).toEqual(ringBox)
      // The compile boxes the committed frame with its border's outer half, and the layout frame is read back off it.
      const committed: ClickRegion = { id: 'seal', page: 0, x: 439, y: 109, width: 102, height: 32 }
      expect(placedLayoutBox({ ...bordered, width: { unit: 'pt', value: 100 }, height: { unit: 'pt', value: 30 } }, committed)).toEqual(frame)

      const moved = placedChromeViews({ ...base, target, gesture: { kind: 'move', shift: { x: 0, y: 0 }, dropPage: 0, dropRect: { x: 440, y: 110, width: 100, height: 30 }, guides: [], wouldAnchor: 'totals' } }).get(0)
      expect(moved?.ring).toEqual(ringBox)
      const turned = { ...frame, rotation: 12 }
      expect(placedChromeViews({ ...base, target, gesture: { kind: 'resize', handle: 'e', frame: turned, guides: [], followsPicture: false } }).get(0)?.outline).toEqual(turned)
   })

   it('draws the picture by its fit inside the padding while a side reshapes an image frame, turned with it', () => {
      const document = invoice()
      const picture: PlacedNode = {
         kind: 'placed', id: 'seal', dx: { unit: 'mm', value: -5 }, dy: { unit: 'mm', value: 2 }, height: { unit: 'pt', value: 30 },
         frame: { inset: { unit: 'pt', value: 4 } }, body: [{ kind: 'block', id: 'seal-picture', type: 'image', asset: 'k'.repeat(32) }],
      }
      const drawnDocument = { ...document, assets: { ['k'.repeat(32)]: { src: 'data:image/png;base64,AA' } }, flow: document.flow.map(node => (node.id === 'seal' ? picture : node)) }
      const frame = { centerX: 490, centerY: 125, width: 100, height: 30, rotation: 12 }
      const base = input({ kind: 'resize', handle: 'e', frame, guides: [], followsPicture: false })
      for (const imageFit of ['cover', 'contain', 'stretch'] as const) {
         const view = placedChromeViews({ ...base, drawnDocument, target: { ...base.target, drawn: picture, isImage: true, imageFit } }).get(0)
         expect(view?.lifted).toMatchObject({
            baseUrl: 'base', layerUrl: 'data:image/png;base64,AA', fit: imageFit, rotation: 12, pivot: { x: 490, y: 125 },
            layer: { x: 444, y: 114, width: 92, height: 22 },
         })
         expect(view?.outline).toEqual(frame)
      }
      const noFile = { ...picture, body: [{ kind: 'block', id: 'seal-picture', type: 'image' } as const] }
      expect(placedChromeViews({ ...base, drawnDocument, target: { ...base.target, drawn: noFile, isImage: true } }).get(0)?.lifted).toBeNull()
   })

   it('scales pixels only while the shape holds, and never for a text frame', () => {
      const start = { centerX: 480, centerY: 125, width: 80, height: 30, rotation: 20 }
      const layer = { x: 430, y: 100, width: 100, height: 50 }
      const wider = { ...start, width: 100 }
      expect(resizedLayer(layer, start, wider, true)).toBeNull()
      expect(resizedLayer(layer, start, { ...wider, height: 37.5 }, true)?.width).toBeCloseTo(125)
      expect(resizedLayer(layer, start, { ...wider, height: 37.5 }, false)).toBeNull()
   })

   it('offers an image frame all eight handles, saying what its corners and its sides do', () => {
      const base = input(null)
      const handles = placedChromeViews({ ...base, target: { ...base.target, isImage: true } }).get(0)?.handles
      expect(handles?.handles).toEqual(FRAME_HANDLES)
      expect(handles?.titles).toEqual({ corner: 'Corner', side: 'Side' })
      expect(placedChromeViews(base).get(0)?.handles?.titles).toBeNull()
   })
})

describe('the chrome of a line', () => {
   // A rule 100 pt long from (60, 120), drawn with a 1 pt stroke: its box is its frame with the stroke's half around.
   const rule: PlacedNode = {
      kind: 'placed', id: 'rule', align: 'top-left', dx: { unit: 'pt', value: 60 }, dy: { unit: 'pt', value: 120 }, width: { unit: 'pt', value: 100 },
      layer: 'background', frame: { stroke: { widthPt: 1, color: '#7d8a9c' } }, shape: { kind: 'line' }, body: [],
   }
   const regions = [region('rule', 0, 59.5, 119.5, 101, 1)]

   function lineInput(gesture: PlacedGestureState | null): PlacedChromeInput {
      const document: TypstDocument = { ...invoice(), masters: [{ ...invoice().masters[0], items: [rule] }] }
      const target = placedCanvasTarget(document, document, 'rule', null, regions, 'template')
      if (target === null) throw new Error('the rule is a target')
      return { ...input(gesture, null), drawnDocument: document, target, regions, mode: 'template' }
   }

   it('has a handle on each end, and neither the frame\'s handles nor the rotation handle', () => {
      const handles = placedChromeViews(lineInput(null)).get(0)?.handles
      expect(handles?.handles).toEqual([])
      expect(handles?.canRotate).toBe(false)
      expect(handles?.lineEnds).toEqual({ start: { x: 60, y: 120 }, end: { x: 160, y: 120 } })
      expect(placedChromeViews({ ...lineInput(null), canResize: false }).get(0)?.handles?.lineEnds).toBeNull()
   })

   it('draws an end being dragged as the line\'s new frame, dashed, and the end\'s position', () => {
      const ends = { start: { x: 60, y: 120 }, end: { x: 160, y: 220 } }
      const view = placedChromeViews(lineInput({ kind: 'lineEnd', end: 'end', ends, guides: [] })).get(0)
      expect(view?.outline?.rotation).toBe(45)
      expect(view?.outline?.width).toBeCloseTo(Math.hypot(100, 100))
      expect(view?.handles?.lineEnds?.end.x).toBeCloseTo(160)
      expect(view?.readout?.at).toEqual({ x: 160, y: 220 })
   })
})
