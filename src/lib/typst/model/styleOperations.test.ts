import { describe, expect, it } from 'vitest'

import { flowDocument } from '../emitTestDocuments'
import { setAccent, setBodyField, setCaptionNumbers, setHeadingNumbering, setNamedField } from './styleOperations'
import type { TypstDocument, TypstStyles } from './types'

function styled(styles: TypstStyles): TypstDocument {
   return flowDocument([], { styles })
}

describe('editing a document\'s styles', () => {
   it('sets and resets one field of Body, the look going with its last field', () => {
      const document = styled({ base: 'plain', text: { sizePt: 12 } })
      const set = setBodyField(document, 'justify', true)
      expect(set.document.styles).toEqual({ base: 'plain', text: { sizePt: 12, justify: true } })
      expect(set.touched).toEqual([])
      const reset = setBodyField(setBodyField(set.document, 'justify', undefined).document, 'sizePt', undefined)
      expect(reset.document.styles).toEqual({ base: 'plain' })
      expect(document.styles).toEqual({ base: 'plain', text: { sizePt: 12 } })
   })

   it('sets and resets one field of a named style, leaving the others', () => {
      const first = setNamedField(styled({ base: 'documint' }), 'h1', 'sideBar', false).document
      const second = setNamedField(first, 'quote', 'spaceAbovePt', 0).document
      expect(second.styles.named).toEqual({ h1: { sideBar: false }, quote: { spaceAbovePt: 0 } })
      expect(setNamedField(second, 'h1', 'sideBar', undefined).document.styles.named).toEqual({ quote: { spaceAbovePt: 0 } })
      expect(setNamedField(first, 'h1', 'sideBar', undefined).document.styles).toEqual({ base: 'documint' })
   })

   it('sets and resets the accent and the numbering', () => {
      const document = setHeadingNumbering(setAccent(styled({ base: 'plain' }), '#1f5f4f').document, 'all').document
      expect(document.styles).toEqual({ base: 'plain', accent: '#1f5f4f', headingNumbering: 'all' })
      expect(setHeadingNumbering(setAccent(document, undefined).document, undefined).document.styles).toEqual({ base: 'plain' })
   })

   it('turns the caption numbers off and back on, storing nothing while they are on', () => {
      const off = setCaptionNumbers(styled({ base: 'plain' }), false).document
      expect(off.styles).toEqual({ base: 'plain', captionNumbers: false })
      expect(setCaptionNumbers(off, false).document).toBe(off)
      expect(setCaptionNumbers(off, undefined).document.styles).toEqual({ base: 'plain' })
   })

   it('returns the document itself for an edit changing nothing', () => {
      const document = styled({ base: 'plain', accent: '#1f5f4f', text: { sizePt: 12 }, named: { h1: { sizePt: 20 } } })
      expect(setBodyField(document, 'sizePt', 12).document).toBe(document)
      expect(setBodyField(document, 'font', undefined).document).toBe(document)
      expect(setNamedField(document, 'h1', 'sizePt', 20).document).toBe(document)
      expect(setNamedField(document, 'h2', 'sizePt', undefined).document).toBe(document)
      expect(setAccent(document, '#1f5f4f').document).toBe(document)
      expect(setHeadingNumbering(document, undefined).document).toBe(document)
   })

   it('ignores a field the style does not print in the base', () => {
      const plain = styled({ base: 'plain' })
      const documint = styled({ base: 'documint' })
      expect(setNamedField(plain, 'h1', 'sideBar', false).document).toBe(plain)
      expect(setNamedField(plain, 'h3', 'capitals', false).document).toBe(plain)
      expect(setNamedField(documint, 'h2', 'sideBar', false).document).toBe(documint)
      expect(setNamedField(documint, 'title', 'lineBelow', true).document).toBe(documint)
   })
})
