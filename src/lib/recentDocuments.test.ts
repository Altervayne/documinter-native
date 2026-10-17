import { describe, expect, it } from 'vitest'
import { recentDocuments } from './recentDocuments'
import type { BinderDocumentRecord, BinderFolderRecord } from '../types'

function record(id: string, updatedAt: string, lastOpenedAt?: string, folderId = '0'): BinderDocumentRecord {
   return {
      id, kind: 'documint', meta: { title: id, fields: [] }, createdAt: updatedAt, updatedAt, lastOpenedAt, folderId,
      sortOrder: 0, sectionTitles: [], contentText: '', previewSections: [], docTheme: 'light', docAccent: '#2dcea8', schemaVersion: 1,
   }
}

function folder(id: string, name: string, parentId = '0'): BinderFolderRecord {
   return { id, name, parentId, createdAt: '', updatedAt: '', sortOrder: 0 }
}

describe('recentDocuments', () => {
   it('carries the Press fact, and reads a record that never stated it as not Press', () => {
      const recents = recentDocuments([
         { ...record('press', '2026-10-03T00:00:00Z'), kind: 'typst', press: true },
         { ...record('plain', '2026-10-02T00:00:00Z'), kind: 'typst', press: false },
         { ...record('unknown', '2026-10-01T00:00:00Z'), kind: 'typst' },
      ], [])
      expect(recents.map(recent => [recent.id, recent.press])).toEqual([['press', true], ['plain', false], ['unknown', false]])
   })

   it('orders by the later of the last open and the last save, newest first', () => {
      const recents = recentDocuments([
         record('saved-late', '2026-10-05T00:00:00Z'),
         record('opened-late', '2026-09-01T00:00:00Z', '2026-10-06T00:00:00Z'),
         record('old', '2026-08-01T00:00:00Z', '2026-08-02T00:00:00Z'),
      ], [])
      expect(recents.map(recent => recent.id)).toEqual(['opened-late', 'saved-late', 'old'])
      expect(recents[0].touchedAt).toBe('2026-10-06T00:00:00Z')
   })

   it('keeps six', () => {
      const records = Array.from({ length: 9 }, (_, index) => record(`doc-${index}`, `2026-10-0${index + 1}T00:00:00Z`))
      expect(recentDocuments(records, [])).toHaveLength(6)
   })

   it('names the folder path from the root down, empty at the root', () => {
      const folders = [folder('invoices', 'Invoices'), folder('year', '2026', 'invoices')]
      const recents = recentDocuments([record('nested', '2026-10-01T00:00:00Z', undefined, 'year'), record('root', '2026-09-01T00:00:00Z')], folders)
      expect(recents.map(recent => recent.folderPath)).toEqual(['Invoices / 2026', ''])
   })

   it('stops on a folder cycle or a missing parent', () => {
      const folders = [folder('a', 'A', 'b'), folder('b', 'B', 'a'), folder('orphan', 'Orphan', 'missing')]
      const recents = recentDocuments([record('cycle', '2026-10-02T00:00:00Z', undefined, 'a'), record('lost', '2026-10-01T00:00:00Z', undefined, 'orphan')], folders)
      expect(recents.map(recent => recent.folderPath)).toEqual(['B / A', 'Orphan'])
   })
})
