/*
 * The Typst PDF export seam: serialize the document, hand the source to the native compiler command, and
 * save the returned bytes as a .pdf. Mirrors exportTypst (the .typ save) and compilePreview (the SVG
 * invoke). Native-only: the browser PWA has no compiler, so an off-desktop call rejects and the caller
 * surfaces a localized "desktop only" message.
 */

// -- Library Imports --
import { invoke } from '@tauri-apps/api/core'

// -- Type Imports --
import type { DocMeta, Section } from '../../types'

// -- Platform Imports --
import { isTauri } from '../platform'

// -- Lib Imports --
import { slugify } from '../text'
import { saveBinaryFile } from '../platform/fileTransfer'

// -- Emitter Imports --
import { documentToTypst, type TypstEmitOptions } from './emitter'

/** Serialize the document to Typst source, compile it to a PDF through the native command, then save the
 *  bytes to a user-chosen `.pdf`, named from the title via slugify. Native-only: off-desktop it rejects so
 *  the caller can show a "desktop only" note. A rejected invoke (a compile or write failure) propagates so
 *  the caller can toast the message. The preamble tracks the document's real theme / accent / format, like
 *  the .typ export. */
export async function exportTypstPdf(meta: DocMeta, sections: Section[], options?: TypstEmitOptions): Promise<void> {
   if (!isTauri()) {
      throw new Error('NOT_TAURI')
   }
   const source = documentToTypst(meta, sections, options)
   const bytes  = await invoke<number[]>('compile_typst_to_pdf', { source })
   await saveBinaryFile({
      suggestedName: `${slugify(meta.title) || 'document'}.pdf`,
      bytes:         Uint8Array.from(bytes),
      filters:       [{ name: 'PDF', extensions: ['pdf'] }],
   })
}
