/*
 * The error channel: the one place an app failure is reported. It normalizes and scrubs what was thrown,
 * folds a repeat of the same failure into one entry with a count, keeps this session's entries in a ring
 * buffer, and hands each new or updated entry to its sinks (the log file, the toasts). Framework-free and
 * module-level, so `lib/` code can report and it outlives the per-Binder providers.
 *
 * The channel never throws, and a sink that fails, or reports while being fed, is never fed its own failure
 * back: that path ends in the console.
 */

// -- Utils Imports --
import { normalizeError } from './normalizeError'
import { sanitizeErrorContext } from './errorContext'
import { MAX_MESSAGE_LENGTH, MAX_STACK_LENGTH, capLength, sanitizeErrorText } from './sanitizeErrorText'
import { createEntryId, entryFingerprint } from './errorEntry'

// -- Type Imports --
import type { ErrorContext } from './errorContext'
import type { ErrorEntry, ErrorEnvironment, ErrorKind, ErrorSource } from './errorEntry'
import type { ErrorOperation } from './errorOperations'

// ####################
// # TYPES            #
// ####################

export interface ReportOptions {
   /** The words the writer saw for this failure, in the app language. */
   shown?:          string
   kind?:           ErrorKind
   /** How the failure was caught. A Rust panic recognized in the error itself wins over this. */
   source?:         ErrorSource
   /** React's component stack, for a render failure. */
   componentStack?: string
   /** An id already given to this failure elsewhere (the native panic hook), so both records name one entry. */
   id?:             string
   /** Repeats the failed operation. Only for an operation that is safe to run again (a save, an export, an
    *  open); handed to the sinks with the entry, never stored in it. */
   retry?:          () => void
}

/** This session's entries and the earlier sessions' from the log file, each newest first. */
export interface ErrorSnapshot {
   session: readonly ErrorEntry[]
   earlier: readonly ErrorEntry[]
}

/** What a sink may offer with an entry, beside the entry itself. */
export interface EntryActions {
   retry?: () => void
}

/** A consumer of reported entries. `repeated` is true when the entry is an earlier one counted again. */
export interface ErrorSink {
   receive(entry: ErrorEntry, repeated: boolean, actions: EntryActions): void
   clear?(): void
}

export interface ErrorChannelDependencies {
   sessionId:        string
   now:              () => number
   /** A number in [0, 1), for entry ids. */
   random:           () => number
   utcOffsetMinutes: (at: number) => number
   environment:      () => ErrorEnvironment
   capacity?:        number
}

export interface ErrorChannel {
   readonly sessionId: string
   report(operation: ErrorOperation, error: unknown, context?: ErrorContext, options?: ReportOptions): ErrorEntry
   getSnapshot(): ErrorSnapshot
   /** Calls `listener` after every change of the snapshot. Returns the unsubscribe. */
   subscribe(listener: () => void): () => void
   /** Feeds `sink` every new or updated entry from now on. Returns the removal. */
   addSink(sink: ErrorSink): () => void
   /** The user's home folder, shortened to `~` in every entry from now on. */
   setHomeDirectory(path: string | null): void
   /** Sets the entries of earlier sessions, read back from the log file. */
   loadEarlier(entries: readonly ErrorEntry[]): void
   /** Empties this session's buffer and the earlier entries, and asks each sink to clear. */
   clear(): void
}

export const SESSION_CAPACITY = 200

const ENTRY_ID_PATTERN = /^E-[0-9A-Z]{4,12}$/
const MAX_NAME_LENGTH = 200
const MAX_SHOWN_LENGTH = 500
const MAX_CAUSES = 10
const MAX_COMPONENT_NAMES = 30

// ####################
// # HELPERS          #
// ####################

/** Component names from React's component stack (`at Name (url)` or `in Name` lines), innermost first. */
export function parseComponentStack(componentStack: string | undefined): string[] | undefined {
   if (componentStack === undefined) return undefined
   const names = componentStack
      .split('\n')
      .map(line => line.trim().replace(/^(at|in)\s+/, '').replace(/\s+\(.*\)$/, '').trim())
      .filter(name => name !== '')
      .slice(0, MAX_COMPONENT_NAMES)
   return names.length === 0 ? undefined : names
}

function newestFirst(entries: readonly ErrorEntry[]): ErrorEntry[] {
   return [...entries].sort((first, second) => second.lastSeen - first.lastSeen)
}

// ####################
// # CHANNEL          #
// ####################

