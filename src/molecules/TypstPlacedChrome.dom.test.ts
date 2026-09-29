// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { TypstPlacedChrome } from './TypstPlacedChrome'
import { FRAME_HANDLES, type FrameHandle } from '../lib/typst/placedTransform'
import type { PlacedChromeView } from '../lib/typst/placedChromeView'
import { REGION_PADDING_PX } from '../lib/typst/svgMetrics'

// The chrome of a stamp 80 x 30 pt turned by -10 degrees, drawn at one pixel per point.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root
let resized: FrameHandle[]
let reset: FrameHandle[]
let turned: number

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
   resized = []
   reset = []
   turned = 0
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
})

const FRAME = { centerX: 480, centerY: 125, width: 80, height: 30, rotation: -10 }

function view(extra: Partial<PlacedChromeView>): PlacedChromeView {
   return { lifted: null, handles: null, ring: null, outline: null, guides: [], measure: null, readout: null, pin: null, overlaps: [], ...extra }
}

function render(shown: PlacedChromeView): void {
   act(() => root.render(createElement(TypstPlacedChrome, {
      view:          shown,
      scale:         1,
      pageWidthPt:   595,
      pageHeightPt:  842,
      rotateTitle:   'Drag to rotate. Shift: 15 deg steps.',
      onResizeStart: handle => resized.push(handle),
      onRotateStart: () => { turned += 1 },
      onHandleReset: handle => reset.push(handle),
   })))
}

function handlesShown(): (string | null)[] {
   return Array.from(container.querySelectorAll('[data-placed-handle]')).map(handle => handle.getAttribute('data-placed-handle'))
}

describe('the chrome of a placed item', () => {
   it('gives a frame eight handles and a rotation handle, turned with the frame', () => {
      render(view({ handles: { frame: FRAME, handles: FRAME_HANDLES, canRotate: true, dashed: false, titles: null } }))
      expect(handlesShown()).toEqual(['rotate', ...FRAME_HANDLES])
      const box = container.querySelector('[data-placed-handle="e"]')?.parentElement as HTMLElement
      expect(box.style.transform).toBe('rotate(-10deg)')
      expect(container.querySelector('[data-placed-handle="rotate"]')?.getAttribute('title')).toBe('Drag to rotate. Shift: 15 deg steps.')
   })

   it('leaves the rotation handle out of a frame that cannot turn', () => {
      render(view({ handles: { frame: FRAME, handles: FRAME_HANDLES, canRotate: false, dashed: false, titles: null } }))
      expect(handlesShown()).toEqual([...FRAME_HANDLES])
   })

   it('says on an image frame what its corners and its sides do', () => {
      render(view({ handles: { frame: FRAME, handles: FRAME_HANDLES, canRotate: true, dashed: false, titles: { corner: 'Corner', side: 'Side' } } }))
      const titleOf = (handle: string): string | null | undefined => container.querySelector(`[data-placed-handle="${handle}"]`)?.getAttribute('title')
      expect(['nw', 'ne', 'se', 'sw'].map(titleOf)).toEqual(['Corner', 'Corner', 'Corner', 'Corner'])
      expect(['n', 'e', 's', 'w'].map(titleOf)).toEqual(['Side', 'Side', 'Side', 'Side'])
   })

   it('draws a picture in a frame of a new shape by its fit', () => {
      render(view({
         lifted: { baseUrl: 'base.png', layerUrl: 'data:image/png;base64,AA', layer: { x: 436, y: 100, width: 88, height: 50 }, rotation: 0, pivot: { x: 480, y: 125 }, fit: 'contain' },
      }))
      const picture = container.querySelector('[data-lifted-part="layer"]') as HTMLElement
      expect(picture.style.objectFit).toBe('contain')
   })

   it('hands a press on a handle to the resize, a double-click to the reset, and the rotation handle to the turn', () => {
      render(view({ handles: { frame: FRAME, handles: FRAME_HANDLES, canRotate: true, dashed: false, titles: null } }))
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
         readout: { text: '-15 deg', at: { x: 530, y: 100 }, placement: 'right' },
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
})

/** The z-index a Tailwind arbitrary class gives an element. */
function zIndexOf(element: HTMLElement): number {
   const match = /(?:^|\s)z-\[(\d+)\]/.exec(element.className)
   return match === null ? 0 : Number(match[1])
}
