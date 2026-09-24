/*
 * Developer latency trace for the live Typst render, from an edit to the painted page. Off unless
 * localStorage `documinter-typst-perf` is '1'; it only ever writes to the console. Each sample logs one line,
 * and every SUMMARY_EVERY samples a table of p50 / p95 per segment over the recent window.
 *
 * Segments, in order:
 *   wait    edit seen by the hook -> native invoke starts (queueing behind a running compile, plus emission)
 *   ipc     invoke round trip minus the Rust compile and render (serialization and transfer)
 *   compile Rust typst::compile
 *   render  Rust SVG rendering
 *   paint   result applied -> the second animation frame after the commit that shows it
 *   total   edit seen -> painted
 * The edit is the earliest one the compile serves, so keystrokes folded into a later compile count in full.
 */

// #############
// # CONSTANTS #
// #############

const STORAGE_KEY = 'documinter-typst-perf'
const SUMMARY_EVERY = 20
const WINDOW_SIZE = 200

const SEGMENTS = ['wait', 'ipc', 'compile', 'render', 'paint', 'total'] as const

// #########
// # TYPES #
// #########

type Segment = typeof SEGMENTS[number]

/** The raw timestamps (performance.now() milliseconds) and Rust durations for one compile. */
export interface CompileTraceSample {
   editSeenAtMs:      number
   invokeStartedAtMs: number | null
   rustCompileMs:     number | null
   rustRenderMs:      number | null
   appliedAtMs:       number
   paintedAtMs:       number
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
      return false
   }
}

/** Splits a sample into its segments. A segment whose inputs are missing (an off-desktop result carries no
 *  Rust timings, a coalesced compile may have no invoke start) is null rather than a misleading number. */
export function segmentDurations(sample: CompileTraceSample): SegmentDurations {
   const { editSeenAtMs, invokeStartedAtMs, rustCompileMs, rustRenderMs, appliedAtMs, paintedAtMs } = sample
   const hasRust = rustCompileMs !== null && rustRenderMs !== null
   return {
      wait:    invokeStartedAtMs !== null ? invokeStartedAtMs - editSeenAtMs : null,
      ipc:     invokeStartedAtMs !== null && hasRust ? appliedAtMs - invokeStartedAtMs - rustCompileMs - rustRenderMs : null,
      compile: rustCompileMs,
      render:  rustRenderMs,
      paint:   paintedAtMs - appliedAtMs,
      total:   paintedAtMs - editSeenAtMs,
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
// # RECORD #
// ##########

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
