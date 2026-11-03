/*
 * The Typst asset table: the frontend half of the compiler's asset store. Every plain image of a document, a
 * raster or an SVG drawing, is named by the SHA-256 of its bytes (`/assets/<hash>.<ext>`), sent to the compiler
 * once per session, and from then on referenced by path, so the emitted source stays small however large the images
 * are. The table remembers which paths the compiler already holds; `forgetRegistrations` drops that record
 * when the compiler turns out to have lost its store, and `retain` evicts what no open document names any more
 * from both sides. Framework-free: the compiler calls are injected.
 */

// -- Utils Imports --
import { walkDocument } from './model/nodeIndex'
import { reportError } from '../errors'

// -- Type Imports --
import type { TypstDocument } from './model/types'

// #############
// # CONSTANTS #
// #############

const ASSET_DIRECTORY = '/assets/'

// The hash is truncated for shorter paths; 128 bits keeps a collision out of reach for a document's images.
const HASH_HEX_LENGTH = 32

/** The raster formats the compiler decodes natively, by data URL MIME type, with the magic bytes each one
 *  starts with. A payload whose bytes disagree with its MIME type stays inline, since the compiler picks its
 *  decoder from the path's extension. */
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

const SVG_TYPE = 'image/svg+xml'

// How the text of an SVG drawing starts, once leading whitespace is gone: its root element or an XML declaration.
const SVG_TEXT_STARTS = ['<svg', '<?xml']

