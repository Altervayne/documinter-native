import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
   BAND_MODE_CHOICE, BINDER_LAUNCH_CHOICE, LAUNCH_TABS_CHOICE, LAST_DOCUMENT_KIND_CHOICE, applyBandMode, readBandMode, readBinderLaunch,
   readLastDocumentKind, readLaunchTabs, writeBandMode, writeBinderLaunch, writeLastDocumentKind, writeLaunchTabs,
} from './appSettings'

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

describe('Binder at launch', () => {
   it('reopens the last Binder by default', () => {
      expect(readBinderLaunch()).toBe('last')
   })

   it('keeps each choice under its own key', () => {
      writeBinderLaunch('list')
      expect(readBinderLaunch()).toBe('list')
      expect(stored.get(BINDER_LAUNCH_CHOICE.key)).toBe('"list"')
      writeBinderLaunch('last')
      expect(readBinderLaunch()).toBe('last')
   })

   it('reads a value it does not know, or a malformed one, as the last Binder', () => {
      stored.set(BINDER_LAUNCH_CHOICE.key, '"welcome"')
      expect(readBinderLaunch()).toBe('last')
      stored.set(BINDER_LAUNCH_CHOICE.key, '{')
      expect(readBinderLaunch()).toBe('last')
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

describe('the band mode', () => {
   it('is Color until Mono is kept', () => {
      expect(readBandMode()).toBe('color')
      writeBandMode('mono')
      expect(readBandMode()).toBe('mono')
      expect(stored.get(BAND_MODE_CHOICE.key)).toBe('"mono"')
      writeBandMode('color')
      expect(readBandMode()).toBe('color')
   })

   it('reads a value it does not know, or a malformed one, as Color', () => {
      stored.set(BAND_MODE_CHOICE.key, '"gray"')
      expect(readBandMode()).toBe('color')
      stored.set(BAND_MODE_CHOICE.key, '{not json')
      expect(readBandMode()).toBe('color')
   })

   it('marks the root for Mono and clears the mark for Color', () => {
      const root = { dataset: {} as DOMStringMap } as HTMLElement
      applyBandMode('mono', root)
      expect(root.dataset.band).toBe('mono')
      applyBandMode('color', root)
      expect(root.dataset.band).toBeUndefined()
   })
})
