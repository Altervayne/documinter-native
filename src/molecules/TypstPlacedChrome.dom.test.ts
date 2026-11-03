// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../contexts/LangContext'
import { TypstPlacedChrome } from './TypstPlacedChrome'
import { FRAME_HANDLES, type FrameHandle } from '../lib/typst/placedTransform'
import type { PlacedChromeView } from '../lib/typst/placedChromeView'
import { paddedRegionBox, REGION_PADDING_PX } from '../lib/typst/svgMetrics'

// The chrome of a stamp 80 x 30 pt turned by -10 degrees, drawn at one pixel per point.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root
let resized: FrameHandle[]
let reset: FrameHandle[]
let turned: number
let endsPressed: string[]

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
   resized = []
   reset = []
   turned = 0
   endsPressed = []
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
})

const FRAME = { centerX: 480, centerY: 125, width: 80, height: 30, rotation: -10 }

function view(extra: Partial<PlacedChromeView>): PlacedChromeView {
   return { lifted: null, handles: null, ring: null, outline: null, guides: [], measure: null, readout: null, pin: null, overlaps: [], ...extra }
}

function render(shown: PlacedChromeView, lang: 'en' | 'fr' = 'en'): void {
   const chrome = createElement(TypstPlacedChrome, {
      view:          shown,
      scale:         1,
      pageWidthPt:   595,
      pageHeightPt:  842,
      rotateTitle:   'Drag to rotate. Shift: 15 deg steps.',
      onResizeStart: handle => resized.push(handle),
      onRotateStart: () => { turned += 1 },
      onLineEndStart: end => { endsPressed.push(end) },
      onHandleReset: handle => reset.push(handle),
   })
   act(() => root.render(createElement(LangProvider, { lang, setLang: () => {}, children: chrome })))
}

function handlesShown(): (string | null)[] {
   return Array.from(container.querySelectorAll('[data-placed-handle]')).map(handle => handle.getAttribute('data-placed-handle'))
}

