/*
 * Developer trace for the lift of a placed item (see pageLift.ts), for checking in the webview's devtools console
 * why a drag shows the lifted pixels or falls back to its outline. Off unless localStorage `documinter-typst-lift`
 * is '1'; it only ever writes to the console, one `[typst-lift]` line per step: the request, the two URLs the
 * native answer turns into, each image's decode (or its error) with its time since the request, and, where the
 * pixels are drawn, each image's load or error and whether the pair was shown or given up on.
 */

// -- Utils Imports --
import { nowMs } from './perfTrace'

// #############
// # CONSTANTS #
// #############

const STORAGE_KEY = 'documinter-typst-lift'

// ##############
// # PUBLIC API #
// ##############

/** Whether the trace is on. Storage can be blocked (private mode, a sandboxed frame), which reads as off. */
export function isLiftTraceEnabled(): boolean {
   try {
      return typeof localStorage !== 'undefined' && localStorage.getItem(STORAGE_KEY) === '1'
   } catch {
      // No storage, no trace.
      return false
   }
}

/** Logs one step of a lift when the trace is on. */
export function traceLift(step: string, details: Record<string, unknown> = {}): void {
   if (!isLiftTraceEnabled()) return
   console.log(`[typst-lift] ${step}`, details)
}

/** Milliseconds since `startedAtMs`, to a tenth, for a trace line. */
export function msSince(startedAtMs: number): number {
   return Math.round((nowMs() - startedAtMs) * 10) / 10
}
