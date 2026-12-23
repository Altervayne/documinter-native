// -- Library Imports --
import { describe, expect, it } from 'vitest'

// -- Utils Imports --
import { bandDifference, echoCaretOf, echoGate, echoLanding, pendingSplice, planEcho, type EchoPlan } from './echoPlan'
import { readTestsFile } from '../pressGate/goldenFolder'
import { typingFixture } from '../typingFixtures'

// -- Type Imports --
import type { FieldGeometry, GeometryCluster, GeometryLine } from '../compilePreview'

// ###########
// # HELPERS #
// ###########

const ADVANCE = 5

/** A line of one-unit clusters of `ADVANCE` pt from `start`, set from `left`, on a baseline. */
function lineOf(start: number, count: number, left: number, baseline: number, step = ADVANCE): GeometryLine {
   const clusters: GeometryCluster[] = Array.from({ length: count }, (_, index) => [start + index, start + index + 1, left + index * step, ADVANCE])
   const width = clusters.length === 0 ? 0 : clusters[clusters.length - 1][2] + ADVANCE - left
   return { top: baseline - 8, baseline, height: 10, clusters, runs: [{ x: left, width, font: 3, size: 10, fill: '#374151' }] }
}

function fieldOf(lines: GeometryLine[], page = 0): FieldGeometry {
   return { page, node: 'p1', field: 'body', lines }
}

/** A captured field with a run along each line: the capture leaves them out. */
function withRuns(field: FieldGeometry): FieldGeometry {
   return { ...field, lines: field.lines.map(line => ({ ...line, runs: [{ x: 0, width: 1000, font: 3, size: 10, fill: '#374151' }] })) }
}

// "aaaaaaaaaa" over "aaaa": ten units on a line from x 10, four on the last.
const SHOWN = 'a'.repeat(14)
const TWO_LINES = [fieldOf([lineOf(0, 10, 10, 20), lineOf(10, 4, 10, 32)])]

function planned(modelText: string, printing = TWO_LINES): EchoPlan {
   const plan = planEcho(printing, 1, SHOWN, modelText)
   if (typeof plan === 'string') throw new Error(plan)
   return plan
}

// ###########
// # TESTS #
// ###########

describe('pendingSplice', () => {
   it('reads what was typed and deleted since the shown compile as one splice', () => {
      expect(pendingSplice('abc', 'abXYc')).toEqual({ offset: 2, deleteLength: 0, insert: 'XY' })
      expect(pendingSplice('abc', 'abc')).toBe('nothing pending')
      expect(pendingSplice('abc', 'ac')).toEqual({ offset: 1, deleteLength: 1, insert: '' })
      expect(pendingSplice('abc', 'aXc')).toEqual({ offset: 1, deleteLength: 1, insert: 'X' })
   })
})

// The styled chapter as the native suite walks it (typing-geometry/captured/): Body is justified by a style,
// in the second its paragraphs print in styles of their own, the third holds captions, and the fourth opens on a table of contents.
describe.each(['styled', 'styled-own', 'styled-captions', 'contents'] as const)('typing in the %s chapter', name => {
   const { fields } = JSON.parse(readTestsFile(`typing-geometry/captured/${name}.json`)) as { fields: FieldGeometry[] }

   function plannedIn(nodeId: string, lineIndex: number): EchoPlan {
      const printing = fields.filter(field => field.node === nodeId).map(withRuns)
      const node = typingFixture(name).document.flow.find(entry => entry.kind === 'block' && entry.id === nodeId)
      if (node?.kind !== 'block') throw new Error(nodeId)
      const text = (node.richText ?? []).map(run => run.text).join('')
      const line = printing[0].lines.at(lineIndex)
      if (line === undefined) throw new Error('no such line')
      const offset = line.clusters[Math.floor(line.clusters.length / 2)][0]
      const plan = planEcho(printing, 1, text, `${text.slice(0, offset)}e${text.slice(offset)}`)
      if (typeof plan === 'string') throw new Error(plan)
      return plan
   }

   it('shows no echo on a line set to the measure, and one on the last line of the paragraph', () => {
      const plan = plannedIn('styled-p1', 1)
      expect(plan.isJustified).toBe(true)
      expect(echoGate(plan, ADVANCE, undefined, null)).toEqual({ shows: false, reason: 'justified line' })
      expect(echoGate(plannedIn('styled-p1', -1), ADVANCE, undefined, null)).toMatchObject({ shows: true })
   })
})

