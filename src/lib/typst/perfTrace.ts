/*
 * Developer latency trace for the live Typst render, from an edit to the painted page. Off in a release
 * (lib/developerTools.ts), and elsewhere unless localStorage `documinter-typst-perf` is '1'; it only ever writes to the console. Each sample logs one line,
 * and every SUMMARY_EVERY samples a table of p50 / p95 per segment over the recent window. While it is on, every
 * long animation frame the browser reports logs a `long frame` line naming its slowest scripts.
 *
 * Segments, in order (they sum to the total):
 *   react    edit origin (the commit, or the input event) -> the compile serving it is requested: the commit
 *            itself when the commit compiles ahead of the render, else the App render up to the compile hook
 *   flush    request -> the compile starts running: the rest of the effect flush, the scheduler's microtask and a
 *            compile still running ahead of it. Zero for a compile started ahead of the render.
 *   prepare  compile running -> native invoke starts, minus emit: asset registration, the bundle's coalescing key,
 *            the node, atom and leaf tables
 *   emit     emitting the Typst sources, summed over the quarantine passes of one compile
 *   ipc      invoke round trip minus the Rust timings below: serialization, transfer, and for a compile started
 *            ahead of the render, the wait for the compiler to finish the compile before it
 *   compile  Rust typst::compile
 *   render   Rust page hashing (the other page images are rasterized later, on request)
 *   regions  Rust node box walk
 *   geometry Rust text field walk, when a leaf table was sent
 *   raster   Rust raster and encode of the priority page (priorityPage.ts), when one was asked for
 *   transfer result applied -> the bytes of the first new image of a page in or near view are in the webview: the
 *            response end Resource Timing reports for its URL, so the render of the result, the request, and for an
 *            image not cached, its raster in Rust. 0 when the image came with the compile (its bytes crossed inside
 *            ipc). '-' when the webview reported no timing for the URL: decode then covers the whole wait.
 *   decode   bytes in the webview (or result applied) -> image swapped in: the decode, and for an image that came with
 *            the compile, whatever of the render of the result it still waited on. '-' with transfer when no page in
 *            view needed a new image.
 *   paint    image swapped in (or, with no image, result applied) -> the first task after the next animation frame
 *   total    edit origin -> painted
 * After them, `bytes` gives what the compile sent to the native command and received back, summed over its invokes,
 * and `skipped` how many stale page images (a newer one for the same page had replaced them) were dropped unshown
 * since the last line. A preview compile that had to send a file in full again, or ask for every page, logs a
 * `resync` line.
 * The line ends with the invoke round trip split again, by the native handler's wall clock stamps (lined up with this
 * clock through `performance.timeOrigin`) and the moment the invoke resolved. These do not add to the total:
 *   send       invoke started -> the native handler starts: the request's serialization, its transfer, and the wait
 *              for the native runtime to dispatch it
 *   rust       the native handler, start to finish: the request's parse and every Rust timing above
 *   return     the native handler finished -> the invoke resolved in the webview: the response's serialization and
 *              transfer, and any task the webview was busy with when it arrived
 *   apply wait the invoke resolved -> the result applied: the response's parse and merge, and for a compile started
 *              ahead of the render, any wait for the preview compile to take it over
 *   coalesce   for a compile started ahead of the render, invoke started -> the preview compile took it over
 * `send + rust + return + apply wait` is `ipc` plus the Rust timings. A compile whose quarantine passes rebuilt its
 * timings carries no handler stamps, and its split is '-'.
 * When any were noted since the last line, the line ends with `spans`: for each named piece of main thread work
 * (noteTraceSpan), the longest one since the last line and how many ran, as `name max xcount`. They split the two
 * tasks that typing repeats:
 *   key ...    one key's input task: `key splice` the caret store and its subscribers, `key echo` the echo's draw,
 *              `key commit` the commit with the ahead compile, `key task` the whole handler, `key react` the
 *              renders and layout effects React flushed right after it, `key reposition` the input moved over the
 *              caret in the next frame (a layout read), `key handover` the render of the keys typed, after a paint
 *   land ...   a compile landing: `land strip` a strip painted onto the page, `land react` the render and commit of the
 *              result up to its layout effects, `land echo` the echo settling onto the landed page
 * The edit is the earliest one the compile serves, so keystrokes folded into a later compile count in full. A
 * compile superseded before its image lands logs nothing: the next one takes over the trace. The image segments
 * close on the page set with `setTracePage` when there is one, else on the first page in view, and only on an image
 * requested since the compile was applied.
 *
 * To read it in a release build: press Ctrl+Alt+Shift+T (perfTraceLog.ts), which turns it on and reloads, and type in
 * a Typst document; every compile logs a `[typst-perf]` line, which the trace panel also shows and copies.
 */

