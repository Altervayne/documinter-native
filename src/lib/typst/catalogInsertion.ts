/*
 * What inserting a catalog card does to a Typst document: the new node a card stands for (text blocks, and the
 * paragraphs a new grid, columns or placed item holds, start empty; the Slot card is an empty paragraph set as a
 * slot; the others take the Documint block picker's defaults), and where it lands: in the flow, or in a grid cell or a placed item's body, where it takes the place of
 * a lone empty paragraph. A node is built once, outside the commit, so an operation that runs again against the
 * freshest state inserts the very same ids.
 */

// -- Utils Imports --
import { mkBlock } from '../document'
import { findNode } from './model/nodeIndex'
import { isEmptyNode } from './emptyNodes'
import { insertNodes, removeNodes } from './model/operations'
import { anchoredIndicesIn } from './model/placedAnchors'
import { insertAnchoredShape, insertMasterItem, insertMasterShape } from './model/placedOperations'
import { newRepeatNode } from './model/repeatOperations'
import { isSlot } from './model/slotSetting'
import { resolveParent } from './model/treeUpdate'
import { isShapeCardKind } from './blockKinds'
import { newShapeNode } from './shapeDefaults'
import { NEW_DIVIDER_COLOR } from './styles/divider'

// -- Type Imports --
import type { CatalogBlockKind, ShapeCardKind } from './blockKinds'
import type { NewShape } from './model/placedOperations'
import type {
   BlockNode, FlowNode, Length, LeafType, MasterPages, NodeId, OperationResult, ParentRef, PlacedLock, PlacedNode, TypstDocument,
} from './model/types'
import type { T } from '../i18n'

// #########
// # TYPES #
// #########

/** Where a new node goes: right after a node, at an index of the main flow, at an index of a grid cell, a placed
 *  item's body or a page template's header or footer (`replaces` names the lone empty paragraph it takes the place
 *  of), right before the node a placed item is anchored to at offsets from it (a Placed item card or a new shape
 *  dropped at a point), into a new item of a page template at offsets from the page's top-left corner (`itemId` names the item
 *  a card other than the Placed item card is wrapped in), a new shape item on a page list of a template (every page
 *  when `pages` is null) with the lock it starts with, or at the end of the flow. */
export type InsertionPlace =
   | { kind: 'after'; nodeId: NodeId }
   | { kind: 'flowIndex'; index: number }
   | { kind: 'body'; parent: ParentRef; index: number; replaces: NodeId | null }
   | { kind: 'anchored'; anchorId: NodeId; dx: Length; dy: Length }
   | { kind: 'pageItem'; masterId: NodeId; itemId: NodeId; dx: Length; dy: Length }
   | { kind: 'pageShape'; masterId: NodeId; pages: MasterPages | null; dx: Length; dy: Length; lock: PlacedLock | null }
   | { kind: 'end' }

// #############
// # CONSTANTS #
// #############

// A new placed item is a frame this wide, one empty line tall until it is filled.
export const PLACED_DEFAULT_WIDTH: Length = { unit: 'mm', value: 60 }

// A slot made a page item gets a frame this tall, so its overflow rule has a height to hold to.
const SLOT_ITEM_HEIGHT: Length = { unit: 'mm', value: 20 }

// A new page number reads "Page 1 of N".
const NEW_PAGE_NUMBER_STYLE = 'pageOf'

// #########
// # NODES #
// #########

/** A leaf with the Documint picker's defaults for its type, under a fresh id. */
function defaultLeaf(type: LeafType, t: T, newId: () => NodeId): BlockNode {
   const { id: _id, type: _type, left: _left, right: _right, ratio: _ratio, src: _src, paragraphFragment: _fragment, ...fields } = mkBlock(type, t)
   return { ...fields, kind: 'block', id: newId(), type }
}

/** A text leaf that starts empty: placeholder text never prints on a Typst page, so its editor opens instead. */
function emptyTextLeaf(type: LeafType, t: T, newId: () => NodeId): BlockNode {
   return { ...defaultLeaf(type, t, newId), richText: [] }
}

