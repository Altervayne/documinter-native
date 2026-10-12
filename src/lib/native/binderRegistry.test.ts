import { afterEach, describe, it, expect, vi } from 'vitest'
import {
   rememberBinder, setActivePath, forgetBinder, binderNameFromPath, renameKnownBinder, relocateKnownBinder,
   recordDocumentCount, readBinderRegistry, writeBinderRegistry,
   type BinderRegistry,
} from './binderRegistry'

const EMPTY: BinderRegistry = { activePath: null, known: [] }

describe('binderNameFromPath', () => {
   it('takes the last segment for posix and windows paths', () => {
      expect(binderNameFromPath('/home/me/Documents/Documinter/notes')).toBe('notes')
      expect(binderNameFromPath('C:\\Users\\me\\Documents\\Documinter\\Work')).toBe('Work')
   })

   it('trims a trailing separator before taking the segment', () => {
      expect(binderNameFromPath('/home/me/binder/')).toBe('binder')
      expect(binderNameFromPath('C:\\Users\\me\\binder\\')).toBe('binder')
   })

   it('falls back to the raw path when there is no segment', () => {
      expect(binderNameFromPath('binder')).toBe('binder')
   })
})

describe('rememberBinder', () => {
   it('inserts a new Binder at the front, derives a name, and sets it active', () => {
      const next = rememberBinder(EMPTY, { path: '/root/Alpha' })
      expect(next.activePath).toBe('/root/Alpha')
      expect(next.known).toHaveLength(1)
      expect(next.known[0].path).toBe('/root/Alpha')
      expect(next.known[0].name).toBe('Alpha')
      expect(typeof next.known[0].lastOpenedAt).toBe('string')
   })

   it('honors a supplied name over the derived one', () => {
      const next = rememberBinder(EMPTY, { path: '/root/Alpha', name: 'My Alpha' })
      expect(next.known[0].name).toBe('My Alpha')
   })

   it('upserts by path: moves an existing Binder to the front and re-activates it', () => {
      const seeded = rememberBinder(rememberBinder(EMPTY, { path: '/root/Alpha' }), { path: '/root/Beta' })
      // Beta is first + active after the second remember.
      expect(seeded.activePath).toBe('/root/Beta')
      expect(seeded.known.map(binder => binder.path)).toEqual(['/root/Beta', '/root/Alpha'])

      const reopened = rememberBinder(seeded, { path: '/root/Alpha' })
      expect(reopened.activePath).toBe('/root/Alpha')
      expect(reopened.known).toHaveLength(2)
      expect(reopened.known.map(binder => binder.path)).toEqual(['/root/Alpha', '/root/Beta'])
   })

   it('keeps the prior name on re-open when no name is supplied', () => {
      const seeded   = rememberBinder(EMPTY, { path: '/root/Alpha', name: 'Custom' })
      const reopened = rememberBinder(seeded, { path: '/root/Alpha' })
      expect(reopened.known[0].name).toBe('Custom')
   })

   it('keeps every field of the existing entry it does not set, including ones this build does not know', () => {
      const stored = {
         activePath: null,
         known: [{ path: '/root/Alpha', name: 'Alpha', lastOpenedAt: '2026-10-01T08:00:00.000Z', color: '#0b6b4f' }],
      } as unknown as BinderRegistry
      const reopened = rememberBinder(stored, { path: '/root/Alpha', name: 'Renamed' })
      expect(reopened.known[0]).toMatchObject({ path: '/root/Alpha', name: 'Renamed', color: '#0b6b4f' })
      expect(reopened.known[0].lastOpenedAt).not.toBe('2026-10-01T08:00:00.000Z')
   })

   it('does not mutate the input registry', () => {
      const before = rememberBinder(EMPTY, { path: '/root/Alpha' })
      const snapshot = JSON.stringify(before)
      rememberBinder(before, { path: '/root/Beta' })
      expect(JSON.stringify(before)).toBe(snapshot)
   })
})

describe('setActivePath', () => {
   it('activates a path that is in the known list', () => {
      const seeded = rememberBinder(rememberBinder(EMPTY, { path: '/root/Alpha' }), { path: '/root/Beta' })
      const next = setActivePath(seeded, '/root/Alpha')
      expect(next.activePath).toBe('/root/Alpha')
      expect(next.known).toEqual(seeded.known)
   })

   it('clears the pointer for an unknown path', () => {
      const seeded = rememberBinder(EMPTY, { path: '/root/Alpha' })
      expect(setActivePath(seeded, '/root/Ghost').activePath).toBeNull()
   })

   it('clears the pointer when passed null', () => {
      const seeded = rememberBinder(EMPTY, { path: '/root/Alpha' })
      expect(setActivePath(seeded, null).activePath).toBeNull()
   })
})

