import { describe, it, expect } from 'vitest'
import { decodeRasterDataUrl, hashedAssetPath } from '../assetTable'
import { assetKeyLookup, assetRecordFor, computeAssetKey, prepareAssetKeys } from './assetKeys'
import { GIF_DATA_URL, PNG_DATA_URL, PNG_KEY, SVG_DATA_URL } from './fixtures'

describe('computeAssetKey', () => {
   it('matches the compiler asset name of a raster', async () => {
      expect(await computeAssetKey(PNG_DATA_URL)).toBe(PNG_KEY)
      const payload = decodeRasterDataUrl(GIF_DATA_URL)
      if (payload === null) throw new Error('fixture GIF does not decode')
      expect(`/assets/${await computeAssetKey(GIF_DATA_URL)}.gif`).toBe(await hashedAssetPath(payload))
   })

   it('keys a payload that is not a raster by its text', async () => {
      const key = await computeAssetKey(SVG_DATA_URL)
      expect(key).toMatch(/^[0-9a-f]{32}$/)
      expect(await computeAssetKey('https://example.com/a.png')).not.toBe(key)
   })
})

describe('prepareAssetKeys and assetKeyLookup', () => {
   it('hashes each distinct source once and looks keys up synchronously', async () => {
      const keys = await prepareAssetKeys([PNG_DATA_URL, GIF_DATA_URL, PNG_DATA_URL])
      expect(keys.size).toBe(2)
      const lookup = assetKeyLookup(keys)
      expect(lookup(PNG_DATA_URL)).toBe(PNG_KEY)
      expect(() => lookup(SVG_DATA_URL)).toThrow()
   })
})

describe('assetRecordFor', () => {
   it('stores the source and only positive dimensions', () => {
      expect(assetRecordFor(PNG_DATA_URL)).toEqual({ src: PNG_DATA_URL })
      expect(assetRecordFor(PNG_DATA_URL, { width: 40, height: 0 })).toEqual({ src: PNG_DATA_URL, widthPx: 40 })
   })
})
