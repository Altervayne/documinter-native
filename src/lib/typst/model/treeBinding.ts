/*
 * A tree range: a table row range repeating over an array whose items hold more items of the same shape under a
 * recursive field (`nested`), printed below their parent at every depth from one row template. The tree keys sit on
 * the row binding and only with `nested`, which only stands with the repeat it nests under: whatever takes the one
 * takes the others with it (`withoutTree`), so a binding never keeps tree settings with no tree to apply them to.
 */

// -- Utils Imports --
import { fieldAt, itemPathOf, parseDataPath } from './dataPath'

// -- Type Imports --
import type { DataField, DataPath, Length, TableRowBinding, TreeKeeps } from './types'

// #############
// # CONSTANTS #
// #############

/** The keys a binding holds only as a tree. */
export const TREE_KEYS = ['nested', 'indent', 'indentColumn', 'numbering', 'keeps'] as const

/** How far a level is indented from the one above when the binding does not say. */
export const DEFAULT_TREE_INDENT: Length = { unit: 'mm', value: 5 }

/** The keeps a tree applies when its binding does not say. */
export const DEFAULT_TREE_KEEPS: Required<TreeKeeps> = { withFirstChild: true, repeatOpen: false }

// ###########
// # HELPERS #
// ###########

/** Whether a binding holds any tree key. */
export function hasTreeKeys(binding: TableRowBinding): boolean {
   return TREE_KEYS.some(key => binding[key] !== undefined)
}

/** The binding with every tree key removed; the binding itself when it holds none. */
export function withoutTree(binding: TableRowBinding): TableRowBinding {
   if (!hasTreeKeys(binding)) return binding
   const { nested: _nested, indent: _indent, indentColumn: _column, numbering: _numbering, keeps: _keeps, ...rest } = binding
   return rest
}

/** The binding with its repeat removed, and the tree that nests under it with it. */
export function withoutRepeat(binding: TableRowBinding): TableRowBinding {
   const { repeat: _stopped, ...rest } = withoutTree(binding)
   return rest
}

/** The key of the child array a tree's items hold their children under, when `nested` sits directly under the items
 *  of `repeat` ('lines[].sub_lines' under 'lines' gives 'sub_lines'); null otherwise. */
export function nestedChildKey(repeat: DataPath | undefined, nested: DataPath | undefined): string | null {
   if (repeat === undefined || nested === undefined) return null
   const segments = parseDataPath(nested)
   const item = itemPathOf(nested)
   if (segments === null || item === null || item.array !== repeat || item.inItem === null) return null
   const last = segments[segments.length - 1]
   return item.inItem === last.key && !last.array && !last.key.startsWith('#') ? last.key : null
}

/** Whether `nested` names a recursive array field directly under the items of the array `repeat` reads. */
export function isTreePath(fields: readonly DataField[], repeat: DataPath | undefined, nested: DataPath): boolean {
   if (nestedChildKey(repeat, nested) === null) return false
   const field = fieldAt(fields, nested)
   return field?.type === 'array' && field.recursive === true
}

/** The keeps a tree applies, its defaults filled in. */
export function treeKeepsOf(binding: TableRowBinding): Required<TreeKeeps> {
   const keeps = binding.keeps ?? {}
   return {
      withFirstChild: keeps.withFirstChild ?? DEFAULT_TREE_KEEPS.withFirstChild,
      repeatOpen:     keeps.repeatOpen ?? DEFAULT_TREE_KEEPS.repeatOpen,
   }
}

/** Keeps in their stored form: each key at its default left out, null when none is left. */
export function storedTreeKeeps(keeps: TreeKeeps): TreeKeeps | null {
   const stored: TreeKeeps = {}
   if (keeps.withFirstChild !== undefined && keeps.withFirstChild !== DEFAULT_TREE_KEEPS.withFirstChild) stored.withFirstChild = keeps.withFirstChild
   if (keeps.repeatOpen !== undefined && keeps.repeatOpen !== DEFAULT_TREE_KEEPS.repeatOpen) stored.repeatOpen = keeps.repeatOpen
   return Object.keys(stored).length === 0 ? null : stored
}
