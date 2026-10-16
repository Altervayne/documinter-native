import { describe, expect, it } from 'vitest'

import { sampleRoot } from './sampleValues'
import { sampleTreeRows } from './sampleTree'
import { ancestorTrails, isOutlineEntry, outlineLines, recursiveChildKey, remapFolded, trailKey, trailOfSteps, verbRefusal, withoutFoldsAbove } from './treeOutline'
import type { DataField } from '../model/types'
import type { SampleTreeAt } from './sampleTree'
import type { SampleFormEntry } from './sampleValues'
import type { FoldRemap } from './treeOutline'

// ############
// # FIXTURES #
// ############

const TREE: SampleTreeAt = { array: ['lines'], childKey: 'sub_lines' }

// 1 A, 1.1 B, 1.1.1 C, 1.2 D, 2 E, 2.1 F
const TEXT = JSON.stringify({
   lines: [
      { label: 'A', sub_lines: [{ label: 'B', sub_lines: [{ label: 'C' }] }, { label: 'D' }] },
      { label: 'E', sub_lines: [{ label: 'F' }] },
   ],
})

const rows = sampleTreeRows(sampleRoot(TEXT), TREE)

function labels(folded: string[]): string[] {
   return outlineLines(rows, new Set(folded)).map(line => (line.row.item as { label: string }).label)
}

// #########
// # LINES #
// #########

describe('outlineLines', () => {
   it('lists every item in reading order with its place among its siblings', () => {
      const lines = outlineLines(rows, new Set())
      expect(lines.map(line => line.row.outline)).toEqual(['1', '1.1', '1.1.1', '1.2', '2', '2.1'])
      expect(lines.map(line => [line.index, line.siblings])).toEqual([[0, 2], [0, 2], [0, 1], [1, 2], [1, 2], [0, 1]])
   })

   it('counts the items under each line at every depth', () => {
      expect(outlineLines(rows, new Set()).map(line => line.descendants)).toEqual([3, 1, 0, 0, 1, 0])
   })

   it('leaves out the items under a folded one, and under a fold inside a fold', () => {
      expect(labels(['0'])).toEqual(['A', 'E', 'F'])
      expect(labels(['0.0'])).toEqual(['A', 'B', 'D', 'E', 'F'])
      expect(labels(['0', '0.0', '1'])).toEqual(['A', 'E'])
   })

   it('keeps the count of a folded line (the "+3")', () => {
      expect(outlineLines(rows, new Set(['0']))[0].descendants).toBe(3)
   })

   it('ignores a fold on an item with no sub-items', () => {
      expect(labels(['0.1'])).toEqual(['A', 'B', 'C', 'D', 'E', 'F'])
   })
})

describe('verbRefusal', () => {
   const line = (index: number, trail: number[]) => ({ row: { trail } as never, index, siblings: 3 })

   it('gives the reason a verb cannot run', () => {
      expect(verbRefusal('indent', line(0, [0]))).toBe('needsAbove')
      expect(verbRefusal('indent', line(1, [1]))).toBeNull()
      expect(verbRefusal('outdent', line(1, [1]))).toBe('topLevel')
      expect(verbRefusal('outdent', line(1, [1, 1]))).toBeNull()
      expect(verbRefusal('up', line(0, [0]))).toBe('firstHere')
      expect(verbRefusal('down', line(2, [2]))).toBe('lastHere')
      expect(verbRefusal('down', line(1, [1]))).toBeNull()
   })
})