// A missing file's diagnostic, as the compiler words it for a path under the asset folder.
const MISSING_ASSET_PATTERN = /file not found \(searched at \/?assets\//

// #########
// # TYPES #
// #########

/** Sends one asset's bytes to the compiler under its path. Rejects when the compiler refused it. */
export type AssetRegistrar = (path: string, bytes: Uint8Array) => Promise<void>

/** Tells the compiler to keep only the listed asset paths and drop every other one it holds. */
export type AssetEvictor = (keepPaths: readonly string[]) => Promise<void>

/** The path the compiler holds an image data URL under, or null to embed the image inline. */
export type AssetPathResolver = (dataUrl: string) => string | null

export interface TypstAssetTable {
   /** Registers every listed image the compiler does not hold yet, then resolves each image data URL to its
    *  path. An image whose registration failed, or whose format the compiler cannot read, is left out, so it
    *  stays inline. */
   prepare:              (dataUrls: readonly string[]) => Promise<AssetPathResolver>
   /** Forgets which paths the compiler holds, so the next `prepare` sends every image again. */
   forgetRegistrations:  () => void
   /** Drops every asset outside `keepPaths` from the compiler and from this record, so a later `prepare` sends
    *  a dropped image again rather than trusting it is still held. */
   retain:               (keepPaths: readonly string[]) => Promise<void>
}

interface AssetPayload {
   extension: string
   bytes:     Uint8Array<ArrayBuffer>
}

// ###########
// # HELPERS #
// ###########

function startsWith(bytes: Uint8Array, prefix: readonly number[]): boolean {
   return prefix.every((value, index) => bytes[index] === value)
}

/** The MIME type and payload of a data URL, and whether the payload is base64; null for anything else. */
export function dataUrlParts(dataUrl: string): { type: string; base64: boolean; payload: string } | null {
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
      // Undecodable image data draws as a missing image.
      return null
   }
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

/** The bytes and file extension of an image data URL the compiler reads from the asset store: a base64 raster,
 *  or an SVG drawing as its text. Null for anything else (a remote URL, an undecodable or mislabeled payload). */
export function decodeAssetDataUrl(dataUrl: string): AssetPayload | null {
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

/** The asset path the compiler holds an image under, from its asset key (the hash of its bytes) and the MIME
 *  type of its data URL, without decoding a raster. An SVG is decoded, to leave a mislabeled payload out. Null
 *  for a source that decodeAssetDataUrl would not read. */
export function assetPathForKey(key: string, dataUrl: string): string | null {
   if (!dataUrl.startsWith('data:')) return null
   const comma = dataUrl.indexOf(',')
   const mimeType = dataUrl.slice(5, comma === -1 ? undefined : comma).split(';')[0].toLowerCase()
   if (mimeType === SVG_TYPE) return svgDrawingText(dataUrl) === null ? null : `${ASSET_DIRECTORY}${key}.svg`
   const format = RASTER_FORMATS[mimeType]
   return format === undefined ? null : `${ASSET_DIRECTORY}${key}.${format.extension}`
}

/** The asset path for an image's bytes: the first 32 hex digits of their SHA-256, under the asset folder. */
export async function hashedAssetPath(payload: AssetPayload): Promise<string> {
   const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', payload.bytes))
   const hex = Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('').slice(0, HASH_HEX_LENGTH)
   return `${ASSET_DIRECTORY}${hex}.${payload.extension}`
}

/** Every distinct data URL a plain image leaf of the document names, in document order, masters and grid
 *  cells included. A marked-up image is left out: it embeds its own SVG, pixels and all. */
export function collectLeafImageDataUrls(document: TypstDocument): string[] {
   const dataUrls = new Set<string>()
   walkDocument(document, ({ node }) => {
      if (node.kind !== 'block' || node.type !== 'image' || node.imageMarkup || node.asset === undefined) return
      const source = document.assets[node.asset]?.src
      if (source?.startsWith('data:')) dataUrls.add(source)
   })
   return [...dataUrls]
}

/** Every distinct data URL the compiler is sent: the image leaves' (collectLeafImageDataUrls), then the sample
 *  images', which the preview's `image-files` names by their files. */
export function collectImageDataUrls(document: TypstDocument): string[] {
   const dataUrls = new Set(collectLeafImageDataUrls(document))
   for (const image of document.press?.images ?? []) {
      const source = document.assets[image.asset]?.src
      if (source?.startsWith('data:')) dataUrls.add(source)
   }
   return [...dataUrls]
}

/** True when a compiler message reports an asset path the compiler does not hold. */
export function isMissingAssetMessage(message: string): boolean {
   return MISSING_ASSET_PATTERN.test(message)
}

// #########
// # TABLE #
// #########

export function createTypstAssetTable(register: AssetRegistrar, evict?: AssetEvictor): TypstAssetTable {
   // Path per data URL, so an unchanged image is never decoded or hashed twice. Keyed by the data URL string
   // the document already holds, and pruned to the current document on every prepare.
   const pathsByDataUrl = new Map<string, Promise<string | null>>()
   const registeredPaths = new Set<string>()
   const pendingRegistrations = new Map<string, Promise<boolean>>()
   // Bumped by forgetRegistrations, so a registration that started before it cannot mark its path as held.
   let generation = 0

   function registerOnce(path: string, bytesOf: () => Uint8Array | null): Promise<boolean> {
      const pending = pendingRegistrations.get(path)
      if (pending !== undefined) return pending
      const startedGeneration = generation
      const bytes = bytesOf()
      // Undecodable data draws as a missing image: the document's own state, not a failure.
      const registration = bytes === null ? Promise.resolve(false) : register(path, bytes).then(
         () => {
            if (startedGeneration === generation) registeredPaths.add(path)
            return true
         },
         (error: unknown) => {
            reportError('typst.assets.register', error)
            return false
         },
      )
      pendingRegistrations.set(path, registration)
      void registration.then(() => {
         if (pendingRegistrations.get(path) === registration) pendingRegistrations.delete(path)
      })
      return registration
   }

   async function resolveOne(dataUrl: string): Promise<string | null> {
      let decoded: AssetPayload | null = null
      let identity = pathsByDataUrl.get(dataUrl)
      if (identity === undefined) {
         decoded = decodeAssetDataUrl(dataUrl)
         const payload = decoded
         identity = payload === null ? Promise.resolve(null) : hashedAssetPath(payload).catch((error: unknown) => {
            reportError('typst.assets.register', error)
            return null
         })
         pathsByDataUrl.set(dataUrl, identity)
      }
      const path = await identity
      if (path === null) return null
      if (registeredPaths.has(path)) return path
      const isRegistered = await registerOnce(path, () => (decoded ?? decodeAssetDataUrl(dataUrl))?.bytes ?? null)
      return isRegistered ? path : null
   }

   return {
      prepare: async dataUrls => {
         const current = new Set(dataUrls)
         for (const dataUrl of pathsByDataUrl.keys()) {
            if (!current.has(dataUrl)) pathsByDataUrl.delete(dataUrl)
         }
         const paths = await Promise.all(dataUrls.map(resolveOne))
         const resolved = new Map<string, string>()
         dataUrls.forEach((dataUrl, index) => {
            const path = paths[index]
            if (path !== null) resolved.set(dataUrl, path)
         })
         return dataUrl => resolved.get(dataUrl) ?? null
      },
      forgetRegistrations: () => {
         generation += 1
         registeredPaths.clear()
         pendingRegistrations.clear()
      },
      retain: async keepPaths => {
         const kept = new Set(keepPaths)
         const forgetUnkept = (): void => {
            for (const path of registeredPaths) {
               if (!kept.has(path)) registeredPaths.delete(path)
            }
         }
         // Forgotten on both sides of the eviction, so a registration that lands meanwhile is sent again on
         // the next prepare instead of being trusted after the compiler dropped it.
         forgetUnkept()
         await evict?.(keepPaths)
         forgetUnkept()
      },
   }
}
