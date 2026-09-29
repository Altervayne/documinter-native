// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { liftPlacedItem } from './pageLift'

// The native side as Tauri presents it on Windows: `convertFileSrc` percent-encodes the whole path under
// `http://<scheme>.localhost/`, and `invoke` answers the lift command. The Rust scheme handler is tested against
// this exact URL form (typst_lift_tests.rs, `serves_both_images_at_the_urls_the_webview_asks_for`).

const HASH = '0123456789abcdef0123456789abcdef'
const BASE_PATH = `lift/${HASH}/706c6163652d7374616d70/2000/base.png`
const LAYER_PATH = `lift/${HASH}/706c6163652d7374616d70/2000/layer.png`
const BASE_URL = `http://typstpage.localhost/lift%2F${HASH}%2F706c6163652d7374616d70%2F2000%2Fbase.png`

let invoked: { command: string; args: unknown }[]
let failingUrls: Set<string>

class FakeImage {
   src = ''
   naturalWidth = 10
   naturalHeight = 10
   decode(): Promise<void> {
      return failingUrls.has(this.src) ? Promise.reject(new Error('EncodingError')) : Promise.resolve()
   }
}

beforeEach(() => {
   invoked = []
   failingUrls = new Set()
   Object.assign(window, {
      isTauri: true,
      __TAURI_INTERNALS__: {
         convertFileSrc: (path: string, protocol: string) => `http://${protocol}.localhost/${encodeURIComponent(path)}`,
         invoke: (command: string, args: unknown) => {
            invoked.push({ command, args })
            return Promise.resolve({ basePath: BASE_PATH, layerPath: LAYER_PATH, layer: { x: 10, y: 20, width: 30, height: 40 } })
         },
      },
   })
   vi.stubGlobal('Image', FakeImage)
})

afterEach(() => {
   vi.unstubAllGlobals()
   localStorage.removeItem('documinter-typst-lift')
   Object.assign(window, { isTauri: false })
})

describe('liftPlacedItem', () => {
   it('asks for the item by its label and serves both images under the page scheme', async () => {
      const pixels = await liftPlacedItem(HASH, 'stamp', 2)
      expect(invoked).toEqual([{ command: 'typst_lift', args: { pageHash: HASH, label: 'place-stamp', pixelsPerPt: 2 } }])
      expect(pixels?.baseUrl).toBe(BASE_URL)
      expect(pixels?.layerUrl).toBe(BASE_URL.replace('base.png', 'layer.png'))
      expect(pixels?.layer).toEqual({ x: 10, y: 20, width: 30, height: 40 })
   })

   it('is no lift when an image does not decode, so the drag keeps the item in place', async () => {
      failingUrls.add(BASE_URL.replace('base.png', 'layer.png'))
      expect(await liftPlacedItem(HASH, 'stamp', 2)).toBeNull()
   })

   it('logs the request, both URLs and each decode when the lift trace is on', async () => {
      const log = vi.spyOn(console, 'log').mockImplementation(() => undefined)
      localStorage.setItem('documinter-typst-lift', '1')
      failingUrls.add(BASE_URL.replace('base.png', 'layer.png'))
      try {
         await liftPlacedItem(HASH, 'stamp', 2)
         const steps = log.mock.calls.map(call => String(call[0]))
         expect(steps).toEqual([
            '[typst-lift] request',
            '[typst-lift] answer',
            '[typst-lift] base decoded',
            '[typst-lift] layer did not decode',
            '[typst-lift] failed, the item stays drawn in place',
         ])
         expect(log.mock.calls[1][1]).toMatchObject({ baseUrl: BASE_URL })
      } finally {
         log.mockRestore()
      }
   })

   it('logs nothing with the trace off', async () => {
      const log = vi.spyOn(console, 'log').mockImplementation(() => undefined)
      try {
         await liftPlacedItem(HASH, 'stamp', 2)
         expect(log).not.toHaveBeenCalled()
      } finally {
         log.mockRestore()
      }
   })
})
