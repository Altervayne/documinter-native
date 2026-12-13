import { describe, expect, it } from 'vitest'
import { fieldChipRun } from '../../inline'
import { buildTypstFixture } from './fixtures'
import { editRichText, richTextOf } from './textEdits'
import { applyPendingMarks, caretHasMark, hasMarkThroughout, toggleTextMark, togglePendingMark } from './textMarks'
import type { InlineContent } from '../../../types'
import type { TypstDocument } from './types'

const BODY = { kind: 'richText' } as const

/** The fixture with its paragraph holding `content`. */
function withParagraph(content: InlineContent): TypstDocument {
   return editRichText(buildTypstFixture(), 'paragraph', BODY, () => content).document
}

function paragraphOf(document: TypstDocument): InlineContent | null {
   return richTextOf(document, 'paragraph', BODY)
}

describe('toggleTextMark', () => {
   it('turns the mark on over plain text, cutting the runs at the range', () => {
      const document = withParagraph([{ text: 'Hello world' }])
      const result = toggleTextMark(document, 'paragraph', BODY, 6, 11, 'bold')
      expect(result.touched).toEqual(['paragraph'])
      expect(paragraphOf(result.document)).toEqual([{ text: 'Hello ' }, { text: 'world', bold: true }])
   })

   it('turns the mark off when all of the range has it', () => {
      const document = withParagraph([{ text: 'Hello ' }, { text: 'world', italic: true }])
      const result = toggleTextMark(document, 'paragraph', BODY, 6, 11, 'italic')
      expect(paragraphOf(result.document)).toEqual([{ text: 'Hello world' }])
   })

   it('turns the mark on over a range only partly marked, keeping the other marks', () => {
      const document = withParagraph([{ text: 'ab' }, { text: 'cd', bold: true, italic: true }, { text: 'ef' }])
      const result = toggleTextMark(document, 'paragraph', BODY, 1, 3, 'bold')
      expect(paragraphOf(result.document)).toEqual([{ text: 'a' }, { text: 'b', bold: true }, { text: 'cd', bold: true, italic: true }, { text: 'ef' }])
   })

   it('leaves a chip in the range as it is and decides by the text around it', () => {
      const chip = fieldChipRun('client.name')
      const document = withParagraph([{ text: 'To ', bold: true }, chip, { text: ' you', bold: true }])
      const result = toggleTextMark(document, 'paragraph', BODY, 0, 8, 'bold')
      expect(paragraphOf(result.document)).toEqual([{ text: 'To ' }, chip, { text: ' you' }])
      expect(hasMarkThroughout([{ text: 'To ', bold: true }, chip], 0, 4, 'bold')).toBe(true)
   })

   it('refuses an empty range, a range of chips only and a range outside the text', () => {
      const document = withParagraph([{ text: 'ab' }, fieldChipRun('client.name')])
      expect(toggleTextMark(document, 'paragraph', BODY, 1, 1, 'bold').touched).toEqual([])
      expect(toggleTextMark(document, 'paragraph', BODY, 2, 3, 'bold').touched).toEqual([])
      expect(toggleTextMark(document, 'paragraph', BODY, 0, 9, 'bold').touched).toEqual([])
      expect(toggleTextMark(document, 'paragraph', { kind: 'caption' }, 0, 1, 'bold').touched).toEqual([])
   })
})

describe('the pending mark at a collapsed caret', () => {
   it('holds the mark for the next typed text, and drops it when toggled back', () => {
      const pending = togglePendingMark(undefined, 'bold', false)
      expect(pending).toEqual({ bold: true })
      expect(togglePendingMark(pending, 'bold', false)).toBeUndefined()
      expect(togglePendingMark(pending, 'italic', true)).toEqual({ bold: true, italic: false })
   })

   it('reads the caret own marks from the character before it', () => {
      const document = withParagraph([{ text: 'ab' }, { text: 'cd', bold: true }])
      expect(caretHasMark(document, 'paragraph', BODY, 2, 'bold')).toBe(false)
      expect(caretHasMark(document, 'paragraph', BODY, 3, 'bold')).toBe(true)
   })

   it('marks the text typed with it', () => {
      const document = withParagraph([{ text: 'abXYcd' }])
      const result = applyPendingMarks(document, 'paragraph', BODY, 2, 4, { bold: true })
      expect(paragraphOf(result.document)).toEqual([{ text: 'ab' }, { text: 'XY', bold: true }, { text: 'cd' }])
   })
})
