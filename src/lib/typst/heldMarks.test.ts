import { describe, it, expect } from 'vitest'

import {
   HELD_MARK_CAP_MS, expiredMarks, followDocument, holdMark, isMarkReleased, msUntilNextExpiry, withMark, type ServedCompile,
} from './heldMarks'
import { buildTypstFixture } from './model/fixtures'
import type { TypstDocument } from './model/types'

// Every edit makes a new document object; the content does not matter here.
function nextDocument(document: TypstDocument): TypstDocument {
   return { ...document }
}

const OLDER  = buildTypstFixture()
const BEFORE = nextDocument(OLDER)
const AFTER  = nextDocument(BEFORE)
const LATER  = nextDocument(AFTER)

const OUTLINE = { kind: 'outline', box: { x: 10, y: 20, width: 100, height: 14 } } as const

function served(document: TypstDocument, ok = true, pageHashes: readonly string[] = ['a1', 'b2']): ServedCompile {
   return { document, ok, pageHashes }
}

describe('following the documents after a commit', () => {
   it('records each new document once and keeps the same list when nothing changed', () => {
      const marks = [holdMark('width', 0, OUTLINE, BEFORE, 0)]
      expect(followDocument(marks, BEFORE)).toBe(marks)
      const followed = followDocument(marks, AFTER)
      expect(followed[0].since).toEqual([AFTER])
      expect(followDocument(followed, AFTER)).toBe(followed)
      expect(followDocument(followed, LATER)[0].since).toEqual([AFTER, LATER])
   })

   it('drops a mark whose edit was undone back to the document before it', () => {
      const followed = followDocument([holdMark('width', 0, OUTLINE, BEFORE, 0)], AFTER)
      expect(followDocument(followed, BEFORE)).toEqual([])
   })

   it('replaces the mark held under the same key', () => {
      const first = holdMark('width', 0, OUTLINE, BEFORE, 0)
      const second = holdMark('width', 1, null, AFTER, 5)
      expect(withMark(withMark([], first), second)).toEqual([second])
      expect(withMark([first], holdMark('reorder', 0, null, BEFORE, 0))).toHaveLength(2)
   })
})

describe('when a held mark goes', () => {
   const mark = followDocument([holdMark('width', 1, OUTLINE, BEFORE, 0)], AFTER)[0]

   it('stays through a compile of the document before the edit, or of an older one still in flight', () => {
      expect(isMarkReleased(mark, served(BEFORE), new Map([[1, 'b2']]))).toBe(false)
      expect(isMarkReleased(mark, served(OLDER), new Map([[1, 'b2']]))).toBe(false)
      expect(isMarkReleased(mark, null, new Map())).toBe(false)
   })

   it('stays until the page carrying the edit has its image on screen, then goes', () => {
      expect(isMarkReleased(mark, served(AFTER), new Map([[1, 'old']]))).toBe(false)
      expect(isMarkReleased(mark, served(AFTER), new Map([[1, 'b2']]))).toBe(true)
   })

   it('goes on any later document too, since it carries the edit', () => {
      const later = followDocument([mark], LATER)[0]
      expect(isMarkReleased(later, served(LATER), new Map([[1, 'b2']]))).toBe(true)
   })

   it('goes at once when that compile fails, or when its page is gone', () => {
      expect(isMarkReleased(mark, served(AFTER, false, []), new Map())).toBe(true)
      expect(isMarkReleased(mark, served(AFTER, true, ['a1']), new Map())).toBe(true)
   })
})

describe('the cap on a hold', () => {
   it('expires a mark whose compile never comes', () => {
      const marks = [holdMark('first', 0, null, BEFORE, 100), holdMark('second', 0, null, BEFORE, 900)]
      expect(msUntilNextExpiry(marks, 600)).toBe(HELD_MARK_CAP_MS - 500)
      expect(expiredMarks(marks, 100 + HELD_MARK_CAP_MS).map(held => held.key)).toEqual(['first'])
      expect(msUntilNextExpiry([], 0)).toBeNull()
      expect(msUntilNextExpiry(marks, 100_000)).toBe(0)
   })
})
