/*
 * A leaf seen as the shared Block the block editors take, and a block editor's patch turned back into a
 * leaf patch. An image leaf names its bytes by asset key while the editors show and upload a data URL, so
 * the bytes are looked up on the way in, and an uploaded data URL comes back out for the caller to key
 * (hashing is asynchronous, so it cannot happen here). The data keys of a leaf (its rules, row bindings, cell
 * rules, text ranges and the properties it reads from the data) are listed once here, with the table's column alignment, column widths, header repeat, header
 * row and lines, an image's fit, a leaf's spacing in points and its text color beside them in the model keys: all of them stay behind on the way in, a patch never carries
 * them back, and the writer and the parser read the same lists. The table's and the image's are layout, not data, so
 * a payload without a Press may carry them.
 */

// -- Type Imports --
import type { Block } from '../../../types'
import type { LeafPatch } from './operations'
import type { AssetHash, BlockNode, LeafAlign, LeafBlock, LeafType, TypstAsset } from './types'

/** The keys of a leaf that bind it to the data. No block editor knows them; each has operations of its own. */
export const DATA_LEAF_KEYS = ['rules', 'rowBindings', 'cellRules', 'ranges', 'from'] as const satisfies readonly (keyof LeafBlock)[]

/** The keys of a leaf no block editor knows: its data keys, the table's column alignment and widths, its header
 *  repeat, its header row and its lines, an image's fit, a text leaf's slot setting and color, a paragraph's style, a
 *  divider's look, and the space around it. */
export const MODEL_LEAF_KEYS = [...DATA_LEAF_KEYS, 'columnAlign', 'columnWidths', 'headerRepeat', 'headerRow', 'lines', 'lineEdges', 'fit', 'slot', 'spaceAbovePt', 'spaceBelowPt', 'color', 'styleId', 'divider'] as const satisfies readonly (keyof LeafBlock)[]

export type LeafModelKey = typeof MODEL_LEAF_KEYS[number]

/** A leaf's model keys, which its Block form leaves behind, and whether it is justified, which a Block cannot say. */
export type LeafBindings = Pick<LeafBlock, LeafModelKey> & { justify?: true }

/** The text leaf types: their lines can be justified and their text takes a color of its own. */
export const JUSTIFIABLE_LEAF_TYPES: ReadonlySet<LeafType | Block['type']> = new Set<LeafType>(['p', 'h2', 'h3', 'h4', 'quote', 'callout', 'list', 'checklist'])

/** The side a leaf's alignment puts it on: justified lines start on the left. */
export function sideOfAlign(align: LeafAlign | undefined): Block['align'] {
   return align === 'justify' ? 'left' : align
}

/** Block fields a leaf never carries: the container's, the paginator's, and the image bytes. */
const NON_LEAF_KEYS = ['id', 'type', 'left', 'right', 'ratio', 'paragraphFragment', 'src'] as const

/** The model keys of a leaf, each only when the leaf has it. */
export function leafBindings(leaf: LeafBlock): LeafBindings {
   const bindings: Record<string, unknown> = {}
   for (const key of MODEL_LEAF_KEYS) if (leaf[key] !== undefined) bindings[key] = leaf[key]
   if (leaf.align === 'justify' && JUSTIFIABLE_LEAF_TYPES.has(leaf.type)) bindings.justify = true
   return bindings as LeafBindings
}

/** The leaf as a Block, with an image's data URL resolved from the asset table ('' when it has none). The
 *  model keys stay behind. */
export function leafAsBlock(leaf: BlockNode, assets: Readonly<Record<AssetHash, TypstAsset>>): Block {
   const { kind: _kind, asset, ...rest } = leaf
   const fields: Record<string, unknown> = { ...rest }
   for (const key of MODEL_LEAF_KEYS) delete fields[key]
   if (leaf.align === 'justify') delete fields.align
   const block = fields as unknown as Block
   if (leaf.type === 'image') block.src = asset === undefined ? '' : assets[asset]?.src ?? ''
   return block
}

/** A block editor's patch as a leaf patch. `source` is the image data URL the patch set: an empty one
 *  clears the leaf's asset here, a non-empty one is left for the caller to key and register. */
export function leafPatchFromBlockPatch(patch: Partial<Block>): { patch: LeafPatch; source: string | null } {
   const leafPatch: Record<string, unknown> = {}
   for (const [key, value] of Object.entries(patch)) {
      if (!(NON_LEAF_KEYS as readonly string[]).includes(key) && !(MODEL_LEAF_KEYS as readonly string[]).includes(key)) leafPatch[key] = value
   }
   if (!('src' in patch)) return { patch: leafPatch as LeafPatch, source: null }
   const source = patch.src ?? ''
   if (source === '') {
      leafPatch.asset = undefined
      return { patch: leafPatch as LeafPatch, source: null }
   }
   return { patch: leafPatch as LeafPatch, source }
}
