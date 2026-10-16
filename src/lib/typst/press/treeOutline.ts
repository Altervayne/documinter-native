/*
 * What the Sample data window's outline needs around the tree edits: the lines it draws once the folded items hide
 * theirs, how many items each fold hides, why a verb is unavailable on an item, where a problem's value sits in the
 * outline, and where the folds go when an edit moves the items they belong to. Folds are view state keyed by an
 * item's trail (its index in each array from the tree's own down), so an edit that moves items carries them along; a
 * change the window did not make itself (an undo, a redo) carries them along by what each item holds.
 */

// -- Type Imports --
import type { JsonStep, JsonValue } from '../model/jsonText'
import type { DataField } from '../model/types'
import type { SampleTreeAt, SampleTreeRow } from './sampleTree'
import type { SampleFormEntry } from './sampleValues'

// #########
// # TYPES #
// #########

/** One drawn line of the outline: its item, its place among its siblings, and the items a fold on it hides. */
export interface OutlineLine {
   row:         SampleTreeRow
   key:         string
   /** Its index among its siblings and how many siblings there are, itself included. */
   index:       number
   siblings:    number
   /** Every item under it, at every depth: the count a folded line shows. */
   descendants: number
}

/** Why a verb cannot run on an item, as the key of the string that says so. */
export type VerbRefusal = 'needsAbove' | 'topLevel' | 'firstHere' | 'lastHere'

/** What an edit did to the items' places, for carrying the folds along. `at` and the trails are an item's trail. */
export type FoldRemap =
   /** An item was inserted at `at`. */
   | { kind: 'insert'; at: readonly number[] }
   /** The item at `at` and everything under it went. */
   | { kind: 'remove'; at: readonly number[] }
   /** An item moved among its siblings, from index `from` to index `to`, under `parent`. */
   | { kind: 'move'; parent: readonly number[]; from: number; to: number }
   /** An item and its sub-items were taken out of `from` and put at `to` (indent and outdent), `to` as it reads once done. */
   | { kind: 'relocate'; from: readonly number[]; to: readonly number[] }

// ###########
// # READING #
// ###########

export function trailKey(trail: readonly number[]): string {
   return trail.join('.')
}

/** The key under which an item holds its sub-items: the first recursive field of the array's items. */
export function recursiveChildKey(field: Pick<DataField, 'fields'>): string | null {
   return field.fields?.find(child => child.recursive === true)?.key ?? null
}

/** Whether a form entry is a grid the outline draws: an array of objects whose items hold more of their own kind. */
export function isOutlineEntry(entry: SampleFormEntry): entry is Extract<SampleFormEntry, { kind: 'grid' }> {
   return entry.kind === 'grid' && recursiveChildKey(entry.field) !== null
}

function startsWith(trail: readonly number[], prefix: readonly number[]): boolean {
   return trail.length >= prefix.length && prefix.every((place, index) => trail[index] === place)
}

/** The lines the outline draws, in reading order: every item except those under a folded one. */
export function outlineLines(rows: readonly SampleTreeRow[], folded: ReadonlySet<string>): OutlineLine[] {
   const descendants = new Array<number>(rows.length).fill(0)
   const open: number[] = []
   rows.forEach((row, index) => {
      while (open.length > 0 && rows[open[open.length - 1]].depth >= row.depth) open.pop()
      for (const ancestor of open) descendants[ancestor] += 1
      open.push(index)
   })
   const topCount = rows.filter(row => row.depth === 0).length
   const childCounts = new Map(rows.map(row => [trailKey(row.trail), row.childCount]))
   const lines: OutlineLine[] = []
   let hiddenBelow = Number.POSITIVE_INFINITY
   rows.forEach((row, position) => {
      if (row.depth > hiddenBelow) return
      hiddenBelow = Number.POSITIVE_INFINITY
      const key = trailKey(row.trail)
      const parent = row.trail.length === 1 ? null : trailKey(row.trail.slice(0, -1))
      lines.push({ row, key, index: row.trail[row.trail.length - 1], siblings: parent === null ? topCount : childCounts.get(parent) ?? 0, descendants: descendants[position] })
      if (folded.has(key) && row.childCount > 0) hiddenBelow = row.depth
   })
   return lines
}

/** Why an item cannot indent, outdent or move, or null when it can. */
export function verbRefusal(verb: 'indent' | 'outdent' | 'up' | 'down', line: Pick<OutlineLine, 'row' | 'index' | 'siblings'>): VerbRefusal | null {
   switch (verb) {
      case 'indent':  return line.index === 0 ? 'needsAbove' : null
      case 'outdent': return line.row.trail.length === 1 ? 'topLevel' : null
      case 'up':      return line.index === 0 ? 'firstHere' : null
      case 'down':    return line.index >= line.siblings - 1 ? 'lastHere' : null
   }
}

/** The trail of the item a value of the sample sits in (the steps a problem names, or the steps of the item itself),
 *  or null when the steps do not lead into the tree. */
