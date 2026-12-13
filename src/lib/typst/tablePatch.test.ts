import { describe, expect, it } from 'vitest'

import { byteEditOf, moveEnd, moveStart, tablePatch, utf8Length, type ByteEdit, type PreviewTables, type TablePatch } from './tablePatch'
import { emitTypstDocument } from './emitDocument'
import { flowDocument, leaf, TEST_ENVELOPE } from './emitTestDocuments'
import { nodeTable } from './sourceMap'
import { textLeafTable } from './textLeafTable'
import { bundleFiles } from './sourceWriter'
import { spliceBetween } from './sourceSplice'
import type { NodeTableEntry } from './sourceMap'
import type { LeafTableEntry } from './textLeafTable'

// ###########
// # HELPERS #
// ###########

/** The tables and files of a document of paragraphs. */
function emitted(texts: readonly string[]) {
   const document = flowDocument(texts.map((text, index) => leaf(`p${index}`, 'p', { richText: [{ text }] })))
   const bundle = emitTypstDocument(document, TEST_ENVELOPE, { layout: 'project' })
   const tables: PreviewTables = { nodes: nodeTable(bundle.sourceMap), leaves: textLeafTable(bundle.sourceMap) }
   return { tables, files: bundleFiles(bundle) }
}

/** The byte edits turning each file of `before` into the same file of `after`. */
function editsBetween(before: ReturnType<typeof emitted>, after: ReturnType<typeof emitted>): Map<string, ByteEdit> {
   const edits = new Map<string, ByteEdit>()
   for (const file of after.files) {
      const previous = before.files.find(old => old.path === file.path)
      if (previous !== undefined && previous.text !== file.text) edits.set(file.path, byteEditOf(previous.text, spliceBetween(previous.text, file.text)))
   }
   return edits
}

/** The tables the native side derives from a patch: every row moved by its file's edit, the patch's rows in place. */
function applied(previous: PreviewTables, patch: TablePatch, edits: ReadonlyMap<string, ByteEdit>): PreviewTables {
   const node = (row: NodeTableEntry): NodeTableEntry => {
      const edit = edits.get(row.file)
      return edit === undefined ? row : { ...row, start: moveStart(edit, row.start) ?? -1, end: moveEnd(edit, row.end) ?? -1 }
   }
   const leafRow = (row: LeafTableEntry): LeafTableEntry => {
      const edit = edits.get(row.file)
      if (edit === undefined) return row
      return { ...row, segments: row.segments.map(([start, end, modelStart, modelEnd, kind]) => [moveStart(edit, start) ?? -1, moveEnd(edit, end) ?? -1, modelStart, modelEnd, kind]) }
   }
   const nodes = previous.nodes.map(node)
   const leaves = previous.leaves.map(leafRow)
   patch.nodes.forEach(([index, row]) => { nodes[index] = row })
   patch.leaves.forEach(([index, row]) => { leaves[index] = row })
   return { nodes, leaves }
}

// #########
// # BYTES #
// #########

describe('utf8Length and byteEditOf', () => {
   it('counts the UTF-8 bytes of a text, a surrogate pair as four', () => {
      expect(utf8Length('caf\u00e9 \u{1F600}!', 0, 8)).toBe(new TextEncoder().encode('caf\u00e9 \u{1F600}!').length)
   })

   it('gives the byte edit of a splice, as the native side reports it', () => {
      expect(byteEditOf('caf\u00e9 au lait', spliceBetween('caf\u00e9 au lait', 'caf\u00e9 noir au lait'))).toEqual({ start: 6, end: 6, inserted: 5 })
   })
})

describe('moveStart and moveEnd', () => {
   it('move a range by where it sits against the edit, as typst_preview_session.rs does', () => {
      const insertion = { start: 10, end: 10, inserted: 3 }
      expect([moveStart(insertion, 9), moveStart(insertion, 10), moveStart(insertion, 11)]).toEqual([9, 10, 14])
      expect([moveEnd(insertion, 9), moveEnd(insertion, 10), moveEnd(insertion, 11)]).toEqual([9, 13, 14])
      const replacement = { start: 10, end: 14, inserted: 1 }
      expect([moveStart(replacement, 10), moveStart(replacement, 12), moveStart(replacement, 14)]).toEqual([10, null, 11])
      expect([moveEnd(replacement, 10), moveEnd(replacement, 12), moveEnd(replacement, 14)]).toEqual([10, null, 11])
   })
})

// #########
// # PATCH #
// #########

describe('tablePatch', () => {
   const texts = Array.from({ length: 12 }, (_, index) => `Paragraph ${index} of the document.`)

   it('patches only the rows the move does not predict, and the patch gives the new tables', () => {
      const before = emitted(texts)
      const after = emitted(texts.map((text, index) => (index === 4 ? text.replace('of the', 'of the typed \u00e9') : text)))
      const edits = editsBetween(before, after)
      const patch = tablePatch(3, before.tables, after.tables, edits)
      expect(patch).not.toBeNull()
      expect(patch?.base).toBe(3)
      expect(patch?.leaves.map(([, row]) => row.node)).toEqual(['p4'])
      expect(patch?.nodes).toEqual([])
      expect(applied(before.tables, patch as TablePatch, edits)).toEqual(after.tables)
   })

   it('gives the new tables after a deletion, the last letter of a word and the word with its space', () => {
      const before = emitted(texts)
      for (const edited of [texts[4].replace('of the', 'of th'), texts[4].replace('of the ', 'of ')]) {
         const after = emitted(texts.map((text, index) => (index === 4 ? edited : text)))
         const edits = editsBetween(before, after)
         const patch = tablePatch(3, before.tables, after.tables, edits)
         expect(patch?.leaves.map(([, row]) => row.node)).toEqual(['p4'])
         expect(applied(before.tables, patch as TablePatch, edits)).toEqual(after.tables)
      }
   })

   it('sends the tables in full when a row count changes', () => {
      const before = emitted(texts)
      const after = emitted([...texts, 'A new paragraph.'])
      expect(tablePatch(1, before.tables, after.tables, editsBetween(before, after))).toBeNull()
   })

   it('patches nothing when nothing changed', () => {
      const before = emitted(texts)
      expect(tablePatch(1, before.tables, before.tables, new Map())).toEqual({ base: 1, nodes: [], nodeCount: before.tables.nodes.length, leaves: [], leafCount: before.tables.leaves.length })
   })
})
