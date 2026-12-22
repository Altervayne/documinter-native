/*
 * The Folder (.zip) form of a Typst export: the .typ at the archive's root beside an `assets` folder that holds
 * every image the document shows (a raster, or an SVG drawing as its own text) and every rendered figure (graph,
 * diagram, marked-up image) as its own .svg, each named by the hash of its bytes and linked from the source by a
 * relative path, and a `fonts` folder holding the bundled fonts with their licence texts, which the .typ's opening
 * comment tells the compiler about.
 * A document filled from data also carries data.json (the active sample, which the .typ reads by default),
 * data.schema.json (the data contract), every sample and every sample image under `samples`, and a README for the
 * developer.
 * Equations and raw sources stay inline, as in the single-file form, so unzipping and compiling the .typ is all
 * it takes. Hashing is the only asynchronous step; the archive is built whole in memory before anything is
 * written.
 */

// -- Utils Imports --
import { slugify } from '../text'
import { zipStore } from '../zipStore'
import { decodeAssetDataUrl } from '../imageData'
import { collectLeafImageDataUrls } from './assetTable'
import { emitTypstDocument, type QuarantinedNode, type TypstEnvelope } from './emitDocument'
import { compilerFontNote, typstExportHeader, typstExportSlug } from './exportHeader'
import { contentHash } from './model/assetKeys'
import { walkDocument } from './model/nodeIndex'
import { activeSampleJson, jsonSchema } from './model/pressData'
import { pressReadme, README_FILE_NAME } from './pressReadme'
import { sampleImageBytes } from './sampleImageFiles'

// -- Type Imports --
import type { NodeId, PressLayer, TypstDocument } from './model/types'

// #############
// # CONSTANTS #
// #############

export const ASSET_FOLDER = 'assets'

export const FONT_FOLDER = 'fonts'

export const SAMPLE_FOLDER = 'samples'

/** The data the .typ reads when no `--input data=` is given: the active sample, verbatim. */
export const DATA_FILE_NAME = 'data.json'

/** The data contract handed to the developer, a JSON Schema. */
export const SCHEMA_FILE_NAME = 'data.schema.json'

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

/** A Folder export before it is packed: the source, the data files of a document filled from data (data.json,
 *  data.schema.json, one file per sample under samples/, README.md), the asset files it links to (rasters first, each in
 *  document order and each once), and the files of the fonts folder. */
export interface TypstFolder {
   source:    string
   dataFiles: TypstFolderAsset[]
   assets:    TypstFolderAsset[]
   fonts:     TypstFolderAsset[]
}

