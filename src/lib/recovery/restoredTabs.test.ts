import { describe, it, expect } from 'vitest'
import {
   BINDER_TABS_KEY, CURRENT_DOCUMENT_ID_KEY, OPEN_DOCUMENTS_KEY,
   dropRestoredTabs, forgetRestoredTabs, moveRestoredTabs, parseTabSets, peekRestoredTabs, readRestoredTabs, tabSetKey,
   writeRestoredTabs,
   type TabSetStorage,
} from './restoredTabs'

const BINDER_A = 'C:\\Users\\writer\\Documents\\Client work'
const BINDER_B = 'C:\\Users\\writer\\Documents\\Thesis'
const MOVED_A  = 'E:\\Moved\\Client work'

/** A storage held in memory, with a way to read what it holds. */
function memoryStorage(initial: Record<string, string> = {}): TabSetStorage & { held: Map<string, string> } {
   const held = new Map(Object.entries(initial))
   return {
      held,
      getItem:    key => held.get(key) ?? null,
      setItem:    (key, value) => { held.set(key, value) },
      removeItem: key => { held.delete(key) },
   }
}

describe('readRestoredTabs and writeRestoredTabs', () => {
   it('keeps one tab set per Binder: switching A to B to A brings A\'s own tabs back', () => {
      const storage = memoryStorage()
      writeRestoredTabs(BINDER_A, { documentIds: ['a1', 'a2'], activeDocumentId: 'a2' }, true, storage)
      writeRestoredTabs(BINDER_B, { documentIds: ['b1'], activeDocumentId: 'b1' }, true, storage)
      expect(readRestoredTabs(BINDER_A, true, storage)).toEqual({ documentIds: ['a1', 'a2'], activeDocumentId: 'a2' })
      expect(readRestoredTabs(BINDER_B, true, storage)).toEqual({ documentIds: ['b1'], activeDocumentId: 'b1' })
   })

   it('starts a Binder with no set of its own on no tab', () => {
      expect(readRestoredTabs(BINDER_A, true, memoryStorage())).toEqual({ documentIds: [], activeDocumentId: null })
   })

   it('finds a Binder\'s set under another spelling of the same folder, as the system compares paths', () => {
      const storage = memoryStorage()
      writeRestoredTabs(BINDER_A, { documentIds: ['a1'], activeDocumentId: 'a1' }, true, storage)
      expect(readRestoredTabs('c:/users/writer/documents/client work/', true, storage).documentIds).toEqual(['a1'])
      writeRestoredTabs('c:/users/writer/documents/client work', { documentIds: ['a3'], activeDocumentId: null }, true, storage)
      expect(Object.keys(parseTabSets(storage.held.get(BINDER_TABS_KEY) ?? null))).toEqual([BINDER_A])
      expect(readRestoredTabs('c:/users/writer/documents/client work/', false, storage).documentIds).toEqual([])
   })

   it('keeps the set with no Binder under the key every set used before', () => {
      const storage = memoryStorage()
      writeRestoredTabs(null, { documentIds: ['web'], activeDocumentId: 'web' }, false, storage)
      expect(JSON.parse(storage.held.get(OPEN_DOCUMENTS_KEY) ?? 'null')).toEqual({ documentIds: ['web'], activeDocumentId: 'web' })
      expect(readRestoredTabs(null, false, storage)).toEqual({ documentIds: ['web'], activeDocumentId: 'web' })
      expect(storage.held.has(BINDER_TABS_KEY)).toBe(false)
   })

   it('reads malformed storage as no tab, never throwing', () => {
      const storage = memoryStorage({ [BINDER_TABS_KEY]: '{not json', [OPEN_DOCUMENTS_KEY]: '[1,2]' })
      expect(readRestoredTabs(BINDER_A, true, storage)).toEqual({ documentIds: [], activeDocumentId: null })
      const throwing: TabSetStorage = {
         getItem:    () => { throw new Error('storage refused') },
         setItem:    () => { throw new Error('storage refused') },
         removeItem: () => { throw new Error('storage refused') },
      }
      expect(readRestoredTabs(BINDER_A, true, throwing)).toEqual({ documentIds: [], activeDocumentId: null })
      expect(() => writeRestoredTabs(BINDER_A, { documentIds: [], activeDocumentId: null }, true, throwing)).not.toThrow()
   })
})

describe('the one set kept before each Binder had its own', () => {
   it('moves once to the first Binder opened, then is gone: the next Binder starts empty', () => {
      const global = JSON.stringify({ documentIds: ['old1', 'old2'], activeDocumentId: 'old2' })
      const storage = memoryStorage({ [OPEN_DOCUMENTS_KEY]: global })
      expect(readRestoredTabs(BINDER_A, true, storage)).toEqual({ documentIds: ['old1', 'old2'], activeDocumentId: 'old2' })
      expect(storage.held.has(OPEN_DOCUMENTS_KEY)).toBe(false)
      expect(parseTabSets(storage.held.get(BINDER_TABS_KEY) ?? null)[BINDER_A]?.documentIds).toEqual(['old1', 'old2'])
      expect(readRestoredTabs(BINDER_B, true, storage)).toEqual({ documentIds: [], activeDocumentId: null })
      expect(readRestoredTabs(BINDER_A, true, storage).documentIds).toEqual(['old1', 'old2'])
   })

   it('moves the oldest single-document pointer the same way', () => {
      const storage = memoryStorage({ [CURRENT_DOCUMENT_ID_KEY]: 'only' })
      expect(readRestoredTabs(BINDER_A, true, storage)).toEqual({ documentIds: ['only'], activeDocumentId: 'only' })
      expect(storage.held.has(CURRENT_DOCUMENT_ID_KEY)).toBe(false)
   })

   it('is not adopted by a Binder that already has its own set', () => {
      const storage = memoryStorage({ [OPEN_DOCUMENTS_KEY]: JSON.stringify({ documentIds: ['old'], activeDocumentId: null }) })
      writeRestoredTabs(BINDER_A, { documentIds: ['a1'], activeDocumentId: 'a1' }, true, storage)
      expect(readRestoredTabs(BINDER_A, true, storage).documentIds).toEqual(['a1'])
      expect(storage.held.has(OPEN_DOCUMENTS_KEY)).toBe(true)
   })

   it('stays where it is when the Binder\'s set does not read back', () => {
      const global = JSON.stringify({ documentIds: ['old'], activeDocumentId: 'old' })
      const storage = memoryStorage({ [OPEN_DOCUMENTS_KEY]: global })
      const refusing: TabSetStorage = { ...storage, setItem: () => {} }
      expect(readRestoredTabs(BINDER_A, true, refusing).documentIds).toEqual(['old'])
      expect(storage.held.get(OPEN_DOCUMENTS_KEY)).toBe(global)
   })
})