describe('the chrome of a placed item', () => {
   it('gives a frame eight handles and a rotation handle, turned with the frame', () => {
      render(view({ handles: { frame: FRAME, handles: FRAME_HANDLES, canRotate: true, dashed: false, titles: null, lineEnds: null } }))
      expect(handlesShown()).toEqual(['rotate', ...FRAME_HANDLES])
      const box = container.querySelector('[data-placed-handle="e"]')?.parentElement as HTMLElement
      expect(box.style.transform).toBe('rotate(-10deg)')
      expect(container.querySelector('[data-placed-handle="rotate"]')?.getAttribute('title')).toBe('Drag to rotate. Shift: 15 deg steps.')
   })

   it('names an SVG image with the Vector badge above the box its turned frame spans, in either language', () => {
      const handles = { frame: FRAME, handles: FRAME_HANDLES, canRotate: true, dashed: false, titles: null, lineEnds: null, isVector: true }
      render(view({ handles }))
      const badge = container.querySelector<HTMLElement>('[data-vector-badge]')
      expect(badge?.textContent).toBe('Vector')
      // The turned 80 x 30 frame spans about 85.1 x 43.9 pt about its center.
      const radians = 10 * Math.PI / 180
      const spanWidth = 80 * Math.cos(radians) + 30 * Math.sin(radians)
      const spanHeight = 80 * Math.sin(radians) + 30 * Math.cos(radians)
      expect(parseFloat(badge?.style.left ?? '')).toBeCloseTo(480 - spanWidth / 2 - REGION_PADDING_PX, 5)
      expect(parseFloat(badge?.style.top ?? '')).toBeCloseTo(125 - spanHeight / 2 - REGION_PADDING_PX - 19, 5)
      expect(badge?.className).toContain('pointer-events-none')
      render(view({ handles }), 'fr')
      expect(container.querySelector('[data-vector-badge]')?.textContent).toBe('Vectoriel')
   })

   it('draws no badge on a frame that is not an SVG image', () => {
      render(view({ handles: { frame: FRAME, handles: FRAME_HANDLES, canRotate: true, dashed: false, titles: null, lineEnds: null } }))
      expect(container.querySelector('[data-vector-badge]')).toBeNull()
   })

   it('leaves the rotation handle out of a frame that cannot turn', () => {
      render(view({ handles: { frame: FRAME, handles: FRAME_HANDLES, canRotate: false, dashed: false, titles: null, lineEnds: null } }))
      expect(handlesShown()).toEqual([...FRAME_HANDLES])
   })

   it('says on an image frame what its corners and its sides do', () => {
      render(view({ handles: { frame: FRAME, handles: FRAME_HANDLES, canRotate: true, dashed: false, titles: { corner: 'Corner', side: 'Side' }, lineEnds: null } }))
      const titleOf = (handle: string): string | null | undefined => container.querySelector(`[data-placed-handle="${handle}"]`)?.getAttribute('title')
      expect(['nw', 'ne', 'se', 'sw'].map(titleOf)).toEqual(['Corner', 'Corner', 'Corner', 'Corner'])
      expect(['n', 'e', 's', 'w'].map(titleOf)).toEqual(['Side', 'Side', 'Side', 'Side'])
   })

   it('gives a line a handle on each end, where the ends are on the page, and no frame or rotation handle', () => {
      const line = { centerX: 300, centerY: 200, width: 120, height: 0, rotation: 0 }
      render(view({ handles: { frame: line, handles: [], canRotate: false, dashed: false, titles: null, lineEnds: { start: { x: 240, y: 200 }, end: { x: 360, y: 200 } } } }))
      expect(handlesShown()).toEqual(['line-start', 'line-end'])
      const end = container.querySelector('[data-placed-handle="line-end"]') as HTMLElement
      expect([end.style.left, end.style.top]).toEqual(['360px', '200px'])
      act(() => { end.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })) })
      expect(endsPressed).toEqual(['end'])
   })

   it('draws a picture in a frame of a new shape by its fit', () => {
      render(view({
         lifted: { baseUrl: 'base.png', layerUrl: 'data:image/png;base64,AA', layer: { x: 436, y: 100, width: 88, height: 50 }, rotation: 0, pivot: { x: 480, y: 125 }, fit: 'contain' },
      }))
      const picture = container.querySelector('[data-lifted-part="layer"]') as HTMLElement
      expect(picture.style.objectFit).toBe('contain')
   })

   it('hands a press on a handle to the resize, a double-click to the reset, and the rotation handle to the turn', () => {
      render(view({ handles: { frame: FRAME, handles: FRAME_HANDLES, canRotate: true, dashed: false, titles: null, lineEnds: null } }))
      const east = container.querySelector('[data-placed-handle="e"]') as HTMLElement
      act(() => { east.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })) })
      act(() => { east.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })) })
      act(() => { container.querySelector('[data-placed-handle="rotate"]')?.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })) })
      expect(resized).toEqual(['e'])
      expect(reset).toEqual(['e'])
      expect(turned).toBe(1)
   })

   it('draws the lifted pixels over the page, the readout and the guides', () => {
      render(view({
         lifted:  { baseUrl: 'base.png', layerUrl: 'layer.png', layer: { x: 436, y: 100, width: 88, height: 50 }, rotation: -5, pivot: { x: 480, y: 125 } },
         guides:  [{ orientation: 'vertical', position: 57 }],
         readout: { text: '-15 deg', at: { x: 530, y: 100 }, placement: 'right', across: 0 },
      }))
      const images = Array.from(container.querySelectorAll('img')).map(image => image.getAttribute('src'))
      expect(images).toEqual(['base.png', 'layer.png'])
      const layer = container.querySelectorAll('img')[1] as HTMLElement
      expect(layer.style.transform).toBe('rotate(-5deg)')
      expect(layer.style.transformOrigin).toBe('44px 25px')
      expect(container.textContent).toContain('-15 deg')
   })

   it('draws the carried frame as the selection ring, padded like a region and turned with the frame, over the lifted base', () => {
      render(view({
         lifted: { baseUrl: 'base.png', layerUrl: 'layer.png', layer: { x: 436, y: 100, width: 88, height: 50 }, rotation: 0, pivot: { x: 480, y: 125 } },
         ring:   FRAME,
      }))
      const ring = container.querySelector('[data-placed-ring]') as HTMLElement
      expect(ring).not.toBeNull()
      expect(ring.style.transform).toBe('rotate(-10deg)')
      expect(ring.style.width).toBe(`${80 + 2 * REGION_PADDING_PX}px`)
      expect(ring.style.left).toBe(`${440 - REGION_PADDING_PX}px`)
      const base = container.querySelector('[data-lifted-part="base"]') as HTMLElement
      expect(zIndexOf(ring)).toBeGreaterThan(zIndexOf(base))
   })

   it('draws the dashed frame of a resize on the box the selection ring takes once the page lands', () => {
      // At rest the page rings a frame's box padded by REGION_PADDING_PX (paddedRegionBox); the outline of the frame a
      // resize is about to commit takes that same box, so nothing jumps on release.
      const upright = { centerX: 480, centerY: 125, width: 80, height: 30, rotation: 0 }
      render(view({ outline: upright }))
      const outline = container.querySelector('.border-dashed') as HTMLElement
      const ring = paddedRegionBox({ id: 'seal', page: 0, x: 440, y: 110, width: 80, height: 30 }, 1)
      expect([outline.style.left, outline.style.top, outline.style.width, outline.style.height])
         .toEqual([ring.left, ring.top, ring.width, ring.height].map(value => `${value}px`))
   })

   it('echoes a move of a template\'s item on its other copies: a dashed ring and a lighter readout on each', () => {
      const echo = (centerX: number) => ({
         ring:    { centerX, centerY: 125, width: 80, height: 30, rotation: 0 },
         readout: { text: 'X 4.0  Y 0.5 mm', at: { x: centerX, y: 110 }, placement: 'above' as const, across: 30 },
      })
      render(view({ readout: { text: 'X 4.0  Y 0.5 mm', at: { x: 480, y: 110 }, placement: 'above', across: 30 }, echoes: [echo(200), echo(340)] }))
      const rings = Array.from(container.querySelectorAll<HTMLElement>('[data-placed-echo]'))
      expect(rings.map(ring => ring.style.left)).toEqual([`${160 - REGION_PADDING_PX}px`, `${300 - REGION_PADDING_PX}px`])
      expect(Array.from(container.querySelectorAll('.placed-echo-readout')).map(readout => readout.textContent)).toEqual(['X 4.0  Y 0.5 mm', 'X 4.0  Y 0.5 mm'])
   })
})

/** The z-index a Tailwind arbitrary class gives an element. */
function zIndexOf(element: HTMLElement): number {
   const match = /(?:^|\s)z-\[(\d+)\]/.exec(element.className)
   return match === null ? 0 : Number(match[1])
}
