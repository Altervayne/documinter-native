import { describe, expect, it } from 'vitest'

import { createFirstSaves } from './firstSaves'
import { withSavedVersion } from './openDocument'
import { mkSection } from './document'
import { blankTypstDocument } from './typst/model/blank'
import { sequentialIds } from './typst/model/fixtures'

import type { SavedDocument } from './documentPersistence'
import type { OpenDocument } from '../types'

// What a save leaves a tab in, when the tab was edited during the write.

const common = {
   tabKey: 'tab', meta: { title: 'Report', fields: [] }, docTheme: 'light' as const, docAccent: '#2dcea8',
   documentId: 'doc', saveStatus: 'saving' as const, pendingNewDocFolderId: null, syncedUpdatedAt: 'before',
}
const documint: OpenDocument = { ...common, kind: 'documint', sections: [mkSection('Intro')], presentation: undefined, format: undefined }
const typst: OpenDocument = { ...common, kind: 'typst', typst: blankTypstDocument({ masterName: 'Page', newId: sequentialIds('n') }) }

const edits: [string, OpenDocument, Partial<OpenDocument>][] = [
   ...[documint, typst].flatMap((tab): [string, OpenDocument, Partial<OpenDocument>][] => [
      [`${tab.kind} title`, tab, { meta: { title: 'Other', fields: [] } }],
      [`${tab.kind} theme`, tab, { docTheme: 'dark' }],
      [`${tab.kind} accent`, tab, { docAccent: '#112233' }],
   ]),
   ['documint sections', documint, { sections: [mkSection('Intro')] }],
   ['documint presentation', documint, { presentation: {} } as Partial<OpenDocument>],
   ['documint format', documint, { format: { kind: 'a4-portrait' } } as Partial<OpenDocument>],
   ['typst page', typst, { typst: { ...(typst.kind === 'typst' ? typst.typst : null) } } as Partial<OpenDocument>],
]

describe('a tab once a save of it landed', () => {
   it.each(edits)('is still unsaved after an edit of the %s during the write', (_what, written, edit) => {
      const edited = { ...written, ...edit } as OpenDocument
      const landed = withSavedVersion(edited, written, 'doc', 'after')
      expect(landed).toEqual({ ...edited, saveStatus: 'dirty', syncedUpdatedAt: 'after', ...(written.kind === 'typst' ? { syncedTypst: written.typst } : {}) })
   })

   it('is saved when nothing changed', () => {
      for (const tab of [documint, typst]) expect(withSavedVersion({ ...tab }, tab, 'doc', 'after')).toMatchObject({ saveStatus: 'saved', syncedUpdatedAt: 'after' })
   })

   it('is left alone when it took another file meanwhile', () => {
      const moved = { ...typst, documentId: 'copy' }
      expect(withSavedVersion(moved, typst, 'doc', 'after')).toBe(moved)
   })
})

describe('the first save of a tab', () => {
   it('gives its file to the saves that come after it, until the tab has none any more', async () => {
      const firstSaves = createFirstSaves()
      expect(firstSaves.landing('tab')).toBeNull()
      let land: (saved: SavedDocument) => void = () => {}
      const save = new Promise<SavedDocument>(resolve => { land = resolve })
      expect(firstSaves.track('tab', save)).toBe(save)
      const waiting = firstSaves.landing('tab')
      expect(firstSaves.landing('other')).toBeNull()
      expect(firstSaves.idOf('tab')).toBeNull()
      land({ savedId: 'new', record: null })
      await waiting
      expect(firstSaves.landing('tab')).toBeNull()
      expect(firstSaves.idOf('tab')).toBe('new')
      firstSaves.forget('tab')
      const failed = Promise.reject<SavedDocument>(new Error('locked'))
      void firstSaves.track('tab', failed).catch(() => {})
      await firstSaves.landing('tab')
      expect(firstSaves.landing('tab')).toBeNull()
      expect(firstSaves.idOf('tab')).toBeNull()
   })
})
