import { describe, it, expect } from 'vitest'

import { translations } from '../i18n'
import { imageExportNotes, imageExportSummary } from './imageExportNotes'
import { buildImagesDocument, IMAGE_SAMPLES, UNKNOWN_LOGO } from './pressGate/imagesDocument'
import { buildColorsDocument } from './pressGate/colorsDocument'

const NO_BREAK_SPACE = String.fromCodePoint(0xa0)

describe('what the Folder export says about images', () => {
   it('counts the Image fields, the sample images and their bytes, and the samples naming images the document does not hold', () => {
      expect(imageExportSummary(buildImagesDocument())).toEqual({
         imageFields:      3,
         sampleImages:     3,
         sampleImageBytes: 73 + 131 + 73,
         missing:          [{ sampleId: IMAGE_SAMPLES.missing, name: 'Missing logo', files: [UNKNOWN_LOGO] }],
      })
      expect(imageExportSummary({ ...buildImagesDocument(), press: undefined })).toBeNull()
   })

   it('words the images line and the two warnings in English and in French', () => {
      const summary = imageExportSummary(buildImagesDocument())!
      expect(imageExportNotes(summary, translations.en)).toEqual({
         imagesLine:     `3 sample images in samples/, about 1${NO_BREAK_SPACE}KB.`,
         fieldsWarning:  '3 Image fields read file paths from the data. A path to a file that is missing stops the developer\'s compile ("file not found"): README.md says so, with how to check.',
         sampleWarnings: [{ sampleId: IMAGE_SAMPLES.missing, text: `The sample "Missing logo" names 1 image this document does not hold (${UNKNOWN_LOGO}). Compiling the folder as it is stops.` }],
      })
      expect(imageExportNotes(summary, translations.fr)).toEqual({
         imagesLine:     `3 images d'exemple dans samples/, environ 1${NO_BREAK_SPACE}Ko.`,
         fieldsWarning:  '3 champs Image lisent des chemins de fichiers dans les données. Un chemin vers un fichier absent arrête la compilation du développeur ("file not found") : README.md le signale, et dit comment vérifier.',
         sampleWarnings: [{ sampleId: IMAGE_SAMPLES.missing, text: `L'exemple "Missing logo" cite 1 image absente de ce document (${UNKNOWN_LOGO}). Compiler le dossier tel quel s'arrête.` }],
      })
   })

   it('says one image and one field in the singular, several missing files together, and nothing for a document without images', () => {
      const notes = imageExportNotes({ imageFields: 1, sampleImages: 1, sampleImageBytes: 2.4 * 1024 * 1024, missing: [{ sampleId: 'a', name: 'A', files: ['samples/x.png', 'samples/y.png'] }] }, translations.en)
      expect(notes.imagesLine).toBe(`1 sample image in samples/, about 2.4${NO_BREAK_SPACE}MB.`)
      expect(notes.fieldsWarning?.startsWith('1 Image field reads file paths from the data.')).toBe(true)
      expect(notes.sampleWarnings[0].text).toBe('The sample "A" names 2 images this document does not hold (samples/x.png, samples/y.png). Compiling the folder as it is stops.')
      expect(imageExportNotes(imageExportSummary(buildColorsDocument())!, translations.en)).toEqual({ imagesLine: null, fieldsWarning: null, sampleWarnings: [] })
   })
})
