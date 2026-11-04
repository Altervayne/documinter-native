/*
 * Developer latency trace for the live Typst render, from an edit to the painted page. Off unless
 * localStorage `documinter-typst-perf` is '1'; it only ever writes to the console. Each sample logs one line,
 * and every SUMMARY_EVERY samples a table of p50 / p95 per segment over the recent window.
 *
 * Segments, in order:
 *   react   edit origin (the commit, or the input event) -> the compile hook sees the edit: the App render
 *   wait    edit seen by the hook -> native invoke starts, minus emit (queueing behind a running compile, promotion,
 *           asset registration, the bundle's coalescing key)
 *   emit    emitting the Typst sources, summed over the quarantine passes of one compile
 *   ipc     invoke round trip minus the Rust compile, hashing and region walk (serialization and transfer)
 *   compile Rust typst::compile
 *   render  Rust page hashing (the page images are rasterized later, on request)
 *   regions Rust node box walk
 *   image   result applied -> the first page in or near view that needed a new image has fetched, decoded and
 *           swapped it in: the PNG render in Rust, its transfer and its decode. '-' when no page in view changed.
 *   paint   image swapped in (or, with no image, result applied) -> the second animation frame after it
 *   total   edit origin -> painted
 * The edit is the earliest one the compile serves, so keystrokes folded into a later compile count in full. A
 * compile superseded before its image lands logs nothing: the next one takes over the trace. The image segment
 * closes on the page set with `setTracePage` when there is one, else on the first page in view.
 *
 * To read it in a release build: run `localStorage.setItem('documinter-typst-perf', '1')` in the webview console,
 * reload, and type in a Typst document; every compile logs a `[typst-perf]` line.
 */

// #############
// # CONSTANTS #
// #############

const STORAGE_KEY = 'documinter-typst-perf'
const SUMMARY_EVERY = 20
const WINDOW_SIZE = 200

const SEGMENTS = ['react', 'wait', 'emit', 'ipc', 'compile', 'render', 'regions', 'image', 'paint', 'total'] as const

// #########
// # TYPES #
// #########

type Segment = typeof SEGMENTS[number]

/** The raw timestamps (performance.now() milliseconds) and Rust durations for one compile. */
export interface CompileTraceSample {
   /** When the edit began: the commit, or the input event that caused it. Never later than `editSeenAtMs`. */
   editOriginAtMs:    number
   editSeenAtMs:      number
   invokeStartedAtMs: number | null
   /** Time spent emitting the sources for this compile, or null when it was not measured. */
   emitMs:            number | null
   rustCompileMs:     number | null
   rustRenderMs:      number | null
   rustRegionsMs:     number | null
   appliedAtMs:       number
   /** When the first page in view swapped in its new image, or null when no page in view needed one. */
   imageSwappedAtMs:  number | null
   paintedAtMs:       number
}

/** A compile just applied, still waiting for its page image and its paint. */
export type AppliedCompileTrace = Omit<CompileTraceSample, 'imageSwappedAtMs' | 'paintedAtMs'>

/** The open trace: the compile it measures, and how many pages in view started loading its images. */
export interface PendingCompileTrace {
   applied:           AppliedCompileTrace
   imageLoadsStarted: number
}

export type SegmentDurations = Record<Segment, number | null>

export interface SegmentSummary {
   segment: Segment
   p50:     number | null
   p95:     number | null
}

// #########
// # STATE #
// #########

const recentSamples: SegmentDurations[] = []
let sampleCount = 0
let pendingTrace: PendingCompileTrace | null = null
let editOriginAtMs: number | null = null
let tracePage: number | null = null

// ###########
// # HELPERS #
// ###########

export function nowMs(): number {
   return typeof performance !== 'undefined' ? performance.now() : Date.now()
}

/** Whether the trace is on. Storage can be blocked (private mode, a sandboxed frame), which reads as off. */
export function isPerfTraceEnabled(): boolean {
   try {
      return typeof localStorage !== 'undefined' && localStorage.getItem(STORAGE_KEY) === '1'
   } catch {
      // No storage, no trace.
      return false
   }
}

/** Splits a sample into its segments. A segment whose inputs are missing (an off-desktop result carries no
 *  Rust timings, a coalesced compile may have no invoke start) is null rather than a misleading number. */
