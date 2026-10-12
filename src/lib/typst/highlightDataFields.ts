/*
 * Whether the page underlines the values that come from the data, remembered per install. Storage can be
 * missing or refuse a write; the underline then shows, as it does by default.
 */

const STORAGE_KEY = 'documinter-highlight-data-fields'

export function readHighlightDataFields(): boolean {
   try {
      return localStorage.getItem(STORAGE_KEY) !== 'off'
   } catch {
      // Unreadable storage: highlighted, the default.
      return true
   }
}

export function writeHighlightDataFields(shown: boolean): void {
   try {
      localStorage.setItem(STORAGE_KEY, shown ? 'on' : 'off')
   } catch {
      // The choice stays for this session only.
   }
}
