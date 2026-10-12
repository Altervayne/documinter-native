import { describe, expect, it } from 'vitest'

import { translations } from './i18n'
import type { T } from './i18n'

// The strings a length fills: the length brings its own unit, so none of them names one.
const LENGTH_STRINGS: (keyof T)[] = [
   'formatMarginsHint', 'typstColumnChip', 'typstWidthReadout', 'typstImageShapeReadout', 'typstPlacedSizeReadout',
   'typstPlacedOffsetsReadout', 'typstPlacedGapReadout', 'typstPaperCustomLine', 'typstPaperCustomRange',
   'typstPaperSmallRoom', 'typstTemplateVeilReadout', 'newDocMarginsBlank', 'newDocMarginsTemplate', 'newDocMarginsScaled',
   'newDocMadeFor', 'typstSaveTemplateFirstTop', 'typstSaveTemplateKeptPaper',
]

describe('translations', () => {
   it('carry the same keys in both languages', () => {
      expect(Object.keys(translations.fr).sort()).toEqual(Object.keys(translations.en).sort())
   })

   it('leave the unit out of every string a length fills', () => {
      for (const t of [translations.en, translations.fr]) {
         for (const key of LENGTH_STRINGS) expect(/\bmm\b|millim/.test(t[key]), key).toBe(false)
      }
   })
})
