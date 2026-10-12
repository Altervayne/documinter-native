/*
 * One logged app failure, as the session buffer holds it, the log file stores it (one JSON line) and a
 * report prints it. An entry is updated in place when the same failure repeats (count and last time), and
 * the log file keeps the newest line per id.
 */

// -- Type Imports --
import type { ErrorContext } from './errorContext'

// ####################
// # TYPES            #
// ####################

/** A failure the user felt, or a fallback that kept working (logged, never toasted). */
export type ErrorKind = 'failure' | 'degraded'

/** How the failure reached the channel. */
export type ErrorSource =
   | 'frontend'
   | 'native'
   | 'rust-panic'
   | 'render'
   | 'unhandled-rejection'
   | 'window-error'

/** Where the app runs: the desktop shell, or a plain browser (tests, a dev page). */
export type AppTarget = 'desktop' | 'web'

/** The build and system a failure happened on, captured with each entry. */
export interface ErrorEnvironment {
   appVersion: string
   /** The short commit id the build was made from, when the build knew it. */
   appBuild?:  string
   appTarget:  AppTarget
   platform:   string
   language:   string
}

export interface ErrorEntry extends ErrorEnvironment {
   /** `E-` and four characters, short enough for a writer and a developer to name one entry. */
   id:                string
   sessionId:         string
   /** An `ErrorOperation`; entries read back from the log may carry one another build used. */
   operation:         string
   kind:              ErrorKind
   source:            ErrorSource
   name:              string
   message:           string
   causes:            string[]
   stack?:            string
   /** Component names from the React tree, innermost first. */
   componentStack?:   string[]
   /** The words the writer saw, in the app language at the time. */
   shown?:            string
   context:           ErrorContext
   /** Epoch milliseconds of the first and the latest occurrence. */
   firstSeen:         number
   lastSeen:          number
   /** The local UTC offset when the entry was last seen, so its times print as the writer saw them. */
   utcOffsetMinutes:  number
   count:             number
}

// ####################
// # IDS              #
// ####################

// Crockford base 32: no I, L, O or U, so an id read aloud or retyped stays unambiguous.
const ID_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
const ID_LENGTH = 4

/** A fresh `E-XXXX` id not in `taken`. `random` returns a number in [0, 1). */
export function createEntryId(random: () => number, taken: ReadonlySet<string>): string {
   for (let attempt = 0; attempt < 64; attempt++) {
      let id = 'E-'
      for (let index = 0; index < ID_LENGTH; index++) {
         id += ID_ALPHABET[Math.floor(random() * ID_ALPHABET.length) % ID_ALPHABET.length]
      }
      if (!taken.has(id)) return id
   }
   // A random source stuck on taken ids: lengthen rather than collide.
   return `E-${Date.now().toString(32).toUpperCase()}`
}

/** The identity two reports share when they are the same failure: operation, name and message, with every
 *  run of digits folded, so "task 12 panicked" and "task 13 panicked" count as one. */
export function entryFingerprint(entry: Pick<ErrorEntry, 'operation' | 'name' | 'message'>): string {
   return `${entry.operation}\n${entry.name}\n${entry.message.replace(/\d+/g, '#')}`
}
