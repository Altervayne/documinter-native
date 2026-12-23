// @vitest-environment jsdom

import { describe, it, expect } from 'vitest'
import { parseInlineContent, domToInlineContent, computeCursorPosition, fieldChipRun, renderInlineContent } from './inline'
import type { InlineContent } from '../types'

// The DOM-walk half of the inline model: legacy-HTML parsing, the live-element commit path, and the
// caret-to-offset reader. These need a real node tree + Selection, hence the per-file jsdom docblock.

describe('parseInlineContent', () => {
   it('reads nested formatting elements into flagged runs', () => {
      expect(parseInlineContent('<strong>b<em>bi</em></strong>')).toEqual([
         { text: 'b', bold: true },
         { text: 'bi', bold: true, italic: true },
      ])
   })

   it('reads underline, strikethrough, and links', () => {
      expect(parseInlineContent('<u>under</u><s>strike</s>')).toEqual([
         { text: 'under', underline: true },
         { text: 'strike', strikethrough: true },
      ])
      expect(parseInlineContent('<a href="https://example.com">link</a>')).toEqual([
         { text: 'link', link: 'https://example.com' },
      ])
   })

   it('reads span color and background into normalized hex', () => {
      expect(parseInlineContent('<span style="color:#ff0000">c</span>')).toEqual([
         { text: 'c', color: '#ff0000' },
      ])
      expect(parseInlineContent('<span style="background-color:#ffff00">h</span>')).toEqual([
         { text: 'h', highlight: '#ffff00' },
      ])
   })

   it('converts <br> to \\n', () => {
      expect(parseInlineContent('a<br>b')).toEqual([{ text: 'a\nb' }])
   })

   it('degrades foreign/empty markup gracefully', () => {
      // Unknown elements are traversed without changing flags; their text is kept.
      expect(parseInlineContent('<div><custom-tag>x</custom-tag></div>')).toEqual([{ text: 'x' }])
      expect(parseInlineContent('')).toEqual([])
   })
})

describe('domToInlineContent', () => {
   it('reads the same formatting matrix off a live element', () => {
      const element = document.createElement('div')
      element.innerHTML = '<strong>b</strong><em>i</em><a href="https://example.com">l</a>'
         + '<span style="color:#ff0000">c</span><span style="background-color:#ffff00">h</span>'
      expect(domToInlineContent(element)).toEqual([
         { text: 'b', bold: true },
         { text: 'i', italic: true },
         { text: 'l', link: 'https://example.com' },
         { text: 'c', color: '#ff0000' },
         { text: 'h', highlight: '#ffff00' },
      ])
   })

   it('converts a <br> in the live element to \\n', () => {
      const element = document.createElement('div')
      element.innerHTML = 'a<br>b'
      expect(domToInlineContent(element)).toEqual([{ text: 'a\nb' }])
   })
})

describe('computeCursorPosition', () => {
   // Places a collapsed caret at (textNode, offset) via the Selection API.
   function placeCaret(textNode: Node, offset: number): void {
      const range = document.createRange()
      range.setStart(textNode, offset)
      range.collapse(true)
      const selection = window.getSelection()!
      selection.removeAllRanges()
      selection.addRange(range)
   }

   it('reports the flat char offset at the start and mid-text', () => {
      const element = document.createElement('div')
      element.textContent = 'hello'
      document.body.appendChild(element)
      const textNode = element.firstChild!

      placeCaret(textNode, 0)
      expect(computeCursorPosition(element)).toEqual({ runIndex: 0, offset: 0 })

      placeCaret(textNode, 3)
      expect(computeCursorPosition(element)).toEqual({ runIndex: 0, offset: 3 })
   })

   it('counts a <br> as one character', () => {
      const element = document.createElement('div')
      element.innerHTML = 'a<br>b'
      document.body.appendChild(element)
      const textNodeB = element.childNodes[2]   // 'a', <br>, 'b'

      placeCaret(textNodeB, 0)
      expect(computeCursorPosition(element)).toEqual({ runIndex: 0, offset: 2 })
   })

   it('returns null when there is no selection', () => {
      const element = document.createElement('div')
      element.textContent = 'hello'
      document.body.appendChild(element)
      window.getSelection()!.removeAllRanges()
      expect(computeCursorPosition(element)).toBeNull()
   })

   it('returns null when the caret is outside the element', () => {
      const inside  = document.createElement('div')
      inside.textContent = 'inside'
      const outside = document.createElement('div')
      outside.textContent = 'outside'
      document.body.append(inside, outside)

      placeCaret(outside.firstChild!, 1)
      expect(computeCursorPosition(inside)).toBeNull()
   })
})

