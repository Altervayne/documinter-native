/*
 * Template mode, read off the model: which page template a node belongs to, the node a template list holds it
 * under, the pages that list prints on, what a click, a double-click or a panel selection does in either mode, and
 * which pages use a template. The mode itself is tab state, never part of the document; a mode naming a template
 * an undo took away reads as off, so nothing has to keep the two in step.
 */

// -- Utils Imports --
import { findMaster, findNode } from './model/nodeIndex'
import { canEditContent, movableTargetOf, type CanvasMode } from './editPermissions'
import { isSlot } from './model/slotSetting'

// -- Type Imports --
import type { MasterPages, MasterRegion, NodeId, TypstDocument } from './model/types'

// #########
// # TYPES #
// #########

/** The pages a template list prints on: every page, document page one, or every page after it. */
export type ShowsOn = 'every' | MasterPages

/** A node held directly by one list of a page template. */
export interface TemplateListEntry {
   masterId: NodeId
   region:   MasterRegion
   showsOn:  ShowsOn
   nodeId:   NodeId
}

/** What a double-click on a node of the page asks for: template mode on a template with that node selected, or
 *  the node's own editor window. */
export type PageDoubleClick =
   | { kind: 'enterTemplate'; masterId: NodeId; selectId: NodeId }
   | { kind: 'edit'; nodeId: NodeId }

// ##############
// # PUBLIC API #
// ##############

/** The page template a mode names, or null when there is none or the template is gone. */
export function activeTemplate(document: TypstDocument, masterId: NodeId | null): NodeId | null {
   return masterId !== null && findMaster(document, masterId) !== null ? masterId : null
}

/** The canvas mode a template id stands for. */
export function canvasModeOf(templateMasterId: NodeId | null): CanvasMode {
   return templateMasterId === null ? 'content' : 'template'
}

/** The page template a node sits in, at any depth, or null for a node of the main flow or an unknown id. */
export function masterOfNode(document: TypstDocument, nodeId: NodeId): NodeId | null {
   const location = findNode(document, nodeId)
   if (location === null || location.region === 'flow') return null
   return location.ancestors[0] ?? null
}

/** Whether a node belongs to a page template. */
export function isTemplateNode(document: TypstDocument, nodeId: NodeId): boolean {
   return masterOfNode(document, nodeId) !== null
}

/** The template list entry holding a node: the node itself when a template list holds it directly, else the
 *  top-level template node around it. Null for flow content. */
export function templateEntryOf(document: TypstDocument, nodeId: NodeId): TemplateListEntry | null {
   const masterId = masterOfNode(document, nodeId)
   if (masterId === null) return null
   const location = findNode(document, nodeId)
   const topId = location === null ? null : location.ancestors[1] ?? nodeId
   const top = topId === null ? null : findNode(document, topId)
   if (top === null || top.parent.kind !== 'masterRegion') return null
   return { masterId, region: top.parent.region, showsOn: top.parent.pages ?? 'every', nodeId: top.node.id }
}

/** Whether selecting a node takes the canvas out of template mode: a node of the main flow does. */
export function leavesTemplateMode(document: TypstDocument, nodeId: NodeId | null): boolean {
   if (nodeId === null) return false
   const location = findNode(document, nodeId)
   return location !== null && location.region === 'flow'
}

/**
 * What a click on a node of the page selects. A placed item is an object: the first click on anything in it
 * selects the item, a second one what was clicked, for a flow item in content mode and a page item in template
 * mode. In content mode a page template item is filled, not built: a click on a slot selects the slot to type in
 * it, anything else in a page item selects the item. Nothing of the main flow is selected in template mode.
 */
export function clickSelection(document: TypstDocument, nodeId: NodeId, mode: CanvasMode, selectedId: NodeId | null): NodeId | null {
   const location = findNode(document, nodeId)
   if (location === null) return null
   const isFlow = location.region === 'flow'
   if (mode === 'template' && isFlow) return null
   const item = movableTargetOf(document, nodeId)
   if (item === null) return nodeId
   if (mode === 'content' && !isFlow) return isSlot(location.node) ? nodeId : item
   const isInsideItem = selectedId !== null && movableTargetOf(document, selectedId) === item
   return isInsideItem ? nodeId : item
}

/** What a double-click on a node of the page does: outside template mode a template node opens template mode with
 *  its item selected (a slot, the slot); anything else opens its editor. */
export function doubleClickAction(document: TypstDocument, nodeId: NodeId, mode: CanvasMode): PageDoubleClick {
   const masterId = masterOfNode(document, nodeId)
   if (mode === 'content' && masterId !== null) {
      const node = findNode(document, nodeId)?.node
      const selectId = node !== undefined && isSlot(node) ? nodeId : movableTargetOf(document, nodeId) ?? nodeId
      return { kind: 'enterTemplate', masterId, selectId }
   }
   return { kind: 'edit', nodeId }
}

/** Whether a node's editor window shows in a mode: never over content that mode keeps read-only, such as header
 *  and footer text outside template mode. A node missing from the document keeps its window, which closes itself
 *  on finding the node gone, and an insert asks for its window before its node reaches this document. */
export function showsEditorWindow(document: TypstDocument, nodeId: NodeId, mode: CanvasMode): boolean {
   return findNode(document, nodeId) === null || canEditContent(document, nodeId, mode)
}

/** Whether a page template holds nothing at all: no header, footer or item on any of its pages. */
export function isEmptyTemplate(document: TypstDocument, masterId: NodeId): boolean {
   const master = findMaster(document, masterId)
   if (master === null) return false
   const lists = [master.header, master.footer, master.items, master.first?.header, master.first?.footer, master.first?.items,
      master.following?.header, master.following?.footer, master.following?.items]
   return lists.every(list => list === undefined || list.length === 0)
}

/** The 0-based pages laid out with `masterId`, from the template of each page. */
export function pagesUsing(pageMasters: readonly { id: NodeId }[], masterId: NodeId): number[] {
   return pageMasters.flatMap((master, page) => (master.id === masterId ? [page] : []))
}

/** Pages as a template's "Used by" reads them, 1-based: one page, one run, or runs joined. Null for none. */
export function usedByText(pages: readonly number[], words: { page: string; pages: string }): string | null {
   if (pages.length === 0) return null
   const runs: [number, number][] = []
   for (const page of pages) {
      const last = runs[runs.length - 1]
      if (last !== undefined && last[1] === page - 1) last[1] = page
      else runs.push([page, page])
   }
   return runs.map(([first, last]) => (first === last
      ? words.page.replace('{page}', String(first + 1))
      : words.pages.replace('{first}', String(first + 1)).replace('{last}', String(last + 1)))).join(', ')
}
