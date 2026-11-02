import { describe, it, expect } from 'vitest'

import { buildImagesDocument, FALLBACK_PNG, IMAGE_KEYS, IMAGE_PATHS, IMAGE_SAMPLES, UNKNOWN_LOGO } from '../pressGate/imagesDocument'
import { collectImageDataUrls } from '../assetTable'
import { pageTemplatePress } from '../templateLibrary/pageTemplateFields'
import { parseTypstDocument } from './parse'
import { withPress } from './pressLayer'
import {
   activeSampleImagePaths, addSampleImage, isSampleImagePath, removeSampleImage, renameSampleImage, sampleImagePathFor, unknownImagePaths,
} from './sampleImages'
import { referencedAssetKeys, serializeTypstDocument } from './serialize'

import type { TypstDocument } from './types'

function imported(name: string, extension = 'png'): Parameters<typeof addSampleImage>[1] {
   return { name, extension, asset: IMAGE_KEYS.fallback, record: { src: FALLBACK_PNG, widthPx: 3, heightPx: 3 } }
}

function roundTrip(document: TypstDocument): ReturnType<typeof parseTypstDocument> {
   return parseTypstDocument(JSON.parse(JSON.stringify(serializeTypstDocument(document))))
}

function payloadWithImages(images: unknown): unknown {
   const payload = JSON.parse(JSON.stringify(serializeTypstDocument(buildImagesDocument()))) as { press: { images: unknown } }
   payload.press.images = images
   return payload
}

describe('sample image paths', () => {
   it('are under samples/, end in an image extension and are read by every system', () => {
      expect(isSampleImagePath('samples/logo.png')).toBe(true)
      expect(isSampleImagePath('samples/logos/acme.SVG')).toBe(true)
      for (const refused of ['logo.png', 'samples/', 'samples/data.json', 'samples/../logo.png', 'samples/con.png', 'samples/a|b.png', 'samples/logo.png ', '/samples/logo.png', 'samples\\logo.png']) {
         expect(isSampleImagePath(refused), refused).toBe(false)
      }
   })

   it('are made from the file name, numbered while taken (case ignored) or a device name', () => {
      const press = { fields: [], samples: [], images: [{ path: 'samples/moulin-vallis.png', asset: IMAGE_KEYS.fallback }] }
      expect(sampleImagePathFor(press, 'Moulin Vallis.PNG', 'png')).toBe('samples/moulin-vallis-2.png')
      expect(sampleImagePathFor(press, 'MOULIN-VALLIS.jpeg', 'PNG')).toBe('samples/moulin-vallis-2.png')
      expect(sampleImagePathFor(press, 'Logo final.webp', 'webp')).toBe('samples/logo-final.webp')
      expect(sampleImagePathFor(press, 'con.png', 'png')).toBe('samples/con-2.png')
      expect(sampleImagePathFor(press, '???.svg', 'svg')).toBe('samples/image.svg')
   })
})

describe('the sample image operations', () => {
   it('add an image at a free path, its asset registered and its original size kept when it was scaled down', () => {
      const empty: TypstDocument = { ...buildImagesDocument(), press: undefined, assets: {} }
      const first = addSampleImage(empty, { ...imported('Atelier Pli.png'), originalWidthPx: 4960, originalHeightPx: 2480 })
      expect(first.path).toBe('samples/atelier-pli.png')
      expect(first.document.press?.images).toEqual([{ path: 'samples/atelier-pli.png', asset: IMAGE_KEYS.fallback, originalWidthPx: 4960, originalHeightPx: 2480 }])
      expect(first.document.assets[IMAGE_KEYS.fallback]).toEqual({ src: FALLBACK_PNG, widthPx: 3, heightPx: 3 })
      const second = addSampleImage(first.document, imported('atelier pli.png'))
      expect(second.path).toBe('samples/atelier-pli-2.png')
      expect(second.document.press?.images?.[1]).toEqual({ path: 'samples/atelier-pli-2.png', asset: IMAGE_KEYS.fallback })
   })

   it('rename an image and, in the same step, every Image value equal to its old path, those bytes only', () => {
      const document = buildImagesDocument()
      const renamed = renameSampleImage(document, IMAGE_PATHS.logoPng, 'samples/logos/atelier.png').document
      const spring = renamed.press?.samples.find(sample => sample.id === IMAGE_SAMPLES.spring)?.json ?? ''
      const before = document.press?.samples.find(sample => sample.id === IMAGE_SAMPLES.spring)?.json ?? ''
      // The logo and the photo naming it exactly; the step out, the backslash and the trailing space are not the path.
      expect(spring).toBe(before.replace(`"logo": "${IMAGE_PATHS.logoPng}"`, '"logo": "samples/logos/atelier.png"').replace(`    "${IMAGE_PATHS.logoPng}",`, '    "samples/logos/atelier.png",'))
      expect(spring).toContain(`"../${IMAGE_PATHS.logoPng}"`)
      expect(spring).toContain(`"${IMAGE_PATHS.logoPng} "`)
      expect(renamed.press?.images?.[0].path).toBe('samples/logos/atelier.png')
      const missing = renamed.press?.samples.find(sample => sample.id === IMAGE_SAMPLES.missing)?.json ?? ''
      expect(missing).toContain('"logo": "samples/logos/atelier.png"')
   })

   it('refuse a rename to a path that is taken (case ignored), outside samples/ or unreadable, or of an image not held', () => {
      const document = buildImagesDocument()
      for (const to of ['samples/POSTER.png', 'logo.png', 'samples/con.png', 'samples/logo']) {
         expect(renameSampleImage(document, IMAGE_PATHS.logoPng, to).document, to).toBe(document)
      }
      expect(renameSampleImage(document, UNKNOWN_LOGO, 'samples/x.png').document).toBe(document)
   })

   it('remove an image, leaving the values that name it as they are, now naming no image', () => {
      const document = buildImagesDocument()
      const removed = removeSampleImage(document, IMAGE_PATHS.poster).document
      expect(removed.press?.images?.map(image => image.path)).toEqual([IMAGE_PATHS.logoPng, IMAGE_PATHS.logoSvg])
      expect(removed.press?.samples).toBe(document.press?.samples)
      const spring = removed.press?.samples[0].json ?? ''
      expect(unknownImagePaths(removed.press!, spring)).toEqual([IMAGE_PATHS.poster])
      // The last one gone, the key goes too.
      let emptied = removed
      for (const path of [IMAGE_PATHS.logoPng, IMAGE_PATHS.logoSvg]) emptied = removeSampleImage(emptied, path).document
      expect(emptied.press !== undefined && 'images' in emptied.press).toBe(false)
   })

   it('keep a Press that holds images alone', () => {
      const document = buildImagesDocument()
      const press = { fields: [], samples: [], images: document.press?.images }
      expect(withPress(document, press).press).toBe(press)
      expect(withPress(document, { fields: [], samples: [] }).press).toBeUndefined()
   })
})

