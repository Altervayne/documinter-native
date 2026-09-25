/*
 * The Files choice of the .typ export, remembered per install: the first time, Single, or Folder for a document
 * filled from data (its data files travel best as files); then whatever was picked last. Storage can be missing
 * or refuse a write; the choice then falls back to the first-time one and nothing breaks.
 */

export type TypstExportFiles = 'single' | 'folder'

const STORAGE_KEY = 'documinter-typst-export-files'

export function readTypstExportFiles(firstTime: TypstExportFiles = 'single'): TypstExportFiles {
   try {
      const stored = localStorage.getItem(STORAGE_KEY)
      return stored === 'folder' || stored === 'single' ? stored : firstTime
   } catch {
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
