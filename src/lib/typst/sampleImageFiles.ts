/*
 * The files of the sample images: the extension each takes from its data URL, its bytes as the Folder export writes
 * them, an SVG's own text as the preview and a Single .typ embed it, and a picked file made ready to be added to the
 * document (scaled down when it is a large photo, keyed by the hash of its bytes).
 */

// -- Utils Imports --
import { fileExtensionOf, reportError } from '../errors'
import { downscaleSampleImage } from '../imageDownscale'
import { decodeRasterDataUrl } from './assetTable'
import { assetRecordFor, computeAssetKey } from './model/assetKeys'

// -- Type Imports --
import type { SampleImageImport } from './model/sampleImages'

// #############
// # CONSTANTS #
// #############

const SVG_TYPE = 'image/svg+xml'

/** The file extension of each image type a sample image may hold: the formats Typst reads. */
const EXTENSIONS: Readonly<Record<string, string>> = {
   'image/png':  'png',
   'image/jpeg': 'jpg',
   'image/jpg':  'jpg',
   'image/gif':  'gif',
   'image/webp': 'webp',
   [SVG_TYPE]:   'svg',
}

// ###########
// # HELPERS #
// ###########

/** The MIME type and payload of a data URL, and whether the payload is base64; null for anything else. */
function dataUrlParts(dataUrl: string): { type: string; base64: boolean; payload: string } | null {
   if (!dataUrl.startsWith('data:')) return null
   const comma = dataUrl.indexOf(',')
   if (comma === -1) return null
   const [type, ...parameters] = dataUrl.slice(5, comma).split(';')
   return { type: type.toLowerCase(), base64: parameters.includes('base64'), payload: dataUrl.slice(comma + 1) }
}

function base64Bytes(payload: string): Uint8Array<ArrayBuffer> | null {
   try {
      const binary = atob(payload)
      const bytes = new Uint8Array(binary.length)
      for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
      return bytes
   } catch {
      // An undecodable payload has no file to write.
      return null
   }
}

// ##############
// # PUBLIC API #
// ##############

/** The extension a sample image's file takes, from its data URL's type; null for a type Typst does not read. */
export function sampleImageExtension(dataUrl: string): string | null {
   const parts = dataUrlParts(dataUrl)
   return parts === null ? null : EXTENSIONS[parts.type] ?? null
}

/** An SVG data URL's text (base64 or percent-encoded), or null for anything else. */
export function svgTextOf(dataUrl: string): string | null {
   const parts = dataUrlParts(dataUrl)
   if (parts === null || parts.type !== SVG_TYPE) return null
   if (parts.base64) {
      const bytes = base64Bytes(parts.payload)
      return bytes === null ? null : new TextDecoder().decode(bytes)
   }
   try {
      return decodeURIComponent(parts.payload)
   } catch {
      // A malformed escape leaves no text to embed.
      return null
   }
}

/** The size in bytes of a sample image's file, read from the data URL's length (no decoding): exact for a base64
 *  payload, the text's size for an SVG written as text. Null for anything that is not a data URL. */
export function sampleImageByteLength(dataUrl: string): number | null {
   const parts = dataUrlParts(dataUrl)
   if (parts === null) return null
   if (!parts.base64) return new TextEncoder().encode(svgTextOf(dataUrl) ?? parts.payload).length
   const padding = parts.payload.endsWith('==') ? 2 : parts.payload.endsWith('=') ? 1 : 0
   return Math.floor(parts.payload.length * 3 / 4) - padding
}

/** The bytes of a sample image's file: a raster's decoded bytes or an SVG's text. Null for a payload that does not
 *  decode as an image Typst reads. */
export function sampleImageBytes(dataUrl: string): Uint8Array<ArrayBuffer> | null {
   const raster = decodeRasterDataUrl(dataUrl)
   if (raster !== null) return raster.bytes
   const svg = svgTextOf(dataUrl)
   return svg === null ? null : new TextEncoder().encode(svg)
}

/** A picked file ready for addSampleImage: stored as downscaleSampleImage leaves it, keyed by its bytes. Null for a
 *  file that does not load or is not an image Typst reads (reported with `shown`). */
export async function prepareSampleImage(file: File, shown: string): Promise<SampleImageImport | null> {
   try {
      const stored = await downscaleSampleImage(file)
      const extension = sampleImageExtension(stored.src)
      if (extension === null) return null
      const prepared: SampleImageImport = {
         name:      file.name,
         extension,
         asset:     await computeAssetKey(stored.src),
         record:    assetRecordFor(stored.src, stored),
      }
      if (stored.originalWidth !== undefined && stored.originalHeight !== undefined) {
         prepared.originalWidthPx = stored.originalWidth
         prepared.originalHeightPx = stored.originalHeight
      }
      return prepared
   } catch (error) {
      reportError('image.pick', error, { fileExtension: fileExtensionOf(file.name) }, { shown })
      return null
   }
}
