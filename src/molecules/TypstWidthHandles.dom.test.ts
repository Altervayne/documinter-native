// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../contexts/LangContext'
import { TypstWidthHandles } from './TypstWidthHandles'
import type { ClickRegion } from '../lib/typst/compilePreview'
import type { HorizontalSide } from '../lib/typst/model/placedAnchors'
import type { PageRect } from '../lib/typst/pageContentArea'

// The width handles of a leaf in a 400 pt container starting 100 pt from the page edge, at one pixel per point.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root
let commits: { percent: number; outline: PageRect }[]

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   HTMLElement.prototype.setPointerCapture = () => {}
   HTMLElement.prototype.releasePointerCapture = () => {}
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
   commits = []
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
})

const REGIONS: Record<HorizontalSide, ClickRegion> = {
   left:   { id: 'leaf', page: 0, x: 100, y: 50, width: 200, height: 20, containerWidth: 400 },
   right:  { id: 'leaf', page: 0, x: 300, y: 50, width: 200, height: 20, containerWidth: 400 },
   center: { id: 'leaf', page: 0, x: 200, y: 50, width: 200, height: 20, containerWidth: 400 },
}

function renderHandles(side: HorizontalSide): void {
   const handles = createElement(TypstWidthHandles, {
      region:       REGIONS[side],
      side,
      widthPercent: 50,
      scalesHeight: false,
      scale:        1,
      snapBoxes:    [],
      snapping:     true,
      onCommit:     (percent, outline) => commits.push({ percent, outline }),
   })
   act(() => root.render(createElement(LangProvider, { lang: 'en', setLang: () => {}, children: handles })))
}

function handleSides(): (string | null)[] {
   return Array.from(container.querySelectorAll('[data-width-handle]')).map(handle => handle.getAttribute('data-width-handle'))
}

function pointer(type: string, target: Element, clientX: number, altKey = false): void {
   act(() => { target.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX, altKey })) })
}

function handle(side: string): Element {
   const element = container.querySelector(`[data-width-handle="${side}"]`)
   if (element === null) throw new Error(`no ${side} handle`)
   return element
}

describe('the width handles of a flow leaf', () => {
   it('shows only the handle on the edge that follows the width', () => {
      renderHandles('left')
      expect(handleSides()).toEqual(['east'])
      renderHandles('right')
      expect(handleSides()).toEqual(['west'])
      renderHandles('center')
      expect(handleSides()).toEqual(['west', 'east'])
   })

   it('keeps the dragged edge under the pointer and commits once on release, with its outline', () => {
      renderHandles('left')
      const east = handle('east')
      pointer('pointerdown', east, 300)
      pointer('pointermove', east, 382, true)
      expect(container.textContent).toContain('71%, 100.2 mm')
      pointer('pointerup', east, 382, true)
      expect(commits).toEqual([{ percent: 71, outline: { x: 100, y: 50, width: 284, height: 20 } }])
   })

   it('snaps to the common fractions', () => {
      renderHandles('right')
      const west = handle('west')
      pointer('pointerdown', west, 300)
      pointer('pointermove', west, 204)
      pointer('pointerup', west, 204)
      expect(commits).toEqual([{ percent: 75, outline: { x: 200, y: 50, width: 300, height: 20 } }])
   })

   it('moves both edges of a centered leaf', () => {
      renderHandles('center')
      const east = handle('east')
      pointer('pointerdown', east, 400)
      pointer('pointermove', east, 450)
      pointer('pointerup', east, 450)
      expect(commits).toEqual([{ percent: 75, outline: { x: 150, y: 50, width: 300, height: 20 } }])
   })

   it('commits nothing when Escape cancels the drag or the width is unchanged', () => {
      renderHandles('left')
      const east = handle('east')
      pointer('pointerdown', east, 300)
      pointer('pointermove', east, 350, true)
      act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })) })
      pointer('pointerup', east, 350, true)
      pointer('pointerdown', east, 300)
      pointer('pointerup', east, 300)
      expect(commits).toEqual([])
   })
})
