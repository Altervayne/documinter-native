/*
 * The Typst export seam: serialize the document as one self-contained source (equations, raw sources and
 * images inline), then save it as a .typ file through the platform transfer layer. The emitter does the real
 * work.
 */

import type { TypstDocument } from './model/types'
import { slugify } from '../text'
import { saveTextFile } from '../platform/fileTransfer'
import { typstDocumentSource, type TypstEnvelope } from './emitDocument'

/** Save the document as a .typ file, named from the title via slugify. Content-only: no binder identity is
 *  written. */
export async function exportTypstFile(document: TypstDocument, envelope: TypstEnvelope): Promise<void> {
   await saveTextFile({
      suggestedName: `${slugify(envelope.title) || 'document'}.typ`,
      contents:      typstDocumentSource(document, envelope),
      filters:       [{ name: 'Typst source', extensions: ['typ'] }],
   })
}
