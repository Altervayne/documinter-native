import { afterEach, describe, it, expect, vi } from 'vitest'

import {
   afterNextPaint, beginCompileTrace, describeLongFrame, finishTraceWithoutImage, noteEditOrigin, notePageImageRequested,
   notePageImageShown, percentile, segmentDurations, setTracePage, summarizeSegments, takeEditOrigin,
   type AppliedCompileTrace, type CompileTraceSample, type SegmentDurations,
} from './perfTrace'

const APPLIED: AppliedCompileTrace = {
   editOriginAtMs:    0,
   requestedAtMs:     0,
   runStartedAtMs:    0,
   invokeStartedAtMs: 2,
   emitMs:            null,
   rustCompileMs:     10,
   rustRenderMs:      1,
   rustRegionsMs:     null,
   rustGeometryMs:    null,
   appliedAtMs:       20,
}

const DURATIONS: SegmentDurations = {
   react: 0, flush: 0, prepare: 1, emit: null, ipc: null, compile: 10, render: 2, regions: null, geometry: null, image: null, paint: 5, total: 20,
}

/** The sum of every segment but the total, missing ones counting as zero. */
function sumOfSegments(durations: SegmentDurations): number {
   return Object.entries(durations)
      .filter(([segment]) => segment !== 'total')
      .reduce((sum, [, value]) => sum + (value ?? 0), 0)
}

