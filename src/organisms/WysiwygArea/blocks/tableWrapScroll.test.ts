import { describe, expect, it } from 'vitest'

// A wide table scrolls sideways inside its own bordered box, row gutter or not, rather than pushing a block
// editor window into a sideways scroll. Read from the stylesheet's text through Node's fs, since the test run
// loads no CSS and the app's types know no Node.

interface NodeFs { readFileSync: (path: URL, encoding: 'utf-8') => string }
const nodeProcess = (globalThis as unknown as { process: { getBuiltinModule: (id: 'node:fs') => NodeFs } }).process
const docCss = nodeProcess.getBuiltinModule('node:fs').readFileSync(new URL('../doc.css', import.meta.url), 'utf-8')

function rulesFor(selectorPart: string): string[] {
   return [...docCss.matchAll(/([^{}]+)\{([^}]*)\}/g)]
      .filter(match => match[1].includes(selectorPart))
      .map(match => match[2])
}

describe('table wrap scroll', () => {
   it('keeps horizontal scroll on the table wrap', () => {
      expect(rulesFor('.table-wrap').some(body => /overflow-x:\s*auto/.test(body))).toBe(true)
   })

   it('never turns it off for a table with a row gutter', () => {
      expect(rulesFor('.table-wrap').some(body => /overflow(-x)?:\s*visible/.test(body))).toBe(false)
      expect(rulesFor('has-row-gutter').some(body => /overflow/.test(body))).toBe(false)
   })
})
