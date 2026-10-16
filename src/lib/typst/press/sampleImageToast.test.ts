import { describe, expect, it } from 'vitest'

import { translations } from '../../i18n'
import { sampleImagesImportedText } from './sampleImageToast'

describe('the sample images import toast', () => {
   it('says how many images were added, and how many large photos were scaled down', () => {
      const en = translations.en
      expect(sampleImagesImportedText(3, 2, en)).toBe('3 images added to samples/. 2 large photos were scaled down to 2480 px on their long side.')
      expect(sampleImagesImportedText(1, 1, en)).toBe('1 image added to samples/. 1 large photo was scaled down to 2480 px on its long side.')
      expect(sampleImagesImportedText(2, 0, en)).toBe('2 images added to samples/.')
      expect(sampleImagesImportedText(1, 0, en)).toBe('1 image added to samples/.')
   })

   it('is worded in French, accents kept', () => {
      const fr = translations.fr
      expect(sampleImagesImportedText(3, 2, fr)).toBe('3 images ajoutées dans samples/. 2 grandes photos ont été réduites à 2480 px sur leur grand côté.')
      expect(sampleImagesImportedText(1, 1, fr)).toBe('1 image ajoutée dans samples/. 1 grande photo a été réduite à 2480 px sur son grand côté.')
   })
})