describe('perfTrace', () => {
   it('splits a sample into its segments', () => {
      const durations = segmentDurations({
         editOriginAtMs:    100,
         requestedAtMs:     100,
         runStartedAtMs:    104,
         invokeStartedAtMs: 110,
         emitMs:            null,
         rustCompileMs:     40,
         rustRenderMs:      15,
         rustRegionsMs:     null,
         rustGeometryMs:    null,
         appliedAtMs:       170,
         imageSwappedAtMs:  null,
         paintedAtMs:       190,
      })
      expect(durations).toEqual({
         react: 0, flush: 4, prepare: 6, emit: null, ipc: 5, compile: 40, render: 15, regions: null, geometry: null,
         image: null, paint: 20, total: 90,
      })
   })

   it('splits the render of the app, the effect flush and the preparation of the invoke', () => {
      const durations = segmentDurations({
         ...APPLIED, editOriginAtMs: 0, requestedAtMs: 4, runStartedAtMs: 7, invokeStartedAtMs: 12, appliedAtMs: 40,
         imageSwappedAtMs: null, paintedAtMs: 50,
      })
      expect(durations.react).toBe(4)
      expect(durations.flush).toBe(3)
      expect(durations.prepare).toBe(5)
      expect(durations.total).toBe(50)
   })

   it('takes the emission, the region walk and the text geometry walk out of the prepare and the ipc', () => {
      const durations = segmentDurations({
         ...APPLIED, invokeStartedAtMs: 10, emitMs: 6, rustCompileMs: 10, rustRenderMs: 1, rustRegionsMs: 4,
         rustGeometryMs: 3, appliedAtMs: 30, imageSwappedAtMs: null, paintedAtMs: 40,
      })
      expect(durations.prepare).toBe(4)
      expect(durations.emit).toBe(6)
      expect(durations.regions).toBe(4)
      expect(durations.geometry).toBe(3)
      expect(durations.ipc).toBe(2)
   })

   it('sums its segments to the total, for the compile hook and for a compile started ahead of the render', () => {
      const throughHook: CompileTraceSample = {
         editOriginAtMs: 3, requestedAtMs: 18, runStartedAtMs: 21, invokeStartedAtMs: 27, emitMs: 2.5, rustCompileMs: 2,
         rustRenderMs: 0.5, rustRegionsMs: 1, rustGeometryMs: 1.5, appliedAtMs: 40, imageSwappedAtMs: 61, paintedAtMs: 70,
      }
      // Started ahead: requested by the commit, no flush, the invoke out before the hook saw the edit.
      const ahead: CompileTraceSample = {
         ...throughHook, requestedAtMs: 3.4, runStartedAtMs: 3.4, invokeStartedAtMs: 6, emitMs: 1.2, appliedAtMs: 25,
         imageSwappedAtMs: 44, paintedAtMs: 50,
      }
      for (const sample of [throughHook, ahead]) {
         const durations = segmentDurations(sample)
         expect(sumOfSegments(durations)).toBeCloseTo(durations.total ?? Number.NaN, 6)
      }
      expect(segmentDurations(ahead).react).toBeCloseTo(0.4, 6)
      expect(segmentDurations(ahead).flush).toBe(0)
   })

   it('splits the image fetch from the paint that follows it', () => {
      const durations = segmentDurations({ ...APPLIED, imageSwappedAtMs: 55, paintedAtMs: 70 })
      expect(durations.image).toBe(35)
      expect(durations.paint).toBe(15)
      expect(durations.total).toBe(70)
   })

   it('leaves a segment null when its inputs are missing', () => {
      const durations = segmentDurations({
         ...APPLIED, invokeStartedAtMs: null, rustCompileMs: null, rustRenderMs: null, appliedAtMs: 5,
         imageSwappedAtMs: null, paintedAtMs: 20,
      })
      expect(durations.prepare).toBeNull()
      expect(durations.ipc).toBeNull()
      expect(durations.compile).toBeNull()
      expect(durations.geometry).toBeNull()
      expect(durations.total).toBe(20)
   })

   it('takes nearest-rank percentiles', () => {
      const values = Array.from({ length: 20 }, (_unused, index) => index + 1)
      expect(percentile(values, 50)).toBe(10)
      expect(percentile(values, 95)).toBe(19)
      expect(percentile([], 50)).toBeNull()
   })

   it('summarizes every segment, skipping null values', () => {
      const summary = summarizeSegments([DURATIONS, { ...DURATIONS, compile: 30, image: 12 }])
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

   describe('the paint', () => {
      afterEach(() => vi.unstubAllGlobals())

      /** Holds the animation frames and the posted task messages, run by hand. */
      function stubFramesAndTasks(): { frames: FrameRequestCallback[]; tasks: (() => void)[] } {
         const frames: FrameRequestCallback[] = []
         const tasks: (() => void)[] = []
         vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => frames.push(callback))
         vi.stubGlobal('cancelAnimationFrame', () => {})
         vi.stubGlobal('MessageChannel', class {
            port1 = { onmessage: null as (() => void) | null, close: () => {} }
            port2 = { postMessage: () => { tasks.push(() => this.port1.onmessage?.()) } }
         })
         return { frames, tasks }
      }

      it('ends in the first task after one animation frame', () => {
         const { frames, tasks } = stubFramesAndTasks()
         const painted = vi.fn()
         afterNextPaint(painted)
         expect(frames).toHaveLength(1)
         frames[0](0)
         expect(painted).not.toHaveBeenCalled()
         expect(frames).toHaveLength(1)
         expect(tasks).toHaveLength(1)
         tasks[0]()
         expect(painted).toHaveBeenCalledTimes(1)
      })

      it('runs nothing once cancelled, even with its frame already run', () => {
         const { frames, tasks } = stubFramesAndTasks()
         const painted = vi.fn()
         const cancel = afterNextPaint(painted)
         frames[0](0)
         cancel()
         tasks[0]()
         expect(painted).not.toHaveBeenCalled()
      })
   })

   describe('the long frames', () => {
      it('names the frame and its slowest scripts first', () => {
         const script = (duration: number, name: string) => ({
            duration, invoker: 'EditContext.ontextupdate', invokerType: 'event-listener',
            sourceURL: 'http://tauri.localhost/assets/index-abc.js?v=1', sourceFunctionName: name, sourceCharPosition: 120,
         })
         const line = describeLongFrame({
            startTime: 1000, duration: 132.4, blockingDuration: 82.4, renderStart: 1110, styleAndLayoutStart: 1120,
            scripts: [script(4, 'small'), script(60.25, 'commit'), script(20, 'emit'), script(10, 'other')],
         })
         expect(line).toBe(
            '[typst-perf] long frame 132.4 ms (blocking 82.4, render 22.4, layout 12.4) | '
            + '60.3 ms event-listener EditContext.ontextupdate commit index-abc.js:120 | '
            + '20.0 ms event-listener EditContext.ontextupdate emit index-abc.js:120 | '
            + '10.0 ms event-listener EditContext.ontextupdate other index-abc.js:120',
         )
      })

      it('reads a frame with no script and no rendering', () => {
         const line = describeLongFrame({ startTime: 0, duration: 60, blockingDuration: 10, renderStart: 0, styleAndLayoutStart: 0, scripts: [] })
         expect(line).toBe('[typst-perf] long frame 60.0 ms (blocking 10.0, render 0.0, layout 0.0)')
      })
   })

   describe('the open trace', () => {
      afterEach(() => {
         vi.restoreAllMocks()
         vi.unstubAllGlobals()
         setTracePage(null)
      })

      /** Runs the animation frame and the task after it at once, so a closed trace logs within the test. */
      function stubImmediatePaint(): void {
         vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { callback(0); return 0 })
         vi.stubGlobal('cancelAnimationFrame', () => {})
         vi.stubGlobal('MessageChannel', class {
            port1 = { onmessage: null as (() => void) | null, close: () => {} }
            port2 = { postMessage: () => this.port1.onmessage?.() }
         })
      }

      it('logs the react, flush, prepare, emit and geometry segments of the closed trace', () => {
         const log = vi.spyOn(console, 'log').mockImplementation(() => {})
         finishTraceWithoutImage(beginCompileTrace({
            ...APPLIED, requestedAtMs: 3, runStartedAtMs: 4, invokeStartedAtMs: 9, emitMs: 2, rustGeometryMs: 1.5,
         }))
         expect(log.mock.calls[0][0]).toContain('react 3.0 | flush 1.0 | prepare 3.0 | emit 2.0 |')
         expect(log.mock.calls[0][0]).toContain('| geometry 1.5 |')
      })

      it('closes on the swap of the target page and ignores the others', () => {
         stubImmediatePaint()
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
         stubImmediatePaint()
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
