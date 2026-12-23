/*
 * Where a data path can be read. A path through no array reads from the root of the data, anywhere. A path
 * through an array ('items[].qty') reads one item, so it is in scope only where something repeats over that very
 * array: a table row range repeating over it, or the template of a Repeat or a repeated grid row holding the
 * node. Scope is a property of position, so it is answered from the document: the repeat sources around a node,
 * outermost first, then the table row range a text field sits in. The chain holds one source at most, since
 * repeats do not nest (validate.ts), but every reader takes the chain so nesting stays additive.
 *
 * A property binding (propertyFrom.ts) reads where its node sits, a grid cell's where its cell does (inside a repeated
 * row's template), a repeated row range's from the item its rows print, and a table's line color also from the items
 * of its own repeated rows, for the lines printed with each item. Pruning takes the chips and the bindings a subtree
 * can no longer read in the same pass.
 */

// -- Utils Imports --
import { mergeRuns } from '../../inline'
import { arrayAncestors, fieldAt, isDataPath, itemValueArray, reservedFieldOf } from './dataPath'
import { mapInlineContents } from './inlineFields'
import { findNode, hasBody, walkDocument } from './nodeIndex'
import { isContainerType, plainItemType } from './pressFields'
import { mapNodeBindings, nodeBindings } from './propertyFrom'

// -- Type Imports --
import type { InlineContent } from '../../../types'
import type { PropertyBinding } from './propertyFrom'
import type { Visibility } from './ruleTypes'
import type { TextFieldRef } from './textEdits'
import type { BlockNode, DataPath, FlowNode, ItemRepeat, NodeId, PressLayer, TableRowBinding, TreeNumbering, TypstDocument } from './types'

// #########
// # TYPES #
// #########

/** What prints once per item of an array: a table's repeating row range, a Repeat or a repeated grid row. */
export interface RepeatSource extends ItemRepeat {
   /** The table, Repeat or grid that repeats. */
   nodeId:     NodeId
   /** A table's tree range: the recursive field its items nest under ('lines[].sub_lines'). */
   nested?:    DataPath
   /** A table's tree range: how its outline numbers the levels. */
   numbering?: TreeNumbering
   /** A table's repeated range: its items filter, tested with the visibility of `itemRules` (types.ts
    *  TableRowBinding.filter). */
   filter?:    Visibility
}

/** A node holding table row bindings: a table leaf, or its parts as the emitter holds them. */
interface RowBound {
   id:           NodeId
   rowBindings?: readonly TableRowBinding[]
}

// ###########
// # SOURCES #
// ###########

/** The row binding whose range holds a body row, or null. */
export function rowBindingAt(bindings: readonly TableRowBinding[] | undefined, row: number): TableRowBinding | null {
   return bindings?.find(binding => row >= binding.row && row < binding.row + (binding.rowCount ?? 1)) ?? null
}

/** The repeat of the row range holding a table body row, or null when the row does not repeat. */
export function rowRepeatSource(table: RowBound, row: number): RepeatSource | null {
   const binding = rowBindingAt(table.rowBindings, row)
   if (binding?.repeat === undefined) return null
   const source: RepeatSource = { nodeId: table.id, array: binding.repeat, ...(binding.rules === undefined ? {} : { itemRules: binding.rules }) }
   if (binding.nested !== undefined) source.nested = binding.nested
   if (binding.nested !== undefined && binding.numbering !== undefined) source.numbering = binding.numbering
   if (binding.filter !== undefined) source.filter = binding.filter
   return source
}

/** The repeats a table's row ranges hold. */
function tableRepeatSources(node: FlowNode): RepeatSource[] {
   if (node.kind !== 'block' || node.type !== 'table') return []
   return (node.rowBindings ?? []).flatMap(binding => rowRepeatSource(node, binding.row) ?? [])
}

/** The repeat a node's template reads: a Repeat's chosen array, or a grid's repeated row. Null for any other node
 *  and for a Repeat with no array yet. */
export function ownRepeatSource(node: FlowNode): RepeatSource | null {
   if (node.kind === 'repeat' && node.array !== undefined) {
      return { nodeId: node.id, array: node.array, ...(node.itemRules === undefined ? {} : { itemRules: node.itemRules }) }
   }
   if (node.kind === 'grid' && node.repeat !== undefined) return { nodeId: node.id, ...node.repeat }
   return null
}

/** The arrays only a Repeat or a grid's repeated row reads (no table row range does): their chips number items,
 *  not rows. */
export function itemNumberedArrays(document: TypstDocument): ReadonlySet<DataPath> {
   const items = new Set<DataPath>()
   const rows = new Set<DataPath>()
   walkDocument(document, ({ node }) => {
      const own = ownRepeatSource(node)
      if (own !== null) items.add(own.array)
      for (const source of tableRepeatSources(node)) rows.add(source.array)
   })
   return new Set([...items].filter(array => !rows.has(array)))
}

