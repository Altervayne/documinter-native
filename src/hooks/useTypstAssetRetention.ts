// -- React Imports --
import { useEffect, useRef } from 'react'

// -- Type Imports --
import type { OpenDocument, SaveStatus } from '../types'
import type { AssetHash } from '../lib/typst/model/types'
import type { RetentionSource } from '../lib/typst/assetRetention'

// -- Lib Imports --
import { isTauri } from '../lib/platform'
import { retainedAssetPaths } from '../lib/typst/assetRetention'
import { computeAssetKey } from '../lib/typst/model/assetKeys'
import { nativeAssetTable } from '../lib/typst/nativeAssetTable'
import { reportError } from '../lib/errors'

// Asset keys of Documint images by data URL, kept to the images of the latest pass so it never outgrows the open
// documents.
const keyCache = new Map<string, Promise<AssetHash>>()

function cachedAssetKey(source: string): Promise<AssetHash> {
   let key = keyCache.get(source)
   if (key === undefined) {
      key = computeAssetKey(source)
      keyCache.set(source, key)
   }
   return key
}

function retentionSourceOf(document: OpenDocument): RetentionSource {
   if (document.kind === 'typst') return { kind: 'typst', document: document.typst }
   const { meta, sections, docTheme, docAccent, presentation, format } = document
   return { kind: 'documint', source: { meta, sections, docTheme, docAccent, presentation, format } }
}

async function retainOpenDocumentAssets(documents: readonly OpenDocument[]): Promise<void> {
   const touched = new Set<string>()
   const paths = await retainedAssetPaths(documents.map(retentionSourceOf), source => {
      touched.add(source)
      return cachedAssetKey(source)
   })
   for (const source of keyCache.keys()) {
      if (!touched.has(source)) keyCache.delete(source)
   }
   await nativeAssetTable.retain(paths)
}

/**
 * Keeps the compiler's image store to what the open documents name, evicting the rest whenever that set can have
 * shrunk: a tab closing or opening, a tab switch, and a save. Between two of those moments the store holds at
 * most the images of the open documents plus the ones added or brought back by undo since. Native only: the
 * browser has no compiler.
 */
export function useTypstAssetRetention(openDocuments: readonly OpenDocument[], activeTabKey: string | null, activeSaveStatus: SaveStatus): void {
   const documentsRef = useRef(openDocuments)
   useEffect(() => { documentsRef.current = openDocuments }, [openDocuments])

   const tabSet = openDocuments.map(document => document.tabKey).join('\u0000')
   const hasJustSaved = activeSaveStatus === 'saved'
   useEffect(() => {
      if (!isTauri()) return
      // Unused images stay in the compiler until the next moment that evicts; nothing the writer sees.
      retainOpenDocumentAssets(documentsRef.current).catch(error => {
         reportError('typst.assets.retain', error, {}, { kind: 'degraded' })
      })
   }, [tabSet, activeTabKey, hasJustSaved])
}
