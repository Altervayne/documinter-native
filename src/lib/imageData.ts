/*
 * Image data URLs read as bytes: the MIME type and payload of a data URL, the text of an SVG drawing, and the bytes
 * of a raster checked against its declared type by its magic bytes. Anything that is not what it claims to be (a
 * remote URL, a payload that does not decode, bytes of another format, an SVG label on text that is not a drawing)
 * reads as nothing. Pure and framework free.
 */

// -- Utils Imports --
import { safeImageSrc } from './text'

// #############
// # CONSTANTS #
// #############

/** The raster formats read, by data URL MIME type, with the magic bytes each one starts with. */
const RASTER_FORMATS: Readonly<Record<string, { extension: string; matches: (bytes: Uint8Array) => boolean }>> = {
   'image/png':  { extension: 'png',  matches: bytes => startsWith(bytes, [0x89, 0x50, 0x4e, 0x47]) },
   'image/jpeg': { extension: 'jpg',  matches: bytes => startsWith(bytes, [0xff, 0xd8]) },
   'image/jpg':  { extension: 'jpg',  matches: bytes => startsWith(bytes, [0xff, 0xd8]) },
   'image/gif':  { extension: 'gif',  matches: bytes => startsWith(bytes, [0x47, 0x49, 0x46]) },
   'image/webp': {
      extension: 'webp',
      matches:   bytes => startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes.subarray(8), [0x57, 0x45, 0x42, 0x50]),
   },
}

export const SVG_TYPE = 'image/svg+xml'

// How the text of an SVG drawing starts, once leading whitespace is gone: its root element or an XML declaration.
const SVG_TEXT_STARTS = ['<svg', '<?xml']

// #########
// # TYPES #
// #########

export interface ImageDataPayload {
   extension: string
   bytes:     Uint8Array<ArrayBuffer>
}

// ###########
// # HELPERS #
// ###########

function startsWith(bytes: Uint8Array, prefix: readonly number[]): boolean {
   return prefix.every((value, index) => bytes[index] === value)
}

function base64Bytes(payload: string): Uint8Array<ArrayBuffer> | null {
   try {
      const binary = atob(payload)
      const bytes = new Uint8Array(binary.length)
      for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
      return bytes
   } catch {
      // Undecodable image data draws as a missing image.
      return null
   }
}

// ##############
// # PUBLIC API #
// ##############

/** The MIME type and payload of a data URL, and whether the payload is base64; null for anything else. */
export function dataUrlParts(dataUrl: string): { type: string; base64: boolean; payload: string } | null {
   if (!dataUrl.startsWith('data:')) return null
   const comma = dataUrl.indexOf(',')
   if (comma === -1) return null
   const [type, ...parameters] = dataUrl.slice(5, comma).split(';')
   return { type: type.toLowerCase(), base64: parameters.includes('base64'), payload: dataUrl.slice(comma + 1) }
}

/** The file extension of a raster MIME type this module reads, or null. */
export function rasterExtension(mimeType: string): string | null {
   return RASTER_FORMATS[mimeType]?.extension ?? null
}

/** An SVG data URL's text (base64 or percent-encoded), whatever the text holds; null for anything else. */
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

/** The text of an SVG data URL whose text is an SVG drawing; null for anything else, a payload whose text is not
 *  one (mislabeled) included. */
export function svgDrawingText(dataUrl: string): string | null {
   const text = svgTextOf(dataUrl)
   if (text === null) return null
   const start = text.trimStart()
   return SVG_TEXT_STARTS.some(opening => start.startsWith(opening)) ? text : null
}

/** Whether a picked picture may be written to a block: its bytes match its declared type and export would keep it. */
export function readablePickedImage(dataUrl: string): boolean {
   return decodeAssetDataUrl(dataUrl) !== null && safeImageSrc(dataUrl) !== ''
}

/** The bytes and file extension of an image data URL: a base64 raster whose bytes match its type, or an SVG drawing
 *  as its text. Null for anything else (a remote URL, an undecodable or mislabeled payload). */
export function decodeAssetDataUrl(dataUrl: string): ImageDataPayload | null {
   const parts = dataUrlParts(dataUrl)
   if (parts === null) return null
   if (parts.type === SVG_TYPE) {
      const svg = svgDrawingText(dataUrl)
      return svg === null ? null : { extension: 'svg', bytes: new TextEncoder().encode(svg) }
   }
   const format = RASTER_FORMATS[parts.type]
   if (format === undefined || !parts.base64) return null
   const bytes = base64Bytes(parts.payload)
   return bytes !== null && format.matches(bytes) ? { extension: format.extension, bytes } : null
}
