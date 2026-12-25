import { describe, expect, it } from 'vitest'

import { buildTypstFixture, sequentialIds } from './model/fixtures'
import { captureTypstTemplate } from './templateLibrary/typstTemplate'
import { blankTypstChoice, chooseTypstTemplate, pickTypstPaper, setTypstCustomSide, startingSchema, turnTypstPage, typstMarginsNote } from './newTypstChoice'
import { newSchemaRecord } from '../schemaRecord'
import { withPress } from './model/pressLayer'
import type { TypstDocument } from './model/types'

// The Typst side of the New document dialog: Blank or a template, the page, and the margins line.

function template(id: string, edit: (document: TypstDocument) => TypstDocument = document => document) {
   return captureTypstTemplate({
      name: id, source: { typst: edit(buildTypstFixture()), docTheme: 'dark', docAccent: '#ff8800' }, startsWith: 'pageTemplateAndText',
      thumbnail: null, id, createdAt: 1, now: 1, newId: sequentialIds('kept'),
   })
}

const letterhead = template('letterhead', document => ({
   ...document,
   masters: [{ ...document.masters[0], margins: { top: 25, right: 20, bottom: 25, left: 20 } }, document.masters[1]],
}))

describe('the Typst choice', () => {
   it('brings a template\'s page only (a Typst document has no accent or theme to choose); Blank keeps the page', () => {
      const blank = blankTypstChoice({ paper: 'a5', landscape: false })
      const chosen = chooseTypstTemplate(blank, letterhead)
      expect(chosen).toEqual({ templateId: 'letterhead', page: { paper: 'a4', landscape: false }, scaledMargins: false })
      expect(chooseTypstTemplate({ ...chosen, scaledMargins: true }, null)).toEqual({ ...chosen, templateId: null })
   })

   it('picks and turns the page under the orientation rule', () => {
      const blank = blankTypstChoice({ paper: 'a4', landscape: false })
      const slides = pickTypstPaper(blank, 'presentation-16-9')
      expect(slides.page).toEqual({ paper: 'presentation-16-9', landscape: true })
      expect(pickTypstPaper(slides, 'a4').page).toEqual({ paper: 'a4', landscape: false })
      expect(pickTypstPaper(turnTypstPage(blank, 'landscape'), 'a5').page).toEqual({ paper: 'a5', landscape: true })
   })

   it('sets a custom side in range only', () => {
      const custom = pickTypstPaper(blankTypstChoice({ paper: 'a4', landscape: false }), 'custom')
      expect(custom.page.paper).toEqual({ width: 210, height: 297 })
      expect(setTypstCustomSide(custom, 'width', 170).page.paper).toEqual({ width: 170, height: 297 })
      expect(setTypstCustomSide(custom, 'width', 5001)).toBe(custom)
      const a4 = blankTypstChoice({ paper: 'a4', landscape: false })
      expect(setTypstCustomSide(a4, 'width', 170)).toBe(a4)
   })
})

describe('startingSchema', () => {
   const priced = template('priced', document => withPress(document, { fields: [{ key: 'price', type: 'number' }], samples: [] }))
   const plain = template('plain', document => withPress(document, { fields: [], samples: [] }))
   const record = { ...newSchemaRecord('s', 'Label', ''), version: 2, revision: 'r2', published: [{ schemaFieldId: 'a', key: 'width', type: 'number' as const }], draft: [] }
   const choice = { ...blankTypstChoice({ paper: 'a4', landscape: false }), schema: record }

   it('is the saved version of the schema chosen, with Blank or a template that has no field', () => {
      expect(startingSchema(choice, null)).toEqual({ id: 's', name: 'Label', version: 2, revision: 'r2', fields: record.published })
      expect(startingSchema(chooseTypstTemplate(choice, plain), plain)?.version).toBe(2)
      expect(startingSchema(blankTypstChoice(choice.page), null)).toBeNull()
   })

   it('is none with a template that has fields, and is back with Blank', () => {
      const withTemplate = chooseTypstTemplate(choice, priced)
      expect(startingSchema(withTemplate, priced)).toBeNull()
      expect(startingSchema(chooseTypstTemplate(withTemplate, null), null)?.name).toBe('Label')
   })
})

describe('typstMarginsNote', () => {
   it('gives Blank the margins scaled to the paper', () => {
      expect(typstMarginsNote(blankTypstChoice({ paper: 'a4', landscape: false }), null)).toEqual({ kind: 'blank', marginMm: 20 })
      expect(typstMarginsNote(blankTypstChoice({ paper: 'a6', landscape: false }), null)).toEqual({ kind: 'blank', marginMm: 12.5 })
   })

   it('says the margins a new document will get in another unit, rounded as they will be stored', () => {
      expect(typstMarginsNote(blankTypstChoice({ paper: 'a4', landscape: false }), null, 'in')).toEqual({ kind: 'blank', marginMm: 19.05 })
      expect(typstMarginsNote(blankTypstChoice({ paper: 'a5', landscape: false }), null, 'cm')).toEqual({ kind: 'blank', marginMm: 20 })
      const chosen = chooseTypstTemplate(blankTypstChoice({ paper: 'a4', landscape: false }), letterhead)
      expect(typstMarginsNote(chosen, letterhead, 'in')).toEqual({ kind: 'template', margins: { top: 25, right: 20, bottom: 25, left: 20 } })
      const card = { ...pickTypstPaper(chosen, 'eu-business-card'), scaledMargins: true }
      expect(typstMarginsNote(card, letterhead, 'in')).toMatchObject({ kind: 'scaled', marginMm: 6.35 })
   })

   it('names a template\'s own margins on its paper', () => {
      const chosen = chooseTypstTemplate(blankTypstChoice({ paper: 'a4', landscape: false }), letterhead)
      expect(typstMarginsNote(chosen, letterhead)).toEqual({ kind: 'template', margins: { top: 25, right: 20, bottom: 25, left: 20 } })
   })

   it('says what a template was made for on another paper, and warns when its margins leave little room', () => {
      const chosen = chooseTypstTemplate(blankTypstChoice({ paper: 'a4', landscape: false }), letterhead)
      expect(typstMarginsNote(pickTypstPaper(chosen, 'a5'), letterhead)).toEqual({ kind: 'madeFor', madeFor: { paper: 'a4', landscape: false }, smallRoom: null })
      const card = pickTypstPaper(chosen, 'eu-business-card')
      expect(typstMarginsNote(card, letterhead)).toEqual({ kind: 'madeFor', madeFor: { paper: 'a4', landscape: false }, smallRoom: { width: 45, height: 5 } })
      expect(typstMarginsNote({ ...card, scaledMargins: true }, letterhead)).toEqual({ kind: 'scaled', marginMm: 6.5, madeFor: { paper: 'a4', landscape: false } })
   })
})
