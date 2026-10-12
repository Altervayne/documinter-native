import { describe, expect, it } from 'vitest'
import { filterBinders, matchRange, stepHighlight } from './binderSearch'

const BINDERS = [
   { name: 'Client work', path: 'D:\\Documents\\Binders\\Client work' },
   { name: 'Thesis',      path: 'D:\\Documents\\Thesis' },
   { name: 'Team handbook', path: '\\\\nas\\team\\handbook' },
]

describe('filterBinders', () => {
   it('keeps every Binder for a blank query', () => {
      expect(filterBinders(BINDERS, '  ')).toEqual(BINDERS)
   })

   it('matches the name or the path, letter case ignored, in order', () => {
      expect(filterBinders(BINDERS, 'CLI').map(binder => binder.name)).toEqual(['Client work'])
      expect(filterBinders(BINDERS, 'nas').map(binder => binder.name)).toEqual(['Team handbook'])
      expect(filterBinders(BINDERS, 'documents').map(binder => binder.name)).toEqual(['Client work', 'Thesis'])
      expect(filterBinders(BINDERS, 'zzz')).toEqual([])
   })
})

describe('matchRange', () => {
   it('finds the query in the text, letter case ignored', () => {
      expect(matchRange('Client work', ' cli ')).toEqual({ start: 0, end: 3 })
      expect(matchRange('Client work', 'WORK')).toEqual({ start: 7, end: 11 })
   })

   it('is null for no match or a blank query', () => {
      expect(matchRange('Thesis', 'x')).toBeNull()
      expect(matchRange('Thesis', '')).toBeNull()
   })
})

describe('stepHighlight', () => {
   it('moves and wraps at both ends', () => {
      expect(stepHighlight(0, 3, 1)).toBe(1)
      expect(stepHighlight(2, 3, 1)).toBe(0)
      expect(stepHighlight(0, 3, -1)).toBe(2)
   })

   it('starts at the first row going down and the last going up', () => {
      expect(stepHighlight(-1, 3, 1)).toBe(0)
      expect(stepHighlight(-1, 3, -1)).toBe(2)
   })

   it('is -1 with no row', () => {
      expect(stepHighlight(0, 0, 1)).toBe(-1)
   })
})
