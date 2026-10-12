import { describe, expect, it } from 'vitest'

import { buildTypstFixture, sequentialIds } from '../model/fixtures'
import { pickPaper } from '../paperChoice'
import { captureTypstTemplate, instantiateTypstTemplate } from './typstTemplate'
import { isSamePage, templatePage, withTemplatePaper } from './templatePaper'
import type { PageShape } from '../paperCatalog'
import type { PageGuide, TypstDocument } from '../model/types'

// A new document made from a Typst template on a paper the template was not made for.

function letterTemplate(typst: TypstDocument = buildTypstFixture(), startsWith: 'pageTemplate' | 'pageTemplateAndText' = 'pageTemplateAndText') {
   return captureTypstTemplate({
      name: 'Letter', source: { typst, docTheme: 'light', docAccent: '#2dcea8' }, startsWith,
      thumbnail: null, id: 'letter', createdAt: 1, now: 1, newId: sequentialIds('kept'),
   })
}

// A totals column at 160 mm, past an A5 page's 148 mm width, and a horizontal guide at 130 mm.
const GUIDES: PageGuide[] = [
   { id: 'totals', axis: 'vertical', at: { unit: 'mm', value: 160 } },
   { id: 'terms', axis: 'horizontal', at: { unit: 'mm', value: 130 } },
]

function guidedFixture(): TypstDocument {
   const document = buildTypstFixture()
   document.masters[0] = { ...document.masters[0], guides: GUIDES, guidesLocked: true }
   return document
}

describe('templatePage / isSamePage', () => {
   it('reads the first page template\'s paper and shape', () => {
      expect(templatePage(buildTypstFixture())).toEqual({ paper: 'a4', landscape: false })
   })

   it('compares catalog papers with their shape and custom papers by size', () => {
      expect(isSamePage({ paper: 'a4', landscape: false }, { paper: 'a4', landscape: true })).toBe(false)
      expect(isSamePage({ paper: { width: 170, height: 240 }, landscape: false }, { paper: { width: 170, height: 240 }, landscape: false })).toBe(true)
      expect(isSamePage({ paper: { width: 170, height: 240 }, landscape: false }, { paper: { width: 170, height: 241 }, landscape: false })).toBe(false)
      expect(isSamePage({ paper: 'a4', landscape: false }, { paper: { width: 210, height: 297 }, landscape: false })).toBe(false)
   })
})

describe('withTemplatePaper', () => {
   it('leaves a document on the template\'s own page as it is', () => {
      const made = instantiateTypstTemplate(letterTemplate(), sequentialIds('new')).typst
      expect(withTemplatePaper(made, { paper: 'a4', landscape: false }, true)).toBe(made)
   })

   it('moves the page templates on the template\'s paper to the chosen one, under the orientation rule, margins kept', () => {
      const made = instantiateTypstTemplate(letterTemplate(), sequentialIds('new')).typst
      const page: PageShape = pickPaper(templatePage(made), 'presentation-16-9')
      expect(page).toEqual({ paper: 'presentation-16-9', landscape: true })
      const moved = withTemplatePaper(made, page, false)
      expect(moved.masters[0]).toMatchObject({ paper: 'presentation-16-9', landscape: true, margins: { top: 20, right: 20, bottom: 20, left: 20 } })
      expect(moved.masters[0].items).toEqual(made.masters[0].items)
      // The landscape A4 page template was on a paper of its own, and keeps it.
      expect(moved.masters[1]).toEqual(made.masters[1])
      expect(moved.flow).toBe(made.flow)
   })

   it('scales the margins to the chosen paper when asked', () => {
      const made = instantiateTypstTemplate(letterTemplate(), sequentialIds('new')).typst
      const moved = withTemplatePaper(made, pickPaper(templatePage(made), 'eu-business-card'), true)
      expect(moved.masters[0]).toMatchObject({ paper: 'eu-business-card', landscape: true, margins: { top: 6.5, right: 6.5, bottom: 6.5, left: 6.5 } })
   })

   it('lands scaled margins on the round values of the unit lengths show in, and keeps kept margins as they are', () => {
      const made = instantiateTypstTemplate(letterTemplate(), sequentialIds('new')).typst
      const page = pickPaper(templatePage(made), 'a5')
      expect(withTemplatePaper(made, page, true, 'in').masters[0].margins).toEqual({ top: 19.05, right: 19.05, bottom: 19.05, left: 19.05 })
      expect(withTemplatePaper(made, page, false, 'in').masters[0].margins).toEqual(made.masters[0].margins)
   })

   it('moves to a custom paper, and refuses a custom side out of range', () => {
      const made = instantiateTypstTemplate(letterTemplate(), sequentialIds('new')).typst
      expect(withTemplatePaper(made, { paper: { width: 170, height: 240 }, landscape: false }, false).masters[0]).toMatchObject({ paper: { width: 170, height: 240 } })
      expect(withTemplatePaper(made, { paper: { width: 10, height: 240 }, landscape: false }, false).masters[0].paper).toBe('a4')
   })
})

describe('guides saved with a page template', () => {
   it('travel into the saved template and the documents made from it, with their lock, in either kind of template', () => {
      for (const startsWith of ['pageTemplate', 'pageTemplateAndText'] as const) {
         const template = letterTemplate(guidedFixture(), startsWith)
         expect(template.typst.masters[0]).toMatchObject({ guides: GUIDES, guidesLocked: true })
         const made = instantiateTypstTemplate(template, sequentialIds('new')).typst
         expect(made.masters[0].id).not.toBe(template.typst.masters[0].id)
         expect(made.masters[0]).toMatchObject({ guides: GUIDES, guidesLocked: true })
         expect('guides' in made.masters[1]).toBe(false)
      }
   })

   it('stay where they were when the document is made on another paper, a guide past the new paper kept', () => {
      const made = instantiateTypstTemplate(letterTemplate(guidedFixture()), sequentialIds('new')).typst
      const moved = withTemplatePaper(made, pickPaper(templatePage(made), 'a5'), true)
      expect(moved.masters[0]).toMatchObject({ paper: 'a5', guides: GUIDES, guidesLocked: true })
   })
})
