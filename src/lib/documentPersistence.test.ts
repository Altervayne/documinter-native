import { describe, it, expect, beforeEach, vi } from 'vitest'

import { loadSessionDocuments, saveAndReadBack, saveCopyToFolder, SaveAsCopyLeftError } from './documentPersistence'
import { clearErrorLog, getErrorSnapshot } from './errors'
import { clearSavedTypstContent, savedTypstContentOf } from './typst/cardPreview/savedTypstContent'
import { buildTypstFixture } from './typst/model/fixtures'
import type { BinderDocumentRecord, DocState } from '../types'
import type { LoadedDocument } from './documentRecord'

const STATE = { kind: 'documint', meta: { title: 'Invoice', fields: [] }, sections: [] } as unknown as DocState
const PRESENTATION = { docTheme: 'light' as const, docAccent: '#2dcea8' }
const RECORD = { id: 'saved-id', updatedAt: '2026-10-05T12:00:00.000Z' } as unknown as BinderDocumentRecord
const LOADED = { kind: 'documint', meta: { title: 'Invoice', fields: [] } } as unknown as LoadedDocument

beforeEach(() => { clearErrorLog() })

describe('saveAndReadBack', () => {
   it('reports a save that wrote as saved when only the read after it fails', async () => {
      const backend = {
         saveDocument:      vi.fn(async () => 'saved-id'),
         getDocumentRecord: vi.fn(async () => { throw 'attempted to acquire a connection on a closed pool' }),
      }

      const saved = await saveAndReadBack(backend, STATE, PRESENTATION, 'saved-id', undefined, { documentKind: 'documint' })

      expect(saved).toEqual({ savedId: 'saved-id', record: null })
      const [entry] = getErrorSnapshot().session
      expect(entry.operation).toBe('document.save.sync')
      expect(entry.kind).toBe('degraded')
   })

   it('notes the Typst content a save wrote, with the title and version the file holds', async () => {
      clearSavedTypstContent()
      const typst = buildTypstFixture()
      const state = { kind: 'typst', meta: { title: 'Report', fields: [] }, typst } as DocState
      const record = { ...RECORD, meta: { title: 'Report 1', fields: [] } } as BinderDocumentRecord
      const backend = { saveDocument: vi.fn(async () => 'saved-id'), getDocumentRecord: vi.fn(async () => record) }

      await saveAndReadBack(backend, state, PRESENTATION, undefined, undefined, {})

      expect(savedTypstContentOf('saved-id')).toEqual({ typst, title: 'Report 1', updatedAt: RECORD.updatedAt })
      expect(savedTypstContentOf('saved-id')?.typst).toBe(typst)
   })

   it('throws when the write itself fails', async () => {
      const backend = {
         saveDocument:      vi.fn(async () => { throw 'Access is denied. (os error 5)' }),
         getDocumentRecord: vi.fn(async () => RECORD),
      }
      await expect(saveAndReadBack(backend, STATE, PRESENTATION, 'saved-id', undefined, {})).rejects.toBe('Access is denied. (os error 5)')
   })
})

describe('saveCopyToFolder', () => {
   function backendWith(overrides: Partial<Record<'moveDocument' | 'deleteDocument', () => Promise<void>>>) {
      return {
         duplicateDocument: vi.fn(async () => 'copy-id'),
         moveDocument:      vi.fn(overrides.moveDocument ?? (async () => undefined)),
         deleteDocument:    vi.fn(overrides.deleteDocument ?? (async () => undefined)),
         getDocumentRecord: vi.fn(async () => RECORD),
      }
   }

   it('files the copy and returns it', async () => {
      const backend = backendWith({})
      expect(await saveCopyToFolder(backend, 'source-id', 'Drafts', {})).toEqual({ savedId: 'copy-id', record: RECORD })
      expect(backend.moveDocument).toHaveBeenCalledWith('copy-id', 'Drafts')
   })

   it('removes the copy again when it cannot be moved, leaving no orphan beside the original', async () => {
      const backend = backendWith({ moveDocument: async () => { throw 'Access is denied. (os error 5)' } })

      await expect(saveCopyToFolder(backend, 'source-id', 'Drafts', {})).rejects.toBe('Access is denied. (os error 5)')
      expect(backend.deleteDocument).toHaveBeenCalledWith('copy-id')
   })

   it('says so when the copy can be neither moved nor removed', async () => {
      const backend = backendWith({
         moveDocument:   async () => { throw 'Access is denied. (os error 5)' },
         deleteDocument: async () => { throw 'The file is in use. (os error 32)' },
      })
      await expect(saveCopyToFolder(backend, 'source-id', 'Drafts', {})).rejects.toBeInstanceOf(SaveAsCopyLeftError)
   })
})

describe('loadSessionDocuments', () => {
   it('reopens the documents it can read and keeps each failure, instead of starting blank', async () => {
      const loadDocument = vi.fn(async (id: string) => {
         if (id === 'locked') throw 'The process cannot access the file. (os error 32)'
         if (id === 'deleted') return null
         return LOADED
      })

      const session = await loadSessionDocuments(['first', 'locked', 'deleted', 'last'], loadDocument, () => false)

      expect(session.restored.map(document => document.documentId)).toEqual(['first', 'last'])
      expect(session.failures).toEqual(['The process cannot access the file. (os error 32)'])
   })

   it('stops once cancelled', async () => {
      let cancelled = false
      const loadDocument = vi.fn(async () => { cancelled = true; return LOADED })
      const session = await loadSessionDocuments(['first', 'second'], loadDocument, () => cancelled)
      expect(loadDocument).toHaveBeenCalledTimes(1)
      expect(session.restored).toHaveLength(1)
   })
})
