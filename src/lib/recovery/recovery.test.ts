import { describe, it, expect, vi } from 'vitest'
import { advanceMirror } from './recoveryMirror'
import { clockTime, hasUnsavedWork, standingOf } from './documentStanding'
import { buildRecoveryCopy, parseRecoveryCopy, parseStoredCopies, writeRecoveryCopies } from './recoveryCopy'
import { readMint } from '../filesystem/mintFile'
import type { OpenDocument, Section } from '../../types'

const SAVED_AT = '2026-10-05T12:12:00.000Z'

function section(title: string): Section {
   return { id: `section-${title}`, title, collapsed: false, blocks: [] }
}

function tab(overrides: Partial<OpenDocument> = {}): OpenDocument {
   return {
      tabKey:                'tab-1',
      kind:                  'documint',
      meta:                  { title: 'Invoice', fields: [] },
      sections:              [section('one')],
      docTheme:              'light',
      docAccent:             '#2dcea8',
      documentId:            'doc-1',
      saveStatus:            'clean',
      pendingNewDocFolderId: null,
      syncedUpdatedAt:       SAVED_AT,
      ...overrides,
   } as OpenDocument
}

describe('recoveryMirror', () => {
   it('counts content edits since the last sync with the disk', () => {
      const opened = tab()
      let mirror = advanceMirror([], [opened])
      expect(mirror[0].changeCount).toBe(0)
      const edited = { ...opened, sections: [section('two')], saveStatus: 'dirty' as const }
      mirror = advanceMirror(mirror, [edited])
      // A status change alone is not an edit.
      mirror = advanceMirror(mirror, [{ ...edited, saveStatus: 'saving' as const }])
      mirror = advanceMirror(mirror, [{ ...edited, meta: { title: 'Invoice 2', fields: [] } }])
      expect(mirror[0].changeCount).toBe(2)
      mirror = advanceMirror(mirror, [{ ...edited, saveStatus: 'saved' as const, syncedUpdatedAt: '2026-10-05T12:20:00.000Z' }])
      expect(mirror[0].changeCount).toBe(0)
   })

   it('drops tabs that closed', () => {
      const mirror = advanceMirror(advanceMirror([], [tab(), tab({ tabKey: 'tab-2' })]), [tab({ tabKey: 'tab-2' })])
      expect(mirror.map(mirrored => mirrored.document.tabKey)).toEqual(['tab-2'])
   })
})

describe('documentStanding', () => {
   it('reads saved, unsaved and never-saved tabs, and skips a blank scratch tab', () => {
      expect(standingOf({ document: tab(), changeCount: 0 })).toEqual({ state: 'saved', savedAt: Date.parse(SAVED_AT) })
      expect(standingOf({ document: tab({ saveStatus: 'dirty' }), changeCount: 3 }))
         .toEqual({ state: 'unsaved', savedAt: Date.parse(SAVED_AT), changeCount: 3 })
      expect(standingOf({ document: tab({ saveStatus: 'dirty' }), changeCount: 0 }))
         .toMatchObject({ changeCount: 1 })
      expect(standingOf({ document: tab({ documentId: null, syncedUpdatedAt: null }), changeCount: 1 })).toEqual({ state: 'never-saved' })
      const blank = tab({ documentId: null, syncedUpdatedAt: null, meta: { title: '', fields: [] }, sections: [] } as Partial<OpenDocument>)
      expect(standingOf({ document: blank, changeCount: 0 })).toBeNull()
      expect(hasUnsavedWork(null)).toBe(false)
      expect(hasUnsavedWork({ state: 'saved', savedAt: null })).toBe(false)
   })

   it('prints a local hh:mm', () => {
      expect(clockTime(new Date(2026, 9, 5, 9, 7).getTime())).toBe('09:07')
   })
})

describe('recoveryCopy', () => {
   it('holds the document as standalone .mint text and reads back', () => {
      const copy = buildRecoveryCopy({ document: tab({ saveStatus: 'dirty' }), changeCount: 3 }, Date.UTC(2026, 9, 5, 12, 36), 'E-1V5P', 'C:/Binders/Cairn')
      expect(copy).toMatchObject({
         tabKey: 'tab-1', documentId: 'doc-1', title: 'Invoice', kind: 'documint', changeCount: 3, entryId: 'E-1V5P',
         binderPath: 'C:/Binders/Cairn', offeredAt: null, lastSavedAt: SAVED_AT,
      })
      const read = readMint(copy.mint)
      expect(read.status).toBe('ok')
      expect(parseRecoveryCopy(JSON.stringify(copy))).toEqual(copy)
      expect(parseRecoveryCopy('{"format":"something else"}')).toBeNull()
      expect(parseRecoveryCopy('not json')).toBeNull()
   })

   it('reads a copy written before the Binder path and the offered time as belonging to no Binder, never offered', () => {
      const { binderPath: _binderPath, offeredAt: _offeredAt, ...older } = buildRecoveryCopy({ document: tab({ saveStatus: 'dirty' }), changeCount: 1 }, 0, null, null)
      const read = parseRecoveryCopy(JSON.stringify({ ...older, version: 1 }))
      expect(read).toMatchObject({ binderPath: null, offeredAt: null, version: 1 })
      expect(parseRecoveryCopy(JSON.stringify({ ...older, binderPath: 42 }))).toBeNull()
   })

   it('keeps the file name of each copy and lists the newest written first', () => {
      const older = buildRecoveryCopy({ document: tab({ saveStatus: 'dirty' }), changeCount: 1 }, Date.UTC(2026, 9, 3), null, null)
      const newer = buildRecoveryCopy({ document: tab({ tabKey: 'tab-2', saveStatus: 'dirty' }), changeCount: 1 }, Date.UTC(2026, 9, 5), null, null)
      const stored = parseStoredCopies([
         { name: 'tab-1', contents: JSON.stringify(older) },
         { name: 'notes', contents: 'not a copy' },
         { name: 'tab-2', contents: JSON.stringify(newer) },
      ])
      expect(stored.map(entry => entry.name)).toEqual(['tab-2', 'tab-1'])
   })

   it('writes a copy of each document with unsaved work only, and reports which were kept', async () => {
      const write = vi.fn(async (name: string) => { if (name === 'tab-3') throw new Error('disk full') })
      const kept = await writeRecoveryCopies([
         { document: tab(), changeCount: 0 },
         { document: tab({ tabKey: 'tab-2', saveStatus: 'dirty' }), changeCount: 2 },
         { document: tab({ tabKey: 'tab-3', documentId: null, syncedUpdatedAt: null }), changeCount: 1 },
      ], write, { now: Date.now(), entryId: null, binderPath: null, timeoutMs: 1000 })
      expect(write).toHaveBeenCalledTimes(2)
      expect([...kept]).toEqual(['tab-2'])
   })

   it('stops waiting on a write that never settles', async () => {
      vi.useFakeTimers()
      const pending = writeRecoveryCopies(
         [{ document: tab({ saveStatus: 'dirty' }), changeCount: 1 }],
         () => new Promise<void>(() => {}), { now: Date.now(), entryId: null, binderPath: null, timeoutMs: 500 },
      )
      await vi.advanceTimersByTimeAsync(500)
      expect((await pending).size).toBe(0)
      vi.useRealTimers()
   })
})
