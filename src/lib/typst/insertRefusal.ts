/*
 * Why a catalog kind cannot be inserted at a place in a list, for the Insert menus: a dry run of the insert itself
 * on the kind's new node, then which rule refused it. Only two refusals are worth saying, because the author can
 * act on them: a page break sits between top-level blocks only, and a repeat's template holds nothing that prints
 * once per document or per page, nor another repeat. Anything else never applies there and is left out.
 */

// -- Utils Imports --
import { newCatalogNode } from './catalogInsertion'
import { insertNodes } from './model/operations'
import { isInTemplate, templateMayHold } from './model/repeatPlacement'
import { resolveParent } from './model/treeUpdate'

// -- Type Imports --
import type { CatalogBlockKind } from './blockKinds'
import type { NodeId, ParentRef, TypstDocument } from './model/types'
import type { T } from '../i18n'

/** A refusal the menu says, or `other` for one it leaves the kind out over. */
export type InsertRefusal = 'topLevelOnly' | 'insideRepeat' | 'other'

/** Why inserting a new `kind` at `index` of `parent` does nothing, or null when it would land. */
export function insertRefusal(document: TypstDocument, kind: CatalogBlockKind, parent: ParentRef, index: number, t: T): InsertRefusal | null {
   let issued = 0
   const node = newCatalogNode(kind, t, (): NodeId => `insert-dry-run-${issued++}`)
   if (insertNodes(document, parent, index, [node]).touched.length > 0) return null
   const context = resolveParent(document, parent)
   if (context === null) return 'other'
   if (node.kind === 'break' && parent.kind !== 'flow') return 'topLevelOnly'
   if (isInTemplate(document, context.ancestors) && !templateMayHold(node)) return 'insideRepeat'
   return 'other'
}
