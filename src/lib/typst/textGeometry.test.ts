import { describe, expect, it } from 'vitest'

import { FIELD_CHIP_TEXT } from '../inline'
import { readTestsFile } from './pressGate/goldenFolder'
import {
   caretAt, caretRectAt, codePointBoundaries, fieldRange, isChipRange, lineAt, lineOf, offsetAtPoint, offsetInPrinting, offsetOnLine,
   printingOfCaret, printingsOf, rebaseBetween, selectionRects, spliceBetween, wordAt, wordStartsOf, type FieldPrinting,
} from './textGeometry'
import { typingFixture, type TypingFixtureName } from './typingFixtures'
import type { FieldGeometry, GeometryCluster, GeometryLine } from './compilePreview'

// The caret lookups held to the geometry the native walk gives the typing fixtures (typst_text_geometry_tests.rs
// writes it to typing-geometry/captured/, beside each bundle's model texts): the letter's justified paragraphs and
// chips, the memoir's hyphenated lines, the tree's repeat copies. The memoir is held on its first chapter.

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

/** The page point at the middle of an offset's caret. */
function caretCenter(printing: FieldPrinting, offset: number): { page: number; x: number; y: number } {
   const rect = caretRectAt(printing, offset)
   if (rect === null) throw new Error(`no caret at ${offset}`)
   return { page: rect.page, x: rect.x, y: rect.top + rect.height / 2 }
}

const LETTER = captured('letter')
const LETTER_TEXTS = modelTexts('letter')
const textOfLetter = (node: string, field: string): string | null => LETTER_TEXTS.get(`${node}|${field}`) ?? null
const P1 = LETTER_TEXTS.get('p1|body') ?? ''
const [P1_PRINTING] = printingsOf(LETTER.fields, 'p1', 'body')

const ROUND_TRIPPED: [string, TypingFixtureName][] = [['letter', 'letter'], ['tree', 'tree'], ['memoir-20', 'memoir-20']]

describe('clicks to offsets', () => {
   it.each(ROUND_TRIPPED)('round-trips every code point boundary of the %s through a click on its caret', name => {
      const { fields } = captured(name)
      const texts = modelTexts(name)
      let boundaries = 0
      const missed: string[] = []
      for (const [key, text] of texts) {
         const [node, field] = key.split('|')
         const set = new Set(codePointBoundaries(text))
         for (const printing of printingsOf(fields, node, field)) {
            for (const offset of set) {
               const caret = caretAt(printing, offset)
               if (caret === null) continue
               boundaries += 1
               const line = printing[caret.entry].lines[caret.line]
               const back = offsetOnLine(printing, caret.entry, lineAt(printing[caret.entry], line.top + line.height / 2), caret.x, inner => set.has(inner))
               if (back !== offset) missed.push(`${key} at ${offset}: ${back}`)
            }
         }
      }
      expect(missed.slice(0, 20)).toEqual([])
      expect(boundaries).toBeGreaterThan(1000)
   })

   it('finds the node\'s text from a click anywhere in its box, and only within reach without a node', () => {
      const firstLine = P1_PRINTING[0].lines[0]
      const left = { x: firstLine.clusters[0][2] - 30, y: firstLine.top + 2 }
      expect(offsetAtPoint(LETTER.fields, 0, left, textOfLetter)).toBeNull()
      expect(offsetAtPoint(LETTER.fields, 0, left, textOfLetter, 'p1')?.offset).toBe(0)
      const below = { x: 200, y: firstLine.top - 3 }
      expect(offsetAtPoint(LETTER.fields, 0, below, textOfLetter, 'p1')?.entry).toBe(0)
   })

   it('rebases an old click onto the same character after each fixture\'s edit', () => {
      for (const [name, fixture] of ROUND_TRIPPED) {
         const { edit } = typingFixture(fixture)
         const key = `${edit.nodeId}|body`
         const before = modelTexts(name).get(key) ?? ''
         const after = modelTexts(`${name}-edited`).get(key) ?? ''
         const [oldPrinting] = printingsOf(captured(name).fields, edit.nodeId, 'body')
         const [newPrinting] = printingsOf(captured(`${name}-edited`).fields, edit.nodeId, 'body')
         let clicks = 0
         for (const field of oldPrinting) {
            for (const line of field.lines) {
               for (const [start, end, x, advance] of line.clusters) {
                  if (end <= start || (start >= edit.splice.offset && start < edit.splice.offset + edit.splice.deleteLength)) continue
                  const clicked = offsetAtPoint([field], field.page, { x: x + advance / 4, y: line.top + line.height / 2 }, () => before)
                  expect(clicked?.offset, `${name} at ${start}`).toBe(start)
                  // A caret boundary at an insertion stays before it, so the character there is left out.
                  const between = spliceBetween(before, after)
                  if (between !== null && between.deleteLength === 0 && start === between.offset) continue
                  const rebased = rebaseBetween(before, after, start)
                  expect(after.codePointAt(rebased), `${name}: ${start} rebased to ${rebased}`).toBe(before.codePointAt(start))
                  expect(caretAt(newPrinting, rebased)?.x).toBe(newPrinting.flatMap(entry => entry.lines).flatMap(entryLine => entryLine.clusters).find(cluster => cluster[0] === rebased)?.[2])
                  clicks += 1
               }
            }
         }
         expect(clicks, name).toBeGreaterThan(10)
      }
   })
})