describe('chips and text ranges through the DOM', () => {
   it('reads back what it renders: a chip with its rules, and a range around marked text and a chip', () => {
      const rules = { visibility: { mode: 'hideWhen' as const, condition: { join: 'all' as const, terms: [{ path: 'total', operator: 'absent' as const }] } } }
      const content: InlineContent = [
         { text: 'Total ' },
         { ...fieldChipRun('total', { rules }), bold: true },
         { text: ' on ', range: 'r' },
         { ...fieldChipRun('invoice.number'), range: 'r' },
         { text: 'done', italic: true, range: 'r' },
      ]
      const element = document.createElement('div')
      element.innerHTML = renderInlineContent(content)
      expect(domToInlineContent(element)).toEqual(content)
   })
})

describe('chips shown as pills', () => {
   const view = (path: string) => ({ prefix: 'client.', name: path.slice('client.'.length), title: `Data field: ${path}` })

   it('renders an atomic pill that reads back as the chip', () => {
      const content: InlineContent = [{ text: 'To ' }, fieldChipRun('client.name'), { text: '!' }]
      const element = document.createElement('div')
      element.innerHTML = renderInlineContent(content, view)
      const pill = element.querySelector('[data-field]') as HTMLElement
      expect(pill.getAttribute('contenteditable')).toBe('false')
      expect(pill.textContent).toBe('client.name')
      expect(domToInlineContent(element)).toEqual(content)
   })

   it('draws a pill dashed when its path names no declared field, and keeps the data on it', () => {
      const element = document.createElement('div')
      element.innerHTML = renderInlineContent([fieldChipRun('client.name'), fieldChipRun('client.city')], path => ({
         prefix: 'client.', name: path.slice('client.'.length), title: 'Unknown field', ...path === 'client.city' ? { isUnknown: true } : {},
      }))
      const [known, unknown] = Array.from(element.querySelectorAll<HTMLElement>('.field-chip'))
      expect(known.classList.contains('is-unknown')).toBe(false)
      expect(unknown.classList.contains('is-unknown')).toBe(true)
      expect(unknown.getAttribute('data-field')).toBe('client.city')
      expect(domToInlineContent(element)).toEqual([fieldChipRun('client.name'), fieldChipRun('client.city')])
   })

   it('counts a pill as one character for the caret', () => {
      const element = document.createElement('div')
      element.innerHTML = renderInlineContent([{ text: 'ab' }, fieldChipRun('client.name'), { text: 'cd' }], view)
      document.body.appendChild(element)
      const range = document.createRange()
      range.setStart(element.lastChild!, 1)
      range.collapse(true)
      window.getSelection()!.removeAllRanges()
      window.getSelection()!.addRange(range)
      expect(computeCursorPosition(element)).toEqual({ runIndex: 2, offset: 1 })
      element.remove()
   })
})

describe('the accent as a text color', () => {
   it('is painted through the accent variable and read back by its name', () => {
      const content = [{ text: 'Word', color: 'accent' }, { text: ' red', color: '#b91c1c' }]
      const host = document.createElement('div')
      host.innerHTML = renderInlineContent(content)
      expect(host.querySelector<HTMLElement>('[data-color="accent"]')?.style.color).toBe('var(--doc-accent)')
      expect(domToInlineContent(host)).toEqual(content)
   })
})
