import { describe, expect, it } from 'vitest'

import { advancePending, chipTextOf, IDLE_PENDING_CLOCK, pendingTextOf, type PendingClock } from './pendingText'

describe('pendingTextOf', () => {
   it('is what the model typed after the shown text', () => {
      expect(pendingTextOf('Hello', 'Hello world')).toBe(' world')
      expect(pendingTextOf('Hello world', 'Hello big world')).toBe('big ')
   })

   it('is empty when nothing differs, on a deletion alone, or with nothing shown', () => {
      expect(pendingTextOf('Hello', 'Hello')).toBe('')
      expect(pendingTextOf('Hello', 'Hell')).toBe('')
      expect(pendingTextOf(null, 'Hello')).toBe('')
   })
})

describe('advancePending', () => {
   function look(clock: PendingClock, pending: string, nowMs: number) {
      return advancePending(clock, pending, nowMs)
   }

   it('shows once the oldest pending key is older than 120 ms, not before', () => {
      let step = look(IDLE_PENDING_CLOCK, 'a', 1000)
      expect(step.isShown).toBe(false)
      expect(step.recheckInMs).toBe(120)
      step = look(step.clock, 'ab', 1100)
      expect(step.isShown).toBe(false)
      expect(step.recheckInMs).toBe(20)
      step = look(step.clock, 'ab', 1120)
      expect(step.isShown).toBe(true)
   })

   it('ages the chip from the oldest key, not the newest', () => {
      let step = look(IDLE_PENDING_CLOCK, 'a', 0)
      for (const [text, at] of [['ab', 50], ['abc', 100], ['abcd', 119]] as const) step = look(step.clock, text, at)
      expect(step.isShown).toBe(false)
      expect(look(step.clock, 'abcde', 125).isShown).toBe(true)
   })

   it('stays at least 200 ms once shown, then goes when nothing is pending', () => {
      let step = look(IDLE_PENDING_CLOCK, 'a', 0)
      step = look(step.clock, 'a', 130)
      expect(step.isShown).toBe(true)
      step = look(step.clock, '', 200)
      expect(step.isShown).toBe(true)
      expect(step.recheckInMs).toBe(130)
      step = look(step.clock, '', 330)
      expect(step.isShown).toBe(false)
      expect(step.clock).toEqual(IDLE_PENDING_CLOCK)
   })

   it('stays shown while text is still pending, however long', () => {
      let step = look(IDLE_PENDING_CLOCK, 'a', 0)
      step = look(step.clock, 'a', 130)
      expect(look(step.clock, 'ab', 5000).isShown).toBe(true)
   })

   it('never shows for a page that catches up inside the delay', () => {
      let step = look(IDLE_PENDING_CLOCK, 'a', 0)
      step = look(step.clock, '', 40)
      expect(step.isShown).toBe(false)
      expect(step.recheckInMs).toBeNull()
      step = look(step.clock, 'b', 60)
      expect(step.clock.sinceMs).toBe(60)
   })

   it('restarts the age when a landing took the older keys', () => {
      let step = look(IDLE_PENDING_CLOCK, 'abc', 0)
      step = look(step.clock, 'abcd', 100)
      step = look(step.clock, 'd', 110)
      expect(step.clock.sinceMs).toBe(110)
      expect(step.isShown).toBe(false)
   })
})

describe('chipTextOf', () => {
   it('draws text up to 24 characters whole', () => {
      expect(chipTextOf('a'.repeat(24))).toEqual({ isCut: false, text: 'a'.repeat(24) })
   })

   it('draws the last 20 characters after an ellipsis past 24, starting on a word', () => {
      const pending = 'ter ce travail a la maison de campagne'
      const chip = chipTextOf(pending)
      expect(chip.isCut).toBe(true)
      expect(pending.endsWith(chip.text)).toBe(true)
      expect(chip.text.length).toBeLessThanOrEqual(20)
      expect(chip.text.startsWith(' ')).toBe(false)
      expect(pending.charAt(pending.length - chip.text.length - 1)).toBe(' ')
   })

   it('keeps the 20 characters when they already start a word, or hold no space', () => {
      expect(chipTextOf(`${'x'.repeat(10)} ${'y'.repeat(20)}`).text).toBe('y'.repeat(20))
      expect(chipTextOf('z'.repeat(40)).text).toBe('z'.repeat(20))
   })
})
