import { describe, expect, it } from 'vitest'

import { applySplice, checkedSplice, fnv1aUtf16, spliceBetween, spliceCheck } from './sourceSplice'

/** A deterministic stream of numbers in [0, 1). */
function seeded(seed: number): () => number {
   let state = seed
   return () => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0
      return state / 2 ** 32
   }
}

const PIECES = ['a', 'b', ' ', '\n', '#', 'é', '\u{1F600}', '\u{1F601}', '\u{1F680}', '[', ']']

function hasLoneSurrogate(text: string): boolean {
   return text.length !== [...text].reduce((total, character) => total + character.length, 0) || /[\ud800-\udfff]/u.test(text)
}

describe('spliceBetween', () => {
   it('cuts the text between the common prefix and suffix', () => {
      expect(spliceBetween('Hello world', 'Hello brave world')).toEqual({ start: 6, end: 6, insert: 'brave ' })
      expect(spliceBetween('Hello brave world', 'Hello world')).toEqual({ start: 6, end: 12, insert: '' })
      expect(spliceBetween('abc', 'abcd')).toEqual({ start: 3, end: 3, insert: 'd' })
      expect(spliceBetween('abc', 'zabc')).toEqual({ start: 0, end: 0, insert: 'z' })
      expect(spliceBetween('same', 'same')).toEqual({ start: 0, end: 0, insert: '' })
   })

   it('never splits a surrogate pair', () => {
      const splice = spliceBetween('a\u{1F600}b', 'a\u{1F601}b')
      expect(splice).toEqual({ start: 1, end: 3, insert: '\u{1F601}' })
      expect(spliceBetween('\u{1F600}x', '\u{1F600}')).toEqual({ start: 2, end: 3, insert: '' })
   })

   it('makes the new text of the old one, whatever the edit', () => {
      const random = seeded(7)
      const word = (length: number) => Array.from({ length }, () => PIECES[Math.floor(random() * PIECES.length)]).join('')
      for (let round = 0; round < 500; round += 1) {
         const previous = word(Math.floor(random() * 40))
         const characters = [...previous]
         const at = Math.floor(random() * (characters.length + 1))
         const removed = Math.floor(random() * 4)
         const next = [...characters.slice(0, at), word(Math.floor(random() * 4)), ...characters.slice(at + removed)].join('')
         const splice = spliceBetween(previous, next)
         expect(applySplice(previous, splice)).toBe(next)
         expect(hasLoneSurrogate(splice.insert)).toBe(false)
         expect(hasLoneSurrogate(previous.slice(0, splice.start))).toBe(false)
      }
   })
})

describe('spliceCheck', () => {
   it('hashes the window around an edit as the native side does', () => {
      // The same text and hash are held in typst_preview_session_tests.rs.
      expect(spliceCheck('Typst \u{1F600} types, été fast.', 6, 2)).toBe(0x5378c995)
      const long = `${'a'.repeat(40)}\u{1F600}${'b'.repeat(40)}`
      // 32 units before an edit at 73 fall on the second half of the pair at 40, so the window starts at 40.
      expect(spliceCheck(long, 73, 0)).toBe(fnv1aUtf16(long, 40, long.length))
   })

   it('checks a splice against the text it makes', () => {
      const splice = checkedSplice('One line.', 'One longer line.', 4)
      expect(splice).toMatchObject({ base: 4, start: 5, end: 5, insert: 'onger l', length: 16 })
      expect(splice.check).toBe(spliceCheck('One longer line.', 5, 7))
      expect(splice.check).not.toBe(spliceCheck('One longer line!', 5, 7))
   })
})
