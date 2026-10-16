/*
 * What a property binding may read, and the operations setting and clearing one. A color property reads a Color
 * field and an image an Image field, at a path in scope where the property is printed (pressScope.ts
 * bindingArrays): a frame inside a Repeat's template reads the item's members, a cell of a repeated grid row its
 * row's item, a table's line color the item of its own repeated rows for the lines printed with each item. A
 * binding is set only when it reads; once set it is kept through a change of its field's type, flagged here on read
 * and printed as its fallback, and dropped only with its field or when its node leaves the scope (pruned and
 * counted in the same step). Setting or clearing never touches the stored value beside it.
 */

// -- Utils Imports --
import { canonicalPath, reservedFieldOf } from './dataPath'
import { findNode } from './nodeIndex'
import { valueTypeAt } from './pressFields'
import { pressOf, unchanged } from './pressLayer'
import { bindingArrays, enclosingArray, isPathInScope } from './pressScope'
import { CELL_PROPERTIES, LEAF_PROPERTIES, leafTakesProperty, orderedFrom, PLACED_PROPERTIES, propertyFieldType, withFrom } from './propertyFrom'
import { updateNodeById } from './treeUpdate'

// -- Type Imports --
import type { BoundProperty, CellProperty, LeafProperty, PlacedProperty, PropertyBinding } from './propertyFrom'
import type { DataField, DataPath, FlowNode, NodeId, OperationResult, TypstDocument } from './types'

// #########
// # TYPES #
// #########

/** Why a binding prints its fallback: no field declares its path, the field is not of the property's type, or it
 *  reads the items of an array no repeat prints where the property is. */
export type BindingProblem = 'undeclaredPath' | 'wrongType' | 'outOfScope'

/** The property a binding sets: on a node, or on a cell of the grid `nodeId`. */
export interface BindingTarget {
   nodeId:   NodeId
   cellId?:  NodeId
   property: BoundProperty
}

// ###########
// # HELPERS #
// ###########

/** Whether `property` belongs on the node (and cell) a target names. */
function takesProperty(node: FlowNode, target: BindingTarget): boolean {
   if (target.cellId !== undefined) {
      return node.kind === 'grid' && node.cells.some(cell => cell.id === target.cellId) && (CELL_PROPERTIES as readonly string[]).includes(target.property)
   }
   if (node.kind === 'block') return (LEAF_PROPERTIES as readonly string[]).includes(target.property) && leafTakesProperty(node.type, target.property as LeafProperty)
   return node.kind === 'placed' && (PLACED_PROPERTIES as readonly string[]).includes(target.property)
}

/** The path a target's property reads now, or undefined. */
function boundPath(node: FlowNode, target: BindingTarget): DataPath | undefined {
   if (target.cellId !== undefined) return node.kind === 'grid' ? node.cells.find(cell => cell.id === target.cellId)?.from?.fill : undefined
   if (node.kind === 'block') return node.from?.[target.property as LeafProperty]
   if (node.kind === 'placed') return node.from?.[target.property as PlacedProperty]
   return undefined
}

/** The node with a target's property reading `path`, or no longer reading anything (null). */
function withBinding(node: FlowNode, target: BindingTarget, path: DataPath | null): FlowNode {
   const set = <Key extends string>(from: Partial<Record<Key, DataPath>> | undefined, keys: readonly Key[]): Partial<Record<Key, DataPath>> | undefined => {
      const next: Partial<Record<Key, DataPath>> = { ...from }
      if (path === null) delete next[target.property as Key]
      else next[target.property as Key] = path
      return orderedFrom(next, keys)
   }
   if (target.cellId !== undefined && node.kind === 'grid') {
      return { ...node, cells: node.cells.map(cell => (cell.id === target.cellId ? withFrom(cell, set<CellProperty>(cell.from, CELL_PROPERTIES)) : cell)) }
   }
   if (node.kind === 'block') return withFrom(node, set<LeafProperty>(node.from, LEAF_PROPERTIES))
   if (node.kind === 'placed') return withFrom(node, set<PlacedProperty>(node.from, PLACED_PROPERTIES))
   return node
}

// ##############
// # PUBLIC API #
// ##############

/** The path the property of `target` reads now, or undefined while it reads nothing. */
export function bindingPathOf(document: TypstDocument, target: BindingTarget): DataPath | undefined {
   const node = findNode(document, target.nodeId)?.node
   return node === undefined ? undefined : boundPath(node, target)
}

/** The arrays whose items the property of `target` may read where it is printed, innermost first, for the field
 *  picker: the enclosing Repeat's, a repeated grid row's, and for a table's line color its own repeated rows'. Empty
 *  for a node the document no longer holds. */
export function bindingScopeArrays(document: TypstDocument, target: BindingTarget): (DataPath | null)[] {
   const node = findNode(document, target.nodeId)?.node
   return node === undefined ? [] : bindingArrays(node, { ...target, path: '' }, enclosingArray(document, target.nodeId))
}

/** Why `path` cannot give `property` a value where the arrays in `arrays` are in scope, or null when it can. */
export function bindingPathProblem(fields: readonly DataField[], path: DataPath, property: BoundProperty, arrays: readonly (DataPath | null)[]): BindingProblem | null {
   const type = valueTypeAt(fields, path)
   if (type === null) return 'undeclaredPath'
   if (reservedFieldOf(path) !== null || type !== propertyFieldType(property)) return 'wrongType'
   return arrays.some(array => isPathInScope(path, array)) ? null : 'outOfScope'
}

/** Why a binding of the document prints its fallback, or null when it reads its field. */
export function bindingProblem(document: TypstDocument, binding: PropertyBinding): BindingProblem | null {
   const node = findNode(document, binding.nodeId)?.node
   if (node === undefined) return 'undeclaredPath'
   const arrays = bindingArrays(node, binding, enclosingArray(document, binding.nodeId))
   return bindingPathProblem(pressOf(document).fields, binding.path, binding.property, arrays)
}

/** Binds a property to the field at `path`: a declared field of the property's type that can be read where the
 *  property is printed. Refused (no change) otherwise, and for a property the node does not have. Undo: one step
 *  (typstBindingUndoKind). */
export function setPropertyBinding(document: TypstDocument, target: BindingTarget, given: DataPath): OperationResult {
   const path = canonicalPath(pressOf(document).fields, given)
   const node = findNode(document, target.nodeId)?.node
   if (node === undefined || !takesProperty(node, target) || boundPath(node, target) === path) return unchanged(document)
   const binding: PropertyBinding = { ...target, path }
   const arrays = bindingArrays(node, binding, enclosingArray(document, target.nodeId))
   if (bindingPathProblem(pressOf(document).fields, path, target.property, arrays) !== null) return unchanged(document)
   return { document: updateNodeById(document, target.nodeId, current => withBinding(current, target, path)), touched: [target.nodeId] }
}

/** Stops a property reading from the data: its stored value prints again, as it was. Undo: one step. */
export function clearPropertyBinding(document: TypstDocument, target: BindingTarget): OperationResult {
   const node = findNode(document, target.nodeId)?.node
   if (node === undefined || boundPath(node, target) === undefined) return unchanged(document)
   return { document: updateNodeById(document, target.nodeId, current => withBinding(current, target, null)), touched: [target.nodeId] }
}
