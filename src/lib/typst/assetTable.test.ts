import { describe, it, expect } from 'vitest'
import {
   assetPathForKey, collectImageDataUrls, createTypstAssetTable, hashedAssetPath, isMissingAssetMessage,
} from './assetTable'
import { decodeAssetDataUrl } from '../imageData'
import { emitTypstDocument } from './emitDocument'
import { flowDocument, imageLeaf, leaf, promotedDocument, documintSource, TEST_ENVELOPE } from './emitTestDocuments'
import { buildFixtureDocument } from '../../test/fixtures'

// A valid 1x1 grayscale PNG, 67 bytes, and the first 32 hex digits of its SHA-256.
const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNoAAAAggCBd81ytgAAAABJRU5ErkJggg=='
const PNG_BYTE_COUNT = 67
const PNG_HASH = 'a1abfd410973b0111c215baa879b9edc'
const PNG_1X1 = `data:image/png;base64,${PNG_BASE64}`
const GIF_1X1 = 'data:image/gif;base64,R0lGODlhAQABAAAAACw='

// An SVG drawing, base64 and percent-encoded, and a payload labeled SVG whose text is not one.
const SVG_TEXT = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 2"><rect width="4" height="2" fill="#1b365d"/></svg>'
const SVG_BASE64 = `data:image/svg+xml;base64,${btoa(SVG_TEXT)}`
const SVG_ESCAPED = `data:image/svg+xml,${encodeURIComponent(SVG_TEXT)}`
const MISLABELED_SVG = `data:image/svg+xml;base64,${btoa('not a drawing')}`

function toBase64(bytes: Uint8Array): string {
   let binary = ''
   for (const byte of bytes) binary += String.fromCharCode(byte)
   return btoa(binary)
}

/** A registrar stub recording every call, failing the paths listed in `failing`. */
function recordingRegistrar(failing: Set<string> = new Set()) {
   const calls: { path: string; size: number }[] = []
   const register = (path: string, bytes: Uint8Array): Promise<void> => {
      calls.push({ path, size: bytes.length })
      return failing.has(path) ? Promise.reject(new Error('refused')) : Promise.resolve()
   }
   return { calls, register }
}

/** A PNG data URL of about `byteCount` bytes: a real signature and header, then filler. Enough for the
 *  emitter, which reads only the header. */
function largePngDataUrl(byteCount: number): string {
   const bytes = new Uint8Array(byteCount).fill(0x5a)
   bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52], 0)
   const view = new DataView(bytes.buffer)
   view.setUint32(16, 1600)
   view.setUint32(20, 1200)
   return `data:image/png;base64,${toBase64(bytes)}`
}

describe('decodeAssetDataUrl', () => {
   it('decodes a base64 raster with its extension', () => {
      const png = decodeAssetDataUrl(PNG_1X1)
      expect(png?.extension).toBe('png')
      expect(png?.bytes.length).toBe(PNG_BYTE_COUNT)
      expect(decodeAssetDataUrl(GIF_1X1)?.extension).toBe('gif')
   })

   it('maps both JPEG MIME spellings to jpg', () => {
      const jpegBase64 = toBase64(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0]))
      expect(decodeAssetDataUrl(`data:image/jpeg;base64,${jpegBase64}`)?.extension).toBe('jpg')
      expect(decodeAssetDataUrl(`data:image/jpg;base64,${jpegBase64}`)?.extension).toBe('jpg')
   })

   it('leaves out what the compiler should not read from the store', () => {
      expect(decodeAssetDataUrl('https://example.com/picture.png')).toBeNull()
      expect(decodeAssetDataUrl('data:image/png,not-base64')).toBeNull()
      expect(decodeAssetDataUrl('data:image/png;base64,@@not-base64@@')).toBeNull()
   })

   it('leaves out a payload whose bytes disagree with its MIME type', () => {
      expect(decodeAssetDataUrl(`data:image/jpeg;base64,${PNG_BASE64}`)).toBeNull()
      expect(decodeAssetDataUrl(MISLABELED_SVG)).toBeNull()
   })

   it('decodes an SVG drawing, base64 or percent-encoded, as its text', () => {
      const expected = new TextEncoder().encode(SVG_TEXT)
      for (const dataUrl of [SVG_BASE64, SVG_ESCAPED]) {
         const svg = decodeAssetDataUrl(dataUrl)
         expect(svg?.extension).toBe('svg')
         expect(svg?.bytes).toEqual(expected)
      }
      const declared = `<?xml version="1.0"?>\n${SVG_TEXT}`
      expect(decodeAssetDataUrl(`data:image/svg+xml;base64,${btoa(declared)}`)?.extension).toBe('svg')
      expect(decodeAssetDataUrl(`data:image/svg+xml,${encodeURIComponent(`\n  ${SVG_TEXT}`)}`)?.extension).toBe('svg')
   })
})

