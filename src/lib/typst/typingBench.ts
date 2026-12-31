/*
 * Developer bench for typing on the page: a scripted burst typed through the page's real text input, and a table of
 * what it cost. Off unless localStorage `documinter-typst-typing-bench` is '1' (turned from the perf trace panel);
 * with it off nothing here runs, listens or wraps anything.
 *
 * A run types TYPED_TEXT over and over at KEYS_PER_SECOND for BURST_SECONDS, a keydown, a cancelable `beforeinput`
 * and a keyup per character on the focused input, so the echo, the caret store, the commit and the compile run as
 * they do for a person's key. The caret must already stand in a paragraph on the page. While it runs the console is
 * tapped for the perf trace's own lines (the trace must be on), and each is filed under its metric:
 *   key to echo         the echo's `shown X ms after the key`
 *   key task            the input handler's whole task, timed around the dispatch here
 *   hand-over           the `key handover` span: the render of the keys typed, after a paint
 *   key to true pixels  the compile line's `total`: the earliest key a compile served to the paint of its page
 *   long frame          every `long frame` line
 * The stall is how many keys the page trails by at a landing: the wait of the compile's earliest key, over the key
 * interval, rounded up. It is an upper bound (the compile served the keys up to its request), and landings in the
 * first DROPPED_SECONDS are not counted. After the burst a `[typst-perf] bench` header, the table and a summary line
 * are logged, so the trace panel keeps them. The same module saves a fixture as a `.mint` file, to open it in the app.
 */

// -- Utils Imports --
import { saveTextFile } from '../platform/fileTransfer'
import { buildMintFile, serializeMint } from '../filesystem/mintFile'
import { HAS_DEVELOPER_TOOLS } from '../developerTools'
import { echoMode } from './echo/echoSwitch'
import { isPerfTraceEnabled, nowMs, percentile } from './perfTrace'

// -- Type Imports --
import type { TypingFixtureName } from './typingFixtures'

// #########
// # TYPES #
// #########

export const BENCH_METRICS = ['key to echo', 'key task', 'hand-over', 'key to true pixels', 'long frame'] as const

export type BenchMetric = typeof BENCH_METRICS[number]

/** What a run collected: the values of each metric, and the wait of each landing with when it painted. */
export interface BenchSamples {
   metrics:  Record<BenchMetric, number[]>
   landings: { atMs: number; waitMs: number }[]
   sent:     number
   unhandled: number
}

export interface BenchRow {
   metric: BenchMetric
   count:  number
   p50:    number | null
   p95:    number | null
   max:    number | null
}

// #############
// # CONSTANTS #
// #############

const STORAGE_KEY = 'documinter-typst-typing-bench'
const PREFIX = '[typst-perf] bench'

export const KEYS_PER_SECOND = 10
export const BURST_SECONDS = 30
export const DROPPED_SECONDS = 1
/** One 60 Hz frame: the bar for a letter on the page. */
export const FRAME_BUDGET_MS = 1000 / 60
/** The stall bar: the page may trail by at most this many keys. */
export const STALL_LIMIT_KEYS = 2

const KEY_INTERVAL_MS = 1000 / KEYS_PER_SECOND
const SETTLE_MS = 2000
const TYPED_TEXT = 'Voilà, j\'ai été invité à l\'hôtel de la Côte. '
const INPUT_SELECTOR = '[data-typst-text-input]'

const ECHO_PATTERN = /^\[typst-perf\] echo shown ([\d.]+) ms after the key/
const HANDOVER_PATTERN = /key handover ([\d.]+) x\d+/
const TOTAL_PATTERN = /\| total ([\d.]+) ms/
const LONG_FRAME_PATTERN = /^\[typst-perf\] long frame ([\d.]+) ms/
const COMPILE_PATTERN = /^\[typst-perf\] react /

// #########
// # STATE #
// #########

let isRunning = false
let isStopRequested = false

// ###########
// # HELPERS #
// ###########

/** Whether the bench is on. Storage can be blocked, which reads as off. */
export function isTypingBenchEnabled(): boolean {
   if (!HAS_DEVELOPER_TOOLS) return false
   try {
      return typeof localStorage !== 'undefined' && localStorage.getItem(STORAGE_KEY) === '1'
   } catch {
      return false
   }
}

/** Turns the bench on or off; false when storage is blocked and nothing changed. */
export function setTypingBenchEnabled(enabled: boolean): boolean {
   try {
      if (enabled) localStorage.setItem(STORAGE_KEY, '1')
      else localStorage.removeItem(STORAGE_KEY)
      return true
   } catch {
      return false
   }
}

export function emptyBenchSamples(): BenchSamples {
   return {
      metrics:   { 'key to echo': [], 'key task': [], 'hand-over': [], 'key to true pixels': [], 'long frame': [] },
      landings:  [],
      sent:      0,
      unhandled: 0,
   }
}

/** Files one console line under its metric, when it is one the bench reads. `atMs` is when it was logged, counted
 *  from the burst's start. */
export function noteBenchLine(samples: BenchSamples, line: string, atMs: number): void {
   const echo = ECHO_PATTERN.exec(line)
   if (echo !== null) {
      samples.metrics['key to echo'].push(Number(echo[1]))
      return
   }
   const longFrame = LONG_FRAME_PATTERN.exec(line)
   if (longFrame !== null) {
      samples.metrics['long frame'].push(Number(longFrame[1]))
      return
   }
   if (!COMPILE_PATTERN.test(line)) return
   const total = TOTAL_PATTERN.exec(line)
   if (total !== null) {
      samples.metrics['key to true pixels'].push(Number(total[1]))
      samples.landings.push({ atMs, waitMs: Number(total[1]) })
   }
   const handover = HANDOVER_PATTERN.exec(line)
   if (handover !== null) samples.metrics['hand-over'].push(Number(handover[1]))
}

