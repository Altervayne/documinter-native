/*
 * Where a data path can be read. A path through no array reads from the root of the data, anywhere. A path
 * through an array ('items[].qty') reads one item, so it is in scope only in the cells of a table row range
 * that repeats over that very array; nowhere else is there an item to read. Repeats do not nest, so an
 * in-scope path steps into exactly one array.
 */

// -- Utils Imports --
import { mergeRuns } from '../../inline'
import { arrayAncestors, fieldAt, isDataPath, itemValueArray, rowNumberArray } from './dataPath'
import { mapInlineContents } from './inlineFields'
import { isContainerType, plainItemType } from './pressFields'

// -- Type Imports --
import type { InlineContent } from '../../../types'
import type { TextFieldRef } from './textEdits'
import type { BlockNode, DataPath, FlowNode, PressLayer, TableRowBinding } from './types'

/** The row binding whose range holds a body row, or null. */
export function rowBindingAt(bindings: readonly TableRowBinding[] | undefined, row: number): TableRowBinding | null {
   return bindings?.find(binding => row >= binding.row && row < binding.row + (binding.rowCount ?? 1)) ?? null
}

/** The array a text field repeats over: the repeat of the binding holding a table cell's row, else null. */
export function repeatedArrayOf(node: FlowNode, field: TextFieldRef): DataPath | null {
   if (node.kind !== 'block' || node.type !== 'table' || field.kind !== 'tableCell') return null
   return rowBindingAt(node.rowBindings, field.row)?.repeat ?? null
}

/** Whether a path can be read where the array in scope is `repeated` (null outside every repeat). */
export function isPathInScope(path: DataPath, repeated: DataPath | null): boolean {
   const arrays = arrayAncestors(path)
   if (arrays.length === 0) return true
   return arrays.length === 1 && arrays[0] === repeated
}

/** Whether a chip can name `path`: a declared field that prints a value (not an object or an array), the
 *  item itself of a declared array of plain values, or the row number of a declared array. */
export function isChipPath(press: PressLayer | undefined, path: DataPath): boolean {
   if (press === undefined || !isDataPath(path)) return false
   const array = rowNumberArray(path)
   if (array !== null) return fieldAt(press.fields, array)?.type === 'array'
   const itself = itemValueArray(path)
   if (itself !== null) {
      const field = fieldAt(press.fields, itself)
      return field !== null && plainItemType(field) !== null
   }
   const field = fieldAt(press.fields, path)
   return field !== null && !isContainerType(field.type)
}

function withoutOutOfScopeChips(content: InlineContent, repeated: DataPath | null): InlineContent {
   if (!content.some(run => run.field !== undefined && !isPathInScope(run.field, repeated))) return content
   return mergeRuns(content.filter(run => run.field === undefined || isPathInScope(run.field, repeated)))
}

/** A table with every chip its cells cannot read removed: after a row binding changes, an item chip left
 *  in a row that no longer repeats over its array. Returns the node itself when every chip is in scope. */
export function pruneOutOfScopeChips(node: BlockNode): BlockNode {
   return mapInlineContents(node, (content, field) => withoutOutOfScopeChips(content, repeatedArrayOf(node, field))) as BlockNode
}

/** How many chips pruning would remove from a table under `bindings`, for a warning before the change. */
export function outOfScopeChipCount(node: BlockNode, bindings: readonly TableRowBinding[] | undefined): number {
   const candidate: BlockNode = { ...node, rowBindings: bindings === undefined ? undefined : [...bindings] }
   let count = 0
   mapInlineContents(candidate, (content, field) => {
      const repeated = repeatedArrayOf(candidate, field)
      count += content.filter(run => run.field !== undefined && !isPathInScope(run.field, repeated)).length
      return content
   })
   return count
}