// -- Utils Imports --
import { HAS_DEVELOPER_TOOLS } from '../developerTools'

// #############
// # CONSTANTS #
// #############

const STORAGE_KEY = 'documinter-typst-perf'
const SUMMARY_EVERY = 20
const WINDOW_SIZE = 200
const LONG_FRAME_ENTRY_TYPE = 'long-animation-frame'
const LONG_FRAME_TOP_SCRIPTS = 3

const SEGMENTS = [
   'react', 'flush', 'prepare', 'emit', 'ipc', 'compile', 'render', 'regions', 'geometry', 'raster', 'transfer', 'decode',
   'paint', 'total',
] as const

// The invoke round trip split again, logged after the skipped count so the segments above keep their place in the line.
const IPC_SPLIT_SEGMENTS = ['send', 'rust', 'return', 'apply wait', 'coalesce'] as const
const ALL_SEGMENTS = [...SEGMENTS, ...IPC_SPLIT_SEGMENTS]

// #########
// # TYPES #
// #########

type Segment = typeof SEGMENTS[number] | typeof IPC_SPLIT_SEGMENTS[number]

/** The raw timestamps (performance.now() milliseconds) and Rust durations for one compile. */
export interface CompileTraceSample {
   /** When the edit began: the commit, or the input event that caused it. Never later than `requestedAtMs`. */
   editOriginAtMs:    number
   /** When the compile serving the edit was requested: the compile hook seeing the edit, or the commit that
    *  compiled ahead of the render. */
   requestedAtMs:     number
   /** When that compile started running; equal to `requestedAtMs` for a compile started ahead of the render. */
   runStartedAtMs:    number
   invokeStartedAtMs: number | null
   /** Time spent emitting the sources for this compile, or null when it was not measured. */
   emitMs:            number | null
   rustCompileMs:     number | null
   rustRenderMs:      number | null
   rustRegionsMs:     number | null
   rustGeometryMs:    number | null
   rustImageMs:       number | null
   /** When the native handler started and finished, on this clock (fromWallClockMs), or null when not reported. */
   rustEnteredAtMs:   number | null
   rustExitedAtMs:    number | null
   /** When the serving invoke resolved in the webview, or null when it made no invoke. */
   invokeResolvedAtMs: number | null
   /** When the preview compile took over the invoke started ahead of the render, or null for any other compile. */
   coalescedAtMs:     number | null
   /** The bytes the compile sent to the native command and received back, or null when it made no invoke. */
   requestBytes:      number | null
   responseBytes:     number | null
   appliedAtMs:       number
   /** When the bytes of the image that closed the trace were in the webview: `appliedAtMs` for an image that came
    *  with the compile, null when unknown or when no page in view needed a new image. */
   imageBytesAtMs:    number | null
   /** When the first page in view swapped in its new image, or null when no page in view needed one. */
   imageSwappedAtMs:  number | null
   paintedAtMs:       number
}

/** A compile just applied, still waiting for its page image and its paint. */
export type AppliedCompileTrace = Omit<CompileTraceSample, 'imageBytesAtMs' | 'imageSwappedAtMs' | 'paintedAtMs'>

