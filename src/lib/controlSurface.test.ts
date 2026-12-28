import { describe, expect, it } from 'vitest'

// Only what is typed in or shows a value is filled. A control that is pressed is raised with a border, so the field
// color never lands on a keycap or on the plain button. These checks read the sources.

const SCRIPTS = import.meta.glob<string>('/src/**/*.tsx', { query: '?raw', import: 'default', eager: true })

const SOURCES = Object.entries(SCRIPTS).filter(([path]) => !path.includes('.test.'))

/** A keycap's classes: written on the tag, or held in the file's KEY_CLASS. */
const KEYCAP_CLASSES = /<kbd\b[^>]*>|\bKEY_CLASS = .*/g

describe('the field color', () => {
   it('is never a keycap', () => {
      const keycaps = SOURCES.flatMap(([path, source]) => Array.from(source.matchAll(KEYCAP_CLASSES), match => `${path}: ${match[0]}`))
      expect(keycaps.length).toBeGreaterThan(0)
      expect(keycaps.filter(keycap => keycap.includes('bg-control'))).toEqual([])
   })

   it('is never the default button', () => {
      const line = SCRIPTS['/src/atoms/Button.tsx'].split('\n').find(candidate => candidate.includes("variant === 'default'"))
      expect(line).toContain('bg-raised')
      expect(line).not.toContain('bg-control')
   })
})
