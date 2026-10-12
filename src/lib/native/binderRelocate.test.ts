import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { relocateBinder } from './binderRelocate'
import { readBinderRegistry, writeBinderRegistry } from './binderRegistry'
import { BINDER_TABS_KEY, type TabSetStorage } from '../recovery/restoredTabs'
import { relocateRecoveryCopies } from '../recovery/relocateCopies'
import type { RecoveryCopy, RecoveryCopyStore } from '../recovery/recoveryCopy'

// Locating a moved Binder carries the move to every place keyed by its path: the known list, its kept tab set and
// the recovery copies waiting for it.

const OLD   = 'C:\\Binders\\Client'
const NEW   = 'E:\\Moved\\Client'
const OTHER = 'D:\\Thesis'

let stored: Map<string, string>

beforeEach(() => {
   stored = new Map()
   vi.stubGlobal('localStorage', {
      getItem:    (key: string) => stored.get(key) ?? null,
      setItem:    (key: string, value: string) => { stored.set(key, value) },
      removeItem: (key: string) => { stored.delete(key) },
   })
})

afterEach(() => { vi.unstubAllGlobals() })

function copy(tabKey: string, binderPath: string | null): RecoveryCopy {
   return {
      format: 'documinter-recovery-copy', version: 2, tabKey, documentId: null, binderPath, title: tabKey, kind: 'documint',
      writtenAt: '2026-10-01T00:00:00.000Z', lastSavedAt: null, changeCount: 1, offeredAt: null, entryId: null, mint: '',
   }
}

function memoryStore(copies: RecoveryCopy[]): RecoveryCopyStore & { files: Map<string, string> } {
   const files = new Map(copies.map(entry => [entry.tabKey, JSON.stringify(entry)]))
   return {
      files,
      read:   async () => Array.from(files, ([name, contents]) => ({ name, copy: JSON.parse(contents) as RecoveryCopy })),
      write:  async (name, contents) => { files.set(name, contents) },
      remove: async name => { files.delete(name) },
   }
}

function seed(): void {
   writeBinderRegistry({ activePath: null, known: [
      { path: OTHER, name: 'Thesis', lastOpenedAt: '2026-10-03T00:00:00.000Z' },
      { path: OLD,   name: 'Client work', lastOpenedAt: '2026-10-02T00:00:00.000Z', documentCount: 9 },
   ] })
   stored.set(BINDER_TABS_KEY, JSON.stringify({
      [OLD]:   { documentIds: ['c1', 'c2'], activeDocumentId: 'c2' },
      [OTHER]: { documentIds: ['t1'], activeDocumentId: 't1' },
   }))
}

function tabSets(): Record<string, { documentIds: string[] }> {
   return JSON.parse(stored.get(BINDER_TABS_KEY) ?? '{}') as Record<string, { documentIds: string[] }>
}

describe('relocateBinder', () => {
   it('moves the entry, the tab set and the copies, leaving the other Binders alone', async () => {
      seed()
      const store = memoryStore([copy('draft', OLD), copy('other', OTHER), copy('loose', null)])
      const outcome = await relocateBinder(OLD, NEW, { store, ignoreCase: true, storage: localStorage as TabSetStorage })
      expect(outcome.copiesMoved).toBe(1)
      expect(outcome.copiesFailure).toBeNull()
      expect(readBinderRegistry().known.map(binder => [binder.path, binder.name, binder.documentCount]))
         .toEqual([[OTHER, 'Thesis', undefined], [NEW, 'Client work', 9]])
      expect(tabSets()[NEW].documentIds).toEqual(['c1', 'c2'])
      expect(tabSets()[OLD]).toBeUndefined()
      expect(tabSets()[OTHER].documentIds).toEqual(['t1'])
      expect((JSON.parse(store.files.get('draft') ?? '{}') as RecoveryCopy).binderPath).toBe(NEW)
      expect((JSON.parse(store.files.get('other') ?? '{}') as RecoveryCopy).binderPath).toBe(OTHER)
      expect((JSON.parse(store.files.get('loose') ?? '{}') as RecoveryCopy).binderPath).toBeNull()
   })

   it('joins a folder already listed: the stale entry goes, the listed Binder keeps its tabs, the copies follow', async () => {
      seed()
      const store = memoryStore([copy('draft', OLD)])
      await relocateBinder(OLD, 'd:\\thesis', { store, ignoreCase: true, storage: localStorage as TabSetStorage })
      expect(readBinderRegistry().known.map(binder => binder.path)).toEqual([OTHER])
      expect(tabSets()[OTHER].documentIds).toEqual(['t1'])
      expect((JSON.parse(store.files.get('draft') ?? '{}') as RecoveryCopy).binderPath).toBe(OTHER)
   })

   it('reports copies it could not move, the list and the tabs moved all the same', async () => {
      seed()
      const store: RecoveryCopyStore = { read: async () => { throw new Error('locked') }, write: async () => {}, remove: async () => {} }
      const outcome = await relocateBinder(OLD, NEW, { store, ignoreCase: true, storage: localStorage as TabSetStorage })
      expect(outcome.copiesFailure).toBeInstanceOf(Error)
      expect(readBinderRegistry().known.some(binder => binder.path === NEW)).toBe(true)
      expect(tabSets()[NEW]).toBeDefined()
   })
})

describe('relocateRecoveryCopies', () => {
   it('matches the Binder under any spelling of its folder', async () => {
      const store = memoryStore([copy('draft', 'c:/binders/client/')])
      expect(await relocateRecoveryCopies(store, OLD, NEW, true)).toBe(1)
      expect(await relocateRecoveryCopies(memoryStore([copy('draft', 'c:/binders/client/')]), OLD, NEW, false)).toBe(0)
   })
})
