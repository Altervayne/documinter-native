import { describe, it, expect } from 'vitest'

import { percentile, segmentDurations, summarizeSegments } from './perfTrace'

describe('perfTrace', () => {
   it('splits a sample into its segments', () => {
      const durations = segmentDurations({
         editSeenAtMs:      100,
         invokeStartedAtMs: 110,
         rustCompileMs:     40,
         rustRenderMs:      15,
         appliedAtMs:       170,
         paintedAtMs:       190,
      })
      expect(durations).toEqual({ wait: 10, ipc: 5, compile: 40, render: 15, paint: 20, total: 90 })
   })

   it('leaves a segment null when its inputs are missing', () => {
      const durations = segmentDurations({
         editSeenAtMs:      0,
         invokeStartedAtMs: null,
         rustCompileMs:     null,
         rustRenderMs:      null,
         appliedAtMs:       5,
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
         { wait: 1, ipc: null, compile: 10, render: 2, paint: 5, total: 20 },
         { wait: 3, ipc: null, compile: 30, render: 4, paint: 7, total: 40 },
      ])
      expect(summary.find(row => row.segment === 'compile')).toEqual({ segment: 'compile', p50: 10, p95: 30 })
      expect(summary.find(row => row.segment === 'ipc')).toEqual({ segment: 'ipc', p50: null, p95: null })
   })
})