describe('the sample images a sample names', () => {
   it('are the held images the active sample names, each once, and the unknown ones apart', () => {
      expect(activeSampleImagePaths(buildImagesDocument().press!)).toEqual([IMAGE_PATHS.poster, IMAGE_PATHS.logoPng, IMAGE_PATHS.logoSvg])
      expect(activeSampleImagePaths(buildImagesDocument(IMAGE_SAMPLES.missing).press!)).toEqual([IMAGE_PATHS.logoPng])
      expect(activeSampleImagePaths(buildImagesDocument(IMAGE_SAMPLES.none).press!)).toEqual([])
      const press = buildImagesDocument().press!
      // Inline images names its images as data URIs, never as unknown files.
      expect(activeSampleImagePaths(buildImagesDocument(IMAGE_SAMPLES.inline).press!)).toEqual([IMAGE_PATHS.poster])
      expect(press.samples.map(sample => unknownImagePaths(press, sample.json))).toEqual([[], [UNKNOWN_LOGO], [], []])
   })
})

describe('a page template saved without its text', () => {
   it('keeps the sample images its reshaped samples still name', () => {
      const document = buildImagesDocument()
      const masters = [{ ...document.masters[0], header: [{ kind: 'block' as const, id: 'header-poster', type: 'image' as const, from: { image: 'fair.poster' } }] }]
      expect(pageTemplatePress({ ...document, masters })?.images).toEqual([document.press?.images?.[2]])
   })
})

describe('sample images in the stored file', () => {
   it('round trip with their assets, even an image no node reads', () => {
      const document = buildImagesDocument()
      const unread: TypstDocument = { ...document, flow: document.flow.filter(node => node.kind === 'title') }
      expect(referencedAssetKeys(unread)).toEqual(new Set([IMAGE_KEYS.logoPng, IMAGE_KEYS.logoSvg, IMAGE_KEYS.poster]))
      const payload = serializeTypstDocument(unread)
      expect(Object.keys(payload.assets)).toEqual([IMAGE_KEYS.logoPng, IMAGE_KEYS.poster, IMAGE_KEYS.logoSvg].sort())
      const read = roundTrip(unread)
      expect(read.status).toBe('ok')
      if (read.status !== 'ok') return
      expect(read.document.press?.images).toEqual(document.press?.images)
      expect(read.notices).toEqual([])
   })

   it('are the compiler\'s images too, after the image leaves\'', () => {
      expect(collectImageDataUrls(buildImagesDocument()).length).toBe(4)
   })

   it('refuse an empty list, a path outside samples/, a path taken twice (case ignored), a bad key or half an original size', () => {
      const image = { path: IMAGE_PATHS.logoPng, asset: IMAGE_KEYS.logoPng }
      const cases: [unknown, string][] = [
         [[], 'typst.press.images'],
         [[{ ...image, path: 'logo.png' }], 'typst.press.images[0].path'],
         [[{ ...image, path: '../samples/logo.png' }], 'typst.press.images[0].path'],
         [[image, { ...image, path: IMAGE_PATHS.logoPng.toUpperCase().replace('SAMPLES', 'samples') }], 'typst.press.images[1].path'],
         [[{ ...image, asset: 'nope' }], 'typst.press.images[0].asset'],
         [[{ ...image, originalWidthPx: 10 }], 'typst.press.images[0]'],
         [[{ ...image, extra: true }], 'typst.press.images[0].extra'],
      ]
      for (const [images, path] of cases) {
         const result = parseTypstDocument(payloadWithImages(images))
         expect(result.status, JSON.stringify(images)).toBe('malformed')
         if (result.status === 'malformed') expect(result.path).toBe(path)
      }
   })

   it('notice a sample image whose bytes the file does not hold', () => {
      const payload = JSON.parse(JSON.stringify(serializeTypstDocument(buildImagesDocument()))) as { assets: Record<string, unknown> }
      delete payload.assets[IMAGE_KEYS.poster]
      const result = parseTypstDocument(payload)
      expect(result.status === 'ok' ? result.notices : null).toEqual([{ kind: 'missingSampleImage', path: IMAGE_PATHS.poster, asset: IMAGE_KEYS.poster }])
   })
})
