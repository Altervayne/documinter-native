// @vitest-environment jsdom

import { describe, it, expect } from 'vitest'
import { fieldChipRun, renderInlineContent } from '../../inline'
import { chipOffsetIn, richSelectionIn, unitOffset } from './textSelection'

function host(html: string): HTMLElement {
   const element = document.createElement('p')
   element.innerHTML = html
   document.body.appendChild(element)
   return element
}

function select(start: Node, startOffset: number, end: Node, endOffset: number): void {
   const range = document.createRange()
   range.setStart(start, startOffset)
   range.setEnd(end, endOffset)
   window.getSelection()?.removeAllRanges()
   window.getSelection()?.addRange(range)
}

describe('a selection in a rich text, in model units', () => {
   const html = renderInlineContent([{ text: 'Due by ' }, fieldChipRun('invoice.due_date'), { text: ', or else.', range: 'range-1' }], path => ({ prefix: '', name: path, title: path }))

   it('counts a chip as one unit wherever the boundary falls', () => {
      const element = host(html)
      const chip = element.querySelector<HTMLElement>('[data-field]')!
      expect(chipOffsetIn(element, chip)).toBe(7)
      expect(unitOffset(element, chip.firstChild!, 3)).toBe(7)
      const tail = element.querySelector('[data-range]')!.firstChild!
      expect(unitOffset(element, tail, 2)).toBe(10)
   })

   it('reads one selected chip as the chip, text as a span, the whole of a range as that range', () => {
      const element = host(html)
      const chip = element.querySelector<HTMLElement>('[data-field]')!
      select(element, 1, element, 2)
      expect(richSelectionIn(element)).toEqual({ kind: 'chip', offset: 7, path: 'invoice.due_date' })
      select(element.firstChild!, 0, element.firstChild!, 3)
      expect(richSelectionIn(element)).toEqual({ kind: 'text', start: 0, end: 3, text: 'Due', range: null })
      const tail = element.querySelector('[data-range]')!.firstChild!
      select(tail, 2, tail, 9)
      expect(richSelectionIn(element)).toMatchObject({ kind: 'text', start: 10, end: 17, range: 'range-1' })
      expect(chip.isConnected).toBe(true)
   })
})
