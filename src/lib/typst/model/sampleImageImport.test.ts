import { describe, expect, it } from 'vitest'

import { FALLBACK_PNG, IMAGE_KEYS, IMAGE_PATHS } from '../pressGate/imagesDocument'
import { buildSampleCellsDocument, SAMPLE_CELLS_SAMPLE_ID } from '../pressGate/sampleCellsDocument'
import { addSampleImages } from './sampleImageImport'
import { unknownImagePaths } from './sampleImages'
import type { SampleImageImport } from './sampleImages'

// An import as one step: the images at free paths, the first moved to the path an unknown Image value names, and
// that value written, so the import and the value it fills never take two undo steps.

function file(name: string): SampleImageImport {
   return { name, extension: 'png', asset: IMAGE_KEYS.fallback, record: { src: FALLBACK_PNG, widthPx: 3, heightPx: 3 } }
}

const UNKNOWN = 'samples/unknown-logo.png'
const SECOND_LOGO = ['exhibitors', 1, 'logo']

describe('addSampleImages', () => {
   it('adds every file at a free path, in order, and says where each landed', () => {
      const result = addSampleImages(buildSampleCellsDocument(), [file('Atelier Pli.png'), file('New one.png'), file('new one.png')])
      expect(result.paths).toEqual(['samples/atelier-pli-2.png', 'samples/new-one.png', 'samples/new-one-2.png'])
      expect(result.document.press?.images?.map(image => image.path)).toEqual([IMAGE_PATHS.logoPng, IMAGE_PATHS.logoSvg, IMAGE_PATHS.poster, ...result.paths])
   })

   it('keeps the original size of a photo that was scaled down', () => {
      const scaled = { ...file('Photo.png'), originalWidthPx: 6000, originalHeightPx: 4000 }
      const result = addSampleImages(buildSampleCellsDocument(), [scaled])
      expect(result.document.press?.images?.at(-1)).toEqual({ path: 'samples/photo.png', asset: IMAGE_KEYS.fallback, originalWidthPx: 6000, originalHeightPx: 4000 })
   })

   it('changes nothing for no file', () => {
      const sheet = buildSampleCellsDocument()
      const result = addSampleImages(sheet, [])
      expect(result.document).toBe(sheet)
      expect(result.paths).toEqual([])
   })

   it('lands the first image at the path an unknown Image value names, whatever its file is called', () => {
      const sheet = buildSampleCellsDocument({ logo: UNKNOWN })
      expect(unknownImagePaths(sheet.press!, sheet.press!.samples[0].json)).toEqual([UNKNOWN])
      const result = addSampleImages(sheet, [file('Some other name.png')], { as: UNKNOWN })
      expect(result.paths).toEqual([UNKNOWN])
      expect(unknownImagePaths(result.document.press!, result.document.press!.samples[0].json)).toEqual([])
      // The value was never touched: its bytes are the ones it had.
      expect(result.document.press!.samples[0].json).toBe(sheet.press!.samples[0].json)
   })

   it('keeps the path its file gives when the wanted one is not a path under samples/, and writes it into the value', () => {
      const sheet = buildSampleCellsDocument({ logo: 'photos/outside.png' })
      const result = addSampleImages(sheet, [file('Outside.png')], { as: 'photos/outside.png', assignTo: { sampleId: SAMPLE_CELLS_SAMPLE_ID, steps: SECOND_LOGO } })
      expect(result.paths).toEqual(['samples/outside.png'])
      expect(JSON.parse(result.document.press!.samples[0].json).exhibitors[1].logo).toBe('samples/outside.png')
      expect(unknownImagePaths(result.document.press!, result.document.press!.samples[0].json)).toEqual([])
   })

   it('fills the Image value with the first image path in the same result', () => {
      const sheet = buildSampleCellsDocument({ logo: '' })
      const result = addSampleImages(sheet, [file('Fresh.png'), file('Second.png')], { assignTo: { sampleId: SAMPLE_CELLS_SAMPLE_ID, steps: SECOND_LOGO } })
      expect(result.paths).toEqual(['samples/fresh.png', 'samples/second.png'])
      expect(JSON.parse(result.document.press!.samples[0].json).exhibitors[1].logo).toBe('samples/fresh.png')
   })
})
