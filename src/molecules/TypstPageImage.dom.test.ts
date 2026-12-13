// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { TypstPageImage } from './TypstPageImage'
import { noteComposition } from '../lib/typst/fieldPages'
import { prefetchedDecodeOf, prefetchPageImage, shownRasterGeneration, takePrefetchedPageImage, type NativePageImage } from '../lib/typst/pageImage'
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

function renderImage(hash: string, renderedWidthPx: number, fieldDocument?: string): void {
   act(() => root.render(createElement(TypstPageImage, {
      page:            page(hash),
      pageIndex:       0,
      renderedWidthPx,
      docTheme:        'light',
      pageLoads:       nearLoads,
      fieldDocument,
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

describe('a composition open on the page', () => {
   afterEach(() => noteComposition('tab', null))

   it('holds the decoded image until the composition ends, then swaps it in', async () => {
      renderImage('a', 600, 'tab')
      await decode('a/1000.png')
      noteComposition('tab', 0)

      renderImage('b', 600, 'tab')
      await decode('b/1000.png')
      expect(shownSource()).toBe('a/1000.png')

      await act(async () => noteComposition('tab', null))
      expect(shownSource()).toBe('b/1000.png')
   })

   it('lands only the newest image of those held', async () => {
      renderImage('a', 600, 'tab')
      await decode('a/1000.png')
      noteComposition('tab', 0)

      renderImage('b', 600, 'tab')
      await decode('b/1000.png')
      renderImage('c', 600, 'tab')
      await decode('c/1000.png')
      await act(async () => noteComposition('tab', null))
      expect(shownSource()).toBe('c/1000.png')
      expect(container.querySelectorAll('img')).toHaveLength(1)
   })

   it('swaps at once when the composition is on another page or another document', async () => {
      renderImage('a', 600, 'tab')
      await decode('a/1000.png')
      noteComposition('tab', 3)
      renderImage('b', 600, 'tab')
      await decode('b/1000.png')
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

describe('a strip that came with the compile', () => {
   const PNG_BYTES = new Uint8Array([137, 80, 78, 71])
   let drawn: string[]
   let created = 0

   /** A page raster of 600 by 800 pixels, the size the page asks at 1 px per pt. */
   function described(kind: 'png' | 'strip', generation: number, base?: number, pageWidth = 600): NativePageImage {
      return kind === 'png'
         ? { kind, generation, pageWidth, pageHeight: 800, left: 0, top: 0, width: pageWidth, height: 800 }
         : { kind, generation, base, pageWidth, pageHeight: 800, left: 3, top: 4, width: 10, height: 2 }
   }

   function prefetchStrip(hash: string, generation: number, base: number, pageWidth = 600): void {
      prefetchPageImage(hash, 1, new Uint8Array(10 * 2 * 4), 0, described('strip', generation, base, pageWidth))
   }

   async function showPng(hash: string, generation: number): Promise<void> {
      prefetchPageImage(hash, 1, PNG_BYTES, 0, described('png', generation))
      renderImage(hash, 600)
      await decode(`blob:${created}`)
   }

   function shownSurface(): Element | null {
      return container.querySelector('[data-page-surface]')
   }

   beforeEach(() => {
      drawn = []
      Object.assign(URL, { createObjectURL: () => `blob:${++created}`, revokeObjectURL: () => {} })
      Object.defineProperty(HTMLImageElement.prototype, 'naturalWidth', { configurable: true, get: () => 600 })
      Object.defineProperty(HTMLImageElement.prototype, 'naturalHeight', { configurable: true, get: () => 800 })
      Object.defineProperty(HTMLImageElement.prototype, 'complete', { configurable: true, get: () => true })
      Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
         configurable: true,
         value:        function (this: HTMLCanvasElement) {
            return {
               drawImage:    (source: Element) => drawn.push(`copy ${source.tagName.toLowerCase()}`),
               putImageData: (data: { width: number; height: number }, left: number, top: number) => drawn.push(`strip ${data.width}x${data.height} at ${left},${top}`),
            }
         },
      })
      Object.assign(globalThis, {
         ImageData: function (this: { width: number; height: number }, _data: Uint8ClampedArray, width: number, height: number) {
            this.width = width
            this.height = height
         },
      })
   })

   afterEach(() => {
      Reflect.deleteProperty(URL, 'createObjectURL')
      Reflect.deleteProperty(URL, 'revokeObjectURL')
      for (const name of ['naturalWidth', 'naturalHeight', 'complete']) Reflect.deleteProperty(HTMLImageElement.prototype, name)
      Reflect.deleteProperty(HTMLCanvasElement.prototype, 'getContext')
   })

   it('lands on the raster it was diffed against with no decode, then paints in place onto the shown canvas', async () => {
      await showPng('s1', 41)
      expect(shownSurface()?.tagName).toBe('IMG')
      expect(shownRasterGeneration(0, 1000)).toBe(41)
      expect(prefetchedDecodeOf(0)).toBeNull()

      prefetchStrip('s2', 42, 41)
      expect(prefetchedDecodeOf(0)).toBeNull()
      renderImage('s2', 600)
      const first = shownSurface()
      expect(first?.tagName).toBe('CANVAS')
      expect(drawn).toEqual(['copy img', 'strip 10x2 at 3,4'])
      expect(requested.filter(source => source.startsWith('s2'))).toEqual([])
      expect(shownRasterGeneration(0, 1000)).toBe(42)
      expect(shown).toEqual(['s1', 's2'])

      drawn = []
      prefetchStrip('s3', 43, 42)
      renderImage('s3', 600)
      prefetchStrip('s4', 44, 43)
      renderImage('s4', 600)
      // No copy of the page and no new element: the strips go straight onto the canvas on screen.
      expect(drawn).toEqual(['strip 10x2 at 3,4', 'strip 10x2 at 3,4'])
      expect(shownSurface()).toBe(first)
      expect(first?.getAttribute('data-page-surface')).toBe('2')
      expect(container.querySelectorAll('[data-page-surface]')).toHaveLength(1)
      expect(container.querySelectorAll('canvas')).toHaveLength(1)
      expect(shownRasterGeneration(0, 1000)).toBe(44)
      expect(shown).toEqual(['s1', 's2', 's3', 's4'])
   })

   it('never draws onto a stale base: the page loads the whole image by its URL', async () => {
      await showPng('t1', 51)
      prefetchStrip('t2', 53, 52)
      renderImage('t2', 600)
      expect(drawn).toEqual([])
      expect(shownSurface()?.tagName).toBe('IMG')
      expect(requested).toContain('t2/1000.png')
      await decode('t2/1000.png')
      expect(shownSurface()?.getAttribute('src')).toBe('t2/1000.png')
      expect(shownRasterGeneration(0, 1000)).toBeNull()
   })

   it('falls back to the whole page when the strip is not of the shown raster size', async () => {
      await showPng('u1', 61)
      prefetchStrip('u2', 62, 61, 1200)
      renderImage('u2', 600)
      expect(drawn).toEqual([])
      expect(requested).toContain('u2/1000.png')
   })

   it('drops strip bytes that do not fill the rectangle they name', () => {
      prefetchPageImage('v1', 1, new Uint8Array(12), 3, described('strip', 71, 70))
      expect(takePrefetchedPageImage('v1', 1, 70)).toBeNull()
   })
})
