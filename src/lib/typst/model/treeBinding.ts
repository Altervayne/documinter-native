/*
 * A tree range: a table row range repeating over an array whose items hold more items of the same shape under a
 * recursive field (`nested`), printed below their parent at every depth from one row template. The tree keys sit on
 * the row binding and only with `nested`, which only stands with the repeat it nests under: whatever takes the one
 * takes the others with it (`withoutTree`), so a binding never keeps tree settings with no tree to apply them to.
 */

// -- Utils Imports --
import { fieldAt, itemPathOf, parseDataPath, reservedFieldOf } from './dataPath'

// -- Type Imports --
import type { InlineContent } from '../../../types'
import type { DataField, DataPath, Length, TableRowBinding, TreeKeeps } from './types'

// #############
// # CONSTANTS #
// #############

/** The keys a binding holds only as a tree. */
export const TREE_KEYS = ['nested', 'indent', 'indentColumn', 'numbering', 'keeps'] as const

/** How far a level is indented from the one above when the binding does not say. */
export const DEFAULT_TREE_INDENT: Length = { unit: 'mm', value: 5 }

/** The deepest a line is indented, counted from the top level (0): level 6 and below print at level 6's indent. */
export const TREE_INDENT_DEPTH_CAP = 5

/** The most lines a kept run holds (a line, its first sub-line, that one's first sub-line...), so a run never grows
 *  taller than the page it must fit on whole. */
export const TREE_RUN_CAP = 6

/** The levels whose open rows print again above their continued sub-lines: the top three (depth 0 to 2), so the
 *  rows repeated at the top of a page never fill it. */
export const TREE_OPEN_DEPTH_CAP = 3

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

/** The binding with its repeat removed, and what stands only with it: the tree that nests under it, the items filter,
 *  the rows' text color and what they read from each item. */
export function withoutRepeat(binding: TableRowBinding): TableRowBinding {
   const { repeat: _stopped, filter: _filter, color: _color, from: _from, ...rest } = withoutTree(binding)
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

/** How many numbering chips a cell holds (chips of a built-in field, row number, level or outline, of the items of
 *  `array`), or null when it holds anything else: another chip, or text that is not blank. */
function numberingChips(cell: InlineContent | undefined, array: DataPath): number | null {
   let chips = 0
   for (const run of cell ?? []) {
      if (run.field !== undefined) {
         if (reservedFieldOf(run.field)?.array !== array) return null
         chips += 1
      } else if (run.text.trim() !== '') {
         return null
      }
   }
   return chips
}

/** Whether a cell of a tree's row template names its line (it holds numbering chips of the items of `array`, at
 *  least one, and nothing else): an open row prints it again where it repeats, its values not. */
export function holdsOnlyNumbering(cell: InlineContent | undefined, array: DataPath): boolean {
   const chips = numberingChips(cell, array)
   return chips !== null && chips > 0
}

/** The column a tree indents: the binding's own when it names one inside the table, else the first column of the
 *  range that does not hold only numbering (a column whose cells hold numbering chips, at least one, and nothing
 *  else), column 0 when every one does. `rows` are the table's body rows. */
export function treeIndentColumn(binding: TableRowBinding, rows: readonly (readonly InlineContent[])[], columnCount: number): number {
   if (binding.indentColumn !== undefined && binding.indentColumn < columnCount) return binding.indentColumn
   const array = binding.repeat
   if (array === undefined) return 0
   const range = rows.slice(binding.row, binding.row + (binding.rowCount ?? 1))
   for (let column = 0; column < columnCount; column += 1) {
      const counts = range.map(row => numberingChips(row[column], array))
      const numbering = counts.every(count => count !== null) && counts.some(count => count !== null && count > 0)
      if (!numbering) return column
   }
   return 0
}
