/*
 * Which entries raise an error toast. A toast needs the words the writer is shown (`shown`), and only a real
 * failure earns one: a degraded entry fell back without loss and stays in the log, a crashed surface already
 * shows its own recovery card, and a failure of the toasts themselves must never feed the toasts again.
 */

// -- Type Imports --
import type { ErrorEntry } from './errorEntry'

export function shouldToast(entry: ErrorEntry): boolean {
   return entry.kind === 'failure'
      && entry.shown !== undefined
      && entry.source !== 'render'
      && entry.context.surface !== 'toast'
}