describe('forgetBinder', () => {
   it('removes a Binder from the known list', () => {
      const seeded = rememberBinder(rememberBinder(EMPTY, { path: '/root/Alpha' }), { path: '/root/Beta' })
      const next = forgetBinder(seeded, '/root/Alpha')
      expect(next.known.map(binder => binder.path)).toEqual(['/root/Beta'])
   })

   it('clears the active pointer when the forgotten Binder was active', () => {
      const seeded = rememberBinder(EMPTY, { path: '/root/Alpha' })
      const next = forgetBinder(seeded, '/root/Alpha')
      expect(next.activePath).toBeNull()
      expect(next.known).toHaveLength(0)
   })

   it('leaves the active pointer alone when a different Binder is forgotten', () => {
      const seeded = rememberBinder(rememberBinder(EMPTY, { path: '/root/Alpha' }), { path: '/root/Beta' })
      // Beta is active; forget Alpha.
      const next = forgetBinder(seeded, '/root/Alpha')
      expect(next.activePath).toBe('/root/Beta')
   })

   it('is a no-op for an unknown path', () => {
      const seeded = rememberBinder(EMPTY, { path: '/root/Alpha' })
      const next = forgetBinder(seeded, '/root/Ghost')
      expect(next.known.map(binder => binder.path)).toEqual(['/root/Alpha'])
      expect(next.activePath).toBe('/root/Alpha')
   })
})

const TWO: BinderRegistry = {
   activePath: '/root/Alpha',
   known: [
      { path: '/root/Alpha', name: 'Alpha', lastOpenedAt: '2026-10-02T00:00:00.000Z', documentCount: 4 },
      { path: '/root/Beta',  name: 'Beta',  lastOpenedAt: '2026-10-01T00:00:00.000Z' },
   ],
}

describe('renameKnownBinder', () => {
   it('renames by path, trimmed, keeping every other field', () => {
      const next = renameKnownBinder(TWO, '/root/Alpha', '  Client work ')
      expect(next.known[0]).toEqual({ ...TWO.known[0], name: 'Client work' })
      expect(next.known[1]).toBe(TWO.known[1])
      expect(next.activePath).toBe('/root/Alpha')
   })

   it('refuses an empty name and ignores an unknown path', () => {
      expect(renameKnownBinder(TWO, '/root/Alpha', '   ')).toBe(TWO)
      expect(renameKnownBinder(TWO, '/root/Ghost', 'Ghost')).toBe(TWO)
   })

   it('survives a reopen: rememberBinder without a name keeps it', () => {
      const renamed = renameKnownBinder(TWO, '/root/Beta', 'Thesis')
      expect(rememberBinder(renamed, { path: '/root/Beta' }).known[0].name).toBe('Thesis')
   })
})

describe('relocateKnownBinder', () => {
   it('points the entry at the new path, in place, with its name and count', () => {
      const next = relocateKnownBinder(TWO, '/root/Alpha', '/moved/Alpha')
      expect(next.known.map(binder => binder.path)).toEqual(['/moved/Alpha', '/root/Beta'])
      expect(next.known[0]).toMatchObject({ name: 'Alpha', documentCount: 4, lastOpenedAt: '2026-10-02T00:00:00.000Z' })
      expect(next.activePath).toBe('/moved/Alpha')
   })

   it('keeps the active pointer on another Binder', () => {
      expect(relocateKnownBinder(TWO, '/root/Beta', '/moved/Beta').activePath).toBe('/root/Alpha')
   })

   it('drops the stale entry when the new path is already listed', () => {
      const next = relocateKnownBinder(TWO, '/root/Beta', '/root/Alpha')
      expect(next.known.map(binder => binder.path)).toEqual(['/root/Alpha'])
      expect(next.known[0].name).toBe('Alpha')
   })

   it('changes nothing for an unknown path or the same path', () => {
      expect(relocateKnownBinder(TWO, '/root/Ghost', '/x')).toBe(TWO)
      expect(relocateKnownBinder(TWO, '/root/Alpha', '/root/Alpha')).toBe(TWO)
   })
})

describe('recordDocumentCount', () => {
   it('keeps the count on the entry', () => {
      expect(recordDocumentCount(TWO, '/root/Beta', 12).known[1].documentCount).toBe(12)
   })

   it('returns the same registry for the same count or an unknown path', () => {
      expect(recordDocumentCount(TWO, '/root/Alpha', 4)).toBe(TWO)
      expect(recordDocumentCount(TWO, '/root/Ghost', 4)).toBe(TWO)
   })
})

describe('reading the stored registry', () => {
   afterEach(() => { vi.unstubAllGlobals() })

   function stubStorage(text: string | null): Map<string, string> {
      const stored = new Map<string, string>()
      if (text !== null) stored.set('documinter-native-binders', text)
      vi.stubGlobal('localStorage', {
         getItem: (key: string) => stored.get(key) ?? null,
         setItem: (key: string, value: string) => { stored.set(key, value) },
      })
      return stored
   }

   it('keeps a stored count and fields it does not know', () => {
      stubStorage(JSON.stringify({ activePath: null, known: [{ path: '/a', name: 'A', lastOpenedAt: 'x', documentCount: 2, color: 'pine' }] }))
      expect(readBinderRegistry().known[0]).toEqual({ path: '/a', name: 'A', lastOpenedAt: 'x', documentCount: 2, color: 'pine' })
   })

   it('reads an entry with a count that is not one as never counted', () => {
      stubStorage(JSON.stringify({ activePath: null, known: [
         { path: '/a', name: 'A', lastOpenedAt: 'x', documentCount: 'many' },
         { path: '/b', name: 'B', lastOpenedAt: 'x', documentCount: -1 },
      ] }))
      expect(readBinderRegistry().known).toEqual([
         { path: '/a', name: 'A', lastOpenedAt: 'x' },
         { path: '/b', name: 'B', lastOpenedAt: 'x' },
      ])
   })

   it('round-trips a written registry', () => {
      stubStorage(null)
      writeBinderRegistry(TWO)
      expect(readBinderRegistry()).toEqual(TWO)
   })
})
