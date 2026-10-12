import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LAUNCH_TABS_CHOICE, LAST_DOCUMENT_KIND_CHOICE, readLastDocumentKind, readLaunchTabs, writeLastDocumentKind, writeLaunchTabs } from './appSettings'

let stored: Map<string, string>

beforeEach(() => {
   stored = new Map()
   vi.stubGlobal('localStorage', {
      getItem:    (key: string) => stored.get(key) ?? null,
      setItem:    (key: string, value: string) => { stored.set(key, value) },
      removeItem: (key: string) => { stored.delete(key) },
   })
})

afterEach(() => {
   vi.unstubAllGlobals()
})

describe('Tabs at launch', () => {
   it('restores by default', () => {
      expect(readLaunchTabs()).toBe('restore')
   })

   it('keeps each choice', () => {
      for (const setting of ['none', 'new', 'restore'] as const) {
         writeLaunchTabs(setting)
         expect(readLaunchTabs()).toBe(setting)
      }
      expect(stored.get(LAUNCH_TABS_CHOICE.key)).toBe('"restore"')
   })

   it('reads a value it does not know, or a malformed one, as the default', () => {
      stored.set(LAUNCH_TABS_CHOICE.key, '"blank"')
      expect(readLaunchTabs()).toBe('restore')
      stored.set(LAUNCH_TABS_CHOICE.key, '{not json')
      expect(readLaunchTabs()).toBe('restore')
   })

   it('reads unreadable storage as the default and survives a refused write', () => {
      vi.stubGlobal('localStorage', {
         getItem: () => { throw new Error('denied') },
         setItem: () => { throw new Error('denied') },
      })
      expect(readLaunchTabs()).toBe('restore')
      expect(() => writeLaunchTabs('none')).not.toThrow()
   })
})

describe('last document kind', () => {
   it('is Documint until a kind is kept', () => {
      expect(readLastDocumentKind()).toBe('documint')
      writeLastDocumentKind('typst')
      expect(readLastDocumentKind()).toBe('typst')
      stored.set(LAST_DOCUMENT_KIND_CHOICE.key, '"pdf"')
      expect(readLastDocumentKind()).toBe('documint')
   })
})