describe('reading the outline from the form and the problems', () => {
   it('finds the key an item holds its sub-items under', () => {
      expect(recursiveChildKey({ fields: [{ key: 'label', type: 'string' }, { key: 'kids', type: 'array', itemType: 'object', recursive: true }] })).toBe('kids')
      expect(recursiveChildKey({ fields: [{ key: 'label', type: 'string' }] })).toBeNull()
      expect(recursiveChildKey({})).toBeNull()
   })

   it('knows an outline entry from a plain grid', () => {
      const kids: DataField = { key: 'kids', type: 'array', itemType: 'object', recursive: true }
      const grid = (fields: DataField[]): SampleFormEntry => ({
         kind: 'grid', fieldPath: 'lines', steps: ['lines'], columns: [], items: [], depth: 0,
         field: { key: 'lines', type: 'array', itemType: 'object', fields },
      })
      expect(isOutlineEntry(grid([kids]))).toBe(true)
      expect(isOutlineEntry(grid([]))).toBe(false)
   })

   it('turns the steps of a value into the trail of its item', () => {
      expect(trailOfSteps(TREE, ['lines', 1])).toEqual([1])
      expect(trailOfSteps(TREE, ['lines', 0, 'sub_lines', 1, 'sub_lines', 2])).toEqual([0, 1, 2])
      expect(trailOfSteps(TREE, ['lines', 0, 'sub_lines', 1, 'total'])).toEqual([0, 1])
      expect(trailOfSteps(TREE, ['lines', 3, 'total'])).toEqual([3])
      expect(trailOfSteps(TREE, ['other', 0])).toBeNull()
      expect(trailOfSteps(TREE, ['lines'])).toBeNull()
      expect(trailOfSteps(TREE, ['lines', 'x'])).toBeNull()
   })

   it('names the items above one', () => {
      expect(ancestorTrails([1, 2, 0])).toEqual([[1], [1, 2]])
      expect(ancestorTrails([4])).toEqual([])
   })

   it('clears the folds above an item so it is drawn', () => {
      expect([...withoutFoldsAbove(new Set(['0', '0.1', '1', '0.1.2']), [0, 1, 2])].sort()).toEqual(['0.1.2', '1'])
   })
})

// ###########
// # FOLDING #
// ###########

function folds(keys: string[], remap: FoldRemap): string[] {
   return [...remapFolded(new Set(keys), remap)].sort()
}

describe('remapFolded', () => {
   it('shifts the folds after an inserted item and leaves the ones before it', () => {
      expect(folds(['0', '1', '1.0', '2'], { kind: 'insert', at: [1] })).toEqual(['0', '2.0', '3', '2'].sort())
      expect(folds(['0.0', '0.1'], { kind: 'insert', at: [0, 1] })).toEqual(['0.0', '0.2'])
   })

   it('drops the folds under a removed item and closes the gap after it', () => {
      expect(folds(['0', '1', '1.0', '2', '2.1'], { kind: 'remove', at: [1] })).toEqual(['0', '1', '1.1'])
      expect(folds(['0.0', '0.1', '1'], { kind: 'remove', at: [0, 0] })).toEqual(['0.0', '1'])
   })

   it('carries the folds along when an item moves among its siblings', () => {
      // 0 moves down to 2: 1 and 2 shift up; the fold on the moved item and its sub-items follow it.
      expect(folds(['0', '0.1', '1', '2'], { kind: 'move', parent: [], from: 0, to: 2 })).toEqual(['0', '1', '2', '2.1'])
      // 2 moves up to 0: 0 and 1 shift down.
      expect(folds(['0', '1', '2', '2.0'], { kind: 'move', parent: [], from: 2, to: 0 })).toEqual(['0', '0.0', '1', '2'])
      expect(folds(['3.0', '3.2'], { kind: 'move', parent: [3], from: 0, to: 1 })).toEqual(['3.1', '3.2'])
   })

   it('follows an indented item and its sub-items to their new place', () => {
      // [1] (with a fold on it and on [1, 0]) becomes the last child of [0], which had two children: [0, 2].
      expect(folds(['1', '1.0', '2', '0.0'], { kind: 'relocate', from: [1], to: [0, 2] })).toEqual(['0.0', '0.2', '0.2.0', '1'])
   })

   it('follows an outdented item and closes the gap it left', () => {
      // [0, 1] (with a fold on it) goes after its parent: [1]; the old [1] and [2] shift down, [0, 2] closes the gap.
      expect(folds(['0.1', '0.1.0', '0.2', '1', '2'], { kind: 'relocate', from: [0, 1], to: [1] })).toEqual(['1', '1.0', '2', '3', '0.1'].sort())
   })

   it('is the identity when nothing moves', () => {
      expect(folds(['0', '1.0'], { kind: 'insert', at: [5] })).toEqual(['0', '1.0'])
   })
})

describe('trailKey', () => {
  it('joins the indices', () => {
    expect(trailKey([1, 0, 2])).toBe('1.0.2')
  })
})
