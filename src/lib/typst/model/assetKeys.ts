/*
 * Asset keys and asset records. A key is the compiler's asset name: the first 32 hex digits of the SHA-256
 * of the decoded image bytes (an SVG drawing's text), so a promoted image lands on the path the compiler
 * already uses. A payload the asset store does not read (a remote URL, mislabeled bytes) is keyed by the
 * SHA-256 of its text instead and stays inline when emitted. Hashing is asynchronous, so callers compute every key first
 * and hand promotion a synchronous lookup.
 */

// -- Utils Imports --
import { decodeAssetDataUrl } from '../../imageData'

// -- Type Imports --
import type { AssetHash, TypstAsset } from './types'

// The hash is truncated for shorter asset paths; 128 bits keeps a collision out of reach for one document.
const HASH_HEX_LENGTH = 32

/** The first 32 hex digits of the SHA-256 of `bytes`: the naming scheme of every asset file. */
export async function contentHash(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
   const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
   return Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('').slice(0, HASH_HEX_LENGTH)
}

/** The asset key of one image source (a data URL, or any other image reference). */
export async function computeAssetKey(source: string): Promise<AssetHash> {
   const decoded = decodeAssetDataUrl(source)
   return contentHash(decoded === null ? new TextEncoder().encode(source) : decoded.bytes)
}

/** Keys for many sources at once, each distinct source hashed once. */
export async function prepareAssetKeys(sources: Iterable<string>): Promise<ReadonlyMap<string, AssetHash>> {
   const distinct = [...new Set(sources)]
   const keys = await Promise.all(distinct.map(computeAssetKey))
   return new Map(distinct.map((source, index) => [source, keys[index]]))
}

/** A synchronous key lookup over prepared keys. Throws on a source that was not prepared, which is a
 *  caller bug: promotion must never invent a key. */
export function assetKeyLookup(keys: ReadonlyMap<string, AssetHash>): (source: string) => AssetHash {
   return source => {
      const key = keys.get(source)
      if (key === undefined) throw new Error('Asset key requested for an image source that was not prepared')
      return key
   }
}

/** The stored record for an image: its bytes live inside the document, as the data URL itself. */
export function assetRecordFor(source: string, dimensions?: { width?: number; height?: number }): TypstAsset {
   const record: TypstAsset = { src: source }
   if (dimensions?.width !== undefined && dimensions.width > 0) record.widthPx = dimensions.width
   if (dimensions?.height !== undefined && dimensions.height > 0) record.heightPx = dimensions.height
   return record
}
