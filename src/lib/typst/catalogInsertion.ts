/*
 * What inserting a catalog card does to a Typst document: the new node a card stands for (text blocks start
 * empty, the others take the Documint block picker's defaults), and where it lands. A node is built once, outside the
 * commit, so an operation that runs again against the freshest state inserts the very same ids.
 */

// -- Utils Imports --
import { mkBlock } from '../document'
import { findNode } from './model/nodeIndex'
import { insertNodes } from './model/operations'

// -- Type Imports --
import type { CatalogBlockKind } from './blockKinds'
import type { BlockNode, FlowNode, LeafType, NodeId, OperationResult, TypstDocument } from './model/types'
import type { T } from '../i18n'

// #########
// # TYPES #
// #########

/** Where a new node goes: right after a node, at an index of the main flow, or at the end of the flow. */
export type InsertionPlace =
   | { kind: 'after'; nodeId: NodeId }
   | { kind: 'flowIndex'; index: number }
   | { kind: 'end' }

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
export function newCatalogNode(kind: CatalogBlockKind, t: T, newId: () => NodeId): FlowNode {
   switch (kind) {
      case 'paragraph':  return emptyTextLeaf('p', t, newId)
      case 'heading':    return emptyTextLeaf('h2', t, newId)
      case 'callout':    return emptyTextLeaf('callout', t, newId)
      case 'list':       return defaultLeaf('list', t, newId)
      case 'checklist':  return defaultLeaf('checklist', t, newId)
      case 'divider':    return defaultLeaf('hr', t, newId)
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
            columns:   [{ kind: 'percent', value: 50 }, { kind: 'percent', value: 50 }],
            columnGap: { unit: 'em', value: 1 },
            cells:     [
               { id: newId(), body: [defaultLeaf('p', t, newId)] },
               { id: newId(), body: [defaultLeaf('p', t, newId)] },
            ],
         }
      }
      case 'columns': {
         const id = newId()
         return { kind: 'columns', id, count: 2, body: [defaultLeaf('p', t, newId)] }
      }
      case 'placed': {
         const id = newId()
         return {
            kind: 'placed', id, align: 'top-right', dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 0 },
            body: [defaultLeaf('p', t, newId)],
         }
      }
      case 'page-break': return { kind: 'break', id: newId(), break: 'page' }
      case 'slot':       return { kind: 'slot', id: newId(), label: t.typstNodeSlot, placeholder: '', richText: [] }
      case 'raw':        return { kind: 'raw', id: newId(), source: '' }
   }
}

/** True when a new node prints nothing until it is filled in, so its editor window opens on insert. */
export function opensEditorOnInsert(node: FlowNode): boolean {
   if (node.kind === 'raw') return node.source.trim() === ''
   if (node.kind !== 'block') return false
   switch (node.type) {
      case 'image':
         return node.asset === undefined && !node.imageMarkup
      case 'math':
         return node.mathLang === 'typst' ? (node.typstMath ?? '').trim() === '' : (node.latex ?? '').trim() === ''
      case 'p':
      case 'h2':
      case 'h3':
      case 'h4':
      case 'callout':
         return (node.richText ?? []).every(run => run.text.trim() === '')
      default:
         return false
   }
}

// #############
// # PLACEMENT #
// #############

function insertAtEnd(document: TypstDocument, node: FlowNode): OperationResult {
   return insertNodes(document, { kind: 'flow' }, document.flow.length, [node])
}

/**
 * Inserts a node. After a node, it joins that node's list; when that list refuses it (a page break inside a
 * container) it goes after the node's top-level ancestor instead. A node on a page template sends the new
 * node to the end of the flow: the catalog fills the flow, never a template.
 */
export function insertCatalogNode(document: TypstDocument, node: FlowNode, place: InsertionPlace): OperationResult {
   switch (place.kind) {
      case 'end':
         return insertAtEnd(document, node)
      case 'flowIndex':
         return insertNodes(document, { kind: 'flow' }, Math.max(0, Math.min(place.index, document.flow.length)), [node])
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
