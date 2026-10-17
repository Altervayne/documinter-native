import { describe, expect, it } from 'vitest'

import { filterTemplates, templateDisplayName, templateKind } from './templateFilter'
import { BUILT_IN_TEMPLATES, type DocumentTemplate } from './documentTemplate'
import { buildTypstFixture, PNG_DATA_URL, sequentialIds } from './typst/model/fixtures'
import { captureTypstTemplate } from './typst/templateLibrary/typstTemplate'
import { translations } from './i18n'
import type { LibraryTemplate } from './libraryTemplate'

// What the Templates page shows: the search matches the name as written, the kind switch keeps one document type,
// and the built-in default layout is named in the app language.

const FIELD_REPORT: DocumentTemplate = {
   id: 'report', name: 'Field report', createdAt: 1, updatedAt: 1, meta: { title: '', fields: [] }, docTheme: 'light', docAccent: '#2dcea8',
}
const INVOICE = captureTypstTemplate({
   name: 'Invoice', source: { typst: buildTypstFixture(), docTheme: 'light', docAccent: '#2dcea8' }, startsWith: 'pageTemplateAndText',
   thumbnail: PNG_DATA_URL, id: 'typst-invoice', createdAt: 1, now: 2, newId: sequentialIds('kept'),
})
const LIBRARY: LibraryTemplate[] = [FIELD_REPORT, INVOICE]
const nameOf = (template: LibraryTemplate) => template.name

describe('templateKind', () => {
   it('tells a Typst template from a Documint one', () => {
      expect(templateKind(FIELD_REPORT)).toBe('documint')
      expect(templateKind(INVOICE)).toBe('typst')
   })
})

describe('filterTemplates', () => {
   it('keeps everything for an empty search and the all switch', () => {
      expect(filterTemplates(LIBRARY, '', 'all', nameOf)).toEqual(LIBRARY)
      expect(filterTemplates(LIBRARY, '   ', 'all', nameOf)).toEqual(LIBRARY)
   })

   it('matches the name anywhere in it, whatever its case', () => {
      expect(filterTemplates(LIBRARY, 'REPORT', 'all', nameOf)).toEqual([FIELD_REPORT])
      expect(filterTemplates(LIBRARY, 'voic', 'all', nameOf)).toEqual([INVOICE])
      expect(filterTemplates(LIBRARY, 'zzz', 'all', nameOf)).toEqual([])
   })

   it('keeps one kind, and ands it with the search', () => {
      expect(filterTemplates(LIBRARY, '', 'typst', nameOf)).toEqual([INVOICE])
      expect(filterTemplates(LIBRARY, '', 'documint', nameOf)).toEqual([FIELD_REPORT])
      expect(filterTemplates(LIBRARY, 'invoice', 'documint', nameOf)).toEqual([])
   })
})

describe('templateDisplayName', () => {
   it('translates the built-in default layout and leaves every other name alone', () => {
      const builtIn = BUILT_IN_TEMPLATES.find(template => template.id === 'builtin-default') as DocumentTemplate
      expect(templateDisplayName(builtIn, translations.en)).toBe('Default layout')
      expect(templateDisplayName(builtIn, translations.fr)).toBe(translations.fr.templateBuiltinDefault)
      expect(templateDisplayName(FIELD_REPORT, translations.fr)).toBe('Field report')
   })
})
