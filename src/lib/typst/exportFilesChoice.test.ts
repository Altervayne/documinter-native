import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { writeTypstExportFilesPreference } from '../appSettings'
import { readTypstExportFiles, writeTypstExportFiles } from './exportFilesChoice'

// The Files choice of the .typ export: the first time, then the last pick; Settings can fix it instead, and the dialog
// still lets the user change it.

let store: Map<string, string>

beforeEach(() => {
   store = new Map()
   vi.stubGlobal('localStorage', {
      getItem:    (key: string) => store.get(key) ?? null,
      setItem:    (key: string, value: string) => { store.set(key, value) },
      removeItem: (key: string) => { store.delete(key) },
   })
})

afterEach(() => { vi.unstubAllGlobals() })

describe('readTypstExportFiles', () => {
   it('starts on the first-time choice, then on whatever was picked last', () => {
      expect(readTypstExportFiles()).toBe('single')
      expect(readTypstExportFiles('folder')).toBe('folder')
      writeTypstExportFiles('folder')
      expect(readTypstExportFiles()).toBe('folder')
   })

   it('starts on the choice Settings fixes, whatever was picked last, and keeps remembering the last pick', () => {
      writeTypstExportFiles('folder')
      writeTypstExportFilesPreference('single')
      expect(readTypstExportFiles('folder')).toBe('single')
      writeTypstExportFiles('folder')
      expect(store.get('documinter-typst-export-files')).toBe('folder')
      writeTypstExportFilesPreference('folder')
      expect(readTypstExportFiles()).toBe('folder')
   })

   it('goes back to the last pick when Settings says last used again', () => {
      writeTypstExportFiles('folder')
      writeTypstExportFilesPreference('single')
      writeTypstExportFilesPreference('last')
      expect(readTypstExportFiles()).toBe('folder')
   })
})
