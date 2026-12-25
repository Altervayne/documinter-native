import { describe, expect, it } from 'vitest'

// PopAWindow's `bodyClassName` REPLACES the package's `paw-window-body` class, and with it the rule that makes the
// body fill the window (`flex: 1 1 auto; min-height: 0`). A body class that forgets it sizes to its content, so a
// footer stops under the last row instead of holding the window's bottom. Every class passed as `bodyClassName` must
// restore the fill.

const SOURCES = import.meta.glob('../**/*.tsx', { query: '?raw', import: 'default', eager: true }) as Record<string, string>
// The test runner hands a stylesheet back empty, so the stylesheets are read from disk; the glob only lists them.
const FILE_SYSTEM = 'node:fs'
const { readFileSync } = await import(/* @vite-ignore */ FILE_SYSTEM) as { readFileSync: (path: URL, encoding: 'utf8') => string }
const SOURCE_ROOT = new URL('../', import.meta.url)
const STYLES = Object.keys(import.meta.glob('/src/**/*.css'))
   .map(path => readFileSync(new URL(path.replace(/^\/src\//, ''), SOURCE_ROOT), 'utf8'))

/** The declarations of the first CSS rule whose selector is exactly `.className`. */
function ruleBody(className: string): string | null {
   for (const text of STYLES) {
      let from = 0
      for (;;) {
         const at = text.indexOf(`.${className}`, from)
         if (at === -1) break
         const open = text.indexOf('{', at)
         const selector = text.slice(at, open).trim()
         if (selector === `.${className}`) return text.slice(open + 1, text.indexOf('}', open))
         from = at + 1
      }
   }
   return null
}

describe('window body classes', () => {
   it('restore the fill the package rule gave the body', () => {
      const classNames = new Set<string>()
      for (const [path, text] of Object.entries(SOURCES)) {
         // A dialog has a body class too, under another rule: only the files that draw a window count.
         if (path.includes('.test.') || !text.includes('<PopAWindow')) continue
         for (const match of text.matchAll(/bodyClassName="([^"]+)"/g)) {
            for (const className of match[1].split(/\s+/)) if (className !== 'paw-window-body') classNames.add(className)
         }
      }
      expect(classNames.size).toBeGreaterThan(0)
      for (const className of classNames) {
         const body = ruleBody(className)
         expect(body, `.${className} has a CSS rule`).not.toBeNull()
         expect(body!.replace(/\s+/g, ' '), `.${className} fills the window`).toMatch(/flex: 1 1 auto;.*min-height: 0/)
      }
   })
})
