/*
 * Standalone document file save + load, outside any binder. downloadMint writes the active document as a
 * `.mint` file the user can drop anywhere; readDocumentFile reads one back (a legacy `.documinter.json`
 * from the web era too: same JSON body, older extension). Both delegate to the `.mint` envelope in
 * filesystem/mintFile.ts, so the body is written and parsed in exactly one place.
 */

import { slugify } from './text'
import { saveTextFile } from './platform/fileTransfer'
import { readMint, serializeStandaloneMint, type MintBody, type MintRefusal } from './filesystem/mintFile'
import { splitLoadedDocument, type DocPresentation } from './documentRecord'
import type { DocState } from '../types'

export type DocumentFileRead =
   | { status: 'ok'; state: DocState; presentation: DocPresentation }
   | { status: 'refused'; reason: MintRefusal }

/** Read a standalone document file into its state + presentation, or the reason it does not open. */
export function readDocumentFile(text: string): DocumentFileRead {
   const read = readMint(text)
   if (read.status === 'refused') return read
   return { status: 'ok', ...splitLoadedDocument(read.parsed.loaded) }
}

/** State + presentation, or null when the text is not a document this build opens. */
export function parseDocumentBackup(text: string): { state: DocState; presentation: DocPresentation } | null {
   const read = readDocumentFile(text)
   return read.status === 'ok' ? { state: read.state, presentation: read.presentation } : null
}

/** Save the document as a standalone `.mint` file: a content-fidelity copy with no binder identity or
 *  timestamps, so a copy dropped into a binder gets its own id on ingest, and opened on its own it lands
 *  as an unsaved document. */
export async function downloadMint(body: MintBody): Promise<void> {
   await saveTextFile({
      suggestedName: slugify(body.meta.title) + '.mint',
      contents:      serializeStandaloneMint(body),
      filters:       [{ name: 'Documinter document', extensions: ['mint'] }],
   })
}
