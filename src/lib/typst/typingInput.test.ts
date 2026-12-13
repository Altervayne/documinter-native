import { describe, expect, it } from 'vitest'

import { closesWord, opensTypingStep, plainTypedText, typingResultOf, urlEndingAt } from './typingInput'

// Each input type a field typed on the page takes, over "Bonjour monde" with a chip after it, the caret or the
// selection given as a range.

const CHIP = '\ufffc'
const TEXT = `Bonjour monde ${CHIP}`
const at = (offset: number) => ({ start: offset, end: offset })

function splice(inputType: string, range: { start: number; end: number }, data: string | null = null) {
   return typingResultOf({ inputType, data }, TEXT, range)
}

describe('the input types', () => {
   it('types text at the caret and over a selection, the caret after it', () => {
      expect(splice('insertText', at(7), 's')).toEqual({ kind: 'splice', splice: { offset: 7, deleteLength: 0, insert: 's' }, caret: 8 })
      expect(splice('insertText', { start: 8, end: 13 }, 'tout')).toEqual({ kind: 'splice', splice: { offset: 8, deleteLength: 5, insert: 'tout' }, caret: 12 })
   })

   it('takes a replacement over the range it names, and a paste as plain text', () => {
      expect(splice('insertReplacementText', { start: 0, end: 7 }, 'Salut')).toEqual({ kind: 'splice', splice: { offset: 0, deleteLength: 7, insert: 'Salut' }, caret: 5 })
      expect(splice('insertFromPaste', at(0), `a\r\nb\rc${CHIP}`)).toEqual({ kind: 'splice', splice: { offset: 0, deleteLength: 0, insert: 'a\nb\nc' }, caret: 5 })
   })

   it('deletes one code point back and forward, and stops at the field edges', () => {
      expect(splice('deleteContentBackward', at(7))).toEqual({ kind: 'splice', splice: { offset: 6, deleteLength: 1, insert: '' }, caret: 6 })
      expect(splice('deleteContentForward', at(7))).toEqual({ kind: 'splice', splice: { offset: 7, deleteLength: 1, insert: '' }, caret: 7 })
      expect(splice('deleteContentBackward', at(0))).toEqual({ kind: 'none' })
      expect(splice('deleteContentForward', at(TEXT.length))).toEqual({ kind: 'none' })
      expect(typingResultOf({ inputType: 'deleteContentBackward', data: null }, 'a\u{1F600}', at(3))).toEqual({ kind: 'splice', splice: { offset: 1, deleteLength: 2, insert: '' }, caret: 1 })
   })

   it('deletes a chip whole', () => {
      expect(splice('deleteContentBackward', at(TEXT.length))).toEqual({ kind: 'splice', splice: { offset: 14, deleteLength: 1, insert: '' }, caret: 14 })
   })

   it('deletes by word back and forward', () => {
      expect(splice('deleteWordBackward', at(13))).toEqual({ kind: 'splice', splice: { offset: 8, deleteLength: 5, insert: '' }, caret: 8 })
      expect(splice('deleteWordBackward', at(8))).toEqual({ kind: 'splice', splice: { offset: 0, deleteLength: 8, insert: '' }, caret: 0 })
      expect(splice('deleteWordForward', at(0))).toEqual({ kind: 'splice', splice: { offset: 0, deleteLength: 7, insert: '' }, caret: 0 })
      expect(splice('deleteWordForward', at(7))).toEqual({ kind: 'splice', splice: { offset: 7, deleteLength: 6, insert: '' }, caret: 7 })
      expect(splice('deleteWordBackward', at(0))).toEqual({ kind: 'none' })
   })

   it('deletes a selection whatever the delete', () => {
      for (const inputType of ['deleteContentBackward', 'deleteContentForward', 'deleteWordBackward', 'deleteWordForward']) {
         expect(splice(inputType, { start: 2, end: 5 }), inputType).toEqual({ kind: 'splice', splice: { offset: 2, deleteLength: 3, insert: '' }, caret: 2 })
      }
   })

   it('makes Shift+Enter a line break and hands Enter its own command', () => {
      expect(splice('insertLineBreak', { start: 7, end: 8 })).toEqual({ kind: 'splice', splice: { offset: 7, deleteLength: 1, insert: '\n' }, caret: 8 })
      expect(splice('insertParagraph', at(7))).toEqual({ kind: 'paragraph' })
   })

   it('leaves a composition to the input and takes nothing from the others', () => {
      expect(splice('insertCompositionText', at(0), 'e')).toBeNull()
      expect(splice('historyUndo', at(0))).toEqual({ kind: 'none' })
      expect(splice('formatBold', at(0))).toEqual({ kind: 'none' })
      expect(splice('insertText', at(3), '')).toEqual({ kind: 'none' })
   })
})

