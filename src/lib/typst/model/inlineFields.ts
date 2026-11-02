/*
 * One walker over every rich text a node holds (a leaf's body, a quote's source, its list items at any depth, its
 * table headers and cells, the title), with the field reference that addresses each, and a map form that
 * rebuilds only what changed. The chip cascades (rename, delete, scope pruning) and the usage count all go
 * through it, so no rich text is ever missed by one of them.
 */

// -- Utils Imports --
import { walkDocument } from './nodeIndex'
import { updateNodeById } from './treeUpdate'

// -- Type Imports --
import type { InlineContent, ListItem } from '../../../types'
import type { TextFieldRef } from './textEdits'
import type { BlockNode, FlowNode, NodeId, TypstDocument } from './types'

/** Returns the content itself when nothing changes. */
export type InlineContentMap = (content: InlineContent, field: TextFieldRef) => InlineContent

export function forEachInlineContent(node: FlowNode, visit: (content: InlineContent, field: TextFieldRef) => void): void {
   mapInlineContents(node, (content, field) => {
      visit(content, field)
      return content
   })
}

function mapListItems(items: readonly ListItem[], map: InlineContentMap): ListItem[] {
   let changed = false
   const next = items.map(item => {
      const richText = item.richText === undefined ? undefined : map(item.richText, { kind: 'listItem', itemId: item.id })
      const children = mapListItems(item.children, map)
      if (richText === item.richText && children === item.children) return item
      changed = true
      const copy: ListItem = { ...item, children }
      if (richText !== undefined) copy.richText = richText
      return copy
   })
   return changed ? next : (items as ListItem[])
}

/** The leaf with its quote source replaced; an empty source is removed, as a source is never stored empty. */
export function withAttribution(node: BlockNode, richAttribution: InlineContent): BlockNode {
   const { richAttribution: _previous, ...rest } = node
   return richAttribution.length === 0 ? rest : { ...rest, richAttribution }
}

/** The node with `map` applied to each of its rich texts; the node itself when none changed. */
export function mapInlineContents(node: FlowNode, map: InlineContentMap): FlowNode {
   if (node.kind === 'title') {
      const richText = map(node.richText, { kind: 'title' })
      return richText === node.richText ? node : { ...node, richText }
   }
   if (node.kind !== 'block') return node
   let next = node
   if (node.richText !== undefined) {
      const richText = map(node.richText, { kind: 'richText' })
      if (richText !== node.richText) next = { ...next, richText }
   }
   if (node.richAttribution !== undefined) {
      const richAttribution = map(node.richAttribution, { kind: 'attribution' })
      if (richAttribution !== node.richAttribution) next = withAttribution(next, richAttribution)
   }
   if (node.items !== undefined) {
      const items = mapListItems(node.items, map)
      if (items !== node.items) next = { ...next, items }
   }
   if (node.richHeaders !== undefined) {
      let changed = false
      const richHeaders = node.richHeaders.map((header, column) => {
         const mapped = map(header, { kind: 'tableHeader', column })
         if (mapped !== header) changed = true
         return mapped
      })
      if (changed) next = { ...next, richHeaders }
   }
   if (node.richRows !== undefined) {
      let changed = false
      const richRows = node.richRows.map((cells, row) => {
         let rowChanged = false
         const mappedRow = cells.map((cell, column) => {
            const mapped = map(cell, { kind: 'tableCell', row, column })
            if (mapped !== cell) rowChanged = true
            return mapped
         })
         if (!rowChanged) return cells
         changed = true
         return mappedRow
      })
      if (changed) next = { ...next, richRows }
   }
   return next
}

/** Applies a node rewrite to every node of the document, masters included. `rewrite` returns the node
 *  itself when it leaves it alone; the ids of the nodes it changed are returned as touched. */
export function rewriteNodes(document: TypstDocument, rewrite: (node: FlowNode) => FlowNode): { document: TypstDocument; touched: NodeId[] } {
   const changed = new Map<NodeId, { original: FlowNode; replacement: FlowNode }>()
   walkDocument(document, location => {
      const replacement = rewrite(location.node)
      if (replacement !== location.node) changed.set(location.node.id, { original: location.node, replacement })
   })
   let next = document
   // A container is a new object once a child inside it changed, so it is rewritten again on that copy.
   for (const [id, { original, replacement }] of changed) {
      next = updateNodeById(next, id, current => current === original ? replacement : rewrite(current))
   }
   return { document: next, touched: [...changed.keys()] }
}
