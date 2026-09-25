/*
 * The places a data path is written in the tree: chips in rich text, conditions on nodes, and the repeat
 * and condition of table row bindings. One mapper rewrites or removes them all, so renaming or deleting a
 * field reaches every copy of its path in one step, masters included. A chip removed from its text lets the
 * runs around it merge again; a row binding left with neither a repeat nor a condition is dropped.
 */

// -- Utils Imports --
import { mergeRuns } from '../../inline'
import { mapInlineContents, rewriteNodes } from './inlineFields'
import { walkDocument } from './nodeIndex'

// -- Type Imports --
import type { InlineContent, InlineRun } from '../../../types'
import type { BlockNode, DataPath, FlowNode, NodeId, TableRowBinding, TypstDocument } from './types'

/** The new path, the same path to keep it, or null to remove what holds it. */
export type PathMap = (path: DataPath) => DataPath | null

export type FieldUsageKind = 'chip' | 'showWhen' | 'repeat' | 'rowShowWhen'

export interface FieldUsage {
   nodeId: NodeId
   kind:   FieldUsageKind
   path:   DataPath
}

function mapChips(content: InlineContent, mapPath: PathMap): InlineContent {
   let changed = false
   const runs: InlineRun[] = []
   for (const run of content) {
      if (run.field === undefined) {
         runs.push(run)
         continue
      }
      const mapped = mapPath(run.field)
      if (mapped === run.field) {
         runs.push(run)
         continue
      }
      changed = true
      if (mapped !== null) runs.push({ ...run, field: mapped })
   }
   return changed ? mergeRuns(runs) : content
}

function mapBinding(binding: TableRowBinding, mapPath: PathMap): TableRowBinding | null {
   const repeat = binding.repeat === undefined ? undefined : mapPath(binding.repeat) ?? undefined
   const showWhen = binding.showWhen === undefined ? undefined : mapPath(binding.showWhen) ?? undefined
   if (repeat === binding.repeat && showWhen === binding.showWhen) return binding
   if (repeat === undefined && showWhen === undefined) return null
   const next: TableRowBinding = { row: binding.row }
   if (binding.rowCount !== undefined) next.rowCount = binding.rowCount
   if (repeat !== undefined) next.repeat = repeat
   if (showWhen !== undefined) next.showWhen = showWhen
   return next
}

function mapBindings(node: BlockNode, mapPath: PathMap): BlockNode {
   if (node.rowBindings === undefined) return node
   let changed = false
   const bindings: TableRowBinding[] = []
   for (const binding of node.rowBindings) {
      const mapped = mapBinding(binding, mapPath)
      if (mapped !== binding) changed = true
      if (mapped !== null) bindings.push(mapped)
   }
   if (!changed) return node
   const { rowBindings: _previous, ...rest } = node
   return bindings.length === 0 ? rest : { ...rest, rowBindings: bindings }
}

function mapShowWhen(node: FlowNode, mapPath: PathMap): FlowNode {
   if (node.kind === 'break' || node.kind === 'pageNumber' || node.showWhen === undefined) return node
   const mapped = mapPath(node.showWhen)
   if (mapped === node.showWhen) return node
   if (mapped !== null) return { ...node, showWhen: mapped }
   const { showWhen: _removed, ...rest } = node
   return rest
}

/** One node with every path it holds itself mapped (not its children's). The node itself when none
 *  changes. */
export function mapNodePaths(node: FlowNode, mapPath: PathMap): FlowNode {
   let next = mapInlineContents(node, content => mapChips(content, mapPath))
   next = mapShowWhen(next, mapPath)
   if (next.kind === 'block') next = mapBindings(next, mapPath)
   return next
}

/** Every path in the document mapped. `touched` lists the nodes that changed. */
export function mapDocumentPaths(document: TypstDocument, mapPath: PathMap): { document: TypstDocument; touched: NodeId[] } {
   return rewriteNodes(document, node => mapNodePaths(node, mapPath))
}

/** Every place a path matching `matches` is written, in document order. */
export function pathUsages(document: TypstDocument, matches: (path: DataPath) => boolean): FieldUsage[] {
   const usages: FieldUsage[] = []
   walkDocument(document, ({ node }) => {
      const record = (kind: FieldUsageKind, path: DataPath): void => {
         if (matches(path)) usages.push({ nodeId: node.id, kind, path })
      }
      mapInlineContents(node, content => {
         for (const run of content) if (run.field !== undefined) record('chip', run.field)
         return content
      })
      if (node.kind !== 'break' && node.kind !== 'pageNumber' && node.showWhen !== undefined) record('showWhen', node.showWhen)
      if (node.kind === 'block') {
         for (const binding of node.rowBindings ?? []) {
            if (binding.repeat !== undefined) record('repeat', binding.repeat)
            if (binding.showWhen !== undefined) record('rowShowWhen', binding.showWhen)
         }
      }
   })
   return usages
}
