/*
 * Where a paste from the page background lands: where a catalog card of the payload's representative kind, dropped at
 * the right-click's point, would land. A place that names an index of the main flow is turned into "before node X" (or
 * the end of the flow), so it keeps meaning the same spot if the flow moves while the clipboard is being read.
 */

// -- Utils Imports --
import { placeOfDrop } from '../catalogDropTarget'
import { representativeKind } from './paste'

// -- Type Imports --
import type { CatalogBlockKind } from '../blockKinds'
import type { CatalogDropTarget } from '../catalogDropTarget'
import type { InsertionPlace } from '../catalogInsertion'
import type { FlowNode, TypstDocument } from '../model/types'

const NO_OFFSET = { unit: 'mm', value: 0 } as const

/** The place for the payload (a paragraph's while it is not known yet), or null where no card lands at the point. A
 *  kind the page offers no card for (a page break while a page template is open) falls back to a paragraph's spot, and
 *  the paste's own dry run says why it cannot land there. */
export function pagePastePlace(
   document: TypstDocument,
   payload: { nodes: readonly FlowNode[] } | null,
   dropOf: (kind: CatalogBlockKind) => CatalogDropTarget | null,
): InsertionPlace | null {
   const target = (payload === null ? null : dropOf(representativeKind(payload))) ?? dropOf('paragraph')
   if (target === null) return null
   const place = placeOfDrop(target)
   if (place.kind !== 'flowIndex') return place
   const before = document.flow[place.index]
   return before === undefined ? { kind: 'end' } : { kind: 'anchored', anchorId: before.id, dx: NO_OFFSET, dy: NO_OFFSET }
}