/** The repeat a text field of a node reads on top of the ones around the node: a table cell's row range. */
export function fieldRepeatSource(node: FlowNode, field: TextFieldRef): RepeatSource | null {
   if (node.kind !== 'block' || node.type !== 'table' || field.kind !== 'tableCell') return null
   return rowRepeatSource(node, field.row)
}

/** The repeats whose templates enclose a list, `ancestors` being the ids around it, outermost first (a node
 *  location's or a parent context's). */
export function repeatSourcesAround(document: TypstDocument, ancestors: readonly NodeId[]): RepeatSource[] {
   return ancestors.flatMap(id => {
      const ancestor = findNode(document, id)?.node
      return ancestor === undefined ? [] : ownRepeatSource(ancestor) ?? []
   })
}

/** The repeats whose templates hold a node, outermost first. A Repeat's or a grid's own repeat is not around it. */
export function enclosingRepeatSources(document: TypstDocument, nodeId: NodeId): RepeatSource[] {
   const location = findNode(document, nodeId)
   return location === null ? [] : repeatSourcesAround(document, location.ancestors)
}

/** The repeats a node (or one text field of it) reads the items of, outermost first: the templates holding it,
 *  then the table row range the field sits in. Empty outside every repeat. */
export function repeatSourcesAt(document: TypstDocument, nodeId: NodeId, field?: TextFieldRef): RepeatSource[] {
   const enclosing = enclosingRepeatSources(document, nodeId)
   const node = field === undefined ? undefined : findNode(document, nodeId)?.node
   const own = node === undefined || field === undefined ? null : fieldRepeatSource(node, field)
   return own === null ? enclosing : [...enclosing, own]
}

/** The repeats around a node and those its own row ranges hold, outermost first: every source a rule target of
 *  the node can read. */
export function repeatSourcesOfNode(document: TypstDocument, nodeId: NodeId): RepeatSource[] {
   const node = findNode(document, nodeId)?.node
   if (node === undefined) return []
   return [...enclosingRepeatSources(document, nodeId), ...tableRepeatSources(node)]
}

/** The array of the innermost repeat of a chain, or null for an empty chain. */
export function innermostArray(sources: readonly RepeatSource[]): DataPath | null {
   return sources.length === 0 ? null : sources[sources.length - 1].array
}

/** The array the templates around a node repeat over, or null outside every template. */
export function enclosingArray(document: TypstDocument, nodeId: NodeId): DataPath | null {
   return innermostArray(enclosingRepeatSources(document, nodeId))
}

// #########
// # SCOPE #
// #########

/** The arrays in scope where `repeated` is the innermost one, outermost first: an item path names its enclosing
 *  arrays, so the innermost array is the whole chain. */
function arraysInScope(repeated: DataPath | null): DataPath[] {
   return repeated === null ? [] : [...arrayAncestors(repeated), repeated]
}

/** Whether a path can be read where the innermost array in scope is `repeated` (null outside every repeat): every
 *  array it steps into is in scope, outermost first. */
export function isPathInScope(path: DataPath, repeated: DataPath | null): boolean {
   const arrays = arrayAncestors(path)
   if (arrays.length === 0) return true
   const inScope = arraysInScope(repeated)
   return arrays.length <= inScope.length && arrays.every((array, index) => array === inScope[index])
}

/** Whether a chip can name `path`: a declared field that prints a value (not an object or an array), the
 *  item itself of a declared array of plain values, or a built-in field of the items of a declared array (its row
 *  number, level or outline). */
export function isChipPath(press: PressLayer | undefined, path: DataPath): boolean {
   if (press === undefined || !isDataPath(path)) return false
   const reserved = reservedFieldOf(path)
   if (reserved !== null) return fieldAt(press.fields, reserved.array)?.type === 'array'
   const itself = itemValueArray(path)
   if (itself !== null) {
      const field = fieldAt(press.fields, itself)
      return field !== null && plainItemType(field) !== null
   }
   const field = fieldAt(press.fields, path)
   return field !== null && !isContainerType(field.type)
}

// ###########
// # PRUNING #
// ###########

function withoutOutOfScopeChips(content: InlineContent, repeated: DataPath | null): InlineContent {
   if (!content.some(run => run.field !== undefined && !isPathInScope(run.field, repeated))) return content
   return mergeRuns(content.filter(run => run.field === undefined || isPathInScope(run.field, repeated)))
}

/** The arrays a binding of `node` may read the items of, where `enclosing` is in scope around the node: the
 *  enclosing one, a cell's repeated row's, a row range's own (none once it does not repeat), and for a table's line
 *  color its own repeated rows' too. */
export function bindingArrays(node: FlowNode, binding: PropertyBinding, enclosing: DataPath | null): (DataPath | null)[] {
   if (binding.cellId !== undefined) return [ownRepeatSource(node)?.array ?? enclosing]
   if (binding.row !== undefined) {
      const source = node.kind === 'block' ? rowRepeatSource(node, binding.row) : null
      return source === null ? [] : [source.array]
   }
   if (binding.property === 'lineColor') return [enclosing, ...tableRepeatSources(node).map(source => source.array)]
   return [enclosing]
}

