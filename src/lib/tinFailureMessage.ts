// -- Utils Imports --
import { fillShown } from './errors'
import { TinIncompleteError } from './filesystem/filesystemBackend'

// -- Type Imports --
import type { T } from './i18n'

/** The words a failed Tin export shows: how many documents kept it from being written, when that is why. */
export function tinExportFailureText(error: unknown, t: T): string {
   if (!(error instanceof TinIncompleteError)) return t.tinExportFailed
   const count = error.unreadable.length
   return count === 1 ? t.tinIncompleteOne : fillShown(t.tinIncompleteMany, { count })
}
