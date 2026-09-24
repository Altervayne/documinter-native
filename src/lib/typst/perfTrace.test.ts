import { afterEach, describe, it, expect, vi } from 'vitest'

import {
   beginCompileTrace, finishTraceWithoutImage, notePageImageRequested, percentile, segmentDurations, summarizeSegments,
   type AppliedCompileTrace,
} from './perfTrace'

const APPLIED: AppliedCompileTrace = {
   editSeenAtMs:      0,
   invokeStartedAtMs: 2,
   rustCompileMs:     10,
   rustRenderMs:      1,
   appliedAtMs:       20,
}

describe('perfTrace', () => {
   it('splits a sample into its segments', () => {
      const durations = segmentDurations({
         editSeenAtMs:      100,
         invokeStartedAtMs: 110,
         rustCompileMs:     40,
         rustRenderMs:      15,
         appliedAtMs:       170,
         imageSwappedAtMs:  null,
         paintedAtMs:       190,
      })
      expect(durations).toEqual({ wait: 10, ipc: 5, compile: 40, render: 15, image: null, paint: 20, total: 90 })
   })

   it('splits the image fetch from the paint that follows it', () => {
      const durations = segmentDurations({ ...APPLIED, imageSwappedAtMs: 55, paintedAtMs: 70 })
      expect(durations.image).toBe(35)
      expect(durations.paint).toBe(15)
      expect(durations.total).toBe(70)
   })

   it('leaves a segment null when its inputs are missing', () => {
      const durations = segmentDurations({
         editSeenAtMs:      0,
         invokeStartedAtMs: null,
         rustCompileMs:     null,
         rustRenderMs:      null,
         appliedAtMs:       5,
         imageSwappedAtMs:  null,
         paintedAtMs:       20,
      })
      expect(durations.wait).toBeNull()
      expect(durations.ipc).toBeNull()
      expect(durations.compile).toBeNull()
      expect(durations.total).toBe(20)
   })

   it('takes nearest-rank percentiles', () => {
      const values = Array.from({ length: 20 }, (_unused, index) => index + 1)
      expect(percentile(values, 50)).toBe(10)
      expect(percentile(values, 95)).toBe(19)
      expect(percentile([], 50)).toBeNull()
   })

   it('summarizes every segment, skipping null values', () => {
      const summary = summarizeSegments([
         { wait: 1, ipc: null, compile: 10, render: 2, image: null, paint: 5, total: 20 },
         { wait: 3, ipc: null, compile: 30, render: 4, image: 12,   paint: 7, total: 40 },
      ])
      expect(summary.find(row => row.segment === 'compile')).toEqual({ segment: 'compile', p50: 10, p95: 30 })
      expect(summary.find(row => row.segment === 'ipc')).toEqual({ segment: 'ipc', p50: null, p95: null })
   })

   describe('the open trace', () => {
      afterEach(() => vi.restoreAllMocks())

      it('closes at the result paint when no page in view needed a new image', () => {
         const log = vi.spyOn(console, 'log').mockImplementation(() => {})
         finishTraceWithoutImage(beginCompileTrace(APPLIED))
         expect(log).toHaveBeenCalledTimes(1)
         expect(log.mock.calls[0][0]).toContain('image - |')
      })

      it('waits for the image once a page in view started loading one', () => {
         const log = vi.spyOn(console, 'log').mockImplementation(() => {})
         const trace = beginCompileTrace(APPLIED)
         notePageImageRequested()
         finishTraceWithoutImage(trace)
         expect(log).not.toHaveBeenCalled()
      })

      it('ignores a trace a newer compile has replaced', () => {
         const log = vi.spyOn(console, 'log').mockImplementation(() => {})
         const older = beginCompileTrace(APPLIED)
         beginCompileTrace(APPLIED)
         finishTraceWithoutImage(older)
         expect(log).not.toHaveBeenCalled()
      })
   })
})
