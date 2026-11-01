import { describe, expect, it } from 'vitest'
import { selectedCardClassName, selectedIconClassName, selectedOptionClassName, selectedRowClassName } from './selectedRow'

// The test runner hands a stylesheet back empty, so index.css is read from disk, from the project root.
const FILE_SYSTEM = 'node:fs'
const { readFileSync } = await import(/* @vite-ignore */ FILE_SYSTEM) as { readFileSync: (path: string, encoding: 'utf8') => string }
const PROJECT_ROOT = (globalThis as unknown as { process: { cwd: () => string } }).process.cwd()
const INDEX_CSS = readFileSync(`${PROJECT_ROOT}/src/index.css`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')

/** The declarations of the one rule with exactly this selector, as a property map. */
function ruleValues(selector: string): Record<string, string> {
   const match = Array.from(INDEX_CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)).find(rule => rule[1].trim() === selector)
   if (!match) throw new Error(`No rule ${selector}`)
   return Object.fromEntries(match[2].split(';').map(declaration => {
      const colon = declaration.indexOf(':')
      return [declaration.slice(0, colon).trim(), declaration.slice(colon + 1).trim()]
   }).filter(pair => pair[0] !== ''))
}

describe('the selected tokens', () => {
   it('exist in both themes, at their accent shares', () => {
      const dark = ruleValues('@theme static')
      const light = ruleValues('html[data-theme="light"]')
      expect(dark['--color-selected']).toBe('color-mix(in srgb, var(--color-accent-fill) 18%, transparent)')
      expect(dark['--color-selected-hover']).toBe('color-mix(in srgb, var(--color-accent-fill) 26%, var(--color-canvas))')
      expect(light['--color-selected']).toBe('color-mix(in srgb, var(--color-accent-fill) 12%, transparent)')
      expect(light['--color-selected-hover']).toBe('color-mix(in srgb, var(--color-accent-fill) 24%, var(--color-panel))')
   })

   it('keep the rule in Accent tint', () => {
      for (const selector of ['html[data-tone="accent"]:not([data-theme="light"])', 'html[data-theme="light"][data-tone="accent"]']) {
         const tone = ruleValues(selector)
         expect(tone['--color-selected'], selector).toBeUndefined()
         expect(tone['--color-selected-hover'], selector).toBeUndefined()
      }
   })
})

describe('selectedRowClassName', () => {
   it('gives an unselected row the neutral hover and nothing else', () => {
      expect(selectedRowClassName(false)).toBe('hover:bg-hover')
      expect(selectedRowClassName(false, { bar: true })).toBe('hover:bg-hover')
   })

   it('gives a selected row the tint, the deeper tint on hover and a semibold label, never the hover grey', () => {
      const tokens = selectedRowClassName(true).split(' ')
      expect(tokens).toEqual(expect.arrayContaining(['bg-selected', 'hover:bg-selected-hover', 'font-semibold', 'text-text']))
      expect(tokens).not.toContain('bg-hover')
      expect(tokens).not.toContain('hover:bg-hover')
   })

   it('adds the 2 px accent bar on a navigation list only', () => {
      expect(selectedRowClassName(true)).not.toContain('before:')
      const bar = selectedRowClassName(true, { bar: true }).split(' ')
      expect(bar).toEqual(expect.arrayContaining(['relative', 'before:absolute', 'before:left-0', 'before:w-0.5', 'before:bg-accent-fill']))
   })
})

describe('the other shapes of the rule', () => {
   it('colors the icon accent while selected and leaves the resting tone otherwise', () => {
      expect(selectedIconClassName(true, 'text-muted')).toBe('text-accent-fill')
      expect(selectedIconClassName(false, 'text-muted')).toBe('text-muted')
   })

   it('lays the card tint over the card surface as an image', () => {
      expect(selectedCardClassName(true)).toContain('var(--color-selected)')
      expect(selectedCardClassName(false)).toBe('')
   })

   it('tints a popup option by what it is: selected, lit by the pointer or keys, both, or neither', () => {
      expect(selectedOptionClassName(false, false)).toBe('text-text/75')
      expect(selectedOptionClassName(false, true)).toBe('bg-hover text-text')
      expect(selectedOptionClassName(true, false)).toContain('bg-selected ')
      expect(selectedOptionClassName(true, true)).toContain('bg-selected-hover')
      expect(selectedOptionClassName(true, true)).not.toContain('bg-hover')
   })
})
