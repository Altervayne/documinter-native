import { describe, expect, it } from 'vitest'

import { translations } from '../i18n'
import {
   CUSTOM_PAPER_MAX_MM, CUSTOM_PAPER_MIN_MM, isCustomSide, isNamedPaper, NAMED_PAPERS, PAPER_CATALOG, PAPER_GROUP_LABELS,
   pageOrientation, pageSizeMm, paperChoiceName, paperSizeText,
} from './paperCatalog'
import { PAPER_CARD_ORDER } from './paperGridNavigation'
import type { NamedPaper } from './model/types'

describe('the paper catalog', () => {
   it('holds the fourteen papers, each with its Typst name or none, in the grid order', () => {
      expect(NAMED_PAPERS).toEqual([
         'a3', 'a4', 'a5', 'a6', 'iso-b5', 'us-letter', 'us-legal', 'us-tabloid', 'us-executive',
         'presentation-16-9', 'presentation-4-3', 'dl', 'iso-c5', 'eu-business-card',
      ])
      expect(PAPER_CARD_ORDER).toEqual([...NAMED_PAPERS, 'custom'])
      for (const id of NAMED_PAPERS) expect(PAPER_CATALOG[id].typstName).toBe(id === 'dl' ? null : id)
   })

   it('sizes each paper in its usual orientation, as Typst sizes it', () => {
      const sizes = Object.fromEntries(NAMED_PAPERS.map(id => [id, [PAPER_CATALOG[id].width, PAPER_CATALOG[id].height]]))
      expect(sizes).toEqual({
         'a3': [297, 420], 'a4': [210, 297], 'a5': [148, 210], 'a6': [105, 148], 'iso-b5': [176, 250],
         'us-letter': [215.9, 279.4], 'us-legal': [215.9, 355.6], 'us-tabloid': [279.4, 431.8], 'us-executive': [184.15, 266.7],
         'presentation-16-9': [297, 167.0625], 'presentation-4-3': [280, 210],
         'dl': [220, 110], 'iso-c5': [229, 162], 'eu-business-card': [85, 55],
      })
      // C5 is the one paper Typst draws upright while its usual orientation is on its side.
      expect(NAMED_PAPERS.filter(id => PAPER_CATALOG[id].typstTurned)).toEqual(['iso-c5'])
   })

   it('prints a format name the same in every language, without its group', () => {
      for (const [id, name] of [['us-letter', 'Letter'], ['us-executive', 'Executive'], ['presentation-16-9', '16:9'], ['dl', 'DL'], ['iso-c5', 'C5']] as const) {
         expect(paperChoiceName(id, translations.en)).toBe(name)
         expect(paperChoiceName(id, translations.fr)).toBe(name)
      }
      expect(paperChoiceName('eu-business-card', translations.fr)).toBe(translations.fr.typstPaperBusinessCard)
   })

   it('names every paper and group in both languages, French with its accents', () => {
      for (const lang of ['en', 'fr'] as const) {
         for (const id of NAMED_PAPERS) {
            const { localizedName } = PAPER_CATALOG[id]
            if (localizedName !== undefined) expect(translations[lang][localizedName]).toBeTruthy()
         }
         for (const label of Object.values(PAPER_GROUP_LABELS)) expect(translations[lang][label]).toBeTruthy()
      }
      const french = translations.fr
      const papers: NamedPaper[] = ['us-legal', 'us-tabloid', 'us-executive', 'presentation-16-9', 'dl', 'eu-business-card']
      expect(papers.map(id => paperChoiceName(id, french)))
         .toEqual(['Legal', 'Tabloid', 'Executive', '16:9', 'DL', 'Carte de visite'])
      expect(paperChoiceName('custom', french)).toBe('Personnalisé')
      expect(french[PAPER_GROUP_LABELS.presentation]).toBe('Présentation')
   })

   it('knows its ids and the custom range', () => {
      expect(isNamedPaper('iso-c5')).toBe(true)
      expect(isNamedPaper('us-business-card')).toBe(false)
      expect(isNamedPaper('toString')).toBe(false)
      expect([CUSTOM_PAPER_MIN_MM, CUSTOM_PAPER_MAX_MM].map(isCustomSide)).toEqual([true, true])
      expect([19.99, 5000.01, Number.NaN, Number.POSITIVE_INFINITY].map(isCustomSide)).toEqual([false, false, false, false])
   })

   it('sizes a page by its shape, and a custom paper as it is', () => {
      expect(pageSizeMm({ paper: 'a4', landscape: true })).toEqual({ width: 297, height: 210 })
      expect(pageSizeMm({ paper: 'presentation-16-9', landscape: false })).toEqual({ width: 167.0625, height: 297 })
      expect(pageSizeMm({ paper: 'iso-c5', landscape: true })).toEqual({ width: 229, height: 162 })
      expect(pageSizeMm({ paper: { width: 170, height: 240 }, landscape: true })).toEqual({ width: 170, height: 240 })
      expect(pageOrientation({ paper: { width: 240, height: 170 }, landscape: false })).toBe('landscape')
      expect(pageOrientation({ paper: { width: 200, height: 200 }, landscape: false })).toBe('portrait')
   })

   it('writes sizes to the tenth, with a decimal comma in French', () => {
      expect(paperSizeText({ width: 215.9, height: 279.4 }, 'en')).toBe('215.9 x 279.4 mm')
      expect(paperSizeText({ width: 215.9, height: 279.4 }, 'fr')).toBe('215,9 x 279,4 mm')
      expect(paperSizeText({ width: 184.15, height: 266.7 }, 'en')).toBe('184.2 x 266.7 mm')
      expect(paperSizeText({ width: 297, height: 167.0625 }, 'en')).toBe('297 x 167.1 mm')
   })
})
