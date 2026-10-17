import { describe, it, expect } from 'vitest'
import {
   RECORD_SCHEMA_VERSION,
   buildDocumentRecord, cloneSectionsWithFreshIds,
   assembleLoadedDocument, migrateListRecord, splitLoadedDocument,
} from './documentRecord'
import { buildPressFixture, buildTypstFixture } from './typst/model/fixtures'
import type { BinderDocumentRecord, DocMeta, Section } from '../types'

const meta: DocMeta = { title: 'Doc', fields: [] }

const sections: Section[] = [
   {
      id: 's1', title: 'Alpha', collapsed: false,
      blocks: [{ id: 'b1', type: 'p', richText: [{ text: 'hello world' }] }],
   },
   {
      id: 's2', title: 'Beta', collapsed: false,
      blocks: [{ id: 'b2', type: 'p', richText: [{ text: 'second body' }] }],
   },
]

describe('buildDocumentRecord', () => {
   it('derives the light-record shape from sections and passes the rest through', () => {
      const record = buildDocumentRecord({
         id: 'doc-1',
         content: { kind: 'documint', sections },
         meta,
         docTheme: 'dark',
         docAccent: '#abcdef',
         createdAt: '2026-01-01T00:00:00.000Z',
         updatedAt: '2026-01-02T00:00:00.000Z',
         lastOpenedAt: undefined,
         folderId: '0',
         sortOrder: 3,
      })
      expect(record.id).toBe('doc-1')
      expect(record.meta).toBe(meta)
      expect(record.createdAt).toBe('2026-01-01T00:00:00.000Z')
      expect(record.updatedAt).toBe('2026-01-02T00:00:00.000Z')
      expect(record.lastOpenedAt).toBeUndefined()
      expect(record.folderId).toBe('0')
      expect(record.sortOrder).toBe(3)
      expect(record.sectionTitles).toEqual(['Alpha', 'Beta'])
      expect(record.contentText).toContain('hello world')
      expect(record.contentText).toContain('second body')
      expect(record.previewSections.map(section => section.title)).toEqual(['Alpha', 'Beta'])
      expect(record.docTheme).toBe('dark')
      expect(record.docAccent).toBe('#abcdef')
      expect(record.kind).toBe('documint')
      expect(record.schemaVersion).toBe(RECORD_SCHEMA_VERSION)
   })

   it('reads a Typst document: level-1 headings as titles, every text as search text, leaves as the preview', () => {
      const record = buildDocumentRecord({
         id: 'doc-typst',
         content: { kind: 'typst', typst: buildTypstFixture() },
         meta,
         docTheme: 'light',
         docAccent: '#2dcea8',
         createdAt: '2026-01-01T00:00:00.000Z',
         updatedAt: '2026-01-01T00:00:00.000Z',
         lastOpenedAt: undefined,
         folderId: '0',
         sortOrder: 0,
      })
      expect(record.kind).toBe('typst')
      expect(record.sectionTitles).toEqual(['Section'])
      // Flow, grid cells, masters, the title and raw source all reach the search text.
      for (const text of ['Bonjour', 'Droite', 'En-t\u00eate', 'Pied', 'Brouillon', 'Rapport', '#lorem(5)', 'H1']) {
         expect(record.contentText).toContain(text)
      }
      expect(record.previewSections.map(section => section.title)).toEqual(['Section'])
      expect(record.previewSections[0].blocks.map(block => block.id)).toContain('paragraph')
      // Image bytes never reach a card.
      expect(record.previewSections[0].blocks.find(block => block.id === 'cell-image')?.src).toBe('')
   })
})

