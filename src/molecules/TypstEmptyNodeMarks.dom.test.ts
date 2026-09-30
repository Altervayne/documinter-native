// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../contexts/LangContext'
import { TypstEmptyNodeMarks } from './TypstEmptyNodeMarks'
import type { EmptyNodeMark } from '../lib/typst/emptyNodeMarks'

// An A4 page drawn 760 px wide, as the canvas draws it at its widest, holding an image with no file in its header
// band and one in its footer band, boxed where the compile boxes them: 0.005 pt under the paper's top edge, and
// 0.005 pt over its bottom edge.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const PAGE = { widthPt: 595.2756, heightPt: 841.8898 }
const SCALE = 760 / PAGE.widthPt

function imageMark(nodeId: string, y: number): EmptyNodeMark {
   return { nodeId, kind: 'image', choosesFile: true, opensEditor: true, region: { id: nodeId, page: 0, x: 56.69, y, width: 481.89, height: 39.68 } }
}

const MARKS = [imageMark('header-image', 0.005), imageMark('footer-image', PAGE.heightPt - 0.005 - 39.68)]

let container: HTMLDivElement
let root: Root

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

function placeholderBox(nodeId: string): { top: number; bottom: number } {
   const style = container.querySelector<HTMLElement>(`[data-empty-node="${nodeId}"]`)?.style
   const top = Number.parseFloat(style?.top ?? 'NaN')
   return { top, bottom: top + Number.parseFloat(style?.height ?? 'NaN') }
}

describe('the placeholder of an empty image in a band', () => {
   it('is never drawn past the paper, at the top or at the bottom', () => {
      const marks = createElement(TypstEmptyNodeMarks, { marks: MARKS, scale: SCALE, pageWidthPt: PAGE.widthPt, pageHeightPt: PAGE.heightPt })
      act(() => root.render(createElement(LangProvider, { lang: 'en', setLang: () => {}, children: marks })))
      expect(placeholderBox('header-image').top).toBeGreaterThanOrEqual(0)
      expect(placeholderBox('footer-image').bottom).toBeLessThanOrEqual(PAGE.heightPt * SCALE)
   })
})
