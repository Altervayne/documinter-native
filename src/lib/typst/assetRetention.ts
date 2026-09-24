/*
 * Which images the compiler keeps holding: every raster an open document names now, whatever its kind, since a
 * Documint tab registers its images for its Typst preview. The rest is evicted. An image only the undo history
 * still names is evicted too: the document keeps its bytes, so the compile that needs it after an undo sends it
 * again.
 */

// -- Utils Imports --
import { assetPathForKey } from './assetTable'
import { collectPromotionImageSources, type DocumintSource } from './model/promote'
import { referencedAssetKeys } from './model/serialize'

// -- Type Imports --
import type { AssetHash, TypstDocument } from './model/types'

/** An open document as the retention sees it: a Typst document's payload, or a Documint document's content. */
export type RetentionSource =
   | { kind: 'typst'; document: TypstDocument }
   | { kind: 'documint'; source: DocumintSource }

/** The compiler asset paths of every raster the documents name, sorted and each once. `keyFor` gives an image
 *  source's asset key (a Documint document names its images by data URL, not by key). */
export async function retainedAssetPaths(
   sources: readonly RetentionSource[],
   keyFor:  (source: string) => Promise<AssetHash>,
): Promise<string[]> {
   const paths = new Set<string>()
   const add = (path: string | null): void => {
      if (path !== null) paths.add(path)
   }
   for (const source of sources) {
      if (source.kind === 'typst') {
         for (const key of referencedAssetKeys(source.document)) {
            const asset = source.document.assets[key]
            if (asset !== undefined) add(assetPathForKey(key, asset.src))
         }
         continue
      }
      for (const image of collectPromotionImageSources(source.source)) add(assetPathForKey(await keyFor(image), image))
   }
   return [...paths].sort()
}
