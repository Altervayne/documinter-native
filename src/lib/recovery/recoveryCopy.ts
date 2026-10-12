/*
 * The recovery copy of an open document: what the whole-app crash screen keeps of a document whose
 * changes only memory held. One JSON file per tab in the app's own data folder (never the working folder,
 * never browser storage), holding the document as standalone `.mint` text plus what the next launch needs
 * to offer it: the Binder folder it belongs to, its Binder record, its title, when it was last saved, how many
 * changes it adds, and whether it was already put in front of the writer.
 */

// -- Utils Imports --
import { serializeStandaloneMint } from '../filesystem/mintFile'
import { mintBodyOf } from '../openDocument'
import { hasUnsavedWork, standingOf } from './documentStanding'

// -- Type Imports --
import type { DocumentKind } from '../../types'
import type { MirroredDocument } from './recoveryMirror'

// ####################
// # TYPES            #
// ####################

export const RECOVERY_COPY_FORMAT = 'documinter-recovery-copy'
const RECOVERY_COPY_VERSION = 2

export interface RecoveryCopy {
   format:      typeof RECOVERY_COPY_FORMAT
   version:     number
   /** The tab the copy was taken from; also its file name when written. */
   tabKey:      string
   /** The Binder record the document belongs to, or null for a document never saved. */
   documentId:  string | null
   /** The Binder folder that was open when the copy was written, or null when unknown: a copy without one
    *  belongs to whichever Binder is open. */
   binderPath:  string | null
   title:       string
   kind:        DocumentKind
   /** ISO times. `lastSavedAt` is the disk version the document was on, null for a document never saved. */
   writtenAt:   string
   lastSavedAt: string | null
   changeCount: number
   /** When the copy was first put in front of the writer (a recovery bar, a reopened tab), or null. */
   offeredAt:   string | null
   /** The error log entry of the crash that wrote the copy. */
   entryId:     string | null
   /** The document as standalone `.mint` text. */
   mint:        string
}

/** A copy as kept on disk: its file name (what deletes it) and the copy. */
export interface StoredRecoveryCopy {
   name: string
   copy: RecoveryCopy
}

/** Where the copies are kept. The native side owns the folder; a copy is addressed by its name. */
export interface RecoveryCopyStore {
   read():                               Promise<StoredRecoveryCopy[]>
   write(name: string, contents: string): Promise<void>
   remove(name: string):                 Promise<void>
}

/** Writes one copy under a name; the native side owns where. */
export type RecoveryCopyWriter = (name: string, contents: string) => Promise<void>

// ####################
// # BUILD AND READ   #
// ####################

export function buildRecoveryCopy(
   mirrored:   MirroredDocument,
   writtenAt:  number,
   entryId:    string | null,
   binderPath: string | null,
): RecoveryCopy {
   const { document } = mirrored
   return {
      format:      RECOVERY_COPY_FORMAT,
      version:     RECOVERY_COPY_VERSION,
      tabKey:      document.tabKey,
      documentId:  document.documentId,
      binderPath,
      title:       document.meta.title,
      kind:        document.kind,
      writtenAt:   new Date(writtenAt).toISOString(),
      lastSavedAt: document.syncedUpdatedAt,
      changeCount: mirrored.changeCount,
      offeredAt:   null,
      entryId,
      mint:        serializeStandaloneMint(mintBodyOf(document)),
   }
}

function isNullableString(value: unknown): value is string | null {
   return value === null || typeof value === 'string'
}

/** A recovery copy read back, or null for a file that is not one. A copy from before the Binder path and the
 *  offered time were kept reads them as null. */
export function parseRecoveryCopy(text: string): RecoveryCopy | null {
   let value: unknown
   try {
      value = JSON.parse(text)
   } catch {
      // A recovery copy that is not JSON is not offered.
      return null
   }
   if (typeof value !== 'object' || value === null) return null
   const copy = { binderPath: null, offeredAt: null, ...value } as Partial<RecoveryCopy>
   const valid = copy.format === RECOVERY_COPY_FORMAT
      && typeof copy.version === 'number'
      && typeof copy.tabKey === 'string'
      && isNullableString(copy.documentId)
      && isNullableString(copy.binderPath)
      && typeof copy.title === 'string'
      && (copy.kind === 'documint' || copy.kind === 'typst')
      && typeof copy.writtenAt === 'string'
      && isNullableString(copy.lastSavedAt)
      && typeof copy.changeCount === 'number'
      && isNullableString(copy.offeredAt)
      && isNullableString(copy.entryId)
      && typeof copy.mint === 'string'
   return valid ? copy as RecoveryCopy : null
}

/** The copies among the files read back, newest written first; a file that is not a copy is skipped. */
export function parseStoredCopies(files: readonly { name: string; contents: string }[]): StoredRecoveryCopy[] {
   const stored: StoredRecoveryCopy[] = []
   for (const file of files) {
      const copy = parseRecoveryCopy(file.contents)
      if (copy !== null) stored.push({ name: file.name, copy })
   }
   return stored.sort((first, second) => Date.parse(second.copy.writtenAt) - Date.parse(first.copy.writtenAt))
}

// ####################
// # WRITE            #
// ####################

interface WriteOptions {
   now:        number
   entryId:    string | null
   binderPath: string | null
   /** Bounds the wait, so a stuck native call cannot hold the crash screen. */
   timeoutMs:  number
}

/** Writes a recovery copy of every mirrored document with unsaved work. Resolves to the tabs whose copy
 *  was written; a failed write leaves its tab out and never rejects. */
export async function writeRecoveryCopies(
   documents: readonly MirroredDocument[],
   write:     RecoveryCopyWriter,
   { now, entryId, binderPath, timeoutMs }: WriteOptions,
): Promise<Set<string>> {
   const kept = new Set<string>()
   const writes = documents
      .filter(mirrored => hasUnsavedWork(standingOf(mirrored)))
      .map(async mirrored => {
         const copy = buildRecoveryCopy(mirrored, now, entryId, binderPath)
         await write(copy.tabKey, JSON.stringify(copy))
         kept.add(copy.tabKey)
      })
   const settled = Promise.allSettled(writes)
   let timer: ReturnType<typeof setTimeout> | undefined
   const timeout = new Promise<void>(resolve => { timer = setTimeout(resolve, timeoutMs) })
   await Promise.race([settled, timeout])
   clearTimeout(timer)
   return new Set(kept)
}