/** p50, p95 and the largest value of each metric, in the order of BENCH_METRICS. */
export function benchRows(samples: BenchSamples): BenchRow[] {
   return BENCH_METRICS.map(metric => {
      const values = samples.metrics[metric]
      return { metric, count: values.length, p50: percentile(values, 50), p95: percentile(values, 95), max: values.length === 0 ? null : Math.max(...values) }
   })
}

/** The most keys the page trailed by at a landing after the first DROPPED_SECONDS, 0 when none landed. */
export function stallMaxKeys(samples: BenchSamples, keyIntervalMs: number = KEY_INTERVAL_MS): number {
   const counted = samples.landings.filter(landing => landing.atMs >= DROPPED_SECONDS * 1000)
   return counted.reduce((most, landing) => Math.max(most, Math.ceil(landing.waitMs / keyIntervalMs)), 0)
}

function formatMs(value: number | null): string {
   return value === null ? '-' : value.toFixed(1)
}

function waitMs(durationMs: number): Promise<void> {
   return new Promise(resolve => setTimeout(resolve, Math.max(0, durationMs)))
}

/** Types one character as the input receives a key: keydown, the cancelable beforeinput the handler turns into a
 *  splice (timed here as the key task), keyup. */
function typeCharacter(input: HTMLElement, character: string, samples: BenchSamples): void {
   input.dispatchEvent(new KeyboardEvent('keydown', { key: character, bubbles: true, cancelable: true }))
   const startedAtMs = nowMs()
   const isHandled = !input.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', data: character, bubbles: true, cancelable: true }))
   samples.metrics['key task'].push(nowMs() - startedAtMs)
   input.dispatchEvent(new KeyboardEvent('keyup', { key: character, bubbles: true, cancelable: true }))
   samples.sent += 1
   if (!isHandled) samples.unhandled += 1
}

function logResult(samples: BenchSamples): void {
   const rows = benchRows(samples)
   const stall = stallMaxKeys(samples)
   const echoP95 = rows[0].p95
   console.log(`${PREFIX} ${KEYS_PER_SECOND} keys per second for ${BURST_SECONDS} s | echo ${echoMode()} | keys sent ${samples.sent}, unhandled ${samples.unhandled}`)
   console.table(rows.map(row => ({ metric: row.metric, n: row.count, p50: formatMs(row.p50), p95: formatMs(row.p95), max: formatMs(row.max) })))
   const echoVerdict = echoP95 === null ? 'no echo samples' : echoP95 <= FRAME_BUDGET_MS ? 'pass' : 'FAIL'
   const stallVerdict = stall <= STALL_LIMIT_KEYS ? 'pass' : 'FAIL'
   console.log(`${PREFIX} stall max ${stall} keys (limit ${STALL_LIMIT_KEYS}) ${stallVerdict} | key to echo p95 against ${FRAME_BUDGET_MS.toFixed(1)} ms ${echoVerdict}`)
}

// ##############
// # PUBLIC API #
// ##############

/** Asks a run in progress to end after the key it is on. */
export function stopTypingBench(): void {
   isStopRequested = true
}

export function isTypingBenchRunning(): boolean {
   return isRunning
}

/** Runs the burst and logs the table; null, with a note logged, when the bench is off, one is already running, the
 *  trace is off, or no text input has the focus. */
export async function runTypingBench(): Promise<BenchSamples | null> {
   if (!isTypingBenchEnabled() || isRunning) return null
   if (!isPerfTraceEnabled()) {
      console.log(`${PREFIX}: turn the perf trace on first (Ctrl+Alt+Shift+T)`)
      return null
   }
   const input = document.querySelector<HTMLElement>(INPUT_SELECTOR)
   if (input === null || input.ownerDocument.activeElement !== input) {
      console.log(`${PREFIX}: click into a paragraph on the page first`)
      return null
   }
   isRunning = true
   isStopRequested = false
   const samples = emptyBenchSamples()
   const startedAtMs = nowMs()
   const log = console.log
   console.log = (...parts: unknown[]) => {
      log(...parts)
      if (typeof parts[0] === 'string') noteBenchLine(samples, parts.map(String).join(' '), nowMs() - startedAtMs)
   }
   try {
      const total = KEYS_PER_SECOND * BURST_SECONDS
      for (let index = 0; index < total && !isStopRequested; index += 1) {
         await waitMs(startedAtMs + index * KEY_INTERVAL_MS - nowMs())
         if (input.ownerDocument.activeElement !== input) break
         typeCharacter(input, TYPED_TEXT[index % TYPED_TEXT.length], samples)
      }
      await waitMs(SETTLE_MS)
   } finally {
      console.log = log
      isRunning = false
   }
   logResult(samples)
   return samples
}

/** Saves a typing fixture as a `.mint` file to open in the app; nothing happens with the bench off. */
export async function saveBenchFixture(name: TypingFixtureName): Promise<void> {
   if (!isTypingBenchEnabled()) return
   const { typingFixture } = await import('./typingFixtures')
   const { document, envelope } = typingFixture(name)
   const now = new Date().toISOString()
   const file = buildMintFile({
      kind: 'typst', typst: document, id: crypto.randomUUID(), meta: { title: envelope.title, fields: [] },
      docTheme: envelope.docTheme, docAccent: envelope.docAccent, createdAt: now, updatedAt: now,
   })
   await saveTextFile({ suggestedName: `${name}.mint`, contents: serializeMint(file), filters: [{ name: 'Documinter', extensions: ['mint'] }] })
}
