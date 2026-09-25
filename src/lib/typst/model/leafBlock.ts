/*
 * A leaf seen as the shared Block the block editors take, and a block editor's patch turned back into a
 * leaf patch. An image leaf names its bytes by asset key while the editors show and upload a data URL, so
 * the bytes are looked up on the way in, and an uploaded data URL comes back out for the caller to key
 * (hashing is asynchronous, so it cannot happen here).
 */

// -- Type Imports --
import type { Block } from '../../../types'
import type { LeafPatch } from './operations'
import type { AssetHash, BlockNode, TypstAsset } from './types'

/** Block fields a leaf never carries: the container's, the paginator's, and the image bytes. */
const NON_LEAF_KEYS = ['id', 'type', 'left', 'right', 'ratio', 'paragraphFragment', 'src'] as const

/** The leaf as a Block, with an image's data URL resolved from the asset table ('' when it has none). The
 *  data bindings stay behind: no block editor knows them, and they are edited through their own
 *  operations. */
export function leafAsBlock(leaf: BlockNode, assets: Readonly<Record<AssetHash, TypstAsset>>): Block {
   const { kind: _kind, asset, showWhen: _showWhen, rowBindings: _rowBindings, columnAlign: _columnAlign, ...fields } = leaf
   const block: Block = { ...fields }
   if (leaf.type === 'image') block.src = asset === undefined ? '' : assets[asset]?.src ?? ''
   return block
}

/** A block editor's patch as a leaf patch. `source` is the image data URL the patch set: an empty one
 *  clears the leaf's asset here, a non-empty one is left for the caller to key and register. */
export function leafPatchFromBlockPatch(patch: Partial<Block>): { patch: LeafPatch; source: string | null } {
   const leafPatch: Record<string, unknown> = {}
   for (const [key, value] of Object.entries(patch)) {
      if (!(NON_LEAF_KEYS as readonly string[]).includes(key)) leafPatch[key] = value
   }
   if (!('src' in patch)) return { patch: leafPatch as LeafPatch, source: null }
   const source = patch.src ?? ''
   if (source === '') {
      leafPatch.asset = undefined
      return { patch: leafPatch as LeafPatch, source: null }
   }
   return { patch: leafPatch as LeafPatch, source }
}
