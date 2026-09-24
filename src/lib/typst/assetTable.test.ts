import { describe, it, expect } from 'vitest'
import {
   collectImageDataUrls, createTypstAssetTable, decodeRasterDataUrl, hashedAssetPath, isMissingAssetMessage,
} from './assetTable'
import { documentToTypst } from './emitter'
import { buildFixtureDocument } from '../../test/fixtures'
import type { Block, Section } from '../../types'

// A valid 1x1 grayscale PNG, 67 bytes, and the first 32 hex digits of its SHA-256.
const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNoAAAAggCBd81ytgAAAABJRU5ErkJggg=='
const PNG_BYTE_COUNT = 67
const PNG_HASH = 'a1abfd410973b0111c215baa879b9edc'
const PNG_1X1 = `data:image/png;base64,${PNG_BASE64}`
const GIF_1X1 = 'data:image/gif;base64,R0lGODlhAQABAAAAACw='

function toBase64(bytes: Uint8Array): string {
   let binary = ''
   for (const byte of bytes) binary += String.fromCharCode(byte)
   return btoa(binary)
}

function sectionOf(blocks: Block[]): Section[] {
   return [{ id: 's1', title: 'Section', collapsed: false, blocks }]
}

function imageBlock(id: string, src: string, fields: Partial<Block> = {}): Block {
   return { id, type: 'image', src, ...fields }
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

describe('decodeRasterDataUrl', () => {
   it('decodes a base64 raster with its extension', () => {
      const png = decodeRasterDataUrl(PNG_1X1)
      expect(png?.extension).toBe('png')
      expect(png?.bytes.length).toBe(PNG_BYTE_COUNT)
      expect(decodeRasterDataUrl(GIF_1X1)?.extension).toBe('gif')
   })

   it('maps both JPEG MIME spellings to jpg', () => {
      const jpegBase64 = toBase64(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0]))
      expect(decodeRasterDataUrl(`data:image/jpeg;base64,${jpegBase64}`)?.extension).toBe('jpg')
      expect(decodeRasterDataUrl(`data:image/jpg;base64,${jpegBase64}`)?.extension).toBe('jpg')
   })

   it('leaves out what the compiler should not read from the store', () => {
      expect(decodeRasterDataUrl('https://example.com/picture.png')).toBeNull()
      expect(decodeRasterDataUrl('data:image/svg+xml;base64,PHN2Zy8+')).toBeNull()
      expect(decodeRasterDataUrl('data:image/png,not-base64')).toBeNull()
      expect(decodeRasterDataUrl('data:image/png;base64,@@not-base64@@')).toBeNull()
   })

   it('leaves out a payload whose bytes disagree with its MIME type', () => {
      expect(decodeRasterDataUrl(`data:image/jpeg;base64,${PNG_BASE64}`)).toBeNull()
   })
})

describe('hashedAssetPath', () => {
   it('names the bytes by the first 32 hex digits of their SHA-256, under the asset folder', async () => {
      const payload = decodeRasterDataUrl(PNG_1X1)
      if (payload === null) throw new Error('the fixture decodes')
      expect(await hashedAssetPath(payload)).toBe(`/assets/${PNG_HASH}.png`)
   })
})

