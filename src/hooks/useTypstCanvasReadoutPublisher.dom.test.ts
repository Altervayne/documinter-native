// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement, createRef, Profiler, useEffect, useState, type RefObject } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { useTypstCanvasReadoutPublisher } from './useTypstCanvasReadoutPublisher'
import { LangProvider } from '../contexts/LangContext'
import { LengthUnitContext } from '../contexts/LengthUnitContext'
import { TypstEditingProvider, type TypstEditing } from '../contexts/TypstEditingContext'
import { createCanvasReadoutStore } from '../lib/typst/canvasReadout'
import { buildTypstFixture } from '../lib/typst/model/fixtures'
import { PT_PER_MM } from '../lib/typst/pageContentArea'
import { translations } from '../lib/i18n'
import { TypstFooterBar } from '../organisms/TypstFooterBar'
import type { ClickRegion, OrientedFrame } from '../lib/typst/compilePreview'

// The footer follows a placed item's drag without the app shell rendering: the page publishes each frame into the
// tab's readout store, and only the footer subscribes. A frame that changes nothing renders nothing. The host stands
// in for App: it holds the editing seam, whose App-state route (noteCanvasFacts) would render it, and renders once.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const A4 = { widthPt: 210 * PT_PER_MM, heightPt: 297 * PT_PER_MM }
const REGIONS: ClickRegion[] = [{ id: 'placed', page: 0, x: 35 * PT_PER_MM, y: 100 * PT_PER_MM, width: 60 * PT_PER_MM, height: 40 * PT_PER_MM }]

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

// What rendered: the host's commits, counted from an effect, and the footer's, from its profiler.
const counts = { host: 0, footer: 0 }

function countFooterRender(): void {
   counts.footer += 1
}

/** The ring of the item carried to `xMm` from the left edge. */
function ringAt(xMm: number): OrientedFrame {
   return { centerX: (xMm + 30) * PT_PER_MM, centerY: 120 * PT_PER_MM, width: 60 * PT_PER_MM, height: 40 * PT_PER_MM, rotation: 0 }
}

let carry: (frame: OrientedFrame) => void = () => {}
// Made once per test, outside the harness's render.
let scrollRef: RefObject<HTMLDivElement | null>
let renderHostAgain: () => void = () => {}

/** The page: a drag frame is page state, published on each render. */
function Page() {
   const [frame, setFrame] = useState<OrientedFrame | null>(null)
   useEffect(() => { carry = setFrame }, [])
   const document = buildTypstFixture()
   useTypstCanvasReadoutPublisher({
      scrollRef,
      drawnDocument: document,
      pages:         [A4],
      regions:       REGIONS,
      pageMasters:   [document.masters[0]],
      mode:          'content',
      movingFrames:  frame === null ? new Map() : new Map([[0, frame]]),
      zoomPercent:   100,
      isSettling:    frame !== null,
   })
   return createElement('div', { ref: scrollRef })
}

function renderHost(): void {
   scrollRef = createRef<HTMLDivElement>()
   counts.host = 0
   counts.footer = 0
   const editing = {
      document:     buildTypstFixture(),
      selectedId:   'placed',
      selectedPage: 0,
      selectedCopy: null,
      readout:      createCanvasReadoutStore(),
      pen:          'off',
      noteCanvasFacts: () => renderHostAgain(),
   } as unknown as TypstEditing
   function Host() {
      const [, setTick] = useState(0)
      useEffect(() => {
         counts.host += 1
         renderHostAgain = () => setTick(tick => tick + 1)
      })
      const footer = createElement(Profiler, { id: 'footer', onRender: countFooterRender }, createElement(TypstFooterBar))
      return createElement(TypstEditingProvider, { value: editing, children: [createElement(Page, { key: 'page' }), createElement('div', { key: 'footer' }, footer)] })
   }
   const withUnit = createElement(LengthUnitContext.Provider, { value: { unit: 'mm', setUnit: () => {} } }, createElement(Host))
   act(() => root.render(createElement(LangProvider, { lang: 'en', setLang: () => {}, children: withUnit })))
}

function shownX(): string | undefined {
   return container.querySelector<HTMLInputElement>(`input[aria-label="${translations.en.typstFooterXTitle}"]`)?.value
}

describe('useTypstCanvasReadoutPublisher', () => {
   it('renders the footer per drag frame and the host once', () => {
      renderHost()
      expect(counts.host).toBe(1)
      expect(shownX()).toBe('35')
      const footerBefore = counts.footer
      for (let step = 1; step <= 20; step += 1) {
         act(() => carry(ringAt(35 + step)))
      }
      expect(shownX()).toBe('55')
      expect(counts.host).toBe(1)
      expect(counts.footer - footerBefore).toBe(20)
   })

   it('renders nothing for a frame that changes nothing', () => {
      renderHost()
      act(() => carry(ringAt(40)))
      const footerBefore = counts.footer
      act(() => carry(ringAt(40)))
      act(() => carry(ringAt(40)))
      expect(counts.footer).toBe(footerBefore)
      expect(counts.host).toBe(1)
   })
})
