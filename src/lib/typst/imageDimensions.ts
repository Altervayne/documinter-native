/*
 * Intrinsic pixel dimensions of an image data URL, read straight from the format header without
 * decoding pixels, or from an SVG's root element. Pure and synchronous, so the Typst emitter can size a
 * plain image the way the DOM would once measured it. Covers PNG, JPEG, GIF, WebP and SVG; anything else
 * (or an undecodable payload) returns null and the caller falls back to a default aspect.
 */

// -- Utils Imports --
import { svgTextOf } from '../imageData'

// #############
// # CONSTANTS #
// #############

/** The shape an image takes when its size is unknown (no file yet, or a header that does not read): 16 wide for 10
 *  tall, so a figure never collapses to nothing. */
export const FALLBACK_IMAGE_SIZE = { width: 16, height: 10 } as const
export const FALLBACK_IMAGE_ASPECT = FALLBACK_IMAGE_SIZE.width / FALLBACK_IMAGE_SIZE.height

// The JPEG start-of-frame markers that carry the frame size. The other FFxx markers in this range
// are not SOF (DHT is C4, JPG is C8, DAC is CC), so they are skipped like any length-prefixed segment.
const JPEG_SOF_MARKERS = new Set([
   0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf,
])

// The root element's opening tag, and its size attributes. A leading space keeps `stroke-width` from matching.
const SVG_START_TAG = /<svg\b[^>]*>/
const SVG_WIDTH = /\swidth\s*=\s*["']([^"']*)["']/
const SVG_HEIGHT = /\sheight\s*=\s*["']([^"']*)["']/
const SVG_VIEW_BOX = /\sviewBox\s*=\s*["']([^"']*)["']/

// An SVG length: a number, then an absolute unit or a percentage.
const SVG_LENGTH = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\s*(px|pt|pc|mm|cm|in|%)?$/i

/** CSS pixels per absolute SVG unit (96 per inch). */
const PX_PER_UNIT: Readonly<Record<string, number>> = {
   px: 1,
   pt: 96 / 72,
   pc: 16,
   mm: 96 / 25.4,
   cm: 96 / 2.54,
   in: 96,
}

// ###################
// # PRIVATE HELPERS #
// ###################

/** One byte of the binary string, masked to 0-255 so a high char code never leaks sign bits. */
function byteAt(binary: string, index: number): number {
   return binary.charCodeAt(index) & 0xff
}

/** A big-endian unsigned 32-bit read, for the PNG IHDR width / height fields. */
function readUint32BE(binary: string, offset: number): number {
   return (
      (byteAt(binary, offset) << 24) |
      (byteAt(binary, offset + 1) << 16) |
      (byteAt(binary, offset + 2) << 8) |
      byteAt(binary, offset + 3)
   ) >>> 0
}

/** Decode the base64 payload of a `data:...;base64,` URL to a binary string. Returns null for a
 *  non-data URL, a non-base64 data URL, or an undecodable payload. */
function decodeDataUrl(dataUrl: string): string | null {
   if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) return null
   const comma = dataUrl.indexOf(',')
   if (comma === -1) return null
   const header = dataUrl.slice(5, comma)
   if (!header.includes(';base64')) return null
   try {
      return atob(dataUrl.slice(comma + 1))
   } catch {
      // Undecodable image data has no size to read.
      return null
   }
}

/** PNG: the IHDR chunk sits right after the 8-byte signature, its width / height at bytes 16 and 20. */
function pngDimensions(binary: string): { width: number; height: number } | null {
   if (binary.length < 24) return null
   return { width: readUint32BE(binary, 16), height: readUint32BE(binary, 20) }
}

/** GIF: width and height are little-endian 16-bit values at bytes 6 and 8 of the logical screen
 *  descriptor. */
function gifDimensions(binary: string): { width: number; height: number } | null {
   if (binary.length < 10) return null
   const width  = byteAt(binary, 6) | (byteAt(binary, 7) << 8)
   const height = byteAt(binary, 8) | (byteAt(binary, 9) << 8)
   return { width, height }
}

/** JPEG: walk the marker segments from byte 2 until a start-of-frame marker, whose segment carries
 *  height then width as big-endian 16-bit values after the 1-byte precision. */
function jpegDimensions(binary: string): { width: number; height: number } | null {
   let offset = 2
   const length = binary.length
   while (offset + 1 < length) {
      // A marker is 0xFF followed by a non-0xFF, non-zero id; skip any 0xFF padding run.
      if (byteAt(binary, offset) !== 0xff) {
         offset++
         continue
      }
      let marker = byteAt(binary, offset + 1)
      while (marker === 0xff && offset + 2 < length) {
         offset++
         marker = byteAt(binary, offset + 1)
      }
      if (JPEG_SOF_MARKERS.has(marker)) {
         if (offset + 8 >= length) return null
         const height = (byteAt(binary, offset + 5) << 8) | byteAt(binary, offset + 6)
         const width  = (byteAt(binary, offset + 7) << 8) | byteAt(binary, offset + 8)
         return { width, height }
      }
      // Not a frame marker: skip its length-prefixed segment (the 2-byte length includes itself).
      const segmentLength = (byteAt(binary, offset + 2) << 8) | byteAt(binary, offset + 3)
      if (segmentLength < 2) return null
      offset += 2 + segmentLength
   }
   return null
}