describe('lines, words and the field', () => {
   it('reads the justified paragraph on three lines, a soft break standing at the next line\'s start', () => {
      expect(P1_PRINTING[0].lines.map(line => [line.clusters[0][0], line.clusters[line.clusters.length - 1][1]])).toEqual([[0, 89], [89, 181], [181, 264]])
      expect(lineOf(P1_PRINTING, 89)).toEqual({ entry: 0, line: 1 })
      expect(lineOf(P1_PRINTING, 89, true)).toEqual({ entry: 0, line: 0 })
      // Justified: the spaces of the first line stretch past the last line's.
      const spaceAdvance = (line: number): number => P1_PRINTING[0].lines[line].clusters.find(cluster => P1[cluster[0]] === ' ')?.[3] ?? 0
      expect(spaceAdvance(0)).toBeGreaterThan(spaceAdvance(2))
   })

   it('draws the caret at its line\'s height and a selection on each line it crosses', () => {
      const rect = caretRectAt(P1_PRINTING, 120)
      const line = P1_PRINTING[0].lines[1]
      expect(rect).toMatchObject({ page: 0, top: line.top, height: line.height })
      const rects = selectionRects(P1_PRINTING, { start: 80, end: 190 })
      expect(rects.map(entry => entry.top)).toEqual(P1_PRINTING[0].lines.map(entry => entry.top))
      expect(rects[0].x).toBe(caretAt(P1_PRINTING, 80)?.x)
      expect(selectionRects(P1_PRINTING, { start: 5, end: 5 })).toEqual([])
   })

   it('selects the word a double-click lands in, and the field on a triple-click', () => {
      const offset = P1.indexOf('quotidien') + 2
      expect(wordAt(P1, offset)).toEqual({ start: P1.indexOf('quotidien'), end: P1.indexOf('quotidien') + 'quotidien'.length })
      const space = P1.indexOf(' ')
      expect(wordAt(P1, space)).toEqual({ start: 0, end: space })
      expect(wordAt('a  b', 2)).toEqual({ start: 1, end: 3 })
      expect(wordAt('été là', 1)).toEqual({ start: 0, end: 3 })
      expect(fieldRange(P1)).toEqual({ start: 0, end: P1.length })
      expect(wordStartsOf(`ab ${FIELD_CHIP_TEXT} cd`)).toEqual([0, 3, 5])
   })

   it('steps over a hyphen the line break inserted', () => {
      const memoir = captured('memoir-20')
      const field = memoir.fields.find(entry => entry.node === 'chapter-1-p2')
      const line = field?.lines.find(entry => entry.clusters.some(cluster => cluster[0] === cluster[1]))
      const hyphen = line?.clusters.find(cluster => cluster[0] === cluster[1])
      if (field === undefined || hyphen === undefined) throw new Error('no hyphenated line')
      const [printing] = printingsOf(memoir.fields, 'chapter-1-p2', 'body')
      // The hyphen stands for no text: the caret at its offset stands before the glyph that ends the word.
      const caret = caretAt(printing, hyphen[0])
      expect(caret?.x).toBeLessThan(hyphen[2])
      const text = modelTexts('memoir-20').get('chapter-1-p2|body') ?? ''
      const after = offsetAtPoint(memoir.fields, field.page, { x: hyphen[2] + hyphen[3], y: (line?.top ?? 0) + 2 }, () => text, 'chapter-1-p2')
      expect(after?.offset).toBe(hyphen[0])
   })
})