/** The open trace: the compile it measures, and when each image a page in view started loading for it was
 *  requested, by URL. */
export interface PendingCompileTrace {
   applied:          AppliedCompileTrace
   requestedAtByUrl: Map<string, number>
}

export type SegmentDurations = Record<Segment, number | null>

export interface SegmentSummary {
   segment: Segment
   p50:     number | null
   p95:     number | null
}

/** One script of a long animation frame, as the browser reports it. */
export interface LongFrameScript {
   duration:           number
   invoker:            string
   invokerType:        string
   sourceURL:          string
   sourceFunctionName: string
   sourceCharPosition: number
}

/** The part of a `long-animation-frame` performance entry the trace reads; the DOM types of this build do not
 *  carry it. */
export interface LongFrameEntry {
   startTime:           number
   duration:            number
   blockingDuration:    number
   renderStart:         number
   styleAndLayoutStart: number
   scripts:             readonly LongFrameScript[]
}

// #########
// # STATE #
// #########

const recentSamples: SegmentDurations[] = []
let sampleCount = 0
let pendingTrace: PendingCompileTrace | null = null
let editOriginAtMs: number | null = null
let tracePage: number | null = null
let longFrameObserver: PerformanceObserver | null = null
let isClearingResourceTimings = false
let staleImagesSkipped = 0
const spans = new Map<string, { maxMs: number; count: number }>()

// ###########
// # HELPERS #
// ###########

export function nowMs(): number {
   return typeof performance !== 'undefined' ? performance.now() : Date.now()
}

/** A wall clock time (milliseconds since the Unix epoch, as the native side stamps it) on the clock of `nowMs`. */
export function fromWallClockMs(wallMs: number): number {
   return typeof performance !== 'undefined' ? wallMs - performance.timeOrigin : wallMs
}

/** Whether the trace is on. Storage can be blocked (private mode, a sandboxed frame), which reads as off. */
export function isPerfTraceEnabled(): boolean {
   if (!HAS_DEVELOPER_TOOLS) return false
   try {
      return typeof localStorage !== 'undefined' && localStorage.getItem(STORAGE_KEY) === '1'
   } catch {
      // No storage, no trace.
      return false
   }
}

/** Turns the trace on or off; false when storage is blocked and nothing changed. */
export function setPerfTraceEnabled(enabled: boolean): boolean {
   try {
      if (enabled) localStorage.setItem(STORAGE_KEY, '1')
      else localStorage.removeItem(STORAGE_KEY)
      return true
   } catch {
      return false
   }
}

/** Splits a sample into its segments. A segment whose inputs are missing (an off-desktop result carries no
 *  Rust timings, a coalesced compile may have no invoke start) is null rather than a misleading number. */
