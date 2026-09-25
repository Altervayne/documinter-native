/*
 * The text ranges of a node: a table of entries (an id and its rules) held by the node, and the runs of its
 * rich text naming an entry by `range`. The reference is a mark like bold, so a range survives every split,
 * merge and edit of its runs with no copy of its rules: a run cut in two keeps the name on both halves, two
 * neighbouring runs of one range merge, and text typed inside the range takes its name. An entry no run names
 * any more (its text deleted) is dropped with the edit that deleted it.
 */

// -- Utils Imports --
import { mergeRuns } from '../../inline'
import { mapInlineContents } from './inlineFields'
import { referencedRanges } from './ruleSites'

// -- Type Imports --
import type { InlineContent, InlineRun } from '../../../types'
import type { TextRange, TextRangeId } from './ruleTypes'
import type { BlockNode, FlowNode, SlotNode, TitleNode } from './types'

/** A node kind whose rich text can hold text ranges. */
export type RangedNode = BlockNode | SlotNode | TitleNode

export function isRangedNode(node: FlowNode): node is RangedNode {
   return node.kind === 'block' || node.kind === 'slot' || node.kind === 'title'
}

export function textRangesOf(node: FlowNode): readonly TextRange[] {
   return isRangedNode(node) ? node.ranges ?? [] : []
}

/** The node with its range table replaced (none: the key removed). */
export function withTextRanges(node: RangedNode, ranges: readonly TextRange[]): RangedNode {
   const { ranges: _previous, ...rest } = node
   return (ranges.length === 0 ? rest : { ...rest, ranges: [...ranges] }) as RangedNode
}

/** The node without the range entries no run names any more; the node itself when every entry is named. */
export function pruneTextRanges(node: FlowNode): FlowNode {
   if (!isRangedNode(node) || node.ranges === undefined) return node
   const named = new Set(referencedRanges(node))
   if (node.ranges.every(range => named.has(range.id))) return node
   return withTextRanges(node, node.ranges.filter(range => named.has(range.id)))
}

/** The content with the runs of [start, end) naming `range`, cut at the edges. */
export function contentWithRange(content: InlineContent, start: number, end: number, range: TextRangeId): InlineContent {
   const runs: InlineRun[] = []
   let runStart = 0
   for (const run of content) {
      const runEnd = runStart + run.text.length
      const cuts = [runStart, Math.min(Math.max(start, runStart), runEnd), Math.min(Math.max(end, runStart), runEnd), runEnd]
      for (let index = 0; index < 3; index += 1) {
         const from = cuts[index]
         const to = cuts[index + 1]
         if (from >= to) continue
         const piece: InlineRun = { ...run, text: run.text.slice(from - runStart, to - runStart) }
         runs.push(from >= start && to <= end ? { ...piece, range } : piece)
      }
      runStart = runEnd
   }
   return mergeRuns(runs)
}

/** The node with no run naming `range` any more and the entry gone. */
export function withoutTextRange(node: RangedNode, range: TextRangeId): RangedNode {
   const cleared = mapInlineContents(node, content => {
      if (!content.some(run => run.range === range)) return content
      return mergeRuns(content.map(run => {
         if (run.range !== range) return run
         const { range: _removed, ...rest } = run
         return rest
      }))
   }) as RangedNode
   return withTextRanges(cleared, textRangesOf(cleared).filter(entry => entry.id !== range))
}
