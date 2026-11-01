import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
   BINDER_LAUNCH_CHOICE, BINDER_VIEW_CHOICE, LAUNCH_TABS_CHOICE, LAST_DOCUMENT_KIND_CHOICE, LENGTH_UNIT_CHOICE, SHOW_GUIDES_CHOICE, SHOW_RULERS_CHOICE, applyBandMode,
   SURFACE_TONE_CHOICE, applySurfaceTone,
   NEW_DOCUMENT_KIND_PREFERENCE_CHOICE, NEW_DOCUMENT_PAPER_PREFERENCE_CHOICE, TYPST_EXPORT_FILES_PREFERENCE_CHOICE,
   readNewDocumentKindPreference, readNewDocumentPaperPreference, readTypstExportFilesPreference,
   writeNewDocumentKindPreference, writeNewDocumentPaperPreference, writeTypstExportFilesPreference,
   readBinderLaunch, readLastDocumentKind, readLaunchTabs, readLengthUnit, readShowGuides, readShowRulers, writeBinderLaunch, writeLastDocumentKind,
   writeLaunchTabs, writeLengthUnit, writeShowGuides, writeShowRulers,
} from './appSettings'
import { readStoredChoice, writeStoredChoice } from './panelSettings'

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

describe('the length unit', () => {
   it('is millimetres until a unit is kept', () => {
      expect(readLengthUnit()).toBe('mm')
      for (const unit of ['cm', 'in', 'pt', 'mm'] as const) {
         writeLengthUnit(unit)
         expect(readLengthUnit()).toBe(unit)
      }
      expect(stored.get(LENGTH_UNIT_CHOICE.key)).toBe('"mm"')
   })

   it('reads a unit it does not know, or a malformed value, as millimetres', () => {
      stored.set(LENGTH_UNIT_CHOICE.key, '"px"')
      expect(readLengthUnit()).toBe('mm')
      stored.set(LENGTH_UNIT_CHOICE.key, '{')
      expect(readLengthUnit()).toBe('mm')
   })
})

describe('the rulers', () => {
   it('are shown until they are hidden, and the choice is kept', () => {
      expect(readShowRulers()).toBe(true)
      writeShowRulers(false)
      expect(readShowRulers()).toBe(false)
      expect(stored.get(SHOW_RULERS_CHOICE.key)).toBe('"off"')
      writeShowRulers(true)
      expect(stored.get(SHOW_RULERS_CHOICE.key)).toBe('"on"')
   })

   it('reads a value it does not know, or a malformed one, as shown', () => {
      stored.set(SHOW_RULERS_CHOICE.key, 'false')
      expect(readShowRulers()).toBe(true)
      stored.set(SHOW_RULERS_CHOICE.key, '{')
      expect(readShowRulers()).toBe(true)
   })
})

describe('the guides', () => {
   it('are shown until they are hidden, the choice kept apart from the rulers', () => {
      expect(readShowGuides()).toBe(true)
      writeShowGuides(false)
      expect(readShowGuides()).toBe(false)
      expect(readShowRulers()).toBe(true)
      expect(stored.get(SHOW_GUIDES_CHOICE.key)).toBe('"off"')
      writeShowGuides(true)
      expect(stored.get(SHOW_GUIDES_CHOICE.key)).toBe('"on"')
   })

   it('reads a value it does not know, or a malformed one, as shown', () => {
      stored.set(SHOW_GUIDES_CHOICE.key, 'false')
      expect(readShowGuides()).toBe(true)
      stored.set(SHOW_GUIDES_CHOICE.key, '{')
      expect(readShowGuides()).toBe(true)
   })
})

// Mono is stored with the app palette (lib/palette); this is only the mark it puts on the root.
describe('the band mode', () => {
   it('marks the root for Mono and clears the mark for Color', () => {
      const root = { dataset: {} as DOMStringMap } as HTMLElement
      applyBandMode('mono', root)
      expect(root.dataset.band).toBe('mono')
      applyBandMode('color', root)
      expect(root.dataset.band).toBeUndefined()
   })
})

