import { afterEach, describe, it, expect, vi } from 'vitest'

import {
   noteStalePageImageSkipped,
   afterNextPaint, beginCompileTrace, describeLongFrame, finishTraceWithoutImage, noteEditOrigin, notePageImageRequested,
   notePageImageShown, noteTraceResync, percentile, segmentDurations, setTracePage, summarizeSegments, takeEditOrigin,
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
   rustImageMs:       null,
   rustEnteredAtMs:   null,
   rustExitedAtMs:    null,
   invokeResolvedAtMs: null,
   coalescedAtMs:     null,
   requestBytes:      null,
   responseBytes:     null,
   appliedAtMs:       20,
}

const DURATIONS: SegmentDurations = {
   react: 0, flush: 0, prepare: 1, emit: null, ipc: null, compile: 10, render: 2, regions: null, geometry: null, raster: null,
   transfer: null, decode: null, paint: 5, total: 20, send: null, rust: null, return: null, 'apply wait': null, coalesce: null,
}

const PAGE_URL = 'http://typstpage.localhost/b%2F1000.png'

// The invoke round trip split again, which the total does not add.
const IPC_SPLIT = new Set(['send', 'rust', 'return', 'apply wait', 'coalesce'])

/** The sum of every segment but the total and the invoke split, missing ones counting as zero. */
function sumOfSegments(durations: SegmentDurations): number {
   return Object.entries(durations)
      .filter(([segment]) => segment !== 'total' && !IPC_SPLIT.has(segment))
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
         rustImageMs:       null,
         rustEnteredAtMs:   null,
         rustExitedAtMs:    null,
         invokeResolvedAtMs: null,
         coalescedAtMs:     null,
         requestBytes:      null,
         responseBytes:     null,
         appliedAtMs:       170,
         imageBytesAtMs:    null,
         imageSwappedAtMs:  null,
         paintedAtMs:       190,
      })
      expect(durations).toEqual({
         react: 0, flush: 4, prepare: 6, emit: null, ipc: 5, compile: 40, render: 15, regions: null, geometry: null,
         raster: null, transfer: null, decode: null, paint: 20, total: 90, send: null, rust: null, return: null,
         'apply wait': null, coalesce: null,
      })
   })

   it('splits the invoke round trip by the native handler\'s stamps, the resolve and the take-over of a compile ahead', () => {
      const durations = segmentDurations({
         ...APPLIED, invokeStartedAtMs: 10, rustCompileMs: 20, rustRenderMs: 5, rustEnteredAtMs: 14, rustExitedAtMs: 42,
         invokeResolvedAtMs: 50, coalescedAtMs: 12, appliedAtMs: 61, imageBytesAtMs: null, imageSwappedAtMs: null, paintedAtMs: 70,
      })
      expect([durations.send, durations.rust, durations.return, durations['apply wait'], durations.coalesce]).toEqual([4, 28, 8, 11, 2])
      // The split covers the ipc and the Rust timings, and adds nothing to the total.
      expect((durations.send ?? 0) + (durations.rust ?? 0) + (durations.return ?? 0) + (durations['apply wait'] ?? 0))
         .toBe((durations.ipc ?? 0) + (durations.compile ?? 0) + (durations.render ?? 0))
      expect(sumOfSegments(durations)).toBeCloseTo(durations.total ?? Number.NaN, 6)
   })

   it('splits the render of the app, the effect flush and the preparation of the invoke', () => {
      const durations = segmentDurations({
         ...APPLIED, editOriginAtMs: 0, requestedAtMs: 4, runStartedAtMs: 7, invokeStartedAtMs: 12, appliedAtMs: 40,
         imageBytesAtMs: null, imageSwappedAtMs: null, paintedAtMs: 50,
      })
      expect(durations.react).toBe(4)
      expect(durations.flush).toBe(3)
      expect(durations.prepare).toBe(5)
      expect(durations.total).toBe(50)
   })

   it('takes the emission, the region walk and the text geometry walk out of the prepare and the ipc', () => {
      const durations = segmentDurations({
         ...APPLIED, invokeStartedAtMs: 10, emitMs: 6, rustCompileMs: 10, rustRenderMs: 1, rustRegionsMs: 4,
         rustGeometryMs: 3, appliedAtMs: 30, imageBytesAtMs: null, imageSwappedAtMs: null, paintedAtMs: 40,
      })
      expect(durations.prepare).toBe(4)
      expect(durations.emit).toBe(6)
      expect(durations.regions).toBe(4)
      expect(durations.geometry).toBe(3)
      expect(durations.ipc).toBe(2)
   })

   it('takes the raster of the priority page out of the ipc', () => {
      const durations = segmentDurations({
         ...APPLIED, invokeStartedAtMs: 10, rustCompileMs: 10, rustRenderMs: 1, rustImageMs: 5, appliedAtMs: 30,
         imageBytesAtMs: null, imageSwappedAtMs: null, paintedAtMs: 40,
      })
      expect(durations.raster).toBe(5)
      expect(durations.ipc).toBe(4)
   })

   it('sums its segments to the total, through the hook, ahead of the render, and with an image that came with the compile', () => {
      const throughHook: CompileTraceSample = {
         editOriginAtMs: 3, requestedAtMs: 18, runStartedAtMs: 21, invokeStartedAtMs: 27, emitMs: 2.5, rustCompileMs: 2,
         rustRenderMs: 0.5, rustRegionsMs: 1, rustGeometryMs: 1.5, rustImageMs: null, rustEnteredAtMs: 28, rustExitedAtMs: 34, invokeResolvedAtMs: 37, coalescedAtMs: null,
         requestBytes: 900, responseBytes: 4096,
         appliedAtMs: 40, imageBytesAtMs: 52, imageSwappedAtMs: 61, paintedAtMs: 70,
      }
      // Started ahead: requested by the commit, no flush, the invoke out before the hook saw the edit.
      const ahead: CompileTraceSample = {
         ...throughHook, requestedAtMs: 3.4, runStartedAtMs: 3.4, invokeStartedAtMs: 6, emitMs: 1.2, appliedAtMs: 25,
         imageBytesAtMs: 37, imageSwappedAtMs: 44, paintedAtMs: 50,
      }
      // The caret's page rasterized in the compile's call, its bytes in hand when the result is applied.
      const withCompile: CompileTraceSample = { ...ahead, rustImageMs: 5.4, appliedAtMs: 31, imageBytesAtMs: 31, imageSwappedAtMs: 38 }
      // No Resource Timing entry for the URL: the decode covers the whole wait.
      const untimed: CompileTraceSample = { ...throughHook, imageBytesAtMs: null }
      for (const sample of [throughHook, ahead, withCompile, untimed]) {
         const durations = segmentDurations(sample)
         expect(sumOfSegments(durations)).toBeCloseTo(durations.total ?? Number.NaN, 6)
      }
      expect(segmentDurations(ahead).react).toBeCloseTo(0.4, 6)
      expect(segmentDurations(ahead).flush).toBe(0)
   })

   it('splits the image transfer from its decode and from the paint that follows', () => {
      const fetched = segmentDurations({ ...APPLIED, imageBytesAtMs: 41, imageSwappedAtMs: 55, paintedAtMs: 70 })
      expect([fetched.transfer, fetched.decode, fetched.paint, fetched.total]).toEqual([21, 14, 15, 70])
      const withCompile = segmentDurations({ ...APPLIED, imageBytesAtMs: 20, imageSwappedAtMs: 27, paintedAtMs: 35 })
      expect([withCompile.transfer, withCompile.decode]).toEqual([0, 7])
      const untimed = segmentDurations({ ...APPLIED, imageBytesAtMs: null, imageSwappedAtMs: 55, paintedAtMs: 70 })
      expect([untimed.transfer, untimed.decode]).toEqual([null, 35])
   })

   it('leaves a segment null when its inputs are missing', () => {
      const durations = segmentDurations({
         ...APPLIED, invokeStartedAtMs: null, rustCompileMs: null, rustRenderMs: null, appliedAtMs: 5,
         imageBytesAtMs: null, imageSwappedAtMs: null, paintedAtMs: 20,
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
      const summary = summarizeSegments([DURATIONS, { ...DURATIONS, compile: 30, decode: 12 }])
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
         notePageImageRequested('a/1000.png')
         notePageImageRequested(PAGE_URL)
         notePageImageShown(0, 'a/1000.png', false)
         expect(log).not.toHaveBeenCalled()
         notePageImageShown(2, PAGE_URL, false)
         expect(log).toHaveBeenCalledTimes(1)
      })

      it('closes on the first page shown when no target page is set', () => {
         stubImmediatePaint()
         const log = vi.spyOn(console, 'log').mockImplementation(() => {})
         beginCompileTrace(APPLIED)
         notePageImageRequested('a/1000.png')
         notePageImageRequested(PAGE_URL)
         notePageImageShown(3, PAGE_URL, false)
         expect(log).toHaveBeenCalledTimes(1)
         notePageImageShown(0, 'a/1000.png', false)
         expect(log).toHaveBeenCalledTimes(1)
      })

      it('ignores the swap of an image requested before the compile was applied', () => {
         stubImmediatePaint()
         const log = vi.spyOn(console, 'log').mockImplementation(() => {})
         beginCompileTrace(APPLIED)
         notePageImageRequested(PAGE_URL)
         notePageImageShown(0, 'older/1000.png', false)
         expect(log).not.toHaveBeenCalled()
      })

      it('reads the transfer from the response end of the page image URL', () => {
         stubImmediatePaint()
         let now = 20
         vi.spyOn(performance, 'now').mockImplementation(() => now)
         vi.spyOn(performance, 'getEntriesByName').mockImplementation(name => name === PAGE_URL
            ? [{ responseEnd: 12 }, { responseEnd: 31 }] as unknown as PerformanceEntryList
            : [])
         const log = vi.spyOn(console, 'log').mockImplementation(() => {})
         beginCompileTrace(APPLIED)
         now = 22
         notePageImageRequested(PAGE_URL)
         now = 38
         notePageImageShown(0, PAGE_URL, false)
         // The entry before the request belongs to an earlier load of the same URL.
         expect(log.mock.calls[0][0]).toContain('| transfer 11.0 | decode 7.0 | paint 0.0 |')
      })

      it('counts no transfer for an image that came with the compile', () => {
         stubImmediatePaint()
         let now = 20
         vi.spyOn(performance, 'now').mockImplementation(() => now)
         const log = vi.spyOn(console, 'log').mockImplementation(() => {})
         beginCompileTrace({ ...APPLIED, rustImageMs: 5 })
         notePageImageRequested(PAGE_URL)
         now = 26
         notePageImageShown(0, PAGE_URL, true)
         expect(log.mock.calls[0][0]).toContain('| raster 5.0 | transfer 0.0 | decode 6.0 |')
      })

      it('ends its line with the bytes the compile sent and received', () => {
         const log = vi.spyOn(console, 'log').mockImplementation(() => {})
         finishTraceWithoutImage(beginCompileTrace({ ...APPLIED, requestBytes: 2048, responseBytes: 31_744 }))
         expect(log.mock.calls[0][0]).toMatch(/total [0-9.]+ ms \| bytes 2\.0 kB \/ 31\.0 kB \| skipped 0 \| send - \| rust - \| return - \| apply wait - \| coalesce - ms$/)
         finishTraceWithoutImage(beginCompileTrace(APPLIED))
         expect(log.mock.calls[1][0]).toMatch(/\| bytes - \/ - \| skipped 0 \| send /)
      })

      it('counts the stale images skipped since the last line, then starts over', () => {
         const log = vi.spyOn(console, 'log').mockImplementation(() => {})
         noteStalePageImageSkipped()
         noteStalePageImageSkipped()
         finishTraceWithoutImage(beginCompileTrace(APPLIED))
         finishTraceWithoutImage(beginCompileTrace(APPLIED))
         expect(log.mock.calls[0][0]).toMatch(/\| skipped 2 \| send /)
         expect(log.mock.calls[1][0]).toMatch(/\| skipped 0 \| send /)
      })

      it('logs a resync only while the trace is on', () => {
         const storage = new Map([['documinter-typst-perf', '1']])
         vi.stubGlobal('localStorage', { getItem: (key: string) => storage.get(key) ?? null })
         const log = vi.spyOn(console, 'log').mockImplementation(() => {})
         noteTraceResync('full text of /main.typ')
         expect(log).toHaveBeenCalledWith('[typst-perf] resync: full text of /main.typ')
         storage.clear()
         noteTraceResync('every page')
         expect(log).toHaveBeenCalledTimes(1)
      })

      it('closes at the result paint when no page in view needed a new image', () => {
         const log = vi.spyOn(console, 'log').mockImplementation(() => {})
         finishTraceWithoutImage(beginCompileTrace(APPLIED))
         expect(log).toHaveBeenCalledTimes(1)
         expect(log.mock.calls[0][0]).toContain('transfer - | decode - |')
      })

      it('waits for the image once a page in view started loading one', () => {
         const log = vi.spyOn(console, 'log').mockImplementation(() => {})
         const trace = beginCompileTrace(APPLIED)
         notePageImageRequested(PAGE_URL)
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
