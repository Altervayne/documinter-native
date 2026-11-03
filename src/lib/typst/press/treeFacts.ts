/*
 * What a table's tree holds in the sample shown, for the words around it: how many levels the data goes down, how many
 * items it holds at every level, how many of them print and how many sit below the first level. The printed count is
 * the flatten twin's (repeatChrome.ts treeLinesOf), the levels and the items are read from the sample. Also the
 * numbering the page prints an array's tree in, for the readers of the sample that show its outline numbers.
 */

// -- Utils Imports --
import { walkDocument } from '../model/nodeIndex'
import { nestedChildKey } from '../model/treeBinding'
import { activeSampleOf, itemCountAt, sampleRoot, treeStats } from './sampleValues'
import { treeLinesOf, treeRangeOf } from './repeatChrome'

// -- Type Imports --
import type { DataPath, NodeId, TreeNumbering, TypstDocument } from '../model/types'

export interface TreeFacts {
   /** How many levels hold an item in the sample. */
   levels:   number
   /** Every item of the sample, at every level. */
   items:    number
   /** The items that print, after the filter and the rules. */
   printed:  number
   /** The items below the first level: what stays in the data when the table stops nesting. */
   subItems: number
}

/** The tree the table prints in the active sample, or null for a table that does not nest, a document with no sample
 *  and a table the twin does not read (inside a Repeat's template). */
export function treeFactsOf(document: TypstDocument, tableId: NodeId): TreeFacts | null {
   const source = treeRangeOf(document, tableId)
   const sample = activeSampleOf(document.press)
   const lines = treeLinesOf(document, tableId)
   const childKey = source === null ? null : nestedChildKey(source.array, source.nested)
   if (source === null || sample === null || lines === null || childKey === null) return null
   const stats = treeStats(sampleRoot(sample.json), source.array, childKey, 0)
   return { levels: stats.levels, items: stats.items, printed: lines.printed, subItems: Math.max(0, stats.items - itemCountAt(sample.json, source.array)) }
}

/** The numbering the sample's outline of `array` follows: that of the selected tree table when it prints the array, else
 *  that of the first tree table of the document, in reading order, that does, else the numbers. */
export function treeNumberingFor(document: TypstDocument, array: DataPath, selectedId: NodeId | null): TreeNumbering {
   const selected = selectedId === null ? null : treeRangeOf(document, selectedId)
   if (selected !== null && selected.array === array) return selected.numbering ?? 'numbers'
   const first: TreeNumbering[] = []
   walkDocument(document, ({ node }) => {
      if (first.length > 0) return
      const source = treeRangeOf(document, node.id)
      if (source !== null && source.array === array) first.push(source.numbering ?? 'numbers')
   })
   return first.length > 0 ? first[0] : 'numbers'
}
