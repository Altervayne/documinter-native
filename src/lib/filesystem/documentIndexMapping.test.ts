import { describe, it, expect } from 'vitest'
import {
   INDEX_SCHEMA_VERSION,
   SCHEMA_STATEMENTS,
   buildDocumentSearchText,
   documentRecordToRow,
   rowToDocumentRecord,
   folderRecordToRow,
   rowToFolderRecord,
   escapeFtsQuery,
} from './documentIndexMapping'
import type { BinderDocumentRecord, BinderFolderRecord } from '../../types'

const record: BinderDocumentRecord = {
   id:           'doc-1',
   kind:         'documint',
   meta:         {
      title:  'Release Notes',
      fields: [
         { id: 'f1', label: 'Author', value: 'Florian',  position: 'above' },
         { id: 'f2', label: 'Status', value: 'Draft',    position: 'below' },
      ],
   },
   createdAt:    '2026-01-01T00:00:00.000Z',
   updatedAt:    '2026-02-02T00:00:00.000Z',
   lastOpenedAt: '2026-03-03T00:00:00.000Z',
   folderId:     '0',
   sortOrder:    5,
   sectionTitles:   ['Overview', 'Details'],
   contentText:     'first body second body',
   previewSections: [{ title: 'Overview', blocks: [{ id: 'b1', type: 'p', richText: [{ text: 'first body' }] }] }],
   docTheme:     'dark',
   docAccent:    '#abcdef',
   schemaVersion: 4,
}

describe('SCHEMA_STATEMENTS', () => {
   it('declares the five tables, an FTS5 virtual table, and a stable schema version', () => {
      const joined = SCHEMA_STATEMENTS.join('\n')
      expect(joined).toContain('CREATE TABLE IF NOT EXISTS documents')
      expect(joined).toContain('CREATE VIRTUAL TABLE IF NOT EXISTS documents_fts USING fts5(search_text)')
      expect(joined).toContain('CREATE TABLE IF NOT EXISTS folders')
      expect(joined).toContain('CREATE TABLE IF NOT EXISTS meta')
      expect(joined).toContain('CREATE TABLE IF NOT EXISTS previews')
      expect(INDEX_SCHEMA_VERSION).toBe(4)
   })

   it('declares the kind column on the documents table', () => {
      expect(SCHEMA_STATEMENTS.join('\n')).toContain('kind TEXT')
   })

   it('declares the press column on the documents table', () => {
      expect(SCHEMA_STATEMENTS.join('\n')).toContain('press INTEGER')
   })
})

describe('buildDocumentSearchText', () => {
   it('replicates the matchesText haystack: title + field label/value + section titles + contentText', () => {
      const text = buildDocumentSearchText(record)
      expect(text).toBe('release notes author florian status draft overview details first body second body')
   })

   it('handles empty meta fields, empty section titles, and empty contentText', () => {
      const empty: BinderDocumentRecord = {
         ...record,
         meta:          { title: 'Only Title', fields: [] },
         sectionTitles: [],
         contentText:   '',
      }
      // Empty field list -> empty fieldText; empty sectionTitles -> empty join; trailing empty contentText.
      // The join preserves the (now blank) slots exactly as matchesText does.
      expect(buildDocumentSearchText(empty)).toBe('only title   ')
   })

   it('tolerates a nullish contentText the same way matchesText does', () => {
      const missing = { ...record, sectionTitles: ['Overview'], contentText: undefined } as unknown as BinderDocumentRecord
      expect(buildDocumentSearchText(missing)).toBe('release notes author florian status draft overview ')
   })
})