describe('collectImageDataUrls', () => {
   it('collects each plain image data URL once, container columns included', () => {
      const sections = sectionOf([
         imageBlock('a', PNG_1X1),
         imageBlock('remote', 'https://example.com/picture.png'),
         imageBlock('marked', GIF_1X1, { imageMarkup: { width: 10, height: 10, elements: [] } }),
         { id: 'box', type: 'container', left: [imageBlock('b', GIF_1X1)], right: [imageBlock('c', PNG_1X1)] },
      ])
      expect(collectImageDataUrls(sections)).toEqual([PNG_1X1, GIF_1X1])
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
      const sections = sectionOf([imageBlock('a', PNG_1X1)])

      const first = await table.prepare(sections)
      const second = await table.prepare(sections)
      expect(first(PNG_1X1)).toBe(pngPath)
      expect(second(PNG_1X1)).toBe(pngPath)
      expect(calls).toEqual([{ path: pngPath, size: PNG_BYTE_COUNT }])
   })

   it('sends identical bytes once even under two data URL spellings', async () => {
      const { calls, register } = recordingRegistrar()
      const table = createTypstAssetTable(register)
      const respelled = `data:image/png;name=a.png;base64,${PNG_BASE64}`
      const resolve = await table.prepare(sectionOf([imageBlock('a', PNG_1X1), imageBlock('b', respelled)]))
      expect(resolve(PNG_1X1)).toBe(pngPath)
      expect(resolve(respelled)).toBe(pngPath)
      expect(calls.length).toBe(1)
   })

   it('shares one registration between concurrent prepares', async () => {
      const { calls, register } = recordingRegistrar()
      const table = createTypstAssetTable(register)
      const sections = sectionOf([imageBlock('a', PNG_1X1)])
      const [first, second] = await Promise.all([table.prepare(sections), table.prepare(sections)])
      expect(first(PNG_1X1)).toBe(pngPath)
      expect(second(PNG_1X1)).toBe(pngPath)
      expect(calls.length).toBe(1)
   })

   it('leaves a refused image inline and tries it again on the next prepare', async () => {
      const failing = new Set([pngPath])
      const { calls, register } = recordingRegistrar(failing)
      const table = createTypstAssetTable(register)
      const sections = sectionOf([imageBlock('a', PNG_1X1)])

      expect((await table.prepare(sections))(PNG_1X1)).toBeNull()
      failing.clear()
      expect((await table.prepare(sections))(PNG_1X1)).toBe(pngPath)
      expect(calls.length).toBe(2)
   })

   it('leaves an unreadable format inline without registering it', async () => {
      const { calls, register } = recordingRegistrar()
      const table = createTypstAssetTable(register)
      const svg = 'data:image/svg+xml;base64,PHN2Zy8+'
      expect((await table.prepare(sectionOf([imageBlock('a', svg)])))(svg)).toBeNull()
      expect(calls).toEqual([])
   })

   it('sends every image again after forgetting its registrations', async () => {
      const { calls, register } = recordingRegistrar()
      const table = createTypstAssetTable(register)
      const sections = sectionOf([imageBlock('a', PNG_1X1), imageBlock('b', GIF_1X1)])
      await table.prepare(sections)
      table.forgetRegistrations()
      const resolve = await table.prepare(sections)
      expect(resolve(PNG_1X1)).toBe(pngPath)
      const paths = calls.map(call => call.path)
      expect(paths.filter(path => path === pngPath).length).toBe(2)
      expect(paths.filter(path => path.endsWith('.gif')).length).toBe(2)
   })

   it('resolves nothing for an image outside the prepared document', async () => {
      const { register } = recordingRegistrar()
      const table = createTypstAssetTable(register)
      const resolve = await table.prepare(sectionOf([imageBlock('a', PNG_1X1)]))
      expect(resolve(GIF_1X1)).toBeNull()
   })
})

describe('emitted source size with a large image', () => {
   it('drops the image bytes from the source in table mode', async () => {
      const fixture = buildFixtureDocument()
      const largeImage = largePngDataUrl(1_000_000)
      const sections: Section[] = [
         ...fixture.sections,
         { id: 'photos', title: 'Photos', collapsed: false, blocks: [imageBlock('photo', largeImage, { blockWidth: 80 })] },
      ]
      const { register } = recordingRegistrar()
      const assetPathFor = await createTypstAssetTable(register).prepare(sections)

      const withoutImage = documentToTypst(fixture.meta, fixture.sections, { instrument: true }).length
      const inline = documentToTypst(fixture.meta, sections, { instrument: true }).length
      const table = documentToTypst(fixture.meta, sections, { instrument: true, assetMode: 'table', assetPathFor }).length

      expect(inline).toBeGreaterThan(1_300_000)
      expect(table - withoutImage).toBeLessThan(200)
   })
})
