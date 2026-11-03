/*
 * The rows of a page template's Template items list. Every item the template draws is listed once: its page items
 * (the master's items, in each page scope) and the flow items sitting in its header and footer. Rows are grouped by
 * layer, the front group first, and shown front to back, the reverse of the list order that paints. A page item can be
 * reordered inside its own layer and page scope only; a flow item follows its anchor, so its row is fixed.
 */

// -- Utils Imports --
import { MASTER_SCOPES, masterList } from './model/nodeIndex'

// -- Type Imports --
import type { MasterPages, MasterRegion, NodeId, PageMaster, PlacedNode } from './model/types'

// #########
// # TYPES #
// #########

export type TemplateItemGroup = 'front' | 'back'

export interface TemplateItemRow {
   id:        NodeId
   node:      PlacedNode
   group:     TemplateItemGroup
   /** The page scope of the list the item sits in; null = every page. */
   pages:     MasterPages | null
   /** Where a page item sits in its list; -1 for a flow item. */
   listIndex: number
   /** Sits in the header or the footer, anchored to the text after it. */
   isFlow:    boolean
   /** The reorder scope: a page item moves among the rows sharing it. */
   segment:   string
}

/** A reorder the list asks for: the page item `id` taken to `index` of its own list. */
export interface TemplateItemMove {
   id:    NodeId
   index: number
}

// #############
// # CONSTANTS #
// #############

const FLOW_REGIONS: readonly MasterRegion[] = ['header', 'footer']

const GROUP_ORDER: readonly TemplateItemGroup[] = ['front', 'back']

// ###########
// # HELPERS #
// ###########

function segmentOf(group: TemplateItemGroup, pages: MasterPages | null): string {
   return `${group}:${pages ?? 'every'}`
}

function pageItemRow(node: PlacedNode, pages: MasterPages | null, listIndex: number): TemplateItemRow {
   const group = node.layer === 'background' ? 'back' : 'front'
   return { id: node.id, node, group, pages, listIndex, isFlow: false, segment: segmentOf(group, pages) }
}

function flowItemRow(node: PlacedNode, pages: MasterPages | null): TemplateItemRow {
   return { id: node.id, node, group: 'front', pages, listIndex: -1, isFlow: true, segment: segmentOf('front', pages) }
}

/** The rows of one scope, page items front to back, then the flow items of its header and footer. */
function scopeRows(master: PageMaster, pages: MasterPages | null): TemplateItemRow[] {
   const items = masterList(master, 'items', pages) ?? []
   const pageRows = items.flatMap((node, index) => (node.kind === 'placed' ? [pageItemRow(node, pages, index)] : []))
   const flowRows = FLOW_REGIONS.flatMap(region => (masterList(master, region, pages) ?? []).flatMap(node => (node.kind === 'placed' ? [flowItemRow(node, pages)] : [])))
   return [...pageRows.reverse(), ...flowRows]
}

// ##############
// # PUBLIC API #
// ##############

/** Every row of the template in display order: the front group, then the group behind the text, each scope after the
 *  one before (every page, first page, following pages). */
export function templateItemRows(master: PageMaster): TemplateItemRow[] {
   const rows = MASTER_SCOPES.flatMap(pages => scopeRows(master, pages))
   return GROUP_ORDER.flatMap(group => rows.filter(row => row.group === group))
}

/** The move a drag of `activeId` onto `overId` makes, or null when it is refused: either row is a flow item or
 *  unknown, the two sit in different layers or page scopes, or they are the same row. */
export function templateItemMove(rows: readonly TemplateItemRow[], activeId: NodeId, overId: NodeId): TemplateItemMove | null {
   const active = rows.find(row => row.id === activeId)
   const over = rows.find(row => row.id === overId)
   if (active === undefined || over === undefined || active.id === over.id) return null
   if (active.isFlow || over.isFlow || active.segment !== over.segment) return null
   return { id: active.id, index: over.listIndex }
}

/** Which edge of the row `overId` the dragged row lands on: after it when the row moves down the list as shown,
 *  before it when it moves up; null while the drop is refused. */
export function templateItemDropSide(rows: readonly TemplateItemRow[], activeId: NodeId, overId: NodeId): 'before' | 'after' | null {
   if (templateItemMove(rows, activeId, overId) === null) return null
   const activeIndex = rows.findIndex(row => row.id === activeId)
   const overIndex = rows.findIndex(row => row.id === overId)
   return activeIndex < overIndex ? 'after' : 'before'
}
