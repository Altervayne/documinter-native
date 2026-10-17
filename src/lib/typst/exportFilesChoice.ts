/*
 * The Files choice of the .typ export, remembered per install: the first time, Single, or Folder for a document
 * filled from data (its data files travel best as files); then whatever was picked last, unless Settings fixes the
 * choice (lib/appSettings). Beside it, whether a Single .typ carries the active sample: off the first time, since a
 * developer may compile it with data of their own. Storage can be missing or refuse a write; a choice then falls
 * back to its first-time value and nothing breaks.
 */

// -- Utils Imports --
import { readTypstExportFilesPreference } from '../appSettings'

export type TypstExportFiles = 'single' | 'folder'

const STORAGE_KEY = 'documinter-typst-export-files'
const SAMPLE_STORAGE_KEY = 'documinter-typst-export-sample'

export function readTypstExportFiles(firstTime: TypstExportFiles = 'single'): TypstExportFiles {
   const preference = readTypstExportFilesPreference()
   if (preference !== 'last') return preference
   try {
      const stored = localStorage.getItem(STORAGE_KEY)
      return stored === 'folder' || stored === 'single' ? stored : firstTime
   } catch {
      // Unreadable storage: the first-time choice.
      return firstTime
   }
}

export function writeTypstExportFiles(choice: TypstExportFiles): void {
   try {
      localStorage.setItem(STORAGE_KEY, choice)
   } catch {
      // The choice stays for this dialog only.
   }
}

export function readTypstExportIncludesSample(): boolean {
   try {
      return localStorage.getItem(SAMPLE_STORAGE_KEY) === 'true'
   } catch {
      // Unreadable storage: the first-time choice.
      return false
   }
}

export function writeTypstExportIncludesSample(includes: boolean): void {
   try {
      localStorage.setItem(SAMPLE_STORAGE_KEY, String(includes))
   } catch {
      // The choice stays for this dialog only.
   }
}