// "yapping" from x 10 in letters 5 pt wide, then the spaces ending the line as the walk gives them: a cluster each, as
// wide as a space (2.5 pt), up to the measure.
const SPACE = 2.5

function spacedLine(spaces: number, top = 0): GeometryLine {
   const letters: GeometryCluster[] = Array.from({ length: 7 }, (_, index) => [index, index + 1, 10 + index * 5, 5])
   const trailing: GeometryCluster[] = Array.from({ length: spaces }, (_, index) => [7 + index, 8 + index, 45 + index * SPACE, SPACE])
   return { top, baseline: top + 8, height: 10, clusters: [...letters, ...trailing] }
}

function spacedPrinting(lines: GeometryLine[]): FieldPrinting {
   return [{ page: 0, node: 'p', field: 'body', lines }]
}

describe('the spaces ending a line', () => {
   it('draws the caret after a trailing space a space past the last letter, and back once it is deleted', () => {
      expect(caretRectAt(spacedPrinting([spacedLine(1)]), 7)?.x).toBe(45)
      expect(caretRectAt(spacedPrinting([spacedLine(1)]), 8)?.x).toBe(45 + SPACE)
      expect(caretRectAt(spacedPrinting([spacedLine(0)]), 7)?.x).toBe(45)
   })

   it('steps the caret once per space, and selects their width', () => {
      const printing = spacedPrinting([spacedLine(2)])
      expect([7, 8, 9].map(offset => caretRectAt(printing, offset)?.x)).toEqual([45, 45 + SPACE, 45 + 2 * SPACE])
      expect(selectionRects(printing, { start: 7, end: 9 })).toEqual([{ page: 0, x: 45, top: 0, width: 2 * SPACE, height: 10 }])
   })

   it('draws the offset after a space ending a wrapped line at the next line\'s start, or after the space at the end', () => {
      const next: GeometryCluster[] = Array.from({ length: 3 }, (_, index) => [8 + index, 9 + index, 10 + index * 5, 5])
      const printing = spacedPrinting([spacedLine(1), { top: 12, baseline: 20, height: 10, clusters: next }])
      expect(caretAt(printing, 8)).toEqual({ entry: 0, line: 1, x: 10 })
      expect(caretAt(printing, 8, true)).toEqual({ entry: 0, line: 0, x: 45 + SPACE })
      expect(caretAt(printing, 7)).toEqual({ entry: 0, line: 0, x: 45 })
   })
})

