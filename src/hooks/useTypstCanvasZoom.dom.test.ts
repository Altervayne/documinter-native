// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { useTypstCanvasZoom, type TypstCanvasZoom } from './useTypstCanvasZoom'
import type { CanvasZoom } from '../lib/typst/canvasZoom'

// Ctrl+wheel and a touchpad pinch on the page: a native listener that keeps the webview from scrolling or zooming,
// and one zoom change per animation frame however many wheel events arrive in it.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const A4 = { widthPt: 595.28, heightPt: 841.89 }
const LANDSCAPE = { widthPt: 841.89, heightPt: 595.28 }

let container: HTMLDivElement
let root: Root
let view: TypstCanvasZoom
let frames: FrameRequestCallback[] = []

// The scrolling canvas, made outside React as the hook only reads it through its ref.
let canvas: HTMLDivElement
const scrollRef = { get current(): HTMLDivElement | null { return canvas } }

function Probe({ zoom, onZoom }: { zoom: CanvasZoom; onZoom: (zoom: CanvasZoom) => void }) {
   const current = useTypstCanvasZoom({ documentKey: 'tab', scrollRef, zoom, onZoom, pages: [A4, LANDSCAPE] })
   useEffect(() => { view = current })
   return null
}

function render(zoom: CanvasZoom, onZoom: (zoom: CanvasZoom) => void): HTMLElement {
   act(() => root.render(createElement(Probe, { zoom, onZoom })))
   return canvas
}

function wheel(canvas: HTMLElement, deltaY: number, ctrlKey = true): WheelEvent {
   const event = new WheelEvent('wheel', { deltaY, ctrlKey, bubbles: true, cancelable: true, clientX: 10, clientY: 10 })
   canvas.dispatchEvent(event)
   return event
}

function runFrames(): void {
   const pending = frames
   frames = []
   act(() => { for (const frame of pending) frame(0) })
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   frames = []
   vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => frames.push(callback))
   vi.stubGlobal('cancelAnimationFrame', () => {})
   container = document.createElement('div')
   canvas = document.createElement('div')
   document.body.append(container, canvas)
   root = createRoot(container)
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   canvas.remove()
   vi.unstubAllGlobals()
})

describe('Ctrl+wheel on the page', () => {
   it('keeps the webview from scrolling or zooming, and zooms once per frame from the shown percent', () => {
      const onZoom = vi.fn()
      const canvas = render({ kind: 'percent', percent: 100 }, onZoom)
      const events = [wheel(canvas, -10), wheel(canvas, -10), wheel(canvas, -10)]
      expect(events.every(event => event.defaultPrevented)).toBe(true)
      expect(onZoom).not.toHaveBeenCalled()
      runFrames()
      expect(onZoom).toHaveBeenCalledOnce()
      const zoom = onZoom.mock.calls[0][0] as CanvasZoom
      expect(zoom.kind === 'percent' ? zoom.percent : null).toBeCloseTo(100 * Math.exp(0.3), 6)
   })

   it('leaves a plain wheel to scroll the page', () => {
      const onZoom = vi.fn()
      const canvas = render({ kind: 'percent', percent: 100 }, onZoom)
      expect(wheel(canvas, -100, false).defaultPrevented).toBe(false)
      runFrames()
      expect(onZoom).not.toHaveBeenCalled()
   })

   it('stops at 300%', () => {
      const onZoom = vi.fn()
      const canvas = render({ kind: 'percent', percent: 300 }, onZoom)
      wheel(canvas, -100)
      runFrames()
      expect(onZoom).not.toHaveBeenCalled()
   })
})

describe('the percent the toolbar reads', () => {
   it('is the zoom percent, and each page is given its width at it', () => {
      render({ kind: 'percent', percent: 200 }, () => {})
      expect(view.shownPercent).toBe(200)
      expect(view.widthOf(A4)).toBeCloseTo(1587.41, 2)
      // The column holds the widest page, a landscape one here.
      expect(view.columnMinWidth).toBeCloseTo(2245.04, 2)
   })

   it('leaves the width to CSS at fit width', () => {
      render({ kind: 'fitWidth' }, () => {})
      expect(view.widthOf(A4)).toBeUndefined()
      expect(view.columnMinWidth).toBeUndefined()
   })
})
