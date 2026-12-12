// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { TypstPageImage } from './TypstPageImage'
import { prefetchPageImage } from '../lib/typst/pageImage'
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

describe('an image that came with the compile', () => {
   let revoked: string[]

   beforeEach(() => {
      revoked = []
      Object.assign(URL, {
         createObjectURL: () => 'blob:priority',
         revokeObjectURL: (url: string) => revoked.push(url),
      })
   })

   afterEach(() => {
      Reflect.deleteProperty(URL, 'createObjectURL')
      Reflect.deleteProperty(URL, 'revokeObjectURL')
   })

   it('starts decoding before the page renders, is taken with no request of its URL, and lands after the old one', async () => {
      renderImage('a', 600)
      await decode('a/1000.png')

      prefetchPageImage('b', 1, new Uint8Array([137, 80, 78, 71]))
      expect(requested).toEqual(['a/1000.png', 'blob:priority'])

      renderImage('b', 600)
      expect(requested).toEqual(['a/1000.png', 'blob:priority'])
      expect(shownSource()).toBe('a/1000.png')
      expect(hasCatchUpDot()).toBe(true)

      await decode('blob:priority')
      expect(shownSource()).toBe('blob:priority')
      expect(container.querySelectorAll('img')).toHaveLength(1)
      expect(shown).toEqual(['a', 'b'])
      expect(revoked).toEqual(['blob:priority'])
   })

   it('is left alone by a page asking another density, which fetches its own', () => {
      prefetchPageImage('c', 2, new Uint8Array([137, 80, 78, 71]))
      renderImage('c', 600)
      expect(requested).toEqual(['blob:priority', 'c/1000.png'])
   })
})

describe('latest wins', () => {
   let revoked: string[]
   let created: number

   beforeEach(() => {
      revoked = []
      created = 0
      Object.assign(URL, {
         createObjectURL: () => `blob:${++created}`,
         revokeObjectURL: (url: string) => revoked.push(url),
      })
   })

   afterEach(() => {
      Reflect.deleteProperty(URL, 'createObjectURL')
      Reflect.deleteProperty(URL, 'revokeObjectURL')
   })

   it('decodes and shows only the newest of three quick hashes, keeping the first image until then', async () => {
      renderImage('a', 600)
      await decode('a/1000.png')

      renderImage('b', 600)
      renderImage('c', 600)
      renderImage('d', 600)
      expect(shownSource()).toBe('a/1000.png')
      expect(hasCatchUpDot()).toBe(true)

      // The stale ones finish late and are ignored.
      await act(async () => decodes.get('b/1000.png')?.())
      await act(async () => decodes.get('c/1000.png')?.())
      expect(shownSource()).toBe('a/1000.png')

      await decode('d/1000.png')
      expect(shownSource()).toBe('d/1000.png')
      expect(shown).toEqual(['a', 'd'])
      expect(container.querySelectorAll('img')).toHaveLength(1)
   })

   it('ends the request of a stale load', async () => {
      renderImage('a', 600)
      const stale = new Set<string | null>()
      const original = HTMLImageElement.prototype.removeAttribute
      HTMLImageElement.prototype.removeAttribute = function (this: HTMLImageElement, name: string): void {
         if (name === 'src') stale.add(this.getAttribute('src'))
         original.call(this, name)
      }
      try {
         renderImage('b', 600)
      } finally {
         HTMLImageElement.prototype.removeAttribute = original
      }
      expect([...stale]).toEqual(['a/1000.png'])
   })

   it('does not decode a prefetched image that a newer one for its page replaced, and revokes its Blob URL', async () => {
      prefetchPageImage('b', 1, new Uint8Array([137, 80, 78, 71]), 0)
      prefetchPageImage('c', 1, new Uint8Array([137, 80, 78, 71]), 0)
      expect(revoked).toEqual(['blob:1'])

      renderImage('c', 600)
      expect(requested).toEqual(['blob:1', 'blob:2'])
      await decode('blob:2')
      expect(shownSource()).toBe('blob:2')
      expect(shown).toEqual(['c'])
      expect(revoked).toEqual(['blob:1', 'blob:2'])
   })

   it('frees the Blob URL of a taken prefetched image that a newer hash drops', async () => {
      prefetchPageImage('b', 1, new Uint8Array([137, 80, 78, 71]), 0)
      renderImage('b', 600)
      renderImage('c', 600)
      expect(revoked).toEqual(['blob:1'])
      expect(requested).toEqual(['blob:1', 'c/1000.png'])
      await decode('c/1000.png')
      expect(shown).toEqual(['c'])
   })
})