describe('assetPathForKey', () => {
   const key = '0123456789abcdef0123456789abcdef'

   it('names a raster and an SVG drawing under the asset folder by their key', () => {
      expect(assetPathForKey(key, PNG_1X1)).toBe(`/assets/${key}.png`)
      expect(assetPathForKey(key, SVG_ESCAPED)).toBe(`/assets/${key}.svg`)
   })

   it('names nothing for a remote image or a mislabeled SVG payload', () => {
      expect(assetPathForKey(key, 'https://example.com/picture.png')).toBeNull()
      expect(assetPathForKey(key, MISLABELED_SVG)).toBeNull()
   })
})

describe('hashedAssetPath', () => {
   it('names the bytes by the first 32 hex digits of their SHA-256, under the asset folder', async () => {
      const payload = decodeAssetDataUrl(PNG_1X1)
      if (payload === null) throw new Error('the fixture decodes')
      expect(await hashedAssetPath(payload)).toBe(`/assets/${PNG_HASH}.png`)
   })
})

describe('collectImageDataUrls', () => {
   it('collects each plain image data URL once, grid cells and masters included', () => {
      const document = flowDocument([
         imageLeaf('a', PNG_1X1),
         imageLeaf('remote', 'https://example.com/picture.png'),
         imageLeaf('marked', GIF_1X1, { imageMarkup: { width: 10, height: 10, elements: [] } }),
         { kind: 'grid', id: 'box', columns: [{ kind: 'fr', value: 1 }], cells: [{ id: 'cell', body: [imageLeaf('b', GIF_1X1), imageLeaf('c', PNG_1X1)] }] },
         leaf('orphan', 'image', { asset: '0123456789abcdef0123456789abcdef' }),
      ])
      expect(collectImageDataUrls(document)).toEqual([PNG_1X1, GIF_1X1])
   })
})

describe('isMissingAssetMessage', () => {
   it('matches the compiler wording for a missing asset only', () => {
      expect(isMissingAssetMessage('file not found (searched at /assets/abc.png)')).toBe(true)
      expect(isMissingAssetMessage('failed to decode image (Format error)')).toBe(false)
      expect(isMissingAssetMessage('file not found (searched at /other/abc.png)')).toBe(false)
   })
})