describe('the surface tone', () => {
   it('is Neutral gray until Accent tint is chosen, and anything else reads as Neutral gray', () => {
      expect(readStoredChoice(SURFACE_TONE_CHOICE)).toBe('neutral')
      writeStoredChoice(SURFACE_TONE_CHOICE, 'accent')
      expect(readStoredChoice(SURFACE_TONE_CHOICE)).toBe('accent')
      expect(stored.get(SURFACE_TONE_CHOICE.key)).toBe('"accent"')
      stored.set(SURFACE_TONE_CHOICE.key, '"tinted"')
      expect(readStoredChoice(SURFACE_TONE_CHOICE)).toBe('neutral')
   })

   it('marks the root for Accent tint and clears the mark for Neutral gray', () => {
      const root = { dataset: {} as DOMStringMap } as HTMLElement
      applySurfaceTone('accent', root)
      expect(root.dataset.tone).toBe('accent')
      applySurfaceTone('neutral', root)
      expect(root.dataset.tone).toBeUndefined()
   })
})

describe('the Binder view', () => {
   it('is cards until the list is chosen, and the choice is kept', () => {
      expect(readStoredChoice(BINDER_VIEW_CHOICE)).toBe('cards')
      writeStoredChoice(BINDER_VIEW_CHOICE, 'list')
      expect(readStoredChoice(BINDER_VIEW_CHOICE)).toBe('list')
      expect(stored.get(BINDER_VIEW_CHOICE.key)).toBe('"list"')
   })

   it('reads a value it does not know, or a malformed one, as cards', () => {
      stored.set(BINDER_VIEW_CHOICE.key, '"grid"')
      expect(readStoredChoice(BINDER_VIEW_CHOICE)).toBe('cards')
      stored.set(BINDER_VIEW_CHOICE.key, '{')
      expect(readStoredChoice(BINDER_VIEW_CHOICE)).toBe('cards')
   })
})

// The three starting choices of Settings, New documents and export: "last used" until one is fixed.
describe('the starting choices', () => {
   it('are last used until one is picked, under keys of their own', () => {
      expect(readNewDocumentKindPreference()).toBe('last')
      expect(readNewDocumentPaperPreference()).toBe('last')
      expect(readTypstExportFilesPreference()).toBe('last')
      expect(new Set([NEW_DOCUMENT_KIND_PREFERENCE_CHOICE.key, NEW_DOCUMENT_PAPER_PREFERENCE_CHOICE.key, TYPST_EXPORT_FILES_PREFERENCE_CHOICE.key]).size).toBe(3)
      // None of them is a key that already holds the remembered last-used value.
      for (const key of [NEW_DOCUMENT_KIND_PREFERENCE_CHOICE.key, NEW_DOCUMENT_PAPER_PREFERENCE_CHOICE.key, TYPST_EXPORT_FILES_PREFERENCE_CHOICE.key]) {
         expect(['documinter-new-document-kind', 'documinter-new-typst-paper', 'documinter-typst-export-files']).not.toContain(key)
      }
   })

   it('keep each choice, a fixed one or last used again', () => {
      for (const value of ['documint', 'typst', 'last'] as const) {
         writeNewDocumentKindPreference(value)
         expect(readNewDocumentKindPreference()).toBe(value)
      }
      for (const value of ['a4', 'us-letter', 'last'] as const) {
         writeNewDocumentPaperPreference(value)
         expect(readNewDocumentPaperPreference()).toBe(value)
      }
      for (const value of ['single', 'folder', 'last'] as const) {
         writeTypstExportFilesPreference(value)
         expect(readTypstExportFilesPreference()).toBe(value)
      }
      expect(stored.get(TYPST_EXPORT_FILES_PREFERENCE_CHOICE.key)).toBe('"last"')
   })

   it('read a value they do not know, or a malformed one, as last used', () => {
      stored.set(NEW_DOCUMENT_PAPER_PREFERENCE_CHOICE.key, '"a0"')
      expect(readNewDocumentPaperPreference()).toBe('last')
      stored.set(NEW_DOCUMENT_KIND_PREFERENCE_CHOICE.key, '{')
      expect(readNewDocumentKindPreference()).toBe('last')
      stored.set(TYPST_EXPORT_FILES_PREFERENCE_CHOICE.key, '"zip"')
      expect(readTypstExportFilesPreference()).toBe('last')
   })
})
