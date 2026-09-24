// -- Type Imports --
import type { MintRefusal } from './filesystem/mintFile'
import type { T } from './i18n'

/** The message for a document file that does not open: a Typst file names why, anything else is a plain
 *  import failure. */
export function refusalMessage(reason: MintRefusal, t: T): string {
   switch (reason) {
      case 'typst-prerelease': return t.openTypstPrerelease
      case 'typst-newer':      return t.openTypstNewer
      case 'typst-malformed':  return t.openTypstMalformed
      case 'not-a-document':   return t.importFailed
   }
}
