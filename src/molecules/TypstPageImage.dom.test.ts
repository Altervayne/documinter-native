// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { TypstPageImage } from './TypstPageImage'
import type { TypstPageDescriptor } from '../lib/typst/compilePreview'
import type { PageLoadScheduler } from '../lib/typst/pageLoadScheduler'

// A page 600 pt wide whose image decodes only when the test says so, every page in view, and URLs that read
// `<hash>/<density x 1000>.png`.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const nearLoads: PageLoadScheduler = {
   attach:     () => {},
   detach:     () => {},
   watch:      (_element, onProximityChange) => {
      onProximityChange(true)
      return () => {}
   },
   loadNow:    load => {
      void load()
   },
   loadAtIdle: load => {
      void load()
      return () => {}
   },
}

let container: HTMLDivElement
let root: Root
let requested: string[]
let decodes: Map<string, () => void>
let shown: string[]

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   Object.assign(window, { __TAURI_INTERNALS__: { convertFileSrc: (path: string) => path } })
   requested = []
   decodes = new Map()
   shown = []
   // jsdom has no decode.
   Object.defineProperty(HTMLImageElement.prototype, 'decode', {
      configurable: true,
      value:        function (this: HTMLImageElement): Promise<void> {
         const source = this.getAttribute('src') ?? ''
         requested.push(source)
         return new Promise<void>(resolve => decodes.set(source, resolve))
      },
   })
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   Reflect.deleteProperty(HTMLImageElement.prototype, 'decode')
   Object.assign(window, { devicePixelRatio: 1 })
})

function page(hash: string): TypstPageDescriptor {
   return { hash, widthPt: 600, heightPt: 800 }
}

function renderImage(hash: string, renderedWidthPx: number): void {
   act(() => root.render(createElement(TypstPageImage, {
      page:            page(hash),
      pageIndex:       0,
      renderedWidthPx,
      docTheme:        'light',
      pageLoads:       nearLoads,
      onShown:         (shownHash: string) => shown.push(shownHash),
   })))
}

async function decode(source: string): Promise<void> {
   const resolve = decodes.get(source)
   if (resolve === undefined) throw new Error(`no decode pending for ${source}`)
   await act(async () => resolve())
}

function shownSource(): string | null {
   return container.querySelector('img')?.getAttribute('src') ?? null
}

function hasCatchUpDot(): boolean {
   return container.querySelector('span[aria-hidden="true"]') !== null
}

describe('the page image swap', () => {
   it('keeps the old image until the new one has decoded', async () => {
      renderImage('a', 600)
      await decode('a/1000.png')
      expect(shownSource()).toBe('a/1000.png')

      renderImage('b', 600)
      expect(requested).toEqual(['a/1000.png', 'b/1000.png'])
      expect(shownSource()).toBe('a/1000.png')
      expect(hasCatchUpDot()).toBe(true)

      await decode('b/1000.png')
      expect(shownSource()).toBe('b/1000.png')
      expect(container.querySelectorAll('img')).toHaveLength(1)
      expect(hasCatchUpDot()).toBe(false)
      expect(shown).toEqual(['a', 'b'])
   })

   it('never lets an older load replace a newer image', async () => {
      renderImage('a', 600)
      renderImage('b', 600)
      await decode('b/1000.png')
      await decode('a/1000.png')
      expect(shownSource()).toBe('b/1000.png')
   })
})

describe('the density a page image is asked at', () => {
   it('follows the device pixel ratio', async () => {
      Object.assign(window, { devicePixelRatio: 2 })
      renderImage('a', 600)
      expect(requested).toEqual(['a/2000.png'])
   })

   it('sharpens on a zoom in, asks nothing on a zoom out, and gives a new hash the density the screen shows', async () => {
      renderImage('a', 600)
      await decode('a/1000.png')

      renderImage('a', 1200)
      expect(requested.at(-1)).toBe('a/2000.png')
      await decode('a/2000.png')

      renderImage('a', 900)
      expect(requested).toHaveLength(2)

      renderImage('b', 900)
      expect(requested.at(-1)).toBe('b/1500.png')
   })
})
