import { describe, expect, it } from 'vitest'

import { flowDocument, leaf, testMaster } from '../emitTestDocuments'
import { buildTypstFixture } from './fixtures'
import {
   addGuide, clearGuides, guideLyingAt, guidesInListOrder, moveGuide, removeGuide, setGuidesLocked,
} from './guideOperations'
import { parseTypstDocument } from './parse'
import { serializeTypstDocument } from './serialize'
import type { Length, PageGuide, PageMaster, TypstDocument } from './types'

// The guides of a page template as the model keeps them: each operation, the lock, the merge, the dropped empty list
// and lock, and a file with guides read and written back.

function millimetres(value: number): Length {
   return { unit: 'mm', value }
}

function vertical(id: string, value: number): PageGuide {
   return { id, axis: 'vertical', at: millimetres(value) }
}

function horizontal(id: string, value: number): PageGuide {
   return { id, axis: 'horizontal', at: millimetres(value) }
}

function documentWith(extra: Partial<PageMaster> = {}): TypstDocument {
   return flowDocument([leaf('text', 'p', { richText: [{ text: 'Body' }] })], { masters: [testMaster({ id: 'letter', name: 'Letter', ...extra })] })
}

function master(document: TypstDocument): PageMaster {
   return document.masters[0]
}

function storedText(document: TypstDocument): string {
   return JSON.stringify(serializeTypstDocument(document))
}

// ##############
// # OPERATIONS #
// ##############

describe('addGuide', () => {
   it('adds a guide last in the template, in millimetres to the thousandth, touching no node', () => {
      const first = addGuide(documentWith(), 'letter', vertical('g1', 105))
      expect(first.touched).toEqual([])
      const second = addGuide(first.document, 'letter', { id: 'g2', axis: 'horizontal', at: { unit: 'pt', value: 72 } })
      expect(master(second.document).guides).toEqual([vertical('g1', 105), horizontal('g2', 25.4)])
      const noisy = addGuide(documentWith(), 'letter', vertical('g3', 1.58750000001))
      expect(master(noisy.document).guides).toEqual([vertical('g3', 1.588)])
   })

   it('changes nothing for a guide landing on one of the same direction, and allows the other direction there', () => {
      const start = documentWith({ guides: [vertical('g1', 105)] })
      expect(addGuide(start, 'letter', vertical('g2', 105.005)).document).toBe(start)
      expect(master(addGuide(start, 'letter', vertical('g2', 105.02)).document).guides).toHaveLength(2)
      expect(master(addGuide(start, 'letter', horizontal('g2', 105)).document).guides).toHaveLength(2)
   })

   it('refuses a used id, a position off the largest paper, an em length and an unknown template', () => {
      const start = documentWith({ guides: [vertical('g1', 105)] })
      expect(addGuide(start, 'letter', horizontal('g1', 40)).document).toBe(start)
      expect(addGuide(start, 'letter', vertical('g2', -1)).document).toBe(start)
      expect(addGuide(start, 'letter', vertical('g2', 5001)).document).toBe(start)
      expect(addGuide(start, 'letter', { id: 'g2', axis: 'vertical', at: { unit: 'em', value: 2 } }).document).toBe(start)
      expect(addGuide(start, 'other', vertical('g2', 40)).document).toBe(start)
   })

   it('gives the same document each time it runs, so a commit can run it twice', () => {
      const start = documentWith()
      const guide = vertical('g1', 99.5)
      expect(addGuide(start, 'letter', guide).document).toEqual(addGuide(start, 'letter', guide).document)
   })
})

describe('moveGuide', () => {
   it('moves a guide in place in the list', () => {
      const start = documentWith({ guides: [vertical('g1', 105), horizontal('g2', 130)] })
      const result = moveGuide(start, 'letter', 'g1', millimetres(115))
      expect(result.touched).toEqual([])
      expect(master(result.document).guides).toEqual([vertical('g1', 115), horizontal('g2', 130)])
      expect(moveGuide(start, 'letter', 'g1', millimetres(105)).document).toBe(start)
   })

   it('merges a guide moved onto another of the same direction, in the same step', () => {
      const start = documentWith({ guides: [vertical('g1', 105), vertical('g2', 115), horizontal('g3', 115)] })
      expect(master(moveGuide(start, 'letter', 'g1', millimetres(115.004)).document).guides).toEqual([vertical('g2', 115), horizontal('g3', 115)])
   })

   it('never merges a guide with itself when it moves by less than the merge distance', () => {
      const start = documentWith({ guides: [vertical('g1', 105)] })
      expect(master(moveGuide(start, 'letter', 'g1', millimetres(105.004)).document).guides).toEqual([vertical('g1', 105.004)])
   })

   it('refuses an unknown guide and a position off the largest paper', () => {
      const start = documentWith({ guides: [vertical('g1', 105)] })
      expect(moveGuide(start, 'letter', 'nope', millimetres(20)).document).toBe(start)
      expect(moveGuide(start, 'letter', 'g1', millimetres(-0.5)).document).toBe(start)
   })
})

