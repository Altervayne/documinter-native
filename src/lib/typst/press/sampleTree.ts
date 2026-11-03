/*
 * A tree in a sample as the Sample data outline reads and edits it: the items of an array whose items hold more
 * items of their shape under a child key, in reading order with their depth, trail and outline number, whatever is
 * folded and whatever a rule or a filter keeps off the page. Each edit is one rewrite of the sample's text through the
 * in-place JSON editors, so the developer's bytes elsewhere stay put and the edit is one undo step: a new item follows
 * the layout of the items around it, and a moved item keeps its own text, indented again for where it lands.
 */

// -- Utils Imports --
import { appendJsonItem, insertJsonItem, isJsonObject, jsonIndentUnit, jsonNodeAt, jsonNodeText, moveJsonItem, readJsonText, removeJsonItem } from '../model/jsonText'
import { outlineText } from '../model/ruleEvaluation'
import { valueAtSteps } from './sampleValues'

// -- Type Imports --
import type { JsonNode, JsonObject, JsonStep, JsonValue } from '../model/jsonText'
import type { DataPath, TreeNumbering } from '../model/types'

// #########
// # TYPES #
// #########

/** Where a tree sits in a sample: the steps from the root to its array, and the key each item holds its sub-items
 *  under. */
export interface SampleTreeAt {
   array:    readonly JsonStep[]
   childKey: string
}

/** One item of a tree. `trail` is its index in each array from the tree's array down to it, outermost first. */
export interface SampleTreeRow {
   trail:      number[]
   /** From the root of the sample to the item. */
   steps:      JsonStep[]
   /** 0 for an item of the tree's array, 1 for its sub-items, and so on. */
   depth:      number
   /** Its number after its parent's, as the tree's numbering prints it: '1.2.1', 'II.A)', '' for a level printing none. */
   outline:    string
   item:       JsonValue
   childCount: number
}

/** The numbering the page prints the tree of an array in, asked by the array's data path ('lines'). */
export type TreeNumberingFor = (array: DataPath) => TreeNumbering

export interface SampleTreeEdit {
   json:  string
   /** Where the item the edit acted on sits once it is done: the new item, the moved one, or the removed one's place. */
   trail: number[]
   /** The items the edit added, moved or removed, sub-items included. */
   count: number
}

// ###########
// # READING #
// ###########

function childrenOf(item: JsonValue | undefined, childKey: string): readonly JsonValue[] {
   const children = isJsonObject(item) && Object.hasOwn(item, childKey) ? item[childKey] : null
   return Array.isArray(children) ? children : []
}

/** The steps from the root of the sample to the item at `trail`. */
export function treeItemSteps(tree: SampleTreeAt, trail: readonly number[]): JsonStep[] {
   return [...tree.array, trail[0], ...trail.slice(1).flatMap(index => [tree.childKey, index])]
}

/** The steps to the array holding the item at `trail` among its siblings. */
function siblingArraySteps(tree: SampleTreeAt, trail: readonly number[]): JsonStep[] {
   return trail.length === 1 ? [...tree.array] : [...treeItemSteps(tree, trail.slice(0, -1)), tree.childKey]
}

/** Every item of a tree in reading order (an item, then its sub-items), at every depth, each numbered as `numbering`
 *  prints it. A child value that is missing, null or not an array makes its item a leaf. */
export function sampleTreeRows(root: JsonValue | null, tree: SampleTreeAt, numbering: TreeNumbering = 'numbers'): SampleTreeRow[] {
   const rows: SampleTreeRow[] = []
   const top = valueAtSteps(root, tree.array)
   const visit = (items: readonly JsonValue[], parentTrail: readonly number[], parentSteps: readonly JsonStep[], depth: number): void => {
      items.forEach((item, index) => {
         const trail = [...parentTrail, index]
         const steps = [...parentSteps, index]
         const children = childrenOf(item, tree.childKey)
         rows.push({ trail, steps, depth, outline: outlineText(trail.map(place => place + 1), numbering), item, childCount: children.length })
         visit(children, trail, [...steps, tree.childKey], depth + 1)
      })
   }
   visit(Array.isArray(top) ? top : [], [], tree.array, 0)
   return rows
}

// ###########
// # HELPERS #
// ###########

/** The item at `trail` and the text's tree, or null when the text is not JSON or no item sits there. */
function locate(json: string, tree: SampleTreeAt, trail: readonly number[]): { root: JsonNode; node: JsonNode } | null {
   if (trail.length === 0) return null
   const result = readJsonText(json)
   if (!result.ok) return null
   const node = jsonNodeAt(result.tree, treeItemSteps(tree, trail))
   return node === null ? null : { root: result.tree, node }
}

/** How many items a node is, its sub-items at every depth included. */
function subtreeSize(node: JsonNode, childKey: string): number {
   if (node.kind !== 'object') return 1
   const children = node.members.find(member => member.key === childKey)?.value
   return 1 + (children?.kind === 'array' ? children.items.reduce((total, child) => total + subtreeSize(child, childKey), 0) : 0)
}

function childCountOf(node: JsonNode, childKey: string): number {
   const children = node.kind === 'object' ? node.members.find(member => member.key === childKey)?.value : undefined
   return children?.kind === 'array' ? children.items.length : 0
}

/** A new item's text, laid out like `like` (a sibling, or the parent it goes under): on lines of its own when that
 *  one spans lines, on one line otherwise. Written as jsonNodeText gives a node, ready for insertJsonItem. */