export function segmentDurations(sample: CompileTraceSample): SegmentDurations {
   const {
      editOriginAtMs, editSeenAtMs, invokeStartedAtMs, emitMs, rustCompileMs, rustRenderMs, rustRegionsMs, appliedAtMs,
      imageSwappedAtMs, paintedAtMs,
   } = sample
   const hasRust = rustCompileMs !== null && rustRenderMs !== null
   return {
      react:   editSeenAtMs - editOriginAtMs,
      wait:    invokeStartedAtMs !== null ? invokeStartedAtMs - editSeenAtMs - (emitMs ?? 0) : null,
      emit:    emitMs,
      ipc:     invokeStartedAtMs !== null && hasRust
         ? appliedAtMs - invokeStartedAtMs - rustCompileMs - rustRenderMs - (rustRegionsMs ?? 0)
         : null,
      compile: rustCompileMs,
      render:  rustRenderMs,
      regions: rustRegionsMs,
      image:   imageSwappedAtMs !== null ? imageSwappedAtMs - appliedAtMs : null,
      paint:   paintedAtMs - (imageSwappedAtMs ?? appliedAtMs),
      total:   paintedAtMs - editOriginAtMs,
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
   return SEGMENTS.map(segment => {
      const values = samples
         .map(sample => sample[segment])
         .filter((value): value is number => value !== null)
      return { segment, p50: percentile(values, 50), p95: percentile(values, 95) }
   })
}

function formatMs(value: number | null): string {
   return value === null ? '-' : value.toFixed(1)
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

/** Sets the page whose swap closes the trace, or null for the first page in view. */
export function setTracePage(index: number | null): void {
   tracePage = index
}

// ##########
// # RECORD #
// ##########

/** Runs `callback` on the second animation frame from now, by which point the frame carrying the current DOM
 *  has been presented. Returns a cancel. */
export function afterNextPaint(callback: () => void): () => void {
   let secondFrame = 0
   const firstFrame = requestAnimationFrame(() => {
      secondFrame = requestAnimationFrame(callback)
   })
   return () => {
      cancelAnimationFrame(firstFrame)
      cancelAnimationFrame(secondFrame)
   }
}

/** Opens the trace of a compile just applied, replacing one still waiting for its image. */
export function beginCompileTrace(applied: AppliedCompileTrace): PendingCompileTrace {
   pendingTrace = { applied, imageLoadsStarted: 0 }
   return pendingTrace
}

/** A page in or near view started loading the newest image of the applied compile. */
export function notePageImageRequested(): void {
   if (pendingTrace !== null) pendingTrace.imageLoadsStarted += 1
}

/** A page in or near view swapped in its newest image: the first one closes the image segment, or with a
 *  trace page set, only that page's swap does. */
export function notePageImageShown(pageIndex: number): void {
   const trace = pendingTrace
   if (trace === null || trace.imageLoadsStarted === 0) return
   if (tracePage !== null && pageIndex !== tracePage) return
   pendingTrace = null
   const imageSwappedAtMs = nowMs()
   afterNextPaint(() => recordCompileSample({ ...trace.applied, imageSwappedAtMs, paintedAtMs: nowMs() }))
}

/** Closes a trace at the paint of its own result when no page in view started loading a new image by then. */
export function finishTraceWithoutImage(trace: PendingCompileTrace): void {
   if (pendingTrace !== trace || trace.imageLoadsStarted > 0) return
   pendingTrace = null
   recordCompileSample({ ...trace.applied, imageSwappedAtMs: null, paintedAtMs: nowMs() })
}

/** Logs one sample and, every SUMMARY_EVERY samples, the rolling p50 / p95 table. */
export function recordCompileSample(sample: CompileTraceSample): void {
   const durations = segmentDurations(sample)
   recentSamples.push(durations)
   if (recentSamples.length > WINDOW_SIZE) recentSamples.shift()
   sampleCount += 1

   const line = SEGMENTS.map(segment => `${segment} ${formatMs(durations[segment])}`).join(' | ')
   console.log(`[typst-perf] ${line} ms`)

   if (sampleCount % SUMMARY_EVERY === 0) {
      console.log(`[typst-perf] last ${recentSamples.length} samples (ms)`)
      console.table(summarizeSegments(recentSamples).map(({ segment, p50, p95 }) => ({
         segment, p50: formatMs(p50), p95: formatMs(p95),
      })))
   }
}
