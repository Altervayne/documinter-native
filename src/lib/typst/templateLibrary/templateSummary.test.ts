import { describe, expect, it } from 'vitest'

import { translations } from '../../i18n'
import { lengthFormat } from '../../lengthUnits'
import { buildPressFixture, buildTypstFixture } from '../model/fixtures'
import { summarizeTypstTemplate, templateSummaryLines } from './templateSummary'

// The Kept and Left out lists of Save as template, built from the document being saved.

const en = translations.en
const fr = translations.fr

describe('summarizeTypstTemplate', () => {
   it('reads the page templates, the paper, the text and the slots from the document', () => {
      const summary = summarizeTypstTemplate(buildTypstFixture(), 'pageTemplateAndText')
      expect(summary.pageTemplates).toEqual([
         { name: 'Main', itemCount: 2, hasHeader: true, hasFooter: true, hasPageParts: true, firstContentTopMm: 51 },
         { name: 'Wide', itemCount: 0, hasHeader: true, hasFooter: false, hasPageParts: true, firstContentTopMm: null },
      ])
      expect(summary).toMatchObject({ paper: 'a4', landscape: false, margins: { top: 20, right: 20, bottom: 20, left: 20 } })
      expect(summary).toMatchObject({ imageCount: 1, textBlockCount: 9, slotCount: 1, keptFieldCount: 0, language: null })
   })

   it('counts only the images and fields the page template keeps without the text', () => {
      const withoutText = summarizeTypstTemplate(buildTypstFixture(), 'pageTemplate')
      expect(withoutText.imageCount).toBe(0)
      const press = summarizeTypstTemplate(buildPressFixture(), 'pageTemplate')
      expect(press).toMatchObject({ keptFieldCount: 1, leftOutFieldCount: 12, keptSampleCount: 2, language: 'fr' })
   })
})

describe('templateSummaryLines', () => {
   it('lists what is kept, in English', () => {
      const lines = templateSummaryLines(summarizeTypstTemplate(buildPressFixture(), 'pageTemplateAndText'), en, lengthFormat('mm', en))
      expect(lines.kept.map(line => line.text)).toEqual([
         'Page template "Main": footer',
         'A4 portrait, margins top 20 mm, bottom 20 mm, left 20 mm, right 20 mm',
         'Styles and the document language (Français)',
         'The text: 4 blocks',
         '13 data fields and 2 samples',
      ])
      expect(lines.leftOut).toEqual(['The document title'])
   })

   it('says what the page template alone leaves out', () => {
      const lines = templateSummaryLines(summarizeTypstTemplate(buildPressFixture(), 'pageTemplate'), en, lengthFormat('mm', en))
      expect(lines.kept.map(line => line.kind)).toEqual(['pageTemplate', 'paper', 'styles', 'data'])
      expect(lines.kept[3].text).toBe('1 data field the page template reads, and 2 samples reshaped to them')
      expect(lines.leftOut).toEqual(['The text (4 blocks)', 'The document title', '12 data fields only the text reads'])
   })

   it('names the parts of a page template and where page one\'s text starts, in French', () => {
      const lines = templateSummaryLines(summarizeTypstTemplate(buildTypstFixture(), 'pageTemplateAndText'), fr, lengthFormat('mm', fr))
      expect(lines.kept[0].text).toBe('Modèle de page "Main" : 2 éléments de page, en-tête, pied de page, première page et pages suivantes ; texte de la page 1 à 51 mm')
      expect(lines.kept.map(line => line.kind)).toContain('images')
      expect(lines.leftOut).toEqual(['Le titre du document', 'Le contenu des zones : elles reviennent vides, avec leur texte indicatif'])
   })
})