describe('createTypstAssetTable', () => {
   const pngPath = `/assets/${PNG_HASH}.png`

   it('registers an image once and resolves it on every later prepare', async () => {
      const { calls, register } = recordingRegistrar()
      const table = createTypstAssetTable(register)
      const sources = [PNG_1X1]

      const first = await table.prepare(sources)
      const second = await table.prepare(sources)
      expect(first(PNG_1X1)).toBe(pngPath)
      expect(second(PNG_1X1)).toBe(pngPath)
      expect(calls).toEqual([{ path: pngPath, size: PNG_BYTE_COUNT }])
   })

   it('sends identical bytes once even under two data URL spellings', async () => {
      const { calls, register } = recordingRegistrar()
      const table = createTypstAssetTable(register)
      const respelled = `data:image/png;name=a.png;base64,${PNG_BASE64}`
      const resolve = await table.prepare([PNG_1X1, respelled])
      expect(resolve(PNG_1X1)).toBe(pngPath)
      expect(resolve(respelled)).toBe(pngPath)
      expect(calls.length).toBe(1)
   })

   it('shares one registration between concurrent prepares', async () => {
      const { calls, register } = recordingRegistrar()
      const table = createTypstAssetTable(register)
      const sources = [PNG_1X1]
      const [first, second] = await Promise.all([table.prepare(sources), table.prepare(sources)])
      expect(first(PNG_1X1)).toBe(pngPath)
      expect(second(PNG_1X1)).toBe(pngPath)
      expect(calls.length).toBe(1)
   })

   it('leaves a refused image inline and tries it again on the next prepare', async () => {
      const failing = new Set([pngPath])
      const { calls, register } = recordingRegistrar(failing)
      const table = createTypstAssetTable(register)
      const sources = [PNG_1X1]

      expect((await table.prepare(sources))(PNG_1X1)).toBeNull()
      failing.clear()
      expect((await table.prepare(sources))(PNG_1X1)).toBe(pngPath)
      expect(calls.length).toBe(2)
   })

   it('leaves a mislabeled payload inline without registering it', async () => {
      const { calls, register } = recordingRegistrar()
      const table = createTypstAssetTable(register)
      expect((await table.prepare([MISLABELED_SVG]))(MISLABELED_SVG)).toBeNull()
      expect(calls).toEqual([])
   })

   it('registers an SVG drawing as its text, by the hash of that text', async () => {
      const { calls, register } = recordingRegistrar()
      const table = createTypstAssetTable(register)
      const payload = decodeAssetDataUrl(SVG_BASE64)
      if (payload === null) throw new Error('the fixture decodes')
      const svgPath = await hashedAssetPath(payload)
      const resolve = await table.prepare([SVG_BASE64, SVG_ESCAPED])
      expect(svgPath).toMatch(/^\/assets\/[0-9a-f]{32}\.svg$/)
      expect(resolve(SVG_BASE64)).toBe(svgPath)
      expect(resolve(SVG_ESCAPED)).toBe(svgPath)
      expect(calls).toEqual([{ path: svgPath, size: new TextEncoder().encode(SVG_TEXT).length }])
   })

   it('sends every image again after forgetting its registrations', async () => {
      const { calls, register } = recordingRegistrar()
      const table = createTypstAssetTable(register)
      const sources = [PNG_1X1, GIF_1X1]
      await table.prepare(sources)
      table.forgetRegistrations()
      const resolve = await table.prepare(sources)
      expect(resolve(PNG_1X1)).toBe(pngPath)
      const paths = calls.map(call => call.path)
      expect(paths.filter(path => path === pngPath).length).toBe(2)
      expect(paths.filter(path => path.endsWith('.gif')).length).toBe(2)
   })

   it('resolves nothing for an image outside the prepared document', async () => {
      const { register } = recordingRegistrar()
      const table = createTypstAssetTable(register)
      const resolve = await table.prepare([PNG_1X1])
      expect(resolve(GIF_1X1)).toBeNull()
   })
})

describe('emitted source size with a large image', () => {
   it('drops the image bytes from the source in table mode', async () => {
      const fixture = buildFixtureDocument()
      const baseFlow = promotedDocument(documintSource(fixture.meta, fixture.sections)).flow
      const without = flowDocument(baseFlow)
      const withImage = flowDocument([...baseFlow, imageLeaf('photo', largePngDataUrl(1_000_000), { blockWidth: 80 })])
      const { register } = recordingRegistrar()
      const assetPathFor = await createTypstAssetTable(register).prepare(collectImageDataUrls(withImage))

      const withoutImage = emitTypstDocument(without, TEST_ENVELOPE).main.length
      const inline = emitTypstDocument(withImage, TEST_ENVELOPE).main.length
      const table = emitTypstDocument(withImage, TEST_ENVELOPE, { assetMode: 'table', assetPathFor }).main.length

      expect(inline).toBeGreaterThan(1_300_000)
      expect(table - withoutImage).toBeLessThan(200)
   })
})
