import { describe, expect, it } from 'vitest'

import { translations } from '../i18n'
import { pastedMessage, problemMessage } from './words'
import type { BlocksPasteResult } from './paste'

const t = translations.en

function landed(patch: Partial<BlocksPasteResult>): BlocksPasteResult {
   return { sections: [], pasted: ['x'], refusal: null, skippedImages: 0, duplicateAnchors: 0, unlinkedCharts: 0, duplicateHandles: [], unlinkedHandles: [], ...patch }
}

describe('pastedMessage', () => {
   it('is plain without notes', () => {
      expect(pastedMessage(landed({}), t)).toEqual({ text: 'Block pasted', hasNotes: false })
   })

   it('joins the notes in one line, images first', () => {
      const result = landed({ skippedImages: 3, unlinkedCharts: 1, unlinkedHandles: ['budget'] })
      expect(pastedMessage(result, t).text).toBe(
         'Block pasted. 3 image blocks were skipped: their pictures could not be read. Its linked table "budget" is not in this document: the chart shows its last saved data.')
   })

   it('counts several anchors and charts', () => {
      const text = pastedMessage(landed({ duplicateAnchors: 2, duplicateHandles: ['a', 'b'], unlinkedCharts: 2, unlinkedHandles: ['a', 'b'] }), t).text
      expect(text).toContain('2 of its anchors')
      expect(text).toContain('2 of its linked tables')
   })
})

describe('problemMessage', () => {
   it('says nothing for a place that is gone, and has a sentence for every other problem', () => {
      expect(problemMessage({ kind: 'refused', refusal: 'placeGone', skippedImages: 0 }, t)).toBeNull()
      expect(problemMessage({ kind: 'refused', refusal: 'nothingToPaste', skippedImages: 1 }, t)).toBe('Nothing was pasted: the picture of this image block could not be read.')
      expect(problemMessage({ kind: 'unreadable', read: { status: 'tooLarge' } }, t)).toBe('The clipboard holds more than can be pasted.')
      expect(problemMessage({ kind: 'unreadable', read: { status: 'foreignNodes' } }, t)).toBe('Typst blocks cannot be pasted into a Documint document.')
   })
})