describe('forgetRestoredTabs', () => {
   it('empties the crashed Binder\'s set only and holds the recovery offer back', () => {
      const storage = memoryStorage()
      writeRestoredTabs(BINDER_A, { documentIds: ['a1'], activeDocumentId: 'a1' }, true, storage)
      writeRestoredTabs(BINDER_B, { documentIds: ['b1'], activeDocumentId: 'b1' }, true, storage)
      forgetRestoredTabs(BINDER_A, true, storage)
      expect(readRestoredTabs(BINDER_A, true, storage)).toEqual({ documentIds: [], activeDocumentId: null })
      expect(readRestoredTabs(BINDER_B, true, storage).documentIds).toEqual(['b1'])
      expect(storage.held.get('documinter-recovery-hold')).toBe('1')
   })

   it('leaves an empty set rather than none, so the old global set is never adopted after it', () => {
      const storage = memoryStorage({ [OPEN_DOCUMENTS_KEY]: JSON.stringify({ documentIds: ['crash'], activeDocumentId: 'crash' }) })
      forgetRestoredTabs(BINDER_A, true, storage)
      expect(readRestoredTabs(BINDER_A, true, storage).documentIds).toEqual([])
   })
})

describe('tabSetKey', () => {
   it('reuses the stored key of the same folder, else the path itself', () => {
      const sets = { [BINDER_A]: { documentIds: [], activeDocumentId: null } }
      expect(tabSetKey(sets, 'c:/users/writer/documents/client work', true)).toBe(BINDER_A)
      expect(tabSetKey(sets, BINDER_B, true)).toBe(BINDER_B)
   })
})

describe('peekRestoredTabs', () => {
   it("reads a Binder's own set, under any spelling of its folder", () => {
      const storage = memoryStorage()
      writeRestoredTabs(BINDER_A, { documentIds: ['a1', 'a2'], activeDocumentId: 'a1' }, true, storage)
      expect(peekRestoredTabs('c:/users/writer/documents/client work', true, storage)?.documentIds).toEqual(['a1', 'a2'])
   })

   it('never adopts the set kept before Binders had their own', () => {
      const storage = memoryStorage({ [OPEN_DOCUMENTS_KEY]: JSON.stringify({ documentIds: ['old'], activeDocumentId: 'old' }) })
      expect(peekRestoredTabs(BINDER_A, true, storage)).toBeNull()
      expect(storage.held.has(OPEN_DOCUMENTS_KEY)).toBe(true)
      expect(storage.held.has(BINDER_TABS_KEY)).toBe(false)
   })
})

describe('moveRestoredTabs', () => {
   it("moves a Binder's set to the path its folder has now, leaving the others", () => {
      const storage = memoryStorage()
      writeRestoredTabs(BINDER_A, { documentIds: ['a1'], activeDocumentId: 'a1' }, true, storage)
      writeRestoredTabs(BINDER_B, { documentIds: ['b1'], activeDocumentId: 'b1' }, true, storage)
      moveRestoredTabs(BINDER_A, MOVED_A, true, storage)
      const sets = parseTabSets(storage.held.get(BINDER_TABS_KEY) ?? null)
      expect(Object.keys(sets).sort()).toEqual([BINDER_B, MOVED_A].sort())
      expect(readRestoredTabs(MOVED_A, true, storage).documentIds).toEqual(['a1'])
   })

   it('moves nothing for a Binder with no set', () => {
      const storage = memoryStorage()
      writeRestoredTabs(BINDER_B, { documentIds: ['b1'], activeDocumentId: 'b1' }, true, storage)
      moveRestoredTabs(BINDER_A, MOVED_A, true, storage)
      expect(Object.keys(parseTabSets(storage.held.get(BINDER_TABS_KEY) ?? null))).toEqual([BINDER_B])
   })
})

describe('dropRestoredTabs', () => {
   it("forgets a deleted Binder's set and only it", () => {
      const storage = memoryStorage()
      writeRestoredTabs(BINDER_A, { documentIds: ['a1'], activeDocumentId: 'a1' }, true, storage)
      writeRestoredTabs(BINDER_B, { documentIds: ['b1'], activeDocumentId: 'b1' }, true, storage)
      dropRestoredTabs(BINDER_A, true, storage)
      expect(Object.keys(parseTabSets(storage.held.get(BINDER_TABS_KEY) ?? null))).toEqual([BINDER_B])
   })
})