/** Whether a binding of `node` can read its path where `enclosing` is in scope around the node. */
export function isBindingInScope(node: FlowNode, binding: PropertyBinding, enclosing: DataPath | null): boolean {
   return bindingArrays(node, binding, enclosing).some(array => isPathInScope(binding.path, array))
}

/** Each rich text of a subtree with the array in scope there, where `enclosing` is the one around its root, and each
 *  of its nodes with the bindings it holds itself mapped against that array (`mapBindings`, the node itself when it
 *  changes nothing). */
function mapScopedContents(
   node:        FlowNode,
   enclosing:   DataPath | null,
   map:         (content: InlineContent, repeated: DataPath | null) => InlineContent,
   mapBindings: (node: FlowNode, enclosing: DataPath | null) => FlowNode = same => same,
): FlowNode {
   const own = mapBindings(mapInlineContents(node, (content, field) => map(content, fieldRepeatSource(node, field)?.array ?? enclosing)), enclosing)
   const inner = ownRepeatSource(own)?.array ?? enclosing
   const mapList = (list: readonly FlowNode[]): FlowNode[] => {
      const next = list.map(child => mapScopedContents(child, inner, map, mapBindings))
      return next.every((child, index) => child === list[index]) ? (list as FlowNode[]) : next
   }
   if (hasBody(own)) {
      const body = mapList(own.body)
      return body === own.body ? own : { ...own, body }
   }
   if (own.kind === 'grid') {
      const cells = own.cells.map(cell => {
         const body = mapList(cell.body)
         return body === cell.body ? cell : { ...cell, body }
      })
      return cells.every((cell, index) => cell === own.cells[index]) ? own : { ...own, cells }
   }
   return own
}

/** A node with its own bindings it cannot read where `enclosing` is in scope around it dropped. */
function withoutOutOfScopeBindings(node: FlowNode, enclosing: DataPath | null): FlowNode {
   return mapNodeBindings(node, binding => (isBindingInScope(node, binding, enclosing) ? binding.path : null))
}

/** A subtree with every chip and every property binding it cannot read where it sits removed, `enclosing` being the
 *  array in scope around it (null outside every repeat): after a row binding changes, an item chip left in a row
 *  that no longer repeats over its array; after a move out of a template, a frame's fill read from the item. A
 *  binding removed leaves its stored value to print. Returns the node itself when everything is in scope. */
export function pruneOutOfScope<Node extends FlowNode>(node: Node, enclosing: DataPath | null = null): Node {
   return mapScopedContents(node, enclosing, withoutOutOfScopeChips, withoutOutOfScopeBindings) as Node
}

/** What pruning removes: chips, and property bindings. */
export interface PrunedCounts {
   chips:    number
   bindings: number
}

/** How many chips and bindings of a subtree pruning would remove where `enclosing` is in scope around it. */
export function outOfScopeCountsIn(node: FlowNode, enclosing: DataPath | null): PrunedCounts {
   const counts: PrunedCounts = { chips: 0, bindings: 0 }
   mapScopedContents(node, enclosing, (content, repeated) => {
      counts.chips += content.filter(run => run.field !== undefined && !isPathInScope(run.field, repeated)).length
      return content
   }, (scoped, around) => {
      counts.bindings += nodeBindings(scoped).filter(binding => !isBindingInScope(scoped, binding, around)).length
      return scoped
   })
   return counts
}

/** How many chips of a subtree pruning would remove where `enclosing` is in scope around it. */
export function outOfScopeChipCountIn(node: FlowNode, enclosing: DataPath | null): number {
   return outOfScopeCountsIn(node, enclosing).chips
}

/** Nodes landing in a list where `enclosing` is in scope, each pruned of the chips and bindings it cannot read
 *  there, and how many went. The very nodes come back when none goes. */
export function pruneNodesForScope(nodes: readonly FlowNode[], enclosing: DataPath | null): { nodes: FlowNode[]; pruned: PrunedCounts } {
   const pruned: PrunedCounts = { chips: 0, bindings: 0 }
   for (const node of nodes) {
      const counts = outOfScopeCountsIn(node, enclosing)
      pruned.chips += counts.chips
      pruned.bindings += counts.bindings
   }
   const none = pruned.chips === 0 && pruned.bindings === 0
   return { nodes: none ? [...nodes] : nodes.map(node => pruneOutOfScope(node, enclosing)), pruned }
}

/** How many chips and bindings pruning would remove from a table under `bindings`, for a warning before the change
 *  and the toast after it. */
export function outOfScopeCounts(node: BlockNode, bindings: readonly TableRowBinding[] | undefined, enclosing: DataPath | null = null): PrunedCounts {
   const candidate: BlockNode = { ...node, rowBindings: bindings === undefined ? undefined : [...bindings] }
   return outOfScopeCountsIn(candidate, enclosing)
}

/** How many chips pruning would remove from a table under `bindings`. */
export function outOfScopeChipCount(node: BlockNode, bindings: readonly TableRowBinding[] | undefined, enclosing: DataPath | null = null): number {
   return outOfScopeCounts(node, bindings, enclosing).chips
}