describe('document row round-trip', () => {
   it('is lossless across every persisted field (contentText excluded by design, it lives in FTS)', () => {
      const row = documentRecordToRow(record, 'folder/release-notes.mint')
      expect(row.path).toBe('folder/release-notes.mint')
      expect(row.title).toBe('Release Notes')
      expect(row.lastOpenedAt).toBe('2026-03-03T00:00:00.000Z')

      const restored = rowToDocumentRecord(row)
      // contentText is intentionally not stored on the documents row (FTS-only); everything else survives.
      expect(restored).toEqual({ ...record, contentText: '' })
   })

   it('round-trips a typst kind and maps a legacy row with no kind to documint', () => {
      const typstRow = documentRecordToRow({ ...record, kind: 'typst' }, 'a.mint')
      expect(typstRow.kind).toBe('typst')
      expect(rowToDocumentRecord(typstRow).kind).toBe('typst')

      // A row from before the kind column carries a NULL / absent value, which must read as documint.
      const legacyRow = { ...documentRecordToRow(record, 'b.mint'), kind: null as unknown as string }
      expect(rowToDocumentRecord(legacyRow).kind).toBe('documint')
   })

   it('round-trips the Press fact and reads a row with no fact as unknown', () => {
      const pressRow = documentRecordToRow({ ...record, kind: 'typst', press: true }, 'a.mint')
      expect(pressRow.press).toBe(1)
      expect(rowToDocumentRecord(pressRow).press).toBe(true)

      const plainRow = documentRecordToRow({ ...record, kind: 'typst', press: false }, 'b.mint')
      expect(plainRow.press).toBe(0)
      expect(rowToDocumentRecord(plainRow).press).toBe(false)

      // A record that never stated the fact binds NULL, and a NULL or missing column reads back unknown, not false.
      const unstated = documentRecordToRow({ ...record, kind: 'typst' }, 'c.mint')
      expect(unstated.press).toBeNull()
      expect(rowToDocumentRecord(unstated).press).toBeUndefined()
      const beforeColumn = { ...unstated } as Partial<typeof unstated>
      delete beforeColumn.press
      expect(rowToDocumentRecord(beforeColumn as typeof unstated).press).toBeUndefined()
   })

   it('coerces a never-opened document lastOpenedAt through null and back to undefined', () => {
      const neverOpened: BinderDocumentRecord = { ...record, lastOpenedAt: undefined }
      const row = documentRecordToRow(neverOpened, 'a.mint')
      expect(row.lastOpenedAt).toBeNull()

      const restored = rowToDocumentRecord(row)
      expect(restored.lastOpenedAt).toBeUndefined()
      expect('lastOpenedAt' in restored).toBe(true)
   })
})

describe('document row preview join', () => {
   const joined = {
      preview_hash: 'abc123', preview_pageCount: 4, preview_widthPt: 595.28, preview_heightPt: 841.89,
      preview_forUpdatedAt: '2026-02-02T00:00:00.000Z', preview_renderVersion: 1,
   }

   it('maps the joined columns onto record.preview', () => {
      const row = { ...documentRecordToRow(record, 'a.mint'), ...joined }
      expect(rowToDocumentRecord(row).preview).toEqual({
         pageCount: 4, widthPt: 595.28, heightPt: 841.89, hash: 'abc123', forUpdatedAt: '2026-02-02T00:00:00.000Z', renderVersion: 1,
      })
   })

   it('reads an all-NULL join (no stored preview) as unknown, never as zero pages', () => {
      const nulls = {
         preview_hash: null, preview_pageCount: null, preview_widthPt: null, preview_heightPt: null,
         preview_forUpdatedAt: null, preview_renderVersion: null,
      }
      expect(rowToDocumentRecord({ ...documentRecordToRow(record, 'a.mint'), ...nulls }).preview).toBeUndefined()
      expect(rowToDocumentRecord(documentRecordToRow(record, 'a.mint')).preview).toBeUndefined()
   })

   it('never writes the preview into the documents row', () => {
      const row = documentRecordToRow({ ...record, preview: { pageCount: 2, widthPt: 1, heightPt: 1, hash: 'h', forUpdatedAt: '', renderVersion: 1 } }, 'a.mint')
      expect(Object.keys(row).some(key => key.startsWith('preview_') && key !== 'preview_json')).toBe(false)
   })
})

describe('folder row round-trip', () => {
   it('maps id <-> path and is lossless across every folder field', () => {
      const folder: BinderFolderRecord = {
         id:        'work/reports',
         name:      'Reports',
         parentId:  'work',
         createdAt: '2026-01-01T00:00:00.000Z',
         updatedAt: '2026-01-02T00:00:00.000Z',
         sortOrder: 2,
      }
      const row = folderRecordToRow(folder)
      expect(row.path).toBe('work/reports')
      expect(rowToFolderRecord(row)).toEqual(folder)
   })
})

describe('escapeFtsQuery', () => {
   it('quotes each token and appends a prefix star', () => {
      expect(escapeFtsQuery('release notes')).toBe('"release"* "notes"*')
   })

   it('returns empty for empty, whitespace, and all-punctuation input', () => {
      expect(escapeFtsQuery('')).toBe('')
      expect(escapeFtsQuery('   ')).toBe('')
      expect(escapeFtsQuery('*** --- (((')).toBe('')
   })

   it('neutralizes embedded double-quotes, stars, parens, and dashes without leaking FTS5 syntax', () => {
      expect(escapeFtsQuery('foo"bar')).toBe('"foobar"*')
      expect(escapeFtsQuery('foo*')).toBe('"foo*"*')
      expect(escapeFtsQuery('(foo)')).toBe('"(foo)"*')
      expect(escapeFtsQuery('-foo')).toBe('"-foo"*')
   })

   it('keeps FTS5 operator words as literal quoted terms, not operators', () => {
      expect(escapeFtsQuery('cats AND dogs')).toBe('"cats"* "AND"* "dogs"*')
   })

   it('keeps alphanumeric-bearing tokens and drops pure-punctuation ones in a mixed query', () => {
      expect(escapeFtsQuery('doc - v2')).toBe('"doc"* "v2"*')
   })
})
