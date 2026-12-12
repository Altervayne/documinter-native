// -- Library Imports --
import { describe, expect, it } from 'vitest'

// -- Utils Imports --
import { bandDifference, echoGate, echoLanding, pendingInsert, planEcho, type EchoPlan } from './echoPlan'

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

describe('pendingInsert', () => {
   it('reads what was typed since the shown compile as one insert', () => {
      expect(pendingInsert('abc', 'abXYc')).toEqual({ offset: 2, insert: 'XY' })
      expect(pendingInsert('abc', 'abc')).toBe('nothing pending')
      expect(pendingInsert('abc', 'ac')).toBe('not an insert')
   })
})

describe('planEcho', () => {
   it('places the insert on its line with the run, the neighbours and the measure of the other lines', () => {
      const plan = planned(SHOWN.slice(0, 12) + 'é' + SHOWN.slice(12))
      expect(plan).toMatchObject({ offset: 12, insert: 'é', page: 0, lineIndex: 1, caretX: 20, before: 'a', after: 'a', isLastLine: true, isJustified: false })
      expect(plan.run).toMatchObject({ font: 3, size: 10, fill: '#374151' })
      expect(plan.widestRight).toBe(60)
      expect(plan.lineRight).toBe(30)
   })

   it('joins an insert typed against the end of a word at a soft break to the line above', () => {
      const plan = planned(SHOWN.slice(0, 10) + 'e' + SHOWN.slice(10))
      expect(plan.lineIndex).toBe(0)
      expect(plan.caretX).toBe(60)
      expect(plan.isJustified).toBe(true)
   })

   it('says why it draws nothing', () => {
      expect(planEcho(TWO_LINES, 1, SHOWN, SHOWN)).toBe('nothing pending')
      expect(planEcho([fieldOf([{ ...lineOf(0, 14, 10, 20), runs: [] }])], 1, SHOWN, SHOWN + 'e')).toBe('no run')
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