describe('typing in a heading a table of contents lists', () => {
   const { fields } = JSON.parse(readTestsFile('typing-geometry/captured/contents.json')) as { fields: FieldGeometry[] }
   const { edit } = typingFixture('contents')
   const heading = 'Les commandes et l\'œil du relieur'

   it('shows its echo at the heading, the entry counting for no second printing', () => {
      const printing = fields.filter(field => field.node === edit.nodeId).map(withRuns)
      const { offset, insert } = edit.splice
      const plan = planEcho(printing, 1, heading, `${heading.slice(0, offset)}${insert}${heading.slice(offset)}`)
      expect(plan).toMatchObject({ printings: 1, lineIndex: 0 })
      if (typeof plan === 'string') throw new Error(plan)
      // A line alone tells nothing of its alignment nor of the measure: an earlier compile and the block's box do.
      expect(echoGate(plan, insert.length * ADVANCE, 'start', 500)).toMatchObject({ shows: true })
   })
})

describe('a deletion', () => {
   // Fourteen distinct letters over the same two lines: ten from x 10, four on the last.
   const LETTERS = 'abcdefghijklmn'
   const deleted = (modelText: string): EchoPlan => {
      const plan = planEcho(TWO_LINES, 1, LETTERS, modelText)
      if (typeof plan === 'string') throw new Error(plan)
      return plan
   }

   it('takes the deleted glyphs\' width from the shown clusters, and the gate lets it show on a last line', () => {
      const plan = deleted('abcdefghijkn')
      expect(plan).toMatchObject({ offset: 11, deleteLength: 2, insert: '', lineIndex: 1, caretX: 15, deletedWidth: 10, isLastLine: true })
      expect(echoGate(plan, 0, 'start', null)).toEqual({ shows: true, reason: 'last line with room' })
      expect(echoCaretOf(plan, 0, 'p1|body', 'abcdefghijkn').rect.x).toBe(15)
   })

   it('is held across lines and when it empties the line', () => {
      expect(planEcho(TWO_LINES, 1, LETTERS, 'abcdefghilmn')).toBe('deletes across lines')
      expect(planEcho(TWO_LINES, 1, LETTERS, 'abcdefghij')).toBe('empties the line')
   })

   it('lands where the true compile moved the tail left by the deleted width', () => {
      const plan = deleted('abcdefghijkmn')
      const truth = [fieldOf([lineOf(0, 10, 10, 20), lineOf(10, 3, 10, 32)])]
      expect(echoLanding(plan, truth, 0, plan.caretX)).toMatchObject({ maxShiftPt: 0, beforeMovedPt: 0, isRewrap: false, setting: 'start' })
   })

   it('carries a replacement: the insert in, the deleted glyphs out', () => {
      const plan = deleted('abcdefghijkXYmn')
      expect(plan).toMatchObject({ offset: 11, deleteLength: 1, insert: 'XY', deletedWidth: 5 })
      expect(echoCaretOf(plan, 2 * ADVANCE, 'p1|body', 'abcdefghijkXYmn')).toMatchObject({ offset: 13, rect: { x: 15 + 2 * ADVANCE } })
   })
})

describe('a deleted space ending the line', () => {
   // "yapping" in letters of ADVANCE pt from x 10, then the spaces ending the line as the walk gives them, 2.5 pt each.
   const spaced = (spaces: number): FieldGeometry[] => {
      const line = lineOf(0, 7, 10, 20)
      for (let index = 0; index < spaces; index += 1) line.clusters.push([7 + index, 8 + index, 45 + index * 2.5, 2.5])
      return [fieldOf([lineOf(100, 4, 10, 8), line])]
   }

   it('moves the caret back by the space\'s width', () => {
      const plan = planEcho(spaced(1), 1, 'yapping ', 'yapping')
      if (typeof plan === 'string') throw new Error(plan)
      expect(plan).toMatchObject({ offset: 7, deleteLength: 1, deletedWidth: 2.5, caretX: 45 })
      expect(echoCaretOf(plan, 0, 'p1|body', 'yapping').rect.x).toBe(45)
   })

   it('takes one space at a time off two', () => {
      const plan = planEcho(spaced(2), 1, 'yapping  ', 'yapping ')
      if (typeof plan === 'string') throw new Error(plan)
      expect(plan).toMatchObject({ offset: 8, deletedWidth: 2.5, caretX: 47.5 })
      expect(echoCaretOf(plan, 0, 'p1|body', 'yapping ').rect.x).toBe(47.5)
   })
})

describe('echoCaretOf', () => {
   it('puts the caret after one echoed key, on the echo line\'s band', () => {
      const plan = planned(SHOWN + 'e')
      expect(echoCaretOf(plan, ADVANCE, 'p1|body', SHOWN + 'e')).toEqual({
         key: 'p1|body', modelText: SHOWN + 'e', offset: 15, rect: { page: 0, x: 30 + ADVANCE, top: 24, height: 10 },
      })
   })

   it('puts it after every key typed since the shown compile, three keys being one insert', () => {
      const plan = planned(SHOWN + 'abc')
      const caret = echoCaretOf(plan, 3 * ADVANCE, 'p1|body', SHOWN + 'abc')
      expect([caret.offset, caret.rect.x, caret.rect.top]).toEqual([17, 30 + 3 * ADVANCE, 24])
   })
})

