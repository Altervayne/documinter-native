/*
 * The typing spike's on-screen log, for a webview whose devtools will not open. While the spike's switch is on, every
 * `[typst-perf]` and `[typing-spike]` console line, and the table logged right after one, is also kept here (the last
 * MAX_LINES), for the spike panel to show and copy. The console still gets every line.
 */

const MAX_LINES = 400
const PREFIXES = ['[typst-perf]', '[typing-spike]']

let lines: readonly string[] = []
const listeners = new Set<() => void>()
let isInstalled = false
// A table is kept only when it follows a kept line (the perf summary, the burst samples).
let isTableKept = false

function push(added: readonly string[]): void {
   lines = [...lines, ...added].slice(-MAX_LINES)
   for (const listener of listeners) listener()
}

function tableRows(data: unknown): string[] {
   if (data === null || typeof data !== 'object') return [`  ${String(data)}`]
   return Object.values(data).map(row => {
      if (row === null || typeof row !== 'object') return `  ${String(row)}`
      return `  ${Object.entries(row).map(([key, value]) => `${key} ${String(value)}`).join(' | ')}`
   })
}

/** Starts copying the spike's console lines into the log. Called once, only while the switch is on. */
export function installSpikeLogCapture(): void {
   if (isInstalled) return
   isInstalled = true
   const log = console.log.bind(console)
   const table = console.table.bind(console)
   console.log = (...parts: unknown[]) => {
      log(...parts)
      const first = parts[0]
      isTableKept = typeof first === 'string' && PREFIXES.some(prefix => first.startsWith(prefix))
      if (isTableKept) push([parts.map(String).join(' ')])
   }
   console.table = (data: unknown, columns?: string[]) => {
      table(data, columns)
      if (isTableKept) push(tableRows(data))
      isTableKept = false
   }
}

export function spikeLogLines(): readonly string[] {
   return lines
}

export function subscribeSpikeLog(listener: () => void): () => void {
   listeners.add(listener)
   return () => { listeners.delete(listener) }
}

export function clearSpikeLog(): void {
   lines = []
   for (const listener of listeners) listener()
}