describe('removeGuide and clearGuides', () => {
   it('removes one guide, and drops the list with the last one', () => {
      const start = documentWith({ guides: [vertical('g1', 105), horizontal('g2', 130)] })
      const once = removeGuide(start, 'letter', 'g1')
      expect(once.touched).toEqual([])
      expect(master(once.document).guides).toEqual([horizontal('g2', 130)])
      const twice = removeGuide(once.document, 'letter', 'g2').document
      expect('guides' in master(twice)).toBe(false)
      expect(removeGuide(twice, 'letter', 'g2').document).toBe(twice)
   })

   it('clears every guide, and changes nothing on a template without guides', () => {
      const start = documentWith({ guides: [vertical('g1', 105), horizontal('g2', 130)] })
      const cleared = clearGuides(start, 'letter').document
      expect('guides' in master(cleared)).toBe(false)
      expect(clearGuides(cleared, 'letter').document).toBe(cleared)
   })
})

describe('the lock', () => {
   it('is saved on the template and dropped when lifted', () => {
      const start = documentWith({ guides: [vertical('g1', 105)] })
      const locked = setGuidesLocked(start, 'letter', true)
      expect(locked.touched).toEqual([])
      expect(master(locked.document).guidesLocked).toBe(true)
      expect(setGuidesLocked(locked.document, 'letter', true).document).toBe(locked.document)
      const unlocked = setGuidesLocked(locked.document, 'letter', false).document
      expect('guidesLocked' in master(unlocked)).toBe(false)
      expect(storedText(unlocked)).toBe(storedText(start))
   })

   it('makes every other operation no change', () => {
      const locked = documentWith({ guides: [vertical('g1', 105)], guidesLocked: true })
      expect(addGuide(locked, 'letter', horizontal('g2', 40)).document).toBe(locked)
      expect(moveGuide(locked, 'letter', 'g1', millimetres(40)).document).toBe(locked)
      expect(removeGuide(locked, 'letter', 'g1').document).toBe(locked)
      expect(clearGuides(locked, 'letter').document).toBe(locked)
   })
})

describe('reading guides', () => {
   it('lists vertical guides first, each direction by position, and finds one lying at a position', () => {
      const guides = [horizontal('h2', 162), vertical('v2', 150), horizontal('h1', 130), vertical('v1', 20)]
      expect(guidesInListOrder(guides).map(guide => guide.id)).toEqual(['v1', 'v2', 'h1', 'h2'])
      expect(guideLyingAt({ guides }, 'horizontal', millimetres(130.005))?.id).toBe('h1')
      expect(guideLyingAt({ guides }, 'vertical', millimetres(130))).toBeUndefined()
      expect(guideLyingAt({}, 'vertical', millimetres(20))).toBeUndefined()
   })
})

// #########
// # FILES #
// #########

describe('guides in a file', () => {
   it('leaves a document without guides byte-identical, and back after adding and removing one', () => {
      const document = buildTypstFixture()
      const before = storedText(document)
      const added = addGuide(document, 'master-main', vertical('g1', 105)).document
      expect(storedText(added)).not.toBe(before)
      expect(storedText(removeGuide(added, 'master-main', 'g1').document)).toBe(before)
   })

   it('round-trips guides and the lock through JSON text', () => {
      const document = documentWith({ guides: [vertical('g1', 105), { id: 'g2', axis: 'horizontal', at: { unit: 'pt', value: 72 } }], guidesLocked: true })
      const raw = JSON.parse(storedText(document))
      expect(raw.masters[0].guides).toEqual([vertical('g1', 105), { id: 'g2', axis: 'horizontal', at: { unit: 'pt', value: 72 } }])
      expect(parseTypstDocument(raw)).toEqual({ status: 'ok', document, notices: [] })
   })

   it('reads an empty list, and refuses a bad axis, a duplicate id, a negative or em position, a key too many and a false lock', () => {
      const raw = (guides: unknown, extra: Record<string, unknown> = {}) => {
         const payload = JSON.parse(storedText(documentWith()))
         payload.masters[0].guides = guides
         Object.assign(payload.masters[0], extra)
         return parseTypstDocument(payload)
      }
      const pathOf = (result: ReturnType<typeof parseTypstDocument>) => (result.status === 'malformed' ? result.path : result.status)
      expect(pathOf(raw([]))).toBe('ok')
      expect(pathOf(raw([{ id: 'g1', axis: 'diagonal', at: millimetres(10) }]))).toBe('typst.masters[0].guides[0].axis')
      expect(pathOf(raw([vertical('g1', 10), horizontal('g1', 20)]))).toBe('typst.masters[0].guides[1].id')
      expect(pathOf(raw([vertical('g1', -2)]))).toBe('typst.masters[0].guides[0].at.value')
      expect(pathOf(raw([{ id: 'g1', axis: 'vertical', at: { unit: 'em', value: 2 } }]))).toBe('typst.masters[0].guides[0].at.unit')
      expect(pathOf(raw([vertical('g1', 5000.5)]))).toBe('typst.masters[0].guides[0].at.value')
      expect(pathOf(raw([{ ...vertical('g1', 10), color: '#ff0000' }]))).toBe('typst.masters[0].guides[0].color')
      expect(pathOf(raw([{ id: '', axis: 'vertical', at: millimetres(10) }]))).toBe('typst.masters[0].guides[0].id')
      expect(pathOf(raw([vertical('g1', 10)], { guidesLocked: false }))).toBe('typst.masters[0].guidesLocked')
      // A guide past its own paper is kept: it is simply not drawn.
      expect(pathOf(raw([vertical('g1', 400)]))).toBe('ok')
   })
})