export function createErrorChannel(dependencies: ErrorChannelDependencies): ErrorChannel {
   const capacity = dependencies.capacity ?? SESSION_CAPACITY
   const listeners = new Set<() => void>()
   const sinks = new Set<ErrorSink>()
   let snapshot: ErrorSnapshot = { session: [], earlier: [] }
   let homeDirectory: string | null = null
   let dispatching = false

   function publish(next: ErrorSnapshot): void {
      snapshot = next
      for (const listener of listeners) {
         try {
            listener()
         } catch (failure) {
            console.error('An error log listener failed', failure)
         }
      }
   }

   function dispatch(entry: ErrorEntry, repeated: boolean, actions: EntryActions): void {
      dispatching = true
      try {
         for (const sink of sinks) {
            try {
               sink.receive(entry, repeated, actions)
            } catch (failure) {
               console.error('An error sink failed', failure)
            }
         }
      } finally {
         dispatching = false
      }
   }

   function scrub(text: string, limit: number): string {
      return sanitizeErrorText(text, homeDirectory, limit)
   }

   function buildEntry(
      operation: ErrorOperation,
      error: unknown,
      context: ErrorContext | undefined,
      options: ReportOptions,
      taken: ReadonlySet<string>,
   ): ErrorEntry {
      const normalized = normalizeError(error)
      const now = dependencies.now()
      const source = normalized.source === 'rust-panic' ? 'rust-panic' : options.source ?? normalized.source
      const requestedId = options.id !== undefined && ENTRY_ID_PATTERN.test(options.id) ? options.id : undefined
      const shown = options.shown === undefined ? undefined : scrub(options.shown, MAX_SHOWN_LENGTH)
      return {
         ...dependencies.environment(),
         id:               requestedId ?? createEntryId(dependencies.random, taken),
         sessionId:        dependencies.sessionId,
         operation,
         kind:             options.kind ?? 'failure',
         source,
         name:             capLength(normalized.name, MAX_NAME_LENGTH),
         message:          scrub(normalized.message, MAX_MESSAGE_LENGTH),
         causes:           normalized.causes.slice(0, MAX_CAUSES).map(cause => scrub(cause, MAX_MESSAGE_LENGTH)),
         stack:            normalized.stack === undefined ? undefined : scrub(normalized.stack, MAX_STACK_LENGTH),
         componentStack:   parseComponentStack(options.componentStack)?.map(name => scrub(name, MAX_NAME_LENGTH)),
         shown:            shown === '' ? undefined : shown,
         context:          sanitizeErrorContext(context),
         firstSeen:        now,
         lastSeen:         now,
         utcOffsetMinutes: dependencies.utcOffsetMinutes(now),
         count:            1,
      }
   }

   function report(
      operation: ErrorOperation,
      error: unknown,
      context?: ErrorContext,
      options: ReportOptions = {},
   ): ErrorEntry {
      try {
         const taken = new Set([...snapshot.session, ...snapshot.earlier].map(entry => entry.id))
         const fresh = buildEntry(operation, error, context, options, taken)

         // A sink reporting while it is being fed would feed itself: keep it out of the buffer.
         if (dispatching) {
            console.error('An error was reported from inside an error sink', operation, error)
            return fresh
         }

         const fingerprint = entryFingerprint(fresh)
         const existing = snapshot.session.find(entry => entryFingerprint(entry) === fingerprint)
         const entry: ErrorEntry = existing === undefined ? fresh : {
            ...existing,
            ...dependencies.environment(),
            context:          fresh.context,
            shown:            fresh.shown ?? existing.shown,
            lastSeen:         fresh.lastSeen,
            utcOffsetMinutes: fresh.utcOffsetMinutes,
            count:            existing.count + 1,
         }

         const others = snapshot.session.filter(held => held !== existing)
         publish({
            session: [entry, ...others].slice(0, capacity),
            earlier: snapshot.earlier.filter(held => held.id !== entry.id),
         })
         dispatch(entry, existing !== undefined, { retry: options.retry })
         return entry
      } catch (failure) {
         console.error('The error channel failed to report', operation, failure, error)
         const now = Date.now()
         return {
            ...dependencies.environment(),
            id: 'E-0000', sessionId: dependencies.sessionId, operation, kind: 'failure', source: 'frontend',
            name: 'Error', message: 'The error could not be recorded.', causes: [], context: {},
            firstSeen: now, lastSeen: now, utcOffsetMinutes: 0, count: 1,
         }
      }
   }

   function loadEarlier(entries: readonly ErrorEntry[]): void {
      const sessionIds = new Set(snapshot.session.map(entry => entry.id))
      const earlier = newestFirst(entries.filter(entry =>
         entry.sessionId !== dependencies.sessionId && !sessionIds.has(entry.id)))
      publish({ session: snapshot.session, earlier: earlier.slice(0, capacity) })
   }

   function clear(): void {
      publish({ session: [], earlier: [] })
      for (const sink of sinks) {
         try {
            sink.clear?.()
         } catch (failure) {
            console.error('An error sink failed to clear', failure)
         }
      }
   }

   return {
      sessionId: dependencies.sessionId,
      report,
      getSnapshot: () => snapshot,
      subscribe(listener) {
         listeners.add(listener)
         return () => { listeners.delete(listener) }
      },
      addSink(sink) {
         sinks.add(sink)
         return () => { sinks.delete(sink) }
      },
      setHomeDirectory(path) {
         homeDirectory = path
      },
      loadEarlier,
      clear,
   }
}