/** WebP: the RIFF container names its codec at byte 12 (VP8 lossy, VP8L lossless, VP8X extended),
 *  each holding the canvas size in its own packing. */
function webpDimensions(binary: string): { width: number; height: number } | null {
   if (binary.length < 30) return null
   const codec = binary.slice(12, 16)
   if (codec === 'VP8 ') {
      // Simple lossy: after the 3-byte frame tag and the 3-byte start code, two 14-bit LE dimensions.
      const width  = (byteAt(binary, 26) | (byteAt(binary, 27) << 8)) & 0x3fff
      const height = (byteAt(binary, 28) | (byteAt(binary, 29) << 8)) & 0x3fff
      return { width, height }
   }
   if (codec === 'VP8L') {
      // Lossless: a 1-byte signature then 14 bits of width and 14 bits of height, both minus one.
      const b0 = byteAt(binary, 21)
      const b1 = byteAt(binary, 22)
      const b2 = byteAt(binary, 23)
      const b3 = byteAt(binary, 24)
      const width  = 1 + (((b1 & 0x3f) << 8) | b0)
      const height = 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6))
      return { width, height }
   }
   if (codec === 'VP8X') {
      // Extended: canvas width and height minus one, each a 3-byte LE value.
      const width  = 1 + (byteAt(binary, 24) | (byteAt(binary, 25) << 8) | (byteAt(binary, 26) << 16))
      const height = 1 + (byteAt(binary, 27) | (byteAt(binary, 28) << 8) | (byteAt(binary, 29) << 16))
      return { width, height }
   }
   return null
}

/** One side of an SVG in pixels, as the renderer resolves it: an absolute length; a percentage of the viewBox's
 *  side; the viewBox's side when the attribute is missing. Null for a side that does not resolve (a relative unit,
 *  or a percentage with no viewBox). */
function svgSide(attribute: string | undefined, viewBoxSide: number | null): number | null {
   if (attribute === undefined) return viewBoxSide
   const match = SVG_LENGTH.exec(attribute.trim())
   if (match === null) return null
   const value = Number.parseFloat(match[1])
   const unit = (match[2] ?? 'px').toLowerCase()
   if (unit === '%') return viewBoxSide === null ? null : value / 100 * viewBoxSide
   return value * PX_PER_UNIT[unit]
}

/** SVG: the root element's width and height, each falling back to the viewBox's side. */
function svgDimensions(svgText: string): { width: number; height: number } | null {
   const tag = SVG_START_TAG.exec(svgText)?.[0]
   if (tag === undefined) return null
   const viewBox = SVG_VIEW_BOX.exec(tag)?.[1].trim().split(/[\s,]+/).map(Number.parseFloat)
   const hasViewBox = viewBox !== undefined && viewBox.length === 4 && viewBox[2] > 0 && viewBox[3] > 0
   const width = svgSide(SVG_WIDTH.exec(tag)?.[1], hasViewBox ? viewBox[2] : null)
   const height = svgSide(SVG_HEIGHT.exec(tag)?.[1], hasViewBox ? viewBox[3] : null)
   return width !== null && height !== null && width > 0 && height > 0 ? { width, height } : null
}

// ##############
// # PUBLIC API #
// ##############

/** Intrinsic `{ width, height }` in pixels of an image data URL, or null when the format is unrecognized or
 *  the payload cannot be decoded. Supports base64 PNG, JPEG, GIF and WebP, and SVG. */
export function imageDataUrlDimensions(dataUrl: string): { width: number; height: number } | null {
   const svg = svgTextOf(dataUrl)
   if (svg !== null) return svgDimensions(svg)
   const binary = decodeDataUrl(dataUrl)
   if (binary === null || binary.length < 4) return null

   // PNG: the 8-byte signature starts with 0x89 'P' 'N' 'G'.
   if (byteAt(binary, 0) === 0x89 && binary.slice(1, 4) === 'PNG') return pngDimensions(binary)
   // GIF: "GIF87a" / "GIF89a".
   if (binary.slice(0, 3) === 'GIF') return gifDimensions(binary)
   // JPEG: the SOI marker 0xFFD8.
   if (byteAt(binary, 0) === 0xff && byteAt(binary, 1) === 0xd8) return jpegDimensions(binary)
   // WebP: a RIFF container tagged WEBP.
   if (binary.slice(0, 4) === 'RIFF' && binary.slice(8, 12) === 'WEBP') return webpDimensions(binary)

   return null
}
