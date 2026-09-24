/*
 * The Folder (.zip) form of a Typst export: the .typ at the archive's root beside an `assets` folder that holds
 * every raster image the document shows and every rendered figure (graph, diagram, marked-up image) as its own
 * .svg, each named by the hash of its bytes and linked from the source by a relative path. Equations and raw
 * sources stay inline, as in the single-file form, so unzipping and compiling the .typ is all it takes. Hashing
 * is the only asynchronous step; the archive is built whole in memory before anything is written.
 */

// -- Utils Imports --
import { slugify } from '../text'
import { zipStore } from '../zipStore'
import { collectImageDataUrls, decodeRasterDataUrl } from './assetTable'
import { emitTypstDocument, type QuarantinedNode, type TypstEnvelope } from './emitDocument'
import { contentHash } from './model/assetKeys'
import { walkDocument } from './model/nodeIndex'

// -- Type Imports --
import type { NodeId, TypstDocument } from './model/types'

// #############
// # CONSTANTS #
// #############

export const ASSET_FOLDER = 'assets'

// The contents box names this many assets before summing up the rest.
const LISTED_ASSET_COUNT = 1

// #########
// # TYPES #
// #########

/** One file of the assets folder: its path inside the archive and its bytes. */
export interface TypstFolderAsset {
   path:  string
   bytes: Uint8Array
}

/** A Folder export before it is packed: the source and the asset files it links to, rasters first, each in
 *  document order and each once. */
export interface TypstFolder {
   source: string
   assets: TypstFolderAsset[]
}

/** The first lines of the Folder contents box, and how many assets the box leaves unnamed. */
export interface TypstFolderContents {
   lines:     string[]
   moreCount: number
}

// ###########
// # HELPERS #
// ###########

async function assetPathOfBytes(bytes: Uint8Array<ArrayBuffer>, extension: string): Promise<string> {
   return `${ASSET_FOLDER}/${await contentHash(bytes)}.${extension}`
}

/** Each distinct raster data URL mapped to its asset file. A payload the compiler cannot read as a raster is
 *  left out, so the emitter embeds it. */
async function rasterFiles(document: TypstDocument): Promise<Map<string, TypstFolderAsset>> {
   const files = new Map<string, TypstFolderAsset>()
   for (const dataUrl of collectImageDataUrls(document)) {
      const payload = decodeRasterDataUrl(dataUrl)
      if (payload === null) continue
      files.set(dataUrl, { path: await assetPathOfBytes(payload.bytes, payload.extension), bytes: payload.bytes })
   }
   return files
}

// ##############
// # PUBLIC API #
// ##############

/** The file stem of every export of a document titled `title`. */
export function typstExportSlug(title: string): string {
   return slugify(title) || 'document'
}

/** True when the document holds a LaTeX equation, which the export keeps as a marked placeholder. */
export function hasLatexEquation(document: TypstDocument): boolean {
   let found = false
   walkDocument(document, ({ node }) => {
      if (node.kind === 'block' && node.type === 'math' && node.mathLang !== 'typst') found = true
   })
   return found
}

/** The Folder export of `document`. `quarantine` holds the nodes the export leaves out; an asset only such a
 *  node names stays out of the folder. */
export async function buildTypstFolder(
   document:    TypstDocument,
   envelope:    TypstEnvelope,
   quarantine?: ReadonlyMap<NodeId, QuarantinedNode>,
): Promise<TypstFolder> {
   const rasters = await rasterFiles(document)

   // The figures are rendered inside the emitter, so a first pass collects the SVG of every figure the source
   // shows, and the second names each by the hash of its text.
   const figureSvgs = new Set<string>()
   emitTypstDocument(document, envelope, {
      layout:        'standalone',
      quarantine,
      figurePathFor: svg => {
         figureSvgs.add(svg)
         return null
      },
   })
   const encoder = new TextEncoder()
   const figures = new Map<string, TypstFolderAsset>()
   for (const svg of figureSvgs) {
      const bytes = encoder.encode(svg)
      figures.set(svg, { path: await assetPathOfBytes(bytes, 'svg'), bytes })
   }

   const linked = new Map<string, TypstFolderAsset>()
   const linkFile = (file: TypstFolderAsset | undefined): string | null => {
      if (file === undefined) return null
      linked.set(file.path, file)
      return file.path
   }
   const source = emitTypstDocument(document, envelope, {
      layout:        'standalone',
      assetMode:     'table',
      assetPathFor:  dataUrl => linkFile(rasters.get(dataUrl)),
      figurePathFor: svg => linkFile(figures.get(svg)),
      quarantine,
   }).main

   const isRaster = (file: TypstFolderAsset): boolean => !file.path.endsWith('.svg')
   const assets = [...linked.values()]
   return { source, assets: [...assets.filter(isRaster), ...assets.filter(file => !isRaster(file))] }
}

/** How many files the assets folder holds and their total size in bytes. */
export function typstFolderAssetSummary(folder: TypstFolder): { count: number; bytes: number } {
   return { count: folder.assets.length, bytes: folder.assets.reduce((sum, file) => sum + file.bytes.length, 0) }
}

/** The contents box: the archive, the .typ, and the assets folder with its first file, indented as a tree. No
 *  assets line when there are none. */
export function typstFolderContents(slug: string, folder: TypstFolder): TypstFolderContents {
   const lines = [`${slug}.zip`, `  ${slug}.typ`]
   if (folder.assets.length === 0) return { lines, moreCount: 0 }
   lines.push(`  ${ASSET_FOLDER}/`)
   for (const file of folder.assets.slice(0, LISTED_ASSET_COUNT)) lines.push(`    ${file.path.slice(ASSET_FOLDER.length + 1)}`)
   return { lines, moreCount: Math.max(0, folder.assets.length - LISTED_ASSET_COUNT) }
}

/** The archive of a Folder export: the .typ at the root, then the assets. */
export function typstFolderZip(slug: string, folder: TypstFolder, date?: Date): Uint8Array {
   return zipStore([
      { path: `${slug}.typ`, data: folder.source },
      ...folder.assets.map(file => ({ path: file.path, data: file.bytes })),
   ], date)
}
