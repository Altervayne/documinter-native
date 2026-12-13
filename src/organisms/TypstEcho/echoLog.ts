/*
 * The echo's trace lines, written to the console under the perf trace's prefix so the trace panel keeps them, and
 * only while the trace is on: one per echo drawn or held back, one per landing, and every tenth landing a summary of
 * the largest shift per class. Points are given with their CSS pixels at 100% zoom, where one point is 96/72 px.
 */

// -- Utils Imports --
import { isPerfTraceEnabled, percentile } from '../../lib/typst/perfTrace'

// -- Type Imports --
import type { EchoLanding } from '../../lib/typst/echo/echoPlan'

// #########
// # TYPES #
// #########

export interface LandedSample {
   classes:      string[]
   shows:        boolean
   latencyMs:    number | null
   landing:      EchoLanding
   changedShare: number | null
}

// #############
// # CONSTANTS #
// #############

const PREFIX = '[typst-perf] echo'

const PX_PER_PT = 96 / 72

const SUMMARY_EVERY = 10

// #########
// # STATE #
// #########

const samples: LandedSample[] = []

// ###########
// # HELPERS #
// ###########

export function points(value: number | null): string {
   return value === null ? 'n/a' : `${value.toFixed(2)} pt (${(value * PX_PER_PT).toFixed(2)} px)`
}

function logSummary(): void {
   const byClass = new Map<string, LandedSample[]>()
   for (const sample of samples) {
      const classes = [...sample.classes, ...(sample.landing.isRewrap ? ['rewrap'] : [])]
      for (const name of classes) byClass.set(name, [...(byClass.get(name) ?? []), sample])
   }
   const latencies = samples.flatMap(sample => (sample.latencyMs === null ? [] : [sample.latencyMs]))
   console.log(`${PREFIX} summary of ${samples.length}: key to echo p50 ${percentile(latencies, 50)?.toFixed(1) ?? 'n/a'} p95 ${percentile(latencies, 95)?.toFixed(1) ?? 'n/a'} ms`)
   for (const [name, list] of byClass) {
      const worst = Math.max(...list.map(sample => sample.landing.maxShiftPt))
      const changed = Math.max(0, ...list.flatMap(sample => (sample.changedShare === null ? [] : [sample.changedShare])))
      console.log(`${PREFIX}   ${name}: ${list.length} samples, worst shift ${points(worst)}, worst changed ${(changed * 100).toFixed(2)}%`)
   }
}

// ##############
// # PUBLIC API #
// ##############

export function logEchoLine(text: string): void {
   if (!isPerfTraceEnabled()) return
   console.log(`${PREFIX} ${text}`)
}

export function logLanding(sample: LandedSample): void {
   if (!isPerfTraceEnabled()) return
   const { landing } = sample
   const changed = sample.changedShare === null ? 'pixels unreadable' : `${(sample.changedShare * 100).toFixed(2)}% of the band changed`
   logEchoLine(
      `landed (${sample.shows ? 'shown' : 'held'}) | ${[...sample.classes, ...(landing.isRewrap ? ['rewrap'] : [])].join(', ')} | ` +
      `shift ${points(landing.maxShiftPt)} | before caret ${points(landing.beforeMovedPt)} | glyph ${points(landing.glyphErrorPt)} | ` +
      `true advance ${points(landing.trueAdvancePt)} | ${changed} | set ${landing.setting ?? 'unseen'}`,
   )
   samples.push(sample)
   if (samples.length % SUMMARY_EVERY === 0) logSummary()
}
