import { describe, it, expect } from 'vitest'

import { retainedAssetPaths } from './assetRetention'
import { createTypstAssetTable } from './assetTable'
import { computeAssetKey } from './model/assetKeys'
import { removeNodes } from './model/operations'
import { flowDocument, imageLeaf, leaf } from './emitTestDocuments'
import type { DocumintSource } from './model/promote'

const PNG_1X1 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNoAAAAggCBd81ytgAAAABJRU5ErkJggg=='
const PNG_HASH = 'a1abfd410973b0111c215baa879b9edc'
const GIF_1X1 = 'data:image/gif;base64,R0lGODlhAQABAAAAACw='
const SVG_IMAGE = 'data:image/svg+xml;base64,PHN2Zy8+'

function documintWithImage(source: string): DocumintSource {
   return {
      meta:      { title: 'Notes', fields: [] },
      sections:  [{ id: 'section', title: 'One', collapsed: false, blocks: [{ id: 'photo', type: 'image', src: source }] }],
      docTheme:  'light',
      docAccent: '#2dcea8',
   }
}

describe('retainedAssetPaths', () => {
   it('keeps the images a Typst document names, by key and format, and nothing it no longer names', async () => {
      const document = flowDocument([imageLeaf('kept', PNG_1X1), imageLeaf('gone', GIF_1X1), imageLeaf('vector', SVG_IMAGE)])
      const withoutGif = removeNodes(document, ['gone']).document
      const keyOf = (source: string) => Object.entries(document.assets).find(([, asset]) => asset.src === source)?.[0]

      const paths = await retainedAssetPaths([{ kind: 'typst', document: withoutGif }], computeAssetKey)
      // The bytes of the removed image stay in the document for undo; the compiler lets them go.
      expect(withoutGif.assets[keyOf(GIF_1X1) ?? '']).toBeDefined()
      expect(paths).toEqual([`/assets/${keyOf(PNG_1X1)}.png`, `/assets/${keyOf(SVG_IMAGE)}.svg`].sort())
   })

   it('keeps the images of a Documint document, keyed by the hash of their bytes', async () => {
      const paths = await retainedAssetPaths([{ kind: 'documint', source: documintWithImage(PNG_1X1) }], computeAssetKey)
      expect(paths).toEqual([`/assets/${PNG_HASH}.png`])
   })

   it('lists each path once, sorted, across every open document', async () => {
      const typst = flowDocument([leaf('p', 'p'), imageLeaf('png', PNG_1X1)])
      const withRealKeys = { ...typst, flow: [leaf('p', 'p'), leaf('png', 'image', { asset: PNG_HASH })], assets: { [PNG_HASH]: { src: PNG_1X1 } } }
      const paths = await retainedAssetPaths([
         { kind: 'typst', document: withRealKeys },
         { kind: 'documint', source: documintWithImage(PNG_1X1) },
         { kind: 'documint', source: documintWithImage(GIF_1X1) },
      ], computeAssetKey)
      expect(paths).toEqual([...paths].sort())
      expect(paths.filter(path => path === `/assets/${PNG_HASH}.png`)).toHaveLength(1)
      expect(paths).toHaveLength(2)
   })

   it('keeps nothing when no document is open', async () => {
      expect(await retainedAssetPaths([], computeAssetKey)).toEqual([])
   })
})

describe('createTypstAssetTable: retain', () => {
   it('evicts on the compiler and sends a dropped image again on the next prepare', async () => {
      const registered: string[] = []
      const evictions: (readonly string[])[] = []
      const table = createTypstAssetTable(
         async path => { registered.push(path) },
         async keep => { evictions.push(keep) },
      )
      const pngPath = `/assets/${PNG_HASH}.png`
      await table.prepare([PNG_1X1, GIF_1X1])
      expect(registered).toHaveLength(2)

      await table.retain([pngPath])
      expect(evictions).toEqual([[pngPath]])

      await table.prepare([PNG_1X1, GIF_1X1])
      expect(registered.filter(path => path === pngPath)).toHaveLength(1)
      expect(registered.filter(path => path.endsWith('.gif'))).toHaveLength(2)
   })

   it('forgets locally even without a compiler to evict on', async () => {
      const registered: string[] = []
      const table = createTypstAssetTable(async path => { registered.push(path) })
      await table.prepare([PNG_1X1])
      await table.retain([])
      await table.prepare([PNG_1X1])
      expect(registered).toHaveLength(2)
   })
})
