/*
 * A Documint document as the Typst document its promotion produces, for the Typst preview of a Documint
 * document and its .typ export: one emitter serves both kinds. Image keys are content hashes, so they are
 * computed once per image source and cached for the session; the cache keeps only the sources of the latest
 * call, so it never outgrows the open document.
 */

// -- Utils Imports --
import { assetKeyLookup, computeAssetKey } from './model/assetKeys'
import { collectPromotionImageSources, type DocumintSource } from './model/promote'
import { promoteForPreview } from './model/promotionModes'

// -- Type Imports --
import type { AssetHash, TypstDocument } from './model/types'

const keyCache = new Map<string, Promise<AssetHash>>()

async function cachedAssetKeys(sources: readonly string[]): Promise<ReadonlyMap<string, AssetHash>> {
   const current = new Set(sources)
   for (const source of keyCache.keys()) {
      if (!current.has(source)) keyCache.delete(source)
   }
   const keys = await Promise.all(sources.map(source => {
      let key = keyCache.get(source)
      if (key === undefined) {
         key = computeAssetKey(source)
         keyCache.set(source, key)
      }
      return key
   }))
   return new Map(sources.map((source, index) => [source, keys[index]]))
}

/** The Typst document promotion makes of `source`, with the source's own ids. */
export async function promoteDocumintForTypst(source: DocumintSource, masterName: string): Promise<TypstDocument> {
   const keys = await cachedAssetKeys(collectPromotionImageSources(source))
   return promoteForPreview(source, { assetKeyFor: assetKeyLookup(keys), defaultMasterName: masterName }).document
}