export function segmentDurations(sample: CompileTraceSample): SegmentDurations {
   const {
      editOriginAtMs, requestedAtMs, runStartedAtMs, invokeStartedAtMs, emitMs, rustCompileMs, rustRenderMs,
      rustRegionsMs, rustGeometryMs, rustImageMs, rustEnteredAtMs, rustExitedAtMs, invokeResolvedAtMs, coalescedAtMs,
      appliedAtMs, imageBytesAtMs, imageSwappedAtMs, paintedAtMs,
   } = sample
   const hasRust = rustCompileMs !== null && rustRenderMs !== null
   const bytesAtMs = imageSwappedAtMs === null ? null : imageBytesAtMs
   return {
      react:    requestedAtMs - editOriginAtMs,
      flush:    runStartedAtMs - requestedAtMs,
      prepare:  invokeStartedAtMs !== null ? invokeStartedAtMs - runStartedAtMs - (emitMs ?? 0) : null,
      emit:     emitMs,
      ipc:      invokeStartedAtMs !== null && hasRust
         ? appliedAtMs - invokeStartedAtMs - rustCompileMs - rustRenderMs - (rustRegionsMs ?? 0) - (rustGeometryMs ?? 0) - (rustImageMs ?? 0)
         : null,
      compile:  rustCompileMs,
      render:   rustRenderMs,
      regions:  rustRegionsMs,
      geometry: rustGeometryMs,
      raster:   rustImageMs,
      transfer: bytesAtMs !== null ? bytesAtMs - appliedAtMs : null,
      decode:   imageSwappedAtMs !== null ? imageSwappedAtMs - (bytesAtMs ?? appliedAtMs) : null,
      paint:    paintedAtMs - (imageSwappedAtMs ?? appliedAtMs),
      total:    paintedAtMs - editOriginAtMs,
      send:     invokeStartedAtMs !== null && rustEnteredAtMs !== null ? rustEnteredAtMs - invokeStartedAtMs : null,
      rust:     rustEnteredAtMs !== null && rustExitedAtMs !== null ? rustExitedAtMs - rustEnteredAtMs : null,
      return:   rustExitedAtMs !== null && invokeResolvedAtMs !== null ? invokeResolvedAtMs - rustExitedAtMs : null,
      'apply wait': invokeResolvedAtMs !== null ? appliedAtMs - invokeResolvedAtMs : null,
      coalesce: invokeStartedAtMs !== null && coalescedAtMs !== null ? coalescedAtMs - invokeStartedAtMs : null,
   }
}

/** Nearest-rank percentile of the values, or null when there are none. */
export function percentile(values: number[], rank: number): number | null {
   if (values.length === 0) return null
   const sorted = [...values].sort((left, right) => left - right)
   const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((rank / 100) * sorted.length) - 1))
   return sorted[index]
}

export function summarizeSegments(samples: SegmentDurations[]): SegmentSummary[] {
   return ALL_SEGMENTS.map(segment => {
      const values = samples
         .map(sample => sample[segment])
         .filter((value): value is number => value !== null)
      return { segment, p50: percentile(values, 50), p95: percentile(values, 95) }
   })
}

function formatMs(value: number | null): string {
   return value === null ? '-' : value.toFixed(1)
}

function formatBytes(value: number | null): string {
   return value === null ? '-' : `${(value / 1024).toFixed(1)} kB`
}

/** When the webview finished receiving `url`, by Resource Timing, for a request made at `requestedAtMs`; null when
 *  it reported no entry that late (an image served from memory, a scheme it does not time). */
function responseEndOf(url: string, requestedAtMs: number): number | null {
   if (typeof performance === 'undefined' || typeof performance.getEntriesByName !== 'function') return null
   const entries = performance.getEntriesByName(url, 'resource')
   for (let index = entries.length - 1; index >= 0; index -= 1) {
      const entry = entries[index] as PerformanceResourceTiming
      if (entry.responseEnd >= requestedAtMs) return entry.responseEnd
   }
   return null
}

/** Runs `callback` in a task of its own, after whatever the current task and its microtasks do. */
function inNextTask(callback: () => void): void {
   if (typeof MessageChannel === 'undefined') {
      setTimeout(callback, 0)
      return
   }
   const channel = new MessageChannel()
   channel.port1.onmessage = () => {
      channel.port1.close()
      callback()
   }
   channel.port2.postMessage(null)
}

// ##########
// # ORIGIN #
// ##########

/** Notes when an edit began. The earliest origin not yet taken is kept, so a burst of edits folded into one
 *  compile counts from its first. */
export function noteEditOrigin(atMs: number): void {
   editOriginAtMs ??= atMs
}

/** Hands the noted origin to the compile that serves it, and clears it. Null when no edit was noted. */
export function takeEditOrigin(): number | null {
   const origin = editOriginAtMs
   editOriginAtMs = null
   return origin
}

/** Logs a preview compile going to the native command again: `what` it had to send or ask for in full. */
export function noteTraceResync(what: string): void {
   if (isPerfTraceEnabled()) console.log(`[typst-perf] resync: ${what}`)
}

