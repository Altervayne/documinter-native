/*
 * The two ways the app runs a promotion. Promoting a Documint document behaves like Duplicate: a new
 * document with fresh ids and a suffixed name, the original untouched, an infinite canvas paged as A4
 * portrait. Upgrading a Typst document stored in the older sections shape keeps its ids (the open tab, its
 * labels and its compile cache stay valid) and keeps its page geometry, infinite included, so its look does
 * not change beyond what the conversion itself adds.
 */

// -- Utils Imports --
import { freshIds, keepSourceIds, promoteToTypst } from './promote'
import { validateTypstDocument } from './validate'

// -- Type Imports --
import type { DocumintSource, PromotionResult } from './promote'
import type { AssetHash, NodeId } from './types'
import type { ValidationNotice } from './validate'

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

/** Upgrades a legacy Typst document in place. `generateId` only replaces ids the stored document
 *  duplicated, which the older shape did not guard against. */
export function upgradeLegacyTypst(
   source: DocumintSource,
   options: PromotionModeOptions,
): PromotionResult & { notices: ValidationNotice[] } {
   const result = promoteToTypst(source, {
      idFor:             keepSourceIds(),
      assetKeyFor:       options.assetKeyFor,
      infinitePage:      'auto',
      defaultMasterName: options.defaultMasterName,
   })
   const validated = validateTypstDocument(result.document, options.generateId)
   return { ...result, document: validated.document, notices: validated.notices }
}