describe('echoGate', () => {
   it('shows on the last line of an only printing set from the start, with room for the insert', () => {
      const plan = planned(SHOWN + 'e')
      expect(echoGate(plan, ADVANCE, undefined, null)).toEqual({ shows: true, reason: 'last line with room' })
      expect(echoGate(plan, 31, 'start', null).reason).toBe('no room on the line')
      expect(echoGate(plan, ADVANCE, 'other', null).shows).toBe(false)
      expect(echoGate({ ...plan, printings: 2 }, ADVANCE, 'start', null).reason).toBe('printed more than once')
   })

   it('stops one em of the run short of the measure', () => {
      // The last line ends at 30 and the measure at 60; the run is 10 pt, so 20 pt of the 30 left are room.
      const plan = planned(SHOWN + 'e')
      expect(echoGate(plan, 20, 'start', null).shows).toBe(true)
      expect(echoGate(plan, 21, 'start', null).reason).toBe('no room on the line')
   })

   it('holds an edit after which the last line\'s first word could pull up onto the line above', () => {
      // "abcdefghij" over "kl mn": the line above ends at 60 against a box ending at 200, so a short first word fits there.
      const shown = 'abcdefghij' + 'kl mn'
      const short = [fieldOf([lineOf(0, 10, 10, 20), lineOf(10, 5, 10, 32)])]
      const plan = (modelText: string): EchoPlan => {
         const result = planEcho(short, 1, shown, modelText)
         if (typeof result === 'string') throw new Error(result)
         return result
      }
      expect(echoGate(plan('abcdefghij' + 'k mn'), 0, 'start', 200).reason).toBe('the first word could pull up onto the line above')
      expect(echoGate(plan('abcdefghij' + 'k l mn'), ADVANCE, 'start', 200).reason).toBe('the first word could pull up onto the line above')
      expect(echoGate(plan('abcdefghij' + 'klx mn'), ADVANCE, 'start', 200).shows).toBe(true)
      expect(echoGate(plan('abcdefghij' + 'kl m'), 0, 'start', 200).shows).toBe(true)
      expect(echoGate(plan('abcdefghij' + 'k mn'), 0, 'start', null).shows).toBe(true)
   })

   it('holds a line set to the measure, and a single line until its setting is seen or its box is known', () => {
      expect(echoGate(planned(SHOWN.slice(0, 5) + 'e' + SHOWN.slice(5)), ADVANCE, 'start', null).reason).toBe('justified line')
      const single = [fieldOf([lineOf(0, 14, 10, 20)])]
      const plan = planned(SHOWN + 'e', single)
      expect(echoGate(plan, ADVANCE, undefined, 200).reason).toBe('setting not seen yet')
      expect(echoGate(plan, ADVANCE, 'start', 200).shows).toBe(true)
      expect(echoGate(plan, ADVANCE, 'start', null).reason).toBe('no measure known')
   })
})

describe('echoLanding', () => {
   it('finds no shift where the true compile moved the tail by the advance, and learns a start-set line', () => {
      const plan = planned(SHOWN.slice(0, 12) + 'e' + SHOWN.slice(12))
      const truth = [fieldOf([lineOf(0, 10, 10, 20), lineOf(10, 5, 10, 32)])]
      expect(echoLanding(plan, truth, ADVANCE, plan.caretX)).toMatchObject({ maxShiftPt: 0, beforeMovedPt: 0, glyphErrorPt: 0, trueAdvancePt: ADVANCE, isRewrap: false, setting: 'start' })
   })

   it('measures a line that moved its glyphs before the caret, and a rewrap', () => {
      const plan = planned(SHOWN.slice(0, 12) + 'e' + SHOWN.slice(12))
      const centered = [fieldOf([lineOf(0, 10, 10, 20), lineOf(10, 5, 7.5, 32)])]
      expect(echoLanding(plan, centered, ADVANCE, plan.caretX)).toMatchObject({ maxShiftPt: 2.5, beforeMovedPt: 2.5, setting: 'other' })
      const wrapped = [fieldOf([lineOf(0, 9, 10, 20), lineOf(9, 6, 10, 32)])]
      expect(echoLanding(planned(SHOWN.slice(0, 5) + 'e' + SHOWN.slice(5)), wrapped, ADVANCE, 35).isRewrap).toBe(true)
   })
})

describe('bandDifference', () => {
   it('counts the pixels a channel sets apart past the threshold', () => {
      const echo = new Uint8ClampedArray([0, 0, 0, 255, 10, 10, 10, 255])
      const truth = new Uint8ClampedArray([0, 0, 0, 255, 200, 10, 10, 255])
      expect(bandDifference(echo, truth)).toEqual({ changedShare: 0.5, maxChannel: 190 })
   })
})
