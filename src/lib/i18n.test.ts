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

   it('carry the band strings of the app shell brief, French with its accents', () => {
      expect(translations.en.mainMenu).toBe('Main menu')
      expect(translations.fr.mainMenu).toBe('Menu principal')
      expect(translations.en.exportButton).toBe('Export')
      expect(translations.fr.exportButton).toBe('Exporter')
      expect(translations.fr.mainMenuTitle).toBe('Menu principal : Accueil, Classeur, Modèles, Paramètres (Ctrl+O ouvre le Classeur)')
      expect(translations.en.errorsChipTitleMany.replace('{count}', '2')).toBe('2 errors not seen yet. Open the error log')
      expect(translations.fr.errorsChipTitleMany.replace('{count}', '2')).toBe('2 erreurs pas encore vues. Ouvrir le journal des erreurs')
   })

   it('leave the unit out of every string a length fills', () => {
      for (const t of [translations.en, translations.fr]) {
         for (const key of LENGTH_STRINGS) expect(/\bmm\b|millim/.test(t[key]), key).toBe(false)
      }
   })
})
