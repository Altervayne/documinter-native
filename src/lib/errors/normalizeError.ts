/*
 * Turns whatever was thrown or rejected into one shape. Most native failures are not `Error` objects: Tauri
 * invoke, plugin-fs and plugin-sql reject with plain strings, and a Rust panic in a blocking task arrives as
 * the join error's text ("task 12 panicked with message ..."). Reading only `.message` would lose all of them.
 * Never throws: a value whose own accessors throw still yields an entry.
 */

// ####################
// # TYPES            #
// ####################

/** Where a failure came from, as far as the thrown value tells. */
export type NormalizedSource = 'frontend' | 'native' | 'rust-panic'

export interface NormalizedError {
   name:    string
   message: string
   stack?:  string
   /** Each cause down the `cause` chain (and an AggregateError's errors), as one line. */
   causes:  string[]
   source:  NormalizedSource
}

const MAX_CAUSE_DEPTH = 5
const MAX_EXTRA_FIELDS_LENGTH = 500
const HANDLED_FIELDS = new Set(['message', 'name', 'stack', 'cause', 'errors'])

// A tokio join error from a panicking blocking task, or the panic hook's own text.
const RUST_PANIC_PATTERN = /\btask \d+ panicked\b|\bpanicked at\b/

// ####################
// # HELPERS          #
// ####################

function safeString(value: unknown): string {
   try {
      return String(value)
   } catch {
      return Object.prototype.toString.call(value)
   }
}

function readProperty(value: object, key: string): unknown {
   try {
      return (value as Record<string, unknown>)[key]
   } catch {
      return undefined
   }
}

/** True for an `Error`, a `DOMException`, or any object shaped like one (a string name and message). */
function isErrorLike(value: unknown): value is { name: string; message: string } {
   if (value instanceof Error) return true
   if (typeof value !== 'object' || value === null) return false
   return typeof readProperty(value, 'name') === 'string' && typeof readProperty(value, 'message') === 'string'
}

/** The rest of a `{ message }` object, as capped JSON. */
function extraFields(value: object): string | null {
   try {
      const rest: Record<string, unknown> = {}
      for (const key of Object.keys(value)) {
         if (!HANDLED_FIELDS.has(key)) rest[key] = readProperty(value, key)
      }
      if (Object.keys(rest).length === 0) return null
      const json = JSON.stringify(rest)
      return json.length > MAX_EXTRA_FIELDS_LENGTH ? `${json.slice(0, MAX_EXTRA_FIELDS_LENGTH - 3)}...` : json
   } catch {
      return null
   }
}

/** One line for a cause: `Name: message` for an error, the text for anything else. */
function causeLine(cause: unknown): string {
   if (isErrorLike(cause)) {
      const name = readProperty(cause, 'name') as string
      const message = readProperty(cause, 'message') as string
      return message === '' ? name : `${name}: ${message}`
   }
   if (typeof cause === 'object' && cause !== null && typeof readProperty(cause, 'message') === 'string') {
      return readProperty(cause, 'message') as string
   }
   return safeString(cause)
}

/** The causes below `value`: its `cause` chain and, for an AggregateError, the errors it gathers. */
function collectCauses(value: object): string[] {
   const causes: string[] = []
   const seen = new Set<unknown>([value])
   const aggregated = readProperty(value, 'errors')
   if (Array.isArray(aggregated)) {
      for (const inner of aggregated.slice(0, MAX_CAUSE_DEPTH)) causes.push(causeLine(inner))
   }
   let current = readProperty(value, 'cause')
   while (current !== undefined && current !== null && !seen.has(current) && causes.length < MAX_CAUSE_DEPTH * 2) {
      seen.add(current)
      causes.push(causeLine(current))
      current = typeof current === 'object' ? readProperty(current, 'cause') : undefined
   }
   return causes
}

function sourceOf(message: string, fallback: NormalizedSource): NormalizedSource {
   return RUST_PANIC_PATTERN.test(message) ? 'rust-panic' : fallback
}

// ####################
// # NORMALIZE        #
// ####################

/** The name, message, stack and causes of any thrown value. */
export function normalizeError(value: unknown): NormalizedError {
   if (typeof value === 'string') {
      const source = sourceOf(value, 'native')
      return { name: source === 'rust-panic' ? 'RustPanic' : 'NativeError', message: value, causes: [], source }
   }

   if (isErrorLike(value)) {
      const name = (readProperty(value, 'name') as string) || 'Error'
      const rawMessage = readProperty(value, 'message') as string
      const stack = readProperty(value, 'stack')
      const message = rawMessage === '' ? name : rawMessage
      return {
         name,
         message,
         stack: typeof stack === 'string' && stack !== '' ? stack : undefined,
         causes: collectCauses(value),
         source: sourceOf(message, 'frontend'),
      }
   }

   if (typeof value === 'object' && value !== null && typeof readProperty(value, 'message') === 'string') {
      const message = readProperty(value, 'message') as string
      const extra = extraFields(value)
      return {
         name: 'Error',
         message,
         causes: extra === null ? collectCauses(value) : [extra, ...collectCauses(value)],
         source: sourceOf(message, 'native'),
      }
   }

   const message = safeString(value)
   return { name: 'NonError', message, causes: [], source: sourceOf(message, 'frontend') }
}