/** Logs a deletion typed on the page: its range and the caret around it. */
export function noteTraceDeletion(detail: string): void {
   if (isPerfTraceEnabled()) console.log(`[typst-perf] deletion: ${detail}`)
}

/** Notes one piece of main thread work named `name` that took `durationMs`, for the `spans` of the next line. Callers
 *  check isPerfTraceEnabled before timing anything. */
export function noteTraceSpan(name: string, durationMs: number): void {
   const span = spans.get(name)
   if (span === undefined) spans.set(name, { maxMs: durationMs, count: 1 })
   else spans.set(name, { maxMs: Math.max(span.maxMs, durationMs), count: span.count + 1 })
}

/** The `spans` part of a line, '' when none were noted; clears them. */
function takeSpans(): string {
   if (spans.size === 0) return ''
   const parts = [...spans].map(([name, span]) => `${name} ${span.maxMs.toFixed(1)} x${span.count}`)
   spans.clear()
   return ` | spans ${parts.join(' | ')}`
}

/** Sets the page whose swap closes the trace, or null for the first page in view. */
export function setTracePage(index: number | null): void {
   tracePage = index
}

// ##########
// # RECORD #
// ##########

/** Runs `callback` in the first task after the next animation frame: the frame carrying the current DOM has been
 *  handed to the compositor by then, and no later frame is counted. Returns a cancel. */
export function afterNextPaint(callback: () => void): () => void {
   let isCancelled = false
   const frame = requestAnimationFrame(() => {
      inNextTask(() => {
         if (!isCancelled) callback()
      })
   })
   return () => {
      isCancelled = true
      cancelAnimationFrame(frame)
   }
}

/** Opens the trace of a compile just applied, replacing one still waiting for its image. */
export function beginCompileTrace(applied: AppliedCompileTrace): PendingCompileTrace {
   pendingTrace = { applied, requestedAtByUrl: new Map() }
   return pendingTrace
}

/** A page in or near view started loading the newest image of the applied compile, named by its page image URL
 *  (pageImage.ts), whether it fetches it or takes the one that came with the compile. */
export function notePageImageRequested(url: string): void {
   if (pendingTrace !== null && !pendingTrace.requestedAtByUrl.has(url)) pendingTrace.requestedAtByUrl.set(url, nowMs())
}

/** A page image that a newer one for the same page made stale was dropped without being shown. The count
 *  is logged with the next sample and starts over. */
export function noteStalePageImageSkipped(): void {
   staleImagesSkipped += 1
}

/** A page in or near view swapped in its newest image, requested under the open trace: the first one closes the
 *  image segments, or with a trace page set, only that page's swap does. `cameWithCompile` when the image's bytes
 *  came in the compile's response rather than through its URL. */
export function notePageImageShown(pageIndex: number, url: string, cameWithCompile: boolean): void {
   const trace = pendingTrace
   const requestedAtMs = trace?.requestedAtByUrl.get(url)
   if (trace === null || requestedAtMs === undefined) return
   if (tracePage !== null && pageIndex !== tracePage) return
   pendingTrace = null
   const imageSwappedAtMs = nowMs()
   const imageBytesAtMs = cameWithCompile ? trace.applied.appliedAtMs : responseEndOf(url, requestedAtMs)
   afterNextPaint(() => recordCompileSample({ ...trace.applied, imageBytesAtMs, imageSwappedAtMs, paintedAtMs: nowMs() }))
}

/** Closes a trace at the paint of its own result when no page in view started loading a new image by then. */
export function finishTraceWithoutImage(trace: PendingCompileTrace): void {
   if (pendingTrace !== trace || trace.requestedAtByUrl.size > 0) return
   pendingTrace = null
   recordCompileSample({ ...trace.applied, imageBytesAtMs: null, imageSwappedAtMs: null, paintedAtMs: nowMs() })
}

