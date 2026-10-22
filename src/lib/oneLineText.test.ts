import { describe, expect, it } from 'vitest'

import { bandControlClassName } from './bandControl'
import { CENTERED_DIGITS, ONE_LINE_LEADING } from './oneLineText'

// Descenders (g, y, p, q, j) fall below a line box as tall as the font size, and a clipping box (truncate,
// overflow-hidden) cuts them. These pin the shared line height and guard the source against the combination.

const SOURCES = import.meta.glob('../**/*.tsx', { query: '?raw', import: 'default', eager: true }) as Record<string, string>

describe('the one-line text pieces', () => {
   it('hold a 1.3 line height and trim digits to their cap height', () => {
      expect(ONE_LINE_LEADING).toBe('leading-[1.3]')
      expect(CENTERED_DIGITS).toBe('[text-box:trim-both_cap_alphabetic]')
   })

   it('give the band controls (their labels truncate in the Binder name) that line height', () => {
      for (const iconOnly of [false, true]) {
         const classes = bandControlClassName(iconOnly).split(' ')
         expect(classes).toContain(ONE_LINE_LEADING)
         expect(classes).not.toContain('leading-none')
      }
   })
})

describe('line heights in the source', () => {
   it('never put leading-none on the same line as a class that clips (truncate, overflow-hidden)', () => {
      const offenders: string[] = []
      for (const [path, text] of Object.entries(SOURCES)) {
         if (path.includes('.test.')) continue
         text.split('\n').forEach((line, index) => {
            if (/\bleading-none\b/.test(line) && /\b(truncate|overflow-hidden)\b/.test(line)) offenders.push(`${path}:${index + 1}`)
         })
      }
      expect(offenders).toEqual([])
   })
})
