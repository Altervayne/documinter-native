/*
 * The Typst source exports, saved through the platform transfer layer: the Single .typ (one self-contained
 * source, images embedded) and the Folder (.zip) (the source beside its assets and fonts). Each export is built
 * whole in memory before the save dialog opens, so a failure never leaves a partial file behind. The emitter
 * does the real work.
 */

// -- Utils Imports --
import { saveBinaryFile, saveTextFile } from '../platform/fileTransfer'
import { typstDocumentSource, type QuarantinedNode, type TypstEnvelope } from './emitDocument'
import { buildTypstFolder, typstFolderZip } from './exportFolder'
import { loadExportFontFiles } from './exportFonts'
import { typstExportSlug } from './exportHeader'

// -- Type Imports --
import type { NodeId, TypstDocument } from './model/types'

/** Saves the document as one .typ file, named from the title. Content-only: no binder identity is written.
 *  `quarantine` holds the nodes the export leaves out; `includeSample` writes the active sample in as the
 *  default data. */
export async function exportTypstFile(
   document:      TypstDocument,
   envelope:      TypstEnvelope,
   quarantine:    ReadonlyMap<NodeId, QuarantinedNode> | undefined,
   includeSample: boolean,
): Promise<void> {
   await saveTextFile({
      suggestedName: `${typstExportSlug(envelope.title)}.typ`,
      contents:      typstDocumentSource(document, envelope, quarantine, includeSample),
      filters:       [{ name: 'Typst source', extensions: ['typ'] }],
   })
}

/** Saves the document as a .zip holding the .typ, its assets folder and the fonts folder, named from the title. */
export async function exportTypstFolder(
   document:    TypstDocument,
   envelope:    TypstEnvelope,
   quarantine?: ReadonlyMap<NodeId, QuarantinedNode>,
): Promise<void> {
   const slug = typstExportSlug(envelope.title)
   const folder = await buildTypstFolder(document, envelope, { quarantine, fonts: await loadExportFontFiles() })
   const archive = typstFolderZip(slug, folder)
   await saveBinaryFile({
      suggestedName: `${slug}.zip`,
      bytes:         archive,
      filters:       [{ name: 'Zip archive', extensions: ['zip'] }],
   })
}
