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
import { decodeAssetDataUrl, rasterExtension, svgDrawingText, SVG_TYPE } from '../imageData'

// -- Type Imports --
import type { ImageDataPayload } from '../imageData'
import type { TypstDocument } from './model/types'

// #############
// # CONSTANTS #
// #############

const ASSET_DIRECTORY = '/assets/'

// The hash is truncated for shorter paths; 128 bits keeps a collision out of reach for a document's images.
const HASH_HEX_LENGTH = 32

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

// ###########
// # HELPERS #
// ###########

/** The asset path the compiler holds an image under, from its asset key (the hash of its bytes) and the MIME
 *  type of its data URL, without decoding a raster. An SVG is decoded, to leave a mislabeled payload out. Null
 *  for a source that decodeAssetDataUrl would not read. */
export function assetPathForKey(key: string, dataUrl: string): string | null {
   if (!dataUrl.startsWith('data:')) return null
   const comma = dataUrl.indexOf(',')
   const mimeType = dataUrl.slice(5, comma === -1 ? undefined : comma).split(';')[0].toLowerCase()
   if (mimeType === SVG_TYPE) return svgDrawingText(dataUrl) === null ? null : `${ASSET_DIRECTORY}${key}.svg`
   const extension = rasterExtension(mimeType)
   return extension === null ? null : `${ASSET_DIRECTORY}${key}.${extension}`
}

/** The asset path for an image's bytes: the first 32 hex digits of their SHA-256, under the asset folder. */
export async function hashedAssetPath(payload: ImageDataPayload): Promise<string> {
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
      let decoded: ImageDataPayload | null = null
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
