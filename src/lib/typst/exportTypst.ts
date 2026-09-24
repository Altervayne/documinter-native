/*
 * The Typst source exports, saved through the platform transfer layer: the Single .typ (one self-contained
 * source, images embedded) and the Folder (.zip) (the source beside its assets). Each export is built whole in
 * memory before the save dialog opens, so a failure never leaves a partial file behind. The emitter does the
 * real work.
 */

// -- Utils Imports --
import { saveBinaryFile, saveTextFile } from '../platform/fileTransfer'
import { typstDocumentSource, type QuarantinedNode, type TypstEnvelope } from './emitDocument'
import { buildTypstFolder, typstExportSlug, typstFolderZip } from './exportFolder'

// -- Type Imports --
import type { NodeId, TypstDocument } from './model/types'

/** Saves the document as one .typ file, named from the title. Content-only: no binder identity is written.
 *  `quarantine` holds the nodes the export leaves out. */
export async function exportTypstFile(
   document:    TypstDocument,
   envelope:    TypstEnvelope,
   quarantine?: ReadonlyMap<NodeId, QuarantinedNode>,
): Promise<void> {
   await saveTextFile({
      suggestedName: `${typstExportSlug(envelope.title)}.typ`,
      contents:      typstDocumentSource(document, envelope, quarantine),
      filters:       [{ name: 'Typst source', extensions: ['typ'] }],
   })
}

/** Saves the document as a .zip holding the .typ and its assets folder, named from the title. */
export async function exportTypstFolder(
   document:    TypstDocument,
   envelope:    TypstEnvelope,
   quarantine?: ReadonlyMap<NodeId, QuarantinedNode>,
): Promise<void> {
   const slug = typstExportSlug(envelope.title)
   const archive = typstFolderZip(slug, await buildTypstFolder(document, envelope, quarantine))
   await saveBinaryFile({
      suggestedName: `${slug}.zip`,
      bytes:         archive,
      filters:       [{ name: 'Zip archive', extensions: ['zip'] }],
   })
}
