import { describe, it, expect } from 'vitest'

import { emitTypstDocument } from './emitDocument'
import { flowDocument, testMaster, TEST_ENVELOPE } from './emitTestDocuments'
import { typstPageWords } from './pageWords'

describe('typstPageWords', () => {
   it('follows the document language, whatever the interface speaks', () => {
      expect(typstPageWords('fr', 'en')).toEqual({ page: 'Page', of: 'sur' })
      expect(typstPageWords('en', 'fr')).toEqual({ page: 'Page', of: 'of' })
      expect(typstPageWords('FR', 'en')).toEqual({ page: 'Page', of: 'sur' })
   })

   it('keeps the interface language for a document with no language, or one the app has no words for', () => {
      expect(typstPageWords(undefined, 'fr')).toEqual({ page: 'Page', of: 'sur' })
      expect(typstPageWords('de', 'en')).toEqual({ page: 'Page', of: 'of' })
   })

   it('prints "Page 1 sur 2" in the footer of a French document on an English interface', () => {
      const document = flowDocument([], {
         styles:  { base: 'plain', text: { lang: 'fr' } },
         masters: [testMaster({ footer: [{ kind: 'pageNumber', id: 'number', style: 'pageOf' }] })],
      })
      const source = emitTypstDocument(document, { ...TEST_ENVELOPE, pageWords: typstPageWords(document.styles.text?.lang, 'en') }).main
      expect(source).toContain('"Page " + str(counter(page).get().first()) + " sur " + str(counter(page).final().first())')
   })
})
