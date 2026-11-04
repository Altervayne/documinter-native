import { afterEach, describe, it, expect, vi } from 'vitest'

import {
   beginCompileTrace, finishTraceWithoutImage, noteEditOrigin, notePageImageRequested, notePageImageShown, percentile,
   segmentDurations, setTracePage, summarizeSegments, takeEditOrigin,
   type AppliedCompileTrace,
} from './perfTrace'

const APPLIED: AppliedCompileTrace = {
   editOriginAtMs:    0,
   editSeenAtMs:      0,
   invokeStartedAtMs: 2,
   emitMs:            null,
   rustCompileMs:     10,
   rustRenderMs:      1,
   rustRegionsMs:     null,
   appliedAtMs:       20,
}

describe('perfTrace', () => {
   it('splits a sample into its segments', () => {
      const durations = segmentDurations({
         editOriginAtMs:    100,
         editSeenAtMs:      100,
         invokeStartedAtMs: 110,
         emitMs:            null,
         rustCompileMs:     40,
         rustRenderMs:      15,
         rustRegionsMs:     null,
         appliedAtMs:       170,
         imageSwappedAtMs:  null,
         paintedAtMs:       190,
      })
      expect(durations).toEqual({
         react: 0, wait: 10, emit: null, ipc: 5, compile: 40, render: 15, regions: null, image: null, paint: 20, total: 90,
      })
   })

   it('splits the render of the app from the wait for the native invoke', () => {
      const durations = segmentDurations({ ...APPLIED, editOriginAtMs: 0, editSeenAtMs: 4, invokeStartedAtMs: 12, appliedAtMs: 40, imageSwappedAtMs: null, paintedAtMs: 50 })
      expect(durations.react).toBe(4)
      expect(durations.wait).toBe(8)
      expect(durations.total).toBe(50)
   })

   it('takes the emission and the region walk out of the wait and the ipc', () => {
      const durations = segmentDurations({
         ...APPLIED, editSeenAtMs: 0, invokeStartedAtMs: 10, emitMs: 6, rustCompileMs: 10, rustRenderMs: 1, rustRegionsMs: 4,
         appliedAtMs: 30, imageSwappedAtMs: null, paintedAtMs: 40,
      })
      expect(durations.wait).toBe(4)
      expect(durations.emit).toBe(6)
      expect(durations.regions).toBe(4)
      expect(durations.ipc).toBe(5)
   })

   it('splits the image fetch from the paint that follows it', () => {
      const durations = segmentDurations({ ...APPLIED, imageSwappedAtMs: 55, paintedAtMs: 70 })
      expect(durations.image).toBe(35)
      expect(durations.paint).toBe(15)
      expect(durations.total).toBe(70)
   })

   it('leaves a segment null when its inputs are missing', () => {
      const durations = segmentDurations({
         editOriginAtMs:    0,
         editSeenAtMs:      0,
         invokeStartedAtMs: null,
         emitMs:            null,
         rustCompileMs:     null,
         rustRenderMs:      null,
         rustRegionsMs:     null,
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
         { react: 0, wait: 1, emit: null, ipc: null, compile: 10, render: 2, regions: null, image: null, paint: 5, total: 20 },
         { react: 0, wait: 3, emit: null, ipc: null, compile: 30, render: 4, regions: null, image: 12,   paint: 7, total: 40 },
      ])
      expect(summary.find(row => row.segment === 'compile')).toEqual({ segment: 'compile', p50: 10, p95: 30 })
      expect(summary.find(row => row.segment === 'ipc')).toEqual({ segment: 'ipc', p50: null, p95: null })
   })

   describe('the edit origin', () => {
      afterEach(() => takeEditOrigin())

      it('is noted before the hook takes it, and taken once', () => {
         noteEditOrigin(12)
         expect(takeEditOrigin()).toBe(12)
         expect(takeEditOrigin()).toBeNull()
      })

      it('keeps the earliest origin of a burst', () => {
         noteEditOrigin(5)
         noteEditOrigin(9)
         noteEditOrigin(14)
         expect(takeEditOrigin()).toBe(5)
         noteEditOrigin(30)
         expect(takeEditOrigin()).toBe(30)
      })
   })

   describe('the open trace', () => {
      afterEach(() => {
         vi.restoreAllMocks()
         vi.unstubAllGlobals()
         setTracePage(null)
      })

      /** Runs the animation frames at once, so a closed trace logs within the test. */
      function stubImmediateFrames(): void {
         vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { callback(0); return 0 })
         vi.stubGlobal('cancelAnimationFrame', () => {})
      }

      it('logs the react and emit segments of the closed trace', () => {
         const log = vi.spyOn(console, 'log').mockImplementation(() => {})
         finishTraceWithoutImage(beginCompileTrace({ ...APPLIED, editSeenAtMs: 3, invokeStartedAtMs: 9, emitMs: 2 }))
         expect(log.mock.calls[0][0]).toContain('react 3.0 | wait 4.0 | emit 2.0 |')
      })

      it('closes on the swap of the target page and ignores the others', () => {
         stubImmediateFrames()
         const log = vi.spyOn(console, 'log').mockImplementation(() => {})
         setTracePage(2)
         beginCompileTrace(APPLIED)
         notePageImageRequested()
         notePageImageRequested()
         notePageImageShown(0)
         expect(log).not.toHaveBeenCalled()
         notePageImageShown(2)
         expect(log).toHaveBeenCalledTimes(1)
      })

      it('closes on the first page shown when no target page is set', () => {
         stubImmediateFrames()
         const log = vi.spyOn(console, 'log').mockImplementation(() => {})
         beginCompileTrace(APPLIED)
         notePageImageRequested()
         notePageImageRequested()
         notePageImageShown(3)
         expect(log).toHaveBeenCalledTimes(1)
         notePageImageShown(0)
         expect(log).toHaveBeenCalledTimes(1)
      })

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