describe('plain typed text', () => {
   it('makes every line end one line break and drops a chip placeholder', () => {
      expect(plainTypedText(`a\r\nb\rc\nd${CHIP}`)).toBe('a\nb\nc\nd')
   })
})

describe('the URL before the caret', () => {
   it('finds a URL by its start, without the punctuation around it', () => {
      expect(urlEndingAt('Voir https://exemple.fr/a', 25)).toEqual({ range: { start: 5, end: 25 }, href: 'https://exemple.fr/a' })
      expect(urlEndingAt('(http://a.b).', 13)).toEqual({ range: { start: 1, end: 11 }, href: 'http://a.b' })
      expect(urlEndingAt('site www.exemple.fr', 19)).toEqual({ range: { start: 5, end: 19 }, href: 'https://www.exemple.fr' })
   })

   it('finds nothing in a plain word, a bare prefix or after a chip', () => {
      expect(urlEndingAt('Bonjour', 7)).toBeNull()
      expect(urlEndingAt('https://', 8)).toBeNull()
      expect(urlEndingAt('www.exemple', 11)).toBeNull()
      expect(urlEndingAt(`${CHIP}x`, 2)).toBeNull()
   })

   it('closes a word with a space or a line break', () => {
      expect(closesWord(' ')).toBe(true)
      expect(closesWord('\n')).toBe(true)
      expect(closesWord('a ')).toBe(false)
   })
})

describe('where typed text opens a new undo step', () => {
   const typed = (offset: number, insert: string) => ({ offset, deleteLength: 0, insert })

   it('keeps a word, its closing space and punctuation in one step', () => {
      expect(opensTypingStep(5, typed(5, 'o'), 'hello')).toBe(false)
      expect(opensTypingStep(5, typed(5, ' '), 'hello')).toBe(false)
      expect(opensTypingStep(5, typed(5, ','), 'hello')).toBe(false)
      expect(opensTypingStep(6, typed(6, ' '), 'hello ')).toBe(false)
   })

   it('opens a step at the first letter after a space or punctuation run', () => {
      expect(opensTypingStep(6, typed(6, 'w'), 'hello ')).toBe(true)
      expect(opensTypingStep(7, typed(7, 'w'), 'hello, ')).toBe(true)
      expect(opensTypingStep(7, typed(7, 'd'), 'x y wor')).toBe(false)
   })

   it('opens a step when the caret jumped or nothing was typed before', () => {
      expect(opensTypingStep(null, typed(3, 'a'), 'hello')).toBe(true)
      expect(opensTypingStep(5, typed(2, 'a'), 'hello')).toBe(true)
   })

   it('keeps a deletion that ends at the previous caret, forward or backward', () => {
      expect(opensTypingStep(5, { offset: 4, deleteLength: 1, insert: '' }, 'hello')).toBe(false)
      expect(opensTypingStep(4, { offset: 4, deleteLength: 1, insert: '' }, 'hello')).toBe(false)
      expect(opensTypingStep(5, { offset: 1, deleteLength: 1, insert: '' }, 'hello')).toBe(true)
   })
})