/** Logs one sample and, every SUMMARY_EVERY samples, the rolling p50 / p95 table. */
export function recordCompileSample(sample: CompileTraceSample): void {
   const durations = segmentDurations(sample)
   recentSamples.push(durations)
   if (recentSamples.length > WINDOW_SIZE) recentSamples.shift()
   sampleCount += 1

   const line = SEGMENTS.map(segment => `${segment} ${formatMs(durations[segment])}`).join(' | ')
   const split = IPC_SPLIT_SEGMENTS.map(segment => `${segment} ${formatMs(durations[segment])}`).join(' | ')
   console.log(`[typst-perf] ${line} ms | bytes ${formatBytes(sample.requestBytes)} / ${formatBytes(sample.responseBytes)} | skipped ${staleImagesSkipped} | ${split} ms${takeSpans()}`)
   staleImagesSkipped = 0

   if (sampleCount % SUMMARY_EVERY === 0) {
      console.log(`[typst-perf] last ${recentSamples.length} samples (ms)`)
      console.table(summarizeSegments(recentSamples).map(({ segment, p50, p95 }) => ({
         segment, p50: formatMs(p50), p95: formatMs(p95),
      })))
   }
}

// ###############
// # LONG FRAMES #
// ###############

/** One script of a long frame: its time, what ran it, and where its code lives (the file name, without the
 *  path or the query). */
function describeScript(script: LongFrameScript): string {
   const file = script.sourceURL.split(/[?#]/)[0].split('/').pop() ?? ''
   const source = file === '' ? '' : ` ${file}:${script.sourceCharPosition}`
   const name = script.sourceFunctionName === '' ? '' : ` ${script.sourceFunctionName}`
   return `${script.duration.toFixed(1)} ms ${script.invokerType} ${script.invoker}${name}${source}`
}

/** The console line of a long animation frame: its duration, how long it blocked input, its rendering and layout
 *  time, and its slowest scripts first. */
export function describeLongFrame(entry: LongFrameEntry): string {
   const endMs = entry.startTime + entry.duration
   const renderMs = entry.renderStart > 0 ? endMs - entry.renderStart : 0
   const layoutMs = entry.styleAndLayoutStart > 0 ? endMs - entry.styleAndLayoutStart : 0
   const scripts = [...entry.scripts]
      .sort((left, right) => right.duration - left.duration)
      .slice(0, LONG_FRAME_TOP_SCRIPTS)
      .map(describeScript)
   const head = `[typst-perf] long frame ${entry.duration.toFixed(1)} ms (blocking ${entry.blockingDuration.toFixed(1)}, `
      + `render ${renderMs.toFixed(1)}, layout ${layoutMs.toFixed(1)})`
   return scripts.length === 0 ? head : `${head} | ${scripts.join(' | ')}`
}

/** Empties the Resource Timing buffer whenever it fills, once per session, so the page images of a long typing run
 *  keep their entries. */
export function clearResourceTimingsWhenFull(): void {
   if (isClearingResourceTimings || typeof performance === 'undefined' || typeof performance.addEventListener !== 'function') return
   isClearingResourceTimings = true
   performance.addEventListener('resourcetimingbufferfull', () => performance.clearResourceTimings())
}

/** Starts logging the long animation frames, once per session. Does nothing where the browser does not report
 *  them. */
export function observeLongFrames(): void {
   if (longFrameObserver !== null || typeof PerformanceObserver === 'undefined') return
   if (!(PerformanceObserver.supportedEntryTypes ?? []).includes(LONG_FRAME_ENTRY_TYPE)) return
   longFrameObserver = new PerformanceObserver(list => {
      if (!isPerfTraceEnabled()) return
      for (const entry of list.getEntries()) console.log(describeLongFrame(entry as unknown as LongFrameEntry))
   })
   longFrameObserver.observe({ type: LONG_FRAME_ENTRY_TYPE, buffered: false })
}
