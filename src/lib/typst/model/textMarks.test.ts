import { describe, expect, it } from 'vitest'
import { fieldChipRun } from '../../inline'
import { buildTypstFixture } from './fixtures'
import { editRichText, richTextOf } from './textEdits'
import { applyPendingMarks, caretHasMark, colorThroughout, setTextColor, hasMarkThroughout, isLinkableRange, linkExtentAt, linkInRange, linkTargetOf, setTextLink, toggleTextMark, togglePendingMark } from './textMarks'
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

describe('links', () => {
   const URL_A = 'https://a.test'

   it('sets a link over a range, replacing the one already there, and clears it', () => {
      const document = withParagraph([{ text: 'Go ' }, { text: 'here', link: URL_A, bold: true }, { text: ' now' }])
      const relinked = setTextLink(document, 'paragraph', BODY, 1, 5, 'https://b.test')
      expect(relinked.touched).toEqual(['paragraph'])
      expect(paragraphOf(relinked.document)).toEqual([{ text: 'G' }, { text: 'o ', link: 'https://b.test' }, { text: 'he', link: 'https://b.test', bold: true }, { text: 're', link: URL_A, bold: true }, { text: ' now' }])
      const cleared = setTextLink(document, 'paragraph', BODY, 3, 7, null)
      expect(paragraphOf(cleared.document)).toEqual([{ text: 'Go ' }, { text: 'here', bold: true }, { text: ' now' }])
   })

   it('leaves a chip unlinked and refuses a range of chips, an empty range and a range outside the text', () => {
      const chip = fieldChipRun('client.name')
      const document = withParagraph([{ text: 'To ' }, chip, { text: ' you' }])
      expect(paragraphOf(setTextLink(document, 'paragraph', BODY, 0, 8, URL_A).document)).toEqual([{ text: 'To ', link: URL_A }, chip, { text: ' you', link: URL_A }])
      for (const [start, end] of [[3, 4], [2, 2], [0, 99]]) {
         expect(setTextLink(document, 'paragraph', BODY, start, end, URL_A).touched, `${start}-${end}`).toEqual([])
      }
      expect(isLinkableRange(paragraphOf(document) ?? [], 3, 4)).toBe(false)
   })

   it('refuses the title', () => {
      const document = withParagraph([{ text: 'Hello' }])
      expect(setTextLink(document, 'paragraph', { kind: 'title' }, 0, 3, URL_A).touched).toEqual([])
   })

   it('finds the link a caret stands in or at the end of, across the runs of one address', () => {
      const content: InlineContent = [{ text: 'Go ' }, { text: 'he', link: URL_A }, { text: 're', link: URL_A, bold: true }, { text: ' now' }]
      expect(linkExtentAt(content, 3)).toBeNull()
      expect(linkExtentAt(content, 4)).toEqual({ start: 3, end: 7, href: URL_A })
      expect(linkExtentAt(content, 7)).toEqual({ start: 3, end: 7, href: URL_A })
      expect(linkExtentAt(content, 8)).toBeNull()
      expect(linkInRange(content, 0, 3)).toBeNull()
      expect(linkInRange(content, 0, 5)).toBe(URL_A)
   })

   it('reads an address: blank or spaced refused, a bare web address given https', () => {
      expect(linkTargetOf('  ')).toBeNull()
      expect(linkTargetOf('a b')).toBeNull()
      expect(linkTargetOf(' example.com ')).toBe('https://example.com')
      expect(linkTargetOf('mailto:me@example.com')).toBe('mailto:me@example.com')
      expect(linkTargetOf('#section')).toBe('#section')
   })
})

describe('setTextColor', () => {
   it('colors a range, the accent by its name, and takes the color off again', () => {
      const document = withParagraph([{ text: 'Hello world' }])
      const colored = setTextColor(document, 'paragraph', BODY, 6, 11, 'accent').document
      expect(paragraphOf(colored)).toEqual([{ text: 'Hello ' }, { text: 'world', color: 'accent' }])
      expect(paragraphOf(setTextColor(colored, 'paragraph', BODY, 0, 11, null).document)).toEqual([{ text: 'Hello world' }])
   })

   it('leaves chips as they are and refuses a range already as asked or of chips only', () => {
      const chip = fieldChipRun('client.name')
      const document = withParagraph([{ text: 'ab', color: '#b91c1c' }, chip])
      expect(setTextColor(document, 'paragraph', BODY, 0, 3, '#b91c1c').touched).toEqual([])
      expect(setTextColor(document, 'paragraph', BODY, 2, 3, '#1d4ed8').touched).toEqual([])
      expect(paragraphOf(setTextColor(document, 'paragraph', BODY, 0, 3, '#1d4ed8').document)).toEqual([{ text: 'ab', color: '#1d4ed8' }, chip])
   })

   it('reads the one color of a selection, none where it is mixed or unset', () => {
      const content: InlineContent = [{ text: 'ab', color: 'accent' }, { text: 'cd' }]
      expect(colorThroughout(content, 0, 2)).toBe('accent')
      expect(colorThroughout(content, 1, 3)).toBeNull()
      expect(colorThroughout(content, 2, 4)).toBeNull()
   })
})
