// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { TypstTemplateThumbnail } from './TypstTemplateThumbnail'
import { PNG_DATA_URL } from '../lib/typst/model/fixtures'

// A template's page one is drawn from the image it was stored with, whatever its resolution: a thumbnail saved at 240 px
// and one saved at 480 px both fill the same CSS box, the larger one only sharper.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root

function draw(thumbnail: string | undefined, boxWidth: number, boxHeight: number, isLarge = false): HTMLElement {
   act(() => {
      root.render(createElement(TypstTemplateThumbnail, { thumbnail, paper: 'a4', landscape: false, boxWidth, boxHeight, isLarge }))
   })
   return container.firstElementChild as HTMLElement
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
})

describe('TypstTemplateThumbnail', () => {
   it('draws the Templates page card\'s page in its 132 by 160 box from the stored image', () => {
      const page = draw(PNG_DATA_URL, 132, 160, true)
      expect(page.dataset.templateThumbnail).toBe('page')
      expect(page.getAttribute('src')).toBe(PNG_DATA_URL)
      expect(parseFloat(page.style.height)).toBeCloseTo(160, 0)
      expect(parseFloat(page.style.width)).toBeLessThanOrEqual(132)
   })

   it('draws an older, smaller stored image the same way', () => {
      const older = 'data:image/png;base64,iVBORw0KGgo='
      const page = draw(older, 132, 160, true)
      expect(page.getAttribute('src')).toBe(older)
      expect(parseFloat(page.style.height)).toBeCloseTo(160, 0)
   })

   it('keeps the dock chip\'s 40 by 52 box', () => {
      const page = draw(PNG_DATA_URL, 40, 52)
      expect(parseFloat(page.style.height)).toBeLessThanOrEqual(52)
      expect(parseFloat(page.style.width)).toBeLessThanOrEqual(40)
      expect(page.className).not.toContain('shadow-md')
   })

   it('draws the dashed outline when there is no image', () => {
      expect(draw(undefined, 132, 160).dataset.templateThumbnail).toBe('outline')
   })
})