export function trailOfSteps(tree: SampleTreeAt, steps: readonly JsonStep[]): number[] | null {
   if (!tree.array.every((step, index) => steps[index] === step)) return null
   const trail: number[] = []
   let position = tree.array.length
   while (position < steps.length) {
      const step = steps[position]
      if (typeof step !== 'number') return null
      trail.push(step)
      position += 1
      if (steps[position] !== tree.childKey) break
      position += 1
   }
   return trail.length === 0 ? null : trail
}

/** The trails of the items above one: [1, 2, 0] gives [1] and [1, 2]. */
export function ancestorTrails(trail: readonly number[]): number[][] {
   return trail.slice(0, -1).map((_, index) => trail.slice(0, index + 1))
}

// ###########
// # FOLDING #
// ###########

/** The folds with those above an item cleared, so the item is drawn. */
export function withoutFoldsAbove(folded: ReadonlySet<string>, trail: readonly number[]): Set<string> {
   const next = new Set(folded)
   for (const ancestor of ancestorTrails(trail)) next.delete(trailKey(ancestor))
   return next
}

function afterRemoval(trail: readonly number[], at: readonly number[]): number[] {
   const place = at.length - 1
   if (trail.length <= place || !at.slice(0, place).every((step, index) => trail[index] === step) || trail[place] <= at[place]) return [...trail]
   return trail.map((step, index) => index === place ? step - 1 : step)
}

function afterInsertion(trail: readonly number[], at: readonly number[]): number[] {
   const place = at.length - 1
   if (trail.length <= place || !at.slice(0, place).every((step, index) => trail[index] === step) || trail[place] < at[place]) return [...trail]
   return trail.map((step, index) => index === place ? step + 1 : step)
}

/** The folds after an edit: each fold stays on the item it was on, wherever the edit put it, and a fold on a removed
 *  item goes with it. */
export function remapFolded(folded: ReadonlySet<string>, remap: FoldRemap): Set<string> {
   const next = new Set<string>()
   for (const key of folded) {
      const trail = key.split('.').map(Number)
      let moved: number[] | null
      switch (remap.kind) {
         case 'insert':
            moved = afterInsertion(trail, remap.at)
            break
         case 'remove':
            moved = startsWith(trail, remap.at) ? null : afterRemoval(trail, remap.at)
            break
         case 'move': {
            const place = remap.parent.length
            moved = [...trail]
            if (startsWith(trail, remap.parent) && trail.length > place) {
               const step = trail[place]
               if (step === remap.from) moved[place] = remap.to
               else if (remap.from < remap.to && step > remap.from && step <= remap.to) moved[place] = step - 1
               else if (remap.from > remap.to && step >= remap.to && step < remap.from) moved[place] = step + 1
            }
            break
         }
         case 'relocate':
            moved = startsWith(trail, remap.from)
               ? [...remap.to, ...trail.slice(remap.from.length)]
               : afterInsertion(afterRemoval(trail, remap.from), remap.to)
            break
      }
      if (moved !== null) next.add(trailKey(moved))
   }
   return next
}

/** An item's own content, its sub-items left out: what tells it from its siblings when something other than the
 *  window moves it. */
function ownContent(item: JsonValue, childKey: string): string {
   if (item === null || typeof item !== 'object' || Array.isArray(item)) return JSON.stringify(item)
   return JSON.stringify(Object.fromEntries(Object.entries(item).filter(([key]) => key !== childKey)))
}

/** Whether two readings of the tree have the same items in the same places: a value was edited and nothing moved. */
export function sameTreeShape(before: readonly SampleTreeRow[], after: readonly SampleTreeRow[]): boolean {
   return before.length === after.length && before.every((row, index) => trailKey(row.trail) === trailKey(after[index].trail) && row.childCount === after[index].childCount)
}

function groupByContent(rows: readonly SampleTreeRow[], childKey: string): Map<string, SampleTreeRow[]> {
   const groups = new Map<string, SampleTreeRow[]>()
   for (const row of rows) {
      const content = ownContent(row.item, childKey)
      groups.set(content, [...(groups.get(content) ?? []), row])
   }
   return groups
}

/** The folds after the tree changed in a way the window did not make (an undo or a redo moved items): each fold
 *  follows the item it was on to where an item with the same content now sits. Items with the same content are told
 *  apart by their order, which holds while the change leaves as many of them as there were; a fold whose item cannot
 *  be told is dropped. */
export function remapFoldedByContent(folded: ReadonlySet<string>, before: readonly SampleTreeRow[], after: readonly SampleTreeRow[], childKey: string): Set<string> {
   const was = groupByContent(before, childKey)
   const now = groupByContent(after, childKey)
   const byKey = new Map(before.map(row => [trailKey(row.trail), row]))
   const next = new Set<string>()
   for (const key of folded) {
      const row = byKey.get(key)
      if (row === undefined) continue
      const content = ownContent(row.item, childKey)
      const same = was.get(content) ?? []
      const candidates = now.get(content) ?? []
      const match = candidates.length === same.length ? candidates[same.indexOf(row)] : candidates.length === 1 ? candidates[0] : undefined
      if (match !== undefined) next.add(trailKey(match.trail))
   }
   return next
}
