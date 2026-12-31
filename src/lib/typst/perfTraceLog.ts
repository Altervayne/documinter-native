/*
 * The perf trace's on-screen side, for an optimized build whose webview devtools will not open. Ctrl+Alt+Shift+T turns
 * the trace (perfTrace.ts) on or off and reloads. While it is on, every `[typst-perf]` console line, and the table
 * logged right after one, is also kept here (the last MAX_LINES) for the trace panel to show and copy. The console
 * still gets every line. The panel hears of new lines at most once per NOTIFY_EVERY_MS, from a timer of its own, so
 * a line logged in a key's task or a landing's frame never renders the panel there.
 */

// -- Utils Imports --
import { isPerfTraceEnabled, setPerfTraceEnabled } from './perfTrace'

// #############
// # CONSTANTS #
// #############

const MAX_LINES = 400
const PREFIX = '[typst-perf]'
const NOTIFY_EVERY_MS = 500

// #########
// # STATE #
// #########

let lines: readonly string[] = []
const listeners = new Set<() => void>()
let isInstalled = false
// A table is kept only when it follows a kept line (the periodic summary).
let isTableKept = false
let notifyTimer: ReturnType<typeof setTimeout> | null = null

// ###########
// # HELPERS #
// ###########

function notifyListeners(): void {
   for (const listener of listeners) listener()
}

function push(added: readonly string[]): void {
   lines = [...lines, ...added].slice(-MAX_LINES)
   if (notifyTimer !== null || listeners.size === 0) return
   notifyTimer = setTimeout(() => {
      notifyTimer = null
      notifyListeners()
   }, NOTIFY_EVERY_MS)
}

function tableRows(data: unknown): string[] {
   if (data === null || typeof data !== 'object') return [`  ${String(data)}`]
   return Object.values(data).map(row => {
      if (row === null || typeof row !== 'object') return `  ${String(row)}`
      return `  ${Object.entries(row).map(([key, value]) => `${key} ${String(value)}`).join(' | ')}`
   })
}

// ##############
// # PUBLIC API #
// ##############

/** Listens for Ctrl+Alt+Shift+T, which turns the perf trace on or off and then reloads. */
export function installPerfTraceChord(reload: () => void = () => window.location.reload()): void {
   window.addEventListener('keydown', event => {
      if (event.code !== 'KeyT' || !event.ctrlKey || !event.altKey || !event.shiftKey) return
      event.preventDefault()
      event.stopPropagation()
      if (setPerfTraceEnabled(!isPerfTraceEnabled())) reload()
   }, { capture: true })
}

/** Starts copying the trace's console lines into the log. Called once, while the trace is on. */
export function installPerfTraceLogCapture(): void {
   if (isInstalled) return
   isInstalled = true
   const log = console.log.bind(console)
   const table = console.table.bind(console)
   console.log = (...parts: unknown[]) => {
      log(...parts)
      const first = parts[0]
      isTableKept = typeof first === 'string' && first.startsWith(PREFIX)
      if (isTableKept) push([parts.map(String).join(' ')])
   }
   console.table = (data: unknown, columns?: string[]) => {
      table(data, columns)
      if (isTableKept) push(tableRows(data))
      isTableKept = false
   }
}

export function perfTraceLogLines(): readonly string[] {
   return lines
}

export function subscribePerfTraceLog(listener: () => void): () => void {
   listeners.add(listener)
   return () => { listeners.delete(listener) }
}

export function clearPerfTraceLog(): void {
   lines = []
   notifyListeners()
}