function newItemText(json: string, like: JsonNode | null, item: JsonObject): string {
   const keys = Object.keys(item)
   if (keys.length === 0) return '{}'
   const multiline = like !== null && json.slice(like.start, like.end).includes('\n')
   if (multiline) return JSON.stringify(item, null, jsonIndentUnit(json))
   return `{${keys.map(key => `${JSON.stringify(key)}: ${JSON.stringify(item[key])}`).join(', ')}}`
}

function lastOf(trail: readonly number[]): number {
   return trail[trail.length - 1]
}

// #########
// # EDITS #
// #########

/** Adds `item` below the item at `after`, among its siblings; with `after` null, at the end of the tree's own items,
 *  creating the array when the sample lacks it. Null when the text is not JSON or the place cannot be reached. */
export function addTreeItem(json: string, tree: SampleTreeAt, after: readonly number[] | null, item: JsonObject): SampleTreeEdit | null {
   if (after === null) {
      const result = readJsonText(json)
      if (!result.ok) return null
      const array = jsonNodeAt(result.tree, tree.array)
      if (array?.kind === 'array') {
         const like = array.items[array.items.length - 1] ?? result.tree
         const next = insertJsonItem(json, tree.array, array.items.length, newItemText(json, like, item))
         return next === null ? null : { json: next, trail: [array.items.length], count: 1 }
      }
      const key = tree.array[tree.array.length - 1]
      if (typeof key !== 'string') return null
      const holderSteps = tree.array.slice(0, -1)
      const next = appendJsonItem(json, holderSteps, key, newItemText(json, jsonNodeAt(result.tree, holderSteps), item))
      return next === null ? null : { json: next, trail: [0], count: 1 }
   }
   const found = locate(json, tree, after)
   if (found === null) return null
   const index = lastOf(after) + 1
   const next = insertJsonItem(json, siblingArraySteps(tree, after), index, newItemText(json, found.node, item))
   return next === null ? null : { json: next, trail: [...after.slice(0, -1), index], count: 1 }
}

/** Adds `item` as the last sub-item of the item at `parent`, creating its child array when it has none (or null).
 *  Null when the text is not JSON, the parent is not an object, or its child value is something else. */
export function addTreeSubItem(json: string, tree: SampleTreeAt, parent: readonly number[], item: JsonObject): SampleTreeEdit | null {
   const found = locate(json, tree, parent)
   if (found === null || found.node.kind !== 'object') return null
   const count = childCountOf(found.node, tree.childKey)
   const children = found.node.members.find(member => member.key === tree.childKey)?.value
   const like = children?.kind === 'array' && children.items.length > 0 ? children.items[children.items.length - 1] : found.node
   const next = appendJsonItem(json, treeItemSteps(tree, parent), tree.childKey, newItemText(json, like, item))
   return next === null ? null : { json: next, trail: [...parent, count], count: 1 }
}

/** Makes the item at `trail` the last sub-item of the item above it, with its own sub-items. The first item of its
 *  array cannot indent, nor one whose item above is not an object. */
export function indentTreeItem(json: string, tree: SampleTreeAt, trail: readonly number[]): SampleTreeEdit | null {
   const index = lastOf(trail)
   if (index === 0) return null
   const found = locate(json, tree, trail)
   const aboveTrail = [...trail.slice(0, -1), index - 1]
   const above = found === null ? null : jsonNodeAt(found.root, treeItemSteps(tree, aboveTrail))
   if (found === null || above === null || above.kind !== 'object') return null
   const landing = childCountOf(above, tree.childKey)
   const added = appendJsonItem(json, treeItemSteps(tree, aboveTrail), tree.childKey, jsonNodeText(json, found.node))
   const next = added === null ? null : removeJsonItem(added, siblingArraySteps(tree, trail), index)
   return next === null ? null : { json: next, trail: [...aboveTrail, landing], count: subtreeSize(found.node, tree.childKey) }
}

/** Moves the item at `trail`, with its sub-items, out of its parent to sit right after it. An item of the tree's own
 *  array cannot outdent. */
export function outdentTreeItem(json: string, tree: SampleTreeAt, trail: readonly number[]): SampleTreeEdit | null {
   if (trail.length < 2) return null
   const found = locate(json, tree, trail)
   if (found === null) return null
   const parentTrail = trail.slice(0, -1)
   const landing = lastOf(parentTrail) + 1
   const added = insertJsonItem(json, siblingArraySteps(tree, parentTrail), landing, jsonNodeText(json, found.node))
   const next = added === null ? null : removeJsonItem(added, siblingArraySteps(tree, trail), lastOf(trail))
   return next === null ? null : { json: next, trail: [...parentTrail.slice(0, -1), landing], count: subtreeSize(found.node, tree.childKey) }
}

/** Moves the item at `trail`, with its sub-items, to `index` among its siblings (its place once moved). */
export function moveTreeItem(json: string, tree: SampleTreeAt, trail: readonly number[], index: number): SampleTreeEdit | null {
   const found = locate(json, tree, trail)
   if (found === null || index === lastOf(trail)) return null
   const next = moveJsonItem(json, siblingArraySteps(tree, trail), lastOf(trail), index)
   return next === null ? null : { json: next, trail: [...trail.slice(0, -1), index], count: subtreeSize(found.node, tree.childKey) }
}

/** Removes the item at `trail` with its sub-items; `count` says how many items went. */
export function removeTreeItem(json: string, tree: SampleTreeAt, trail: readonly number[]): SampleTreeEdit | null {
   const found = locate(json, tree, trail)
   if (found === null) return null
   const next = removeJsonItem(json, siblingArraySteps(tree, trail), lastOf(trail))
   return next === null ? null : { json: next, trail: [...trail], count: subtreeSize(found.node, tree.childKey) }
}