/** The node a catalog card inserts. */
export function newCatalogNode(kind: CatalogBlockKind | ShapeCardKind, t: T, newId: () => NodeId): FlowNode {
   if (isShapeCardKind(kind)) return newShapeNode(kind, newId)
   switch (kind) {
      case 'paragraph':  return emptyTextLeaf('p', t, newId)
      case 'heading':    return emptyTextLeaf('h2', t, newId)
      case 'quote':      return emptyTextLeaf('quote', t, newId)
      case 'callout':    return emptyTextLeaf('callout', t, newId)
      case 'list':       return defaultLeaf('list', t, newId)
      case 'checklist':  return defaultLeaf('checklist', t, newId)
      case 'divider':    return { ...defaultLeaf('hr', t, newId), divider: { color: NEW_DIVIDER_COLOR } }
      case 'image':      return defaultLeaf('image', t, newId)
      case 'figure':     return { ...defaultLeaf('image', t, newId), caption: t.typstCatalogFigureCaption }
      case 'table':      return defaultLeaf('table', t, newId)
      case 'graph':      return defaultLeaf('graph', t, newId)
      case 'diagram':    return defaultLeaf('diagram', t, newId)
      // A Typst document writes its equations in Typst math.
      case 'math':       return { ...defaultLeaf('math', t, newId), mathLang: 'typst', typstMath: '' }
      case 'code':       return defaultLeaf('code', t, newId)
      case 'grid-row': {
         const id = newId()
         return {
            kind:      'grid',
            id,
            columns:   [{ kind: 'fr', value: 1 }, { kind: 'fr', value: 1 }],
            // In millimetres, as the Block panel sets it: 4 mm is about one em of body text.
            columnGap: { unit: 'mm', value: 4 },
            cells:     [
               { id: newId(), body: [emptyTextLeaf('p', t, newId)] },
               { id: newId(), body: [emptyTextLeaf('p', t, newId)] },
            ],
         }
      }
      case 'columns': {
         const id = newId()
         return { kind: 'columns', id, count: 2, body: [emptyTextLeaf('p', t, newId)] }
      }
      case 'placed': {
         const id = newId()
         return {
            kind: 'placed', id, dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 0 }, width: PLACED_DEFAULT_WIDTH,
            body: [emptyTextLeaf('p', t, newId)],
         }
      }
      case 'page-break': return { kind: 'break', id: newId(), break: 'page' }
      case 'contents':   return { kind: 'contents', id: newId() }
      case 'slot':       return { ...emptyTextLeaf('p', t, newId), slot: { label: t.typstNodeSlot, placeholder: '' } }
      case 'raw':        return { kind: 'raw', id: newId(), source: '' }
      case 'page-number': return { kind: 'pageNumber', id: newId(), style: NEW_PAGE_NUMBER_STYLE }
      // No array yet: it prints nothing until one is chosen, its template one empty paragraph.
      case 'repeat':     return newRepeatNode(newId)
   }
}

/** True when a new node prints nothing until it is filled in, so its editor window opens on insert. A slot is
 *  left empty on purpose: it is filled later, from the page. */
export function opensEditorOnInsert(node: FlowNode): boolean {
   return (node.kind === 'block' || node.kind === 'raw') && !isSlot(node) && isEmptyNode(node)
}

// #############
// # PLACEMENT #
// #############

/** The item of a page template a card makes: its body, its frame size, and the id it goes by. The Placed item card
 *  is the item itself; a slot's frame gets a height, and its overflow starts at Warn, which never changes what
 *  prints. A page break or a table of contents has no place in a template. */
function pageItemOf(node: FlowNode, itemId: NodeId): { id: NodeId; body: FlowNode[]; width: Length; height?: Length } | null {
   switch (node.kind) {
      case 'break':
      case 'contents': return null
      case 'placed': return { id: node.id, body: node.body, width: node.width ?? PLACED_DEFAULT_WIDTH }
      case 'block':
         if (node.slot === undefined) break
         return { id: itemId, body: [{ ...node, slot: { ...node.slot, overflow: node.slot.overflow ?? 'warn' } }], width: PLACED_DEFAULT_WIDTH, height: SLOT_ITEM_HEIGHT }
   }
   return { id: itemId, body: [node], width: PLACED_DEFAULT_WIDTH }
}

/** A new shape item where `place` puts it: anchored to a node, on a page list of a template, or on the template a card
 *  is clicked on, position locked. Any other place takes none. */
function insertShapeItem(document: TypstDocument, item: PlacedNode, place: InsertionPlace): OperationResult {
   if (item.shape === undefined || item.width === undefined) return { document, touched: [] }
   if (place.kind !== 'anchored' && place.kind !== 'pageShape' && place.kind !== 'pageItem') return { document, touched: [] }
   const drop: NewShape = {
      shape:  item.shape,
      at:     { dx: place.dx, dy: place.dy },
      width:  item.width,
      ...(item.height === undefined ? {} : { height: item.height }),
      ...(item.frame === undefined ? {} : { frame: item.frame }),
   }
   if (place.kind === 'anchored') return insertAnchoredShape(document, place.anchorId, item.id, drop)
   const pages = place.kind === 'pageItem' ? null : place.pages
   const lock = place.kind === 'pageItem' ? 'position' : place.lock
   return insertMasterShape(document, place.masterId, pages, item.id, lock === null ? drop : { ...drop, lock })
}