describe('buildDocumentRecord press', () => {
   function recordOf(content: Parameters<typeof buildDocumentRecord>[0]['content']) {
      return buildDocumentRecord({
         id: 'doc', content, meta, docTheme: 'light', docAccent: '#2dcea8', createdAt: '', updatedAt: '', lastOpenedAt: undefined, folderId: '0', sortOrder: 0,
      })
   }

   it('is true for a Typst document with a field that holds a value', () => {
      expect(recordOf({ kind: 'typst', typst: buildPressFixture() }).press).toBe(true)
   })

   it('is false for a Typst document whose data layer holds only groups', () => {
      const typst = buildPressFixture()
      typst.press!.fields = [{ key: 'client', type: 'object', fields: [{ key: 'address', type: 'object', fields: [] }] }, { key: 'items', type: 'array', itemType: 'object', fields: [] }]
      expect(recordOf({ kind: 'typst', typst }).press).toBe(false)
   })

   it('is false for a Typst document with no data layer, and for a Documint document', () => {
      expect(recordOf({ kind: 'typst', typst: buildTypstFixture() }).press).toBe(false)
      expect(recordOf({ kind: 'documint', sections }).press).toBe(false)
   })

   it('follows the content: adding the first field flips it on, removing the last flips it off', () => {
      const typst = buildTypstFixture()
      expect(recordOf({ kind: 'typst', typst }).press).toBe(false)
      const filled = { ...typst, press: { fields: [{ key: 'total', type: 'number' as const }], samples: [] } }
      expect(recordOf({ kind: 'typst', typst: filled }).press).toBe(true)
      const emptied = { ...filled, press: { fields: [], samples: [] } }
      expect(recordOf({ kind: 'typst', typst: emptied }).press).toBe(false)
   })
})

describe('cloneSectionsWithFreshIds', () => {
   it('mints fresh section + block ids without aliasing the source', () => {
      let counter = 0
      const cloned = cloneSectionsWithFreshIds(sections, () => `fresh-${counter++}`)
      expect(cloned.map(section => section.id)).toEqual(['fresh-0', 'fresh-1'])
      expect(cloned[0].blocks[0].id).not.toBe(sections[0].blocks[0].id)
      expect(cloned[0].title).toBe('Alpha')
      // The source sections keep their original ids (no in-place mutation).
      expect(sections[0].id).toBe('s1')
   })
})

describe('assembleLoadedDocument', () => {
   it('migrates ids, normalizes presentation to undefined when absent, and format to a concrete default', () => {
      const loaded = assembleLoadedDocument({
         meta,
         sections,
         docTheme: 'light',
         docAccent: '#123456',
      })
      expect(loaded.docTheme).toBe('light')
      expect(loaded.docAccent).toBe('#123456')
      expect(loaded.presentation).toBeUndefined()
      // format normalizes to a concrete DocFormat even when absent (infinite default).
      expect(loaded.format).toEqual({ kind: 'infinite' })
      expect(loaded.kind).toBe('documint')
      if (loaded.kind !== 'documint') return
      expect(loaded.sections.map(section => section.title)).toEqual(['Alpha', 'Beta'])
   })
})

describe('splitLoadedDocument', () => {
   it('gives a Typst document no Documint chrome', () => {
      const typst = buildTypstFixture()
      const split = splitLoadedDocument({ kind: 'typst', meta, typst, docTheme: 'dark', docAccent: '#123456', updatedAt: '' })
      expect(split.state).toEqual({ kind: 'typst', meta, typst })
      expect(split.presentation).toEqual({ docTheme: 'dark', docAccent: '#123456' })
   })
})

describe('migrateListRecord', () => {
   it('normalizes a legacy flat meta up to the freeform { title, fields } shape', () => {
      const legacy = {
         id: 'doc-1', createdAt: '', updatedAt: '', lastOpenedAt: undefined,
         folderId: '0', sortOrder: 0, sectionTitles: [], contentText: '',
         previewSections: [], docTheme: 'light', docAccent: '#000',
         schemaVersion: 1,
         meta: { title: 'Legacy', module: 'Ops' },
      } as unknown as BinderDocumentRecord
      const migrated = migrateListRecord(legacy)
      expect(migrated.meta.title).toBe('Legacy')
      expect(Array.isArray(migrated.meta.fields)).toBe(true)
      expect(migrated.meta.fields.some(field => field.value === 'Ops')).toBe(true)
   })
})
