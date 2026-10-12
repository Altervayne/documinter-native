/*
 * The error log file's line format and the sink that writes it. Each line is one entry as JSON; an entry
 * counted again is written again under the same id, and the newest line per id wins on read (the native
 * side compacts the file then). Writes are batched behind a short debounce so a burst of repeats costs one
 * call, and a failed write goes to the console only: the log never reports its own failures.
 */

// -- Utils Imports --
import { sanitizeErrorContext } from './errorContext'

// -- Type Imports --
import type { ErrorEntry, ErrorKind, ErrorSource } from './errorEntry'
import type { ErrorSink } from './errorChannel'

// ####################
// # LINES            #
// ####################

const KINDS: readonly ErrorKind[] = ['failure', 'degraded']
const SOURCES: readonly ErrorSource[] = ['frontend', 'native', 'rust-panic', 'render', 'unhandled-rejection', 'window-error']

/** One entry as its log line. Only the entry's own fields are written, so nothing else can ride along. */
export function serializeEntry(entry: ErrorEntry): string {
   const line: ErrorEntry = {
      id:               entry.id,
      sessionId:        entry.sessionId,
      operation:        entry.operation,
      kind:             entry.kind,
      source:           entry.source,
      name:             entry.name,
      message:          entry.message,
      causes:           entry.causes,
      stack:            entry.stack,
      componentStack:   entry.componentStack,
      shown:            entry.shown,
      context:          sanitizeErrorContext(entry.context),
      firstSeen:        entry.firstSeen,
      lastSeen:         entry.lastSeen,
      utcOffsetMinutes: entry.utcOffsetMinutes,
      count:            entry.count,
      appVersion:       entry.appVersion,
      appBuild:         entry.appBuild,
      appTarget:        entry.appTarget,
      platform:         entry.platform,
      language:         entry.language,
   }
   return JSON.stringify(line)
}

function text(value: unknown): string | undefined {
   return typeof value === 'string' ? value : undefined
}

function finite(value: unknown): number | undefined {
   return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

function textList(value: unknown): string[] | undefined {
   return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : undefined
}

/** The entry a log line holds, or null for a line that is not one (torn, foreign, or from a broken write). */
export function parseEntryLine(line: string): ErrorEntry | null {
   let raw: unknown
   try {
      raw = JSON.parse(line)
   } catch {
      return null
   }
   if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null
   const record = raw as Record<string, unknown>
   const id = text(record.id)
   const operation = text(record.operation)
   const message = text(record.message)
   const lastSeen = finite(record.lastSeen)
   if (id === undefined || operation === undefined || message === undefined || lastSeen === undefined) return null
   const kind = KINDS.find(candidate => candidate === record.kind) ?? 'failure'
   const source = SOURCES.find(candidate => candidate === record.source) ?? 'frontend'
   return {
      id,
      sessionId:        text(record.sessionId) ?? '',
      operation,
      kind,
      source,
      name:             text(record.name) ?? 'Error',
      message,
      causes:           textList(record.causes) ?? [],
      stack:            text(record.stack),
      componentStack:   textList(record.componentStack),
      shown:            text(record.shown),
      context:          sanitizeErrorContext(record.context),
      firstSeen:        finite(record.firstSeen) ?? lastSeen,
      lastSeen,
      utcOffsetMinutes: finite(record.utcOffsetMinutes) ?? 0,
      count:            Math.max(1, Math.floor(finite(record.count) ?? 1)),
      appVersion:       text(record.appVersion) ?? 'unknown',
      appBuild:         text(record.appBuild) || undefined,
      appTarget:        record.appTarget === 'web' ? 'web' : 'desktop',
      platform:         text(record.platform) ?? '',
      language:         text(record.language) ?? '',
   }
}

/** The entries of a log's lines, the newest line per id, in the order of their newest line. */
export function parseLogLines(lines: readonly string[]): ErrorEntry[] {
   const byId = new Map<string, ErrorEntry>()
   for (const line of lines) {
      const entry = parseEntryLine(line)
      if (entry === null) continue
      byId.delete(entry.id)
      byId.set(entry.id, entry)
   }
   return [...byId.values()]
}

// ####################
// # FILE SINK        #
// ####################

export const LOG_WRITE_DEBOUNCE_MS = 400

export interface ErrorLogFileSinkOptions {
   /** Appends lines to the log file. */
   append:       (lines: string[]) => Promise<void>
   /** Empties the log file. */
   clearFile:    () => Promise<void>
   debounceMs?:  number
   setTimer?:    (callback: () => void, delayMs: number) => unknown
   clearTimer?:  (handle: unknown) => void
}

export interface ErrorLogFileSink extends ErrorSink {
   /** Writes the pending entries now. */
   flush(): Promise<void>
}

/** A sink that writes each new or updated entry to the log file, batched. */
export function createErrorLogFileSink(options: ErrorLogFileSinkOptions): ErrorLogFileSink {
   const debounceMs = options.debounceMs ?? LOG_WRITE_DEBOUNCE_MS
   const setTimer = options.setTimer ?? ((callback, delayMs) => setTimeout(callback, delayMs))
   const clearTimer = options.clearTimer ?? (handle => clearTimeout(handle as ReturnType<typeof setTimeout>))
   // Only the latest state of each entry is worth writing.
   const pending = new Map<string, ErrorEntry>()
   let timer: unknown = null

   async function flush(): Promise<void> {
      if (timer !== null) {
         clearTimer(timer)
         timer = null
      }
      if (pending.size === 0) return
      const lines = [...pending.values()].map(serializeEntry)
      pending.clear()
      try {
         await options.append(lines)
      } catch (failure) {
         console.error('Could not write the error log', failure)
      }
   }

   return {
      receive(entry) {
         pending.set(entry.id, entry)
         if (timer === null) timer = setTimer(() => { timer = null; void flush() }, debounceMs)
      },
      clear() {
         pending.clear()
         if (timer !== null) {
            clearTimer(timer)
            timer = null
         }
         options.clearFile().catch(failure => console.error('Could not clear the error log', failure))
      },
      flush,
   }
}
