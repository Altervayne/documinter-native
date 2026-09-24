/*
 * The two ways the app runs a promotion. Promoting a Documint document behaves like Duplicate: a new
 * document with fresh ids and a suffixed name, the original untouched, an infinite canvas paged as A4
 * portrait. The Typst preview of a Documint document runs the same promotion with the source's own ids,
 * so it shows what promotion produces while its labels and compile cache stay stable across compiles.
 */

// -- Utils Imports --
import { freshIds, keepSourceIds, promoteToTypst } from './promote'

// -- Type Imports --
import type { DocumintSource, PromotionReport, PromotionResult } from './promote'
import type { AssetHash, NodeId } from './types'

export interface PromotionModeOptions {
   assetKeyFor:       (source: string) => AssetHash
   defaultMasterName: string
   generateId:        () => NodeId
}

const PROMOTED_TITLE_SUFFIX = ' (Typst)'

/** The name of a promoted copy. The page keeps the original title: the title node owns its own text. */
export function promotedCopyTitle(title: string): string {
   return `${title}${PROMOTED_TITLE_SUFFIX}`
}

export function promoteAsCopy(source: DocumintSource, options: PromotionModeOptions): PromotionResult {
   const result = promoteToTypst(source, {
      idFor:             freshIds(options.generateId),
      assetKeyFor:       options.assetKeyFor,
      infinitePage:      'a4-portrait',
      defaultMasterName: options.defaultMasterName,
   })
   return { ...result, meta: { ...result.meta, title: promotedCopyTitle(result.meta.title) } }
}

/** What promoting `source` carries over and drops, known at once: the report never depends on the image keys,
 *  so it runs without hashing the images. */
export function promotionReport(source: DocumintSource): PromotionReport {
   return promoteToTypst(source, {
      idFor:             keepSourceIds(),
      assetKeyFor:       image => image,
      infinitePage:      'a4-portrait',
      defaultMasterName: '',
   }).report
}

/** The promotion the Typst preview of a Documint document compiles: the copy's settings, the source's ids. */
export function promoteForPreview(
   source: DocumintSource,
   options: Omit<PromotionModeOptions, 'generateId'>,
): PromotionResult {
   return promoteToTypst(source, {
      idFor:             keepSourceIds(),
      assetKeyFor:       options.assetKeyFor,
      infinitePage:      'a4-portrait',
      defaultMasterName: options.defaultMasterName,
   })
}
