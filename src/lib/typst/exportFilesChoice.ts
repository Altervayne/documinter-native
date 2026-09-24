/*
 * The Files choice of the .typ export, remembered per install: Single the first time, then whatever was picked
 * last. Storage can be missing or refuse a write; the choice then falls back to Single and nothing breaks.
 */

export type TypstExportFiles = 'single' | 'folder'

const STORAGE_KEY = 'documinter-typst-export-files'

export function readTypstExportFiles(): TypstExportFiles {
   try {
      return localStorage.getItem(STORAGE_KEY) === 'folder' ? 'folder' : 'single'
   } catch {
      return 'single'
   }
}

export function writeTypstExportFiles(choice: TypstExportFiles): void {
   try {
      localStorage.setItem(STORAGE_KEY, choice)
   } catch {
      // The choice stays for this dialog only.
   }
}