function insertAtEnd(document: TypstDocument, node: FlowNode): OperationResult {
   return insertNodes(document, { kind: 'flow' }, document.flow.length, [node])
}

function isSameParent(first: ParentRef, second: ParentRef): boolean {
   if (first.kind === 'cell' && second.kind === 'cell') return first.gridId === second.gridId && first.cellId === second.cellId
   if (first.kind === 'body' && second.kind === 'body') return first.nodeId === second.nodeId
   return false
}

/** Whether `nodeId` is the only node of `parent`, a cell or a body, and holds nothing: the node a block landing
 *  there takes the place of. */
export function isLoneEmptyNode(document: TypstDocument, nodeId: NodeId, parent: ParentRef): boolean {
   const location = findNode(document, nodeId)
   return location !== null && isSameParent(location.parent, parent) && isEmptyNode(location.node)
      && resolveParent(document, parent)?.list.length === 1
}

/** Where Insert above or Insert below puts a new node: in the node's own list (the flow, a cell, a body, a page
 *  template's header or footer), above the placed items anchored to it or right after it. Null for an unknown id. */
export function besidePlace(document: TypstDocument, nodeId: NodeId, side: 'above' | 'below'): Extract<InsertionPlace, { kind: 'body' }> | null {
   const location = findNode(document, nodeId)
   if (location === null) return null
   const list = resolveParent(document, location.parent)?.list ?? []
   const index = side === 'below' ? location.index + 1 : Math.min(location.index, ...anchoredIndicesIn(list, location.index))
   return { kind: 'body', parent: location.parent, index, replaces: null }
}

/** Puts a node in place of the lone empty node of `parent`, as one change. Inserts at `index` instead when that
 *  node is gone, holds something by now, or no longer stands alone in the list. */
function replaceEmpty(document: TypstDocument, node: FlowNode, parent: ParentRef, index: number, replacedId: NodeId): OperationResult {
   const replaced = findNode(document, replacedId)
   if (replaced === null || !isLoneEmptyNode(document, replacedId, parent)) {
      return insertNodes(document, parent, index, [node])
   }
   const removal = removeNodes(document, [replacedId])
   const insertion = insertNodes(removal.document, parent, replaced.index, [node])
   if (insertion.touched.length === 0) return { document, touched: [] }
   return { document: insertion.document, touched: [...insertion.touched, ...removal.touched] }
}

/**
 * Inserts a node. After a node, it joins that node's list; when that list refuses it (a page break inside a
 * container) it goes after the node's top-level ancestor instead. A node on a page template sends the new
 * node to the end of the flow: the catalog fills the flow, never a template. A shape item lands anchored to a
 * node or on a page list, behind the text, and nowhere else.
 */
export function insertCatalogNode(document: TypstDocument, node: FlowNode, place: InsertionPlace): OperationResult {
   if (node.kind === 'placed' && node.shape !== undefined) return insertShapeItem(document, node, place)
   switch (place.kind) {
      case 'pageShape':
         return { document, touched: [] }
      case 'end':
         return insertAtEnd(document, node)
      case 'flowIndex':
         return insertNodes(document, { kind: 'flow' }, Math.max(0, Math.min(place.index, document.flow.length)), [node])
      case 'body':
         return place.replaces === null
            ? insertNodes(document, place.parent, place.index, [node])
            : replaceEmpty(document, node, place.parent, place.index, place.replaces)
      case 'pageItem': {
         const item = pageItemOf(node, place.itemId)
         if (item === null) return { document, touched: [] }
         return insertMasterItem(document, place.masterId, null, item.id, item.body, { dx: place.dx, dy: place.dy, width: item.width, height: item.height })
      }
      case 'anchored': {
         const anchor = findNode(document, place.anchorId)
         if (anchor === null || node.kind !== 'placed') return insertAtEnd(document, node)
         return insertNodes(document, anchor.parent, anchor.index, [{ ...node, dx: { ...place.dx }, dy: { ...place.dy } }])
      }
      case 'after': {
         const location = findNode(document, place.nodeId)
         if (location === null || location.region !== 'flow') return insertAtEnd(document, node)
         const beside = insertNodes(document, location.parent, location.index + 1, [node])
         if (beside.touched.length > 0) return beside
         const topLevel = location.ancestors.length === 0 ? null : findNode(document, location.ancestors[0])
         if (topLevel === null || topLevel.parent.kind !== 'flow') return insertAtEnd(document, node)
         return insertNodes(document, { kind: 'flow' }, topLevel.index + 1, [node])
      }
   }
}