describe('a chip and a repeat copy', () => {
   const subject = LETTER_TEXTS.get('subject|body') ?? ''
   const [subjectPrinting] = printingsOf(LETTER.fields, 'subject', 'body')

   it('prints a chip as one cluster, which a click finds whole', () => {
      const chipOffset = subject.indexOf(FIELD_CHIP_TEXT)
      const cluster = subjectPrinting[0].lines[0].clusters.find(entry => entry[0] === chipOffset)
      if (cluster === undefined) throw new Error('no chip cluster')
      expect(cluster[1] - cluster[0]).toBe(1)
      const hit = offsetAtPoint(LETTER.fields, 0, { x: cluster[2] + cluster[3] / 3, y: subjectPrinting[0].lines[0].baseline - 2 }, textOfLetter)
      expect(hit?.cluster).toEqual(cluster)
      expect(isChipRange(subject, { start: cluster[0], end: cluster[1] })).toBe(true)
      expect(isChipRange(subject, { start: 0, end: 1 })).toBe(false)
      // No caret stands inside it.
      expect(new Set(codePointBoundaries(subject)).has(chipOffset + 0.5)).toBe(false)
      expect(caretAt(subjectPrinting, chipOffset + 1)?.x).toBeCloseTo(cluster[2] + cluster[3])
   })

   it('keeps each copy of a repeat apart and draws the caret in the copy it was placed in', () => {
      const tree = captured('tree')
      const cells = tree.fields.filter(entry => entry.node === 'invoice-lines' && entry.field === 'cell:0:0')
      const printings = printingsOf(tree.fields, 'invoice-lines', 'cell:0:0')
      expect(printings.length).toBe(cells.length)
      const second = cells[1]
      const chosen = printingOfCaret(tree.fields, 'invoice-lines', 'cell:0:0', second.copy, second.page)
      expect(chosen?.[0]).toBe(second)
      expect(caretRectAt(chosen ?? [], 0)?.top).toBe(second.lines[0].top)
   })

   it('cuts a repeated row\'s cell into one printing per item, and draws the caret in the print asked for', () => {
      const line = (top: number, start: number, end: number): GeometryLine => ({ top, baseline: top + 8, height: 10, clusters: [[start, end, 10, 5 * (end - start)]] })
      const rows: FieldGeometry[] = [
         { page: 0, node: 'lines', field: 'cell:1:0', lines: [line(50, 0, 4), line(62, 4, 7), line(80, 0, 4), line(92, 4, 7)] },
         { page: 1, node: 'lines', field: 'cell:1:0', lines: [line(20, 0, 4)] },
      ]
      const printings = printingsOf(rows, 'lines', 'cell:1:0')
      expect(printings.map(printing => printing.map(entry => [entry.page, entry.lines.map(row => row.top)]))).toEqual([[[0, [50, 62]]], [[0, [80, 92]]], [[1, [20]]]])
      expect(caretRectAt(printingOfCaret(rows, 'lines', 'cell:1:0', undefined, 0, 1) ?? [], 5)?.top).toBe(92)
      expect(caretRectAt(printingOfCaret(rows, 'lines', 'cell:1:0', undefined, 0, 2) ?? [], 0)).toMatchObject({ page: 1, top: 20 })
      const hit = offsetAtPoint(rows, 0, { x: 12, y: 95 }, () => 'Pen ink', 'lines')
      expect([hit?.print, hit?.entry, hit?.offset]).toEqual([1, 0, 4])
   })

   it('finds a click in the copy asked for, the nearer line of another copy aside', () => {
      const copyLine = (copy: number[], top: number): FieldGeometry => ({ page: 0, node: 'item', field: 'body', copy, lines: [{ top, baseline: top + 8, height: 10, clusters: [[0, 4, 10, 20]] }] })
      const copies = [copyLine([0], 40), copyLine([1], 60), copyLine([2], 80)]
      expect(offsetAtPoint(copies, 0, { x: 12, y: 52 }, () => 'Item', 'item')?.copy).toEqual([0])
      expect(offsetAtPoint(copies, 0, { x: 12, y: 52 }, () => 'Item', 'item', [1])?.copy).toEqual([1])
      expect(offsetAtPoint(copies, 0, { x: 12, y: 52 }, () => 'Item', 'item', [5])?.copy).toEqual([0])
   })

   it('clamps a drag to the field: above it the start, below it the end', () => {
      const first = P1_PRINTING[0].lines[0]
      const last = P1_PRINTING[0].lines[2]
      expect(offsetInPrinting(P1_PRINTING, 0, { x: 300, y: first.top - 40 }, P1)).toBe(0)
      expect(offsetInPrinting(P1_PRINTING, 0, { x: 100, y: last.top + last.height + 40 }, P1)).toBe(P1.length)
      expect(offsetInPrinting(P1_PRINTING, 0, caretCenter(P1_PRINTING, 120), P1)).toBe(120)
   })
})

describe('rebasing between two versions of a field', () => {
   it('moves an offset past an insertion and never into a surrogate pair', () => {
      expect(rebaseBetween('abcdef', 'abXYcdef', 4)).toBe(6)
      expect(rebaseBetween('abcdef', 'abXYcdef', 1)).toBe(1)
      expect(rebaseBetween('abcdef', 'af', 3)).toBe(1)
      expect(rebaseBetween('a\u{1F600}', 'a\u{1F601}', 2)).toBe(1)
   })
})