export interface TypstFolderOptions {
   /** The nodes the export leaves out; an asset only such a node names stays out of the folder. */
   quarantine?: ReadonlyMap<NodeId, QuarantinedNode>
   /** The files of the fonts folder, paths under it. None leaves the folder out, and the source's opening
    *  comment then names the fonts as the single file's does. */
   fonts?:      readonly TypstFolderAsset[]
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

/** Each distinct image data URL mapped to its asset file, a raster's bytes or an SVG drawing's text. A payload
 *  the compiler cannot read from a file is left out, so the emitter embeds it. */
async function imageFiles(document: TypstDocument): Promise<Map<string, TypstFolderAsset>> {
   const files = new Map<string, TypstFolderAsset>()
   for (const dataUrl of collectLeafImageDataUrls(document)) {
      const payload = decodeAssetDataUrl(dataUrl)
      if (payload === null) continue
      files.set(dataUrl, { path: await assetPathOfBytes(payload.bytes, payload.extension), bytes: payload.bytes })
   }
   return files
}

// ##############
// # PUBLIC API #
// ##############

/** The data files of a document with a Press: the active sample as data.json (its bytes as the author has them),
 *  the schema, every sample under samples/ (named from its name, a clash taking a numbered suffix), every sample
 *  image at its own path beside them, and the README. */
function pressDataFiles(press: PressLayer, assets: TypstDocument['assets'], title: string, slug: string, fontFolder: string | null, fontNote: string | null): TypstFolderAsset[] {
   const encoder = new TextEncoder()
   const files: TypstFolderAsset[] = [
      { path: DATA_FILE_NAME, bytes: encoder.encode(activeSampleJson(press)) },
      { path: SCHEMA_FILE_NAME, bytes: encoder.encode(`${JSON.stringify(jsonSchema(press, title), null, 2)}\n`) },
   ]
   const taken = new Set<string>()
   for (const sample of press.samples) {
      const stem = slugify(sample.name) || 'sample'
      let name = stem
      for (let suffix = 2; taken.has(name); suffix += 1) name = `${stem}-${suffix}`
      taken.add(name)
      files.push({ path: `${SAMPLE_FOLDER}/${name}.json`, bytes: encoder.encode(sample.json) })
   }
   for (const image of press.images ?? []) {
      const source = assets[image.asset]?.src
      const bytes = source === undefined ? null : sampleImageBytes(source)
      if (bytes !== null) files.push({ path: image.path, bytes })
   }
   files.push({ path: README_FILE_NAME, bytes: encoder.encode(pressReadme(press, title, `${slug}.typ`, fontFolder, SCHEMA_FILE_NAME, fontNote)) })
   return files
}

/** True when the document holds a LaTeX equation, which the export keeps as a marked placeholder. */
export function hasLatexEquation(document: TypstDocument): boolean {
   let found = false
   walkDocument(document, ({ node }) => {
      if (node.kind === 'block' && node.type === 'math' && node.mathLang !== 'typst') found = true
   })
   return found
}

/** The Folder export of `document`. */
export async function buildTypstFolder(
   document: TypstDocument,
   envelope: TypstEnvelope,
   options:  TypstFolderOptions = {},
): Promise<TypstFolder> {
   const { quarantine, fonts = [] } = options
   const images = await imageFiles(document)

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
   const slug = typstExportSlug(envelope.title)
   const fontFolder = fonts.length > 0 ? FONT_FOLDER : null
   const header = typstExportHeader(document, slug, fontFolder, 'file')
   const source = header + emitTypstDocument(document, envelope, {
      layout:        'standalone',
      assetMode:     'table',
      assetPathFor:  dataUrl => linkFile(images.get(dataUrl)),
      figurePathFor: svg => linkFile(figures.get(svg)),
      quarantine,
      pressData:     'file',
   }).main

   const isRaster = (file: TypstFolderAsset): boolean => !file.path.endsWith('.svg')
   const assets = [...linked.values()]
   return {
      source,
      dataFiles: document.press === undefined ? [] : pressDataFiles(document.press, document.assets, envelope.title, slug, fontFolder, compilerFontNote(document)),
      assets:    [...assets.filter(isRaster), ...assets.filter(file => !isRaster(file))],
      fonts:     [...fonts],
   }
}

/** How many files the assets folder holds and their total size in bytes. */
export function typstFolderAssetSummary(folder: TypstFolder): { count: number; bytes: number } {
   return { count: folder.assets.length, bytes: folder.assets.reduce((sum, file) => sum + file.bytes.length, 0) }
}

/** The contents box: the archive, the .typ, the fonts folder, and the assets folder with its first file,
 *  indented as a tree. No fonts or assets line for a folder that holds none. A folder with data files names
 *  data.json and the schema after the .typ and counts its other entries (samples/, assets/, fonts/,
 *  README.md) in `moreCount`, so the box keeps its four lines. */
export function typstFolderContents(slug: string, folder: TypstFolder): TypstFolderContents {
   const lines = [`${slug}.zip`, `  ${slug}.typ`]
   if (folder.dataFiles.length > 0) {
      const topLevel = new Set<string>()
      for (const file of [...folder.dataFiles, ...folder.assets, ...folder.fonts]) topLevel.add(file.path.includes('/') ? `${file.path.split('/')[0]}/` : file.path)
      const named = [DATA_FILE_NAME, SCHEMA_FILE_NAME].filter(name => topLevel.has(name))
      for (const name of named) lines.push(`  ${name}`)
      return { lines, moreCount: topLevel.size - named.length }
   }
   if (folder.fonts.length > 0) lines.push(`  ${FONT_FOLDER}/`)
   if (folder.assets.length === 0) return { lines, moreCount: 0 }
   lines.push(`  ${ASSET_FOLDER}/`)
   for (const file of folder.assets.slice(0, LISTED_ASSET_COUNT)) lines.push(`    ${file.path.slice(ASSET_FOLDER.length + 1)}`)
   return { lines, moreCount: Math.max(0, folder.assets.length - LISTED_ASSET_COUNT) }
}

/** The archive of a Folder export: the .typ at the root, then the data files, the assets, then the fonts. */
export function typstFolderZip(slug: string, folder: TypstFolder, date?: Date): Uint8Array {
   return zipStore([
      { path: `${slug}.typ`, data: folder.source },
      ...[...folder.dataFiles, ...folder.assets, ...folder.fonts].map(file => ({ path: file.path, data: file.bytes })),
   ], date)
}
