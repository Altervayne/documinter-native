import { describe, expect, it } from 'vitest'

import { rebaseOffset } from '../model/textEdits'
import { readTestsFile } from '../pressGate/goldenFolder'
import { typingFixture, type TypingFixtureName } from '../typingFixtures'
import { caretAt, codePointBoundaries, fieldAtPoint, lineAt, offsetOnLine, printingsOf, type FieldPrinting } from './caretGeometry'
import type { FieldGeometry } from '../compilePreview'

// The caret lookups held to the geometry the native walk gives the typing fixtures (typst_text_geometry_tests.rs
// writes it to typing-geometry/captured/): every code point boundary of every field goes offset to caret to the
// caret's center and back to the same offset, and a click taken before each fixture's recorded edit, rebased through
// it, lands on the same character in the geometry compiled after it. The memoir is held on its first chapter.

interface Captured {
   pages:  { widthPt: number; heightPt: number }[]
   fields: FieldGeometry[]
}

interface BundleLeaf {
   node:      string
   field:     string
   modelText: string
}

function captured(name: string): Captured {
   return JSON.parse(readTestsFile(`typing-geometry/captured/${name}.json`)) as Captured
}

function modelTexts(name: string): Map<string, string> {
   const leaves = (JSON.parse(readTestsFile(`typing-geometry/bundles/${name}.json`)) as { leaves: BundleLeaf[] }).leaves
   return new Map(leaves.map(leaf => [`${leaf.node}|${leaf.field}`, leaf.modelText]))
}

/** The offset a click on the center of an offset's caret gives back. */
function clickedBack(printing: FieldPrinting, offset: number, boundaries: Set<number>): number | null {
   const caret = caretAt(printing, offset)
   if (caret === null) return null
   const line = printing[caret.entry].lines[caret.line]
   const clickedLine = lineAt(printing[caret.entry], line.top + line.height / 2)
   return offsetOnLine(printing, caret.entry, clickedLine, caret.x, inner => boundaries.has(inner))
}

const ROUND_TRIPPED: [string, TypingFixtureName][] = [['letter', 'letter'], ['tree', 'tree'], ['memoir-20', 'memoir-20']]

describe('the caret over the captured geometry', () => {
   it.each(ROUND_TRIPPED)('round-trips every boundary of the %s', name => {
      const { fields } = captured(name)
      const texts = modelTexts(name)
      let boundaries = 0
      const missed: string[] = []
      for (const [key, text] of texts) {
         const [node, field] = key.split('|')
         const printings = printingsOf(fields, node, field)
         // The memoir is captured on its first pages only: a field printing later has no geometry here.
         if (printings.length === 0) continue
         const set = new Set(codePointBoundaries(text))
         for (const printing of printings) {
            for (const offset of set) {
               boundaries += 1
               const back = clickedBack(printing, offset, set)
               if (back !== offset) missed.push(`${key} at ${offset}: ${back}`)
            }
         }
      }
      expect(missed.slice(0, 20)).toEqual([])
      expect(boundaries).toBeGreaterThan(1000)
   })

   it.each(ROUND_TRIPPED)('lands an old click on the same character after the %s\'s edit', (name, fixture) => {
      const { edit } = typingFixture(fixture)
      const key = `${edit.nodeId}|body`
      const before = modelTexts(name).get(key) ?? ''
      const after = modelTexts(`${name}-edited`).get(key) ?? ''
      const [oldPrinting] = printingsOf(captured(name).fields, edit.nodeId, 'body')
      const [newPrinting] = printingsOf(captured(`${name}-edited`).fields, edit.nodeId, 'body')
      const { offset, deleteLength } = edit.splice
      let clicks = 0
      for (const field of oldPrinting) {
         for (const line of field.lines) {
            for (const [start, end, x, advance] of line.clusters) {
               if (end <= start || (start >= offset && start < offset + deleteLength)) continue
               const clicked = fieldAtPoint([field], field.page, x + advance / 4, line.top + line.height / 2, () => before)
               expect(clicked?.offset, `${name} at ${start}`).toBe(start)
               const rebased = rebaseOffset(start, edit.splice)
               expect(after.codePointAt(rebased), `${name}: ${start} rebased to ${rebased}`).toBe(before.codePointAt(start))
               const caret = caretAt(newPrinting, rebased)
               const landed = caret === null ? undefined : newPrinting[caret.entry].lines[caret.line].clusters.find(cluster => cluster[2] === caret.x && cluster[0] === rebased)
               expect(landed, `${name}: the caret of ${rebased} stands before its character`).toBeDefined()
               clicks += 1
            }
         }
      }
      expect(clicks).toBeGreaterThan(10)
   })
})
