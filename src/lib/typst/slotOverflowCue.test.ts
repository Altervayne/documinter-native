import { describe, it, expect } from 'vitest'

import { overflowCueOf, warnOverflowFrames } from './slotOverflowCue'
import type { ClickRegion } from './compilePreview'
import type { PlacedNode, SlotOverflow, TypstDocument } from './model/types'

function window(id: string, overflow: SlotOverflow | undefined, extra: Partial<PlacedNode> = {}): PlacedNode {
   return {
      kind: 'placed', id, align: 'top-left', dx: { unit: 'mm', value: 110 }, dy: { unit: 'mm', value: 50 },
      width: { unit: 'mm', value: 80 }, height: { unit: 'mm', value: 30 }, lock: 'position',
      body: [{ kind: 'block', id: `${id}-slot`, type: 'p', richText: [], slot: { label: 'Address', placeholder: '', ...(overflow === undefined ? {} : { overflow }) } }],
      ...extra,
   }
}

function letter(): TypstDocument {
   return {
      styles:  { base: 'plain' },
      masters: [{
         id: 'master', name: 'Letter', paper: 'a4', margins: { top: 25, right: 20, bottom: 25, left: 20 },
         items: [window('warn', 'warn'), window('clip', 'clip'), window('shrink', 'shrink'), window('free', undefined, { height: undefined })],
      }],
      flow:    [{ kind: 'block', id: 'body', type: 'p', richText: [{ text: 'Body' }] }],
      assets:  {},
   }
}

function region(id: string, page: number, overflow?: ClickRegion['overflow']): ClickRegion {
   return { id, page, x: 311, y: 141, width: 226, height: 85, ...(overflow === undefined ? {} : { overflow }) }
}

describe('the cue under a frame whose text runs past it', () => {
   it('warns under Warn, marks Shrink at its floor, counts the lines Clip cuts', () => {
      const document = letter()
      expect(overflowCueOf(document, region('warn', 0, { overflowPt: 9, hiddenLines: 1 }))).toEqual({ kind: 'warn' })
      expect(overflowCueOf(document, region('shrink', 0, { overflowPt: 4, hiddenLines: 0 }))).toEqual({ kind: 'floor' })
      expect(overflowCueOf(document, region('clip', 0, { overflowPt: 30, hiddenLines: 2 }))).toEqual({ kind: 'clip', lines: 2 })
      expect(overflowCueOf(document, region('clip', 0, { overflowPt: 3, hiddenLines: 0 }))).toEqual({ kind: 'clip', lines: 1 })
   })

   it('says nothing while the text fits, or for a node that is no placed frame', () => {
      const document = letter()
      expect(overflowCueOf(document, region('warn', 0))).toBeNull()
      expect(overflowCueOf(document, region('body', 0, { overflowPt: 3, hiddenLines: 0 }))).toBeNull()
   })

   it('counts for the export each Warn frame printing past its box once, whatever the pages', () => {
      const document = letter()
      const regions = [
         region('warn', 0, { overflowPt: 9, hiddenLines: 1 }),
         region('warn', 1, { overflowPt: 9, hiddenLines: 1 }),
         region('clip', 0, { overflowPt: 9, hiddenLines: 1 }),
         region('free', 0, { overflowPt: 9, hiddenLines: 1 }),
      ]
      expect(warnOverflowFrames(document, regions)).toEqual(['warn'])
      expect(warnOverflowFrames(document, [region('warn', 0)])).toEqual([])
   })
})
