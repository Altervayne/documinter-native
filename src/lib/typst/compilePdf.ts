/*
 * The Typst PDF export seam: emit the document's project bundle, hand its files to the native compiler command,
 * and save the returned bytes as a .pdf. The bundle is the one the live preview compiles, minus the preview's
 * quarantine stand-ins, so the PDF is the page the canvas shows; nodes an export leaves out keep their place as
 * empty space. Native-only: the browser PWA has no compiler, so an
 * off-desktop call rejects and the caller surfaces a localized "desktop only" message.
 */

// -- Library Imports --
import { invoke } from '@tauri-apps/api/core'

// -- Type Imports --
import type { NodeId, TypstDocument } from './model/types'
import type { QuarantinedNode } from './emitDocument'

// -- Platform Imports --
import { isTauri } from '../platform'

// -- Lib Imports --
import { slugify } from '../text'
import { saveBinaryFile } from '../platform/fileTransfer'

// -- Emitter Imports --
import { emitTypstDocument, projectEmitOptions, type TypstEnvelope } from './emitDocument'
import { bundleFiles } from './sourceWriter'
import { collectImageDataUrls, isMissingAssetMessage } from './assetTable'
import { nativeAssetTable, reregisterNativeAssets } from './nativeAssetTable'

/** Emit the document, compile it to a PDF through the native command, then save the bytes to a user-chosen
 *  `.pdf`, named from the title via slugify. Native-only: off-desktop it rejects so the caller can show a
 *  "desktop only" note. A rejected invoke (a compile or write failure) propagates so the caller can toast the
 *  message. Plain raster images are registered with the compiler and named by path, as in the preview.
 *  `quarantine` holds the nodes the export leaves out. */
export async function exportTypstPdf(
   document:    TypstDocument,
   envelope:    TypstEnvelope,
   quarantine?: ReadonlyMap<NodeId, QuarantinedNode>,
): Promise<void> {
   if (!isTauri()) {
      throw new Error('NOT_TAURI')
   }
   const dataUrls = collectImageDataUrls(document)
   const assetPathFor = await nativeAssetTable.prepare(dataUrls)
   const files = bundleFiles(emitTypstDocument(document, envelope, projectEmitOptions(assetPathFor, quarantine)))
   const compile = (): Promise<number[]> => invoke<number[]>('compile_typst_to_pdf', { files })
   let bytes: number[]
   try {
      bytes = await compile()
   } catch (error) {
      // The compiler lost images it was sent earlier (it restarted): send them again and retry once.
      if (!isMissingAssetMessage(String(error))) throw error
      await reregisterNativeAssets(dataUrls)
      bytes = await compile()
   }
   await saveBinaryFile({
      suggestedName: `${slugify(envelope.title) || 'document'}.pdf`,
      bytes:         Uint8Array.from(bytes),
      filters:       [{ name: 'PDF', extensions: ['pdf'] }],
   })
}
