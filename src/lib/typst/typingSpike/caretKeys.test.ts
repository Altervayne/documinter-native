import { describe, expect, it } from 'vitest'

import { readTestsFile } from '../pressGate/goldenFolder'
import { caretAt, caretPlace, printingsOf, type FieldPrinting } from './caretGeometry'
import { isTypedKey, spikeKeyAction, type SpikeCaretSpot, type SpikeKeyAction } from './caretKeys'
import type { FieldGeometry } from '../compilePreview'

// The spike's editing keys over the geometry the native walk gives the typing fixtures (typing-geometry/captured/):
// the letter's first paragraph prints on three lines, 0 to 88, 89 to 180 and 181 to 263, each soft break after a
// space. The tree prints every field on one line, so only the letter and the memoir are walked line by line.

interface BundleLeaf {
   node:      string
   field:     string
   modelText: string
}

function fieldsOf(name: string): FieldGeometry[] {
   return (JSON.parse(readTestsFile(`typing-geometry/captured/${name}.json`)) as { fields: FieldGeometry[] }).fields
}

function textsOf(name: string): Map<string, string> {
   const leaves = (JSON.parse(readTestsFile(`typing-geometry/bundles/${name}.json`)) as { leaves: BundleLeaf[] }).leaves
   return new Map(leaves.map(leaf => [`${leaf.node}|${leaf.field}`, leaf.modelText]))
}

const LETTER_FIELDS = fieldsOf('letter')
const PARAGRAPH = textsOf('letter').get('p1|body') ?? ''
const [PRINTING] = printingsOf(LETTER_FIELDS, 'p1', 'body')

function key(name: string, modifiers: { ctrlKey?: boolean; altKey?: boolean; metaKey?: boolean } = {}) {
   return { key: name, ctrlKey: false, altKey: false, metaKey: false, ...modifiers }
}

function spot(offset: number, prefersEnd = false, goalX: number | null = null): SpikeCaretSpot {
   return { offset, prefersEnd, goalX }
}

/** The key's action on the paragraph, its shown compile holding `shownText` (the model's text by default). */
function press(name: string, caret: SpikeCaretSpot, modelText = PARAGRAPH, shownText = PARAGRAPH, printing: FieldPrinting | null = PRINTING): SpikeKeyAction | null {
   return spikeKeyAction(key(name), caret, { modelText, shownText, printing })
}

function lineOf(printing: FieldPrinting, caret: SpikeCaretSpot): number | undefined {
   return caretPlace(printing, caret.offset, caret.prefersEnd)?.line
}

function movedTo(action: SpikeKeyAction | null): SpikeCaretSpot {
   if (action?.kind !== 'move') throw new Error(`not a move: ${JSON.stringify(action)}`)
   return action.spot
}

describe('the spike caret keys', () => {
   it('reads the letter paragraph on three lines', () => {
      expect(PRINTING.flatMap(field => field.lines.map(line => [line.clusters[0][0], line.clusters[line.clusters.length - 1][1]]))).toEqual([[0, 89], [89, 181], [181, 264]])
   })

   it('steps Left and Right by one code point and stops at the field\'s ends', () => {
      expect(movedTo(press('ArrowRight', spot(10))).offset).toBe(11)
      expect(movedTo(press('ArrowLeft', spot(10))).offset).toBe(9)
      expect(press('ArrowLeft', spot(0))).toEqual({ kind: 'refuse', reason: 'at the field\'s start' })
      expect(press('ArrowRight', spot(PARAGRAPH.length))).toEqual({ kind: 'refuse', reason: 'at the field\'s end' })
      const astral = 'a\u{1F600}b'
      expect(movedTo(press('ArrowRight', spot(1), astral, astral, null)).offset).toBe(3)
      expect(movedTo(press('ArrowLeft', spot(3), astral, astral, null)).offset).toBe(1)
   })

   it('removes one code point with Backspace and Delete, and nothing at the field\'s ends', () => {
      expect(press('Backspace', spot(10))).toEqual({ kind: 'splice', splice: { offset: 9, deleteLength: 1, insert: '' } })
      expect(press('Delete', spot(10))).toEqual({ kind: 'splice', splice: { offset: 10, deleteLength: 1, insert: '' } })
      expect(press('Backspace', spot(0))?.kind).toBe('refuse')
      expect(press('Delete', spot(PARAGRAPH.length))?.kind).toBe('refuse')
      const astral = 'a\u{1F600}b'
      expect(press('Backspace', spot(3), astral, astral, null)).toEqual({ kind: 'splice', splice: { offset: 1, deleteLength: 2, insert: '' } })
      expect(press('Delete', spot(1), astral, astral, null)).toEqual({ kind: 'splice', splice: { offset: 1, deleteLength: 2, insert: '' } })
   })

   it('moves Up and Down one line at the nearest x, and stops at the first and last lines', () => {
      const middle = spot(120)
      const startX = caretAt(PRINTING, 120)?.x ?? 0
      const up = movedTo(press('ArrowUp', middle))
      const down = movedTo(press('ArrowDown', middle))
      expect([lineOf(PRINTING, up), lineOf(PRINTING, down)]).toEqual([0, 2])
      expect(Math.abs((caretAt(PRINTING, up.offset)?.x ?? 0) - startX)).toBeLessThan(8)
      expect(up.goalX).toBe(startX)
      expect(press('ArrowUp', up)).toEqual({ kind: 'refuse', reason: 'on the field\'s first line' })
      expect(press('ArrowDown', down)).toEqual({ kind: 'refuse', reason: 'on the field\'s last line' })
      // A run of Up and Down keeps aiming for the first x.
      expect(movedTo(press('ArrowDown', up)).goalX).toBe(startX)
   })

   it('goes to the line\'s start with Home and its end with End, drawn on that line', () => {
      expect(movedTo(press('Home', spot(120)))).toEqual(spot(89))
      const end = movedTo(press('End', spot(10)))
      expect(end).toEqual(spot(89, true))
      expect(lineOf(PRINTING, end)).toBe(0)
      expect(lineOf(PRINTING, spot(89))).toBe(1)
      // Down from the end of a line keeps to the line below.
      expect(lineOf(PRINTING, movedTo(press('ArrowDown', end)))).toBe(1)
   })

   it('moves on the shown compile while it lags the model, and rebases back', () => {
      const typed = `${PARAGRAPH.slice(0, 100)}XYZ${PARAGRAPH.slice(100)}`
      const up = movedTo(press('ArrowUp', spot(123), typed, PARAGRAPH))
      const upOnShown = movedTo(press('ArrowUp', spot(120)))
      expect(up.offset).toBe(upOnShown.offset)
      const down = movedTo(press('ArrowDown', spot(50), typed, PARAGRAPH))
      expect(down.offset).toBe(movedTo(press('ArrowDown', spot(50))).offset + 3)
   })

   it('places a caret after text that prints nothing at the last printed character', () => {
      const end = caretAt(PRINTING, PARAGRAPH.length)
      expect(caretPlace(PRINTING, PARAGRAPH.length + 2)).toEqual(end)
      expect(caretAt(PRINTING, PARAGRAPH.length + 2)).toBeNull()
   })

   it.each(['letter', 'memoir-20'])('walks every line of the %s down and back up without leaving the field', name => {
      const fields = fieldsOf(name)
      const texts = textsOf(name)
      let steps = 0
      for (const [field, text] of texts) {
         const [node, fieldKey] = field.split('|')
         for (const printing of printingsOf(fields, node, fieldKey)) {
            const lineCount = printing.reduce((count, page) => count + page.lines.length, 0)
            let caret = spot(Math.min(...printing[0].lines[0].clusters.map(cluster => cluster[0])))
            for (let line = 1; line < lineCount; line += 1) {
               const down = press('ArrowDown', caret, text, text, printing)
               expect(down?.kind, `${field} line ${line}`).toBe('move')
               caret = movedTo(down)
               expect(caret.offset).toBeGreaterThanOrEqual(0)
               expect(caret.offset).toBeLessThanOrEqual(text.length)
               steps += 1
            }
            expect(press('ArrowDown', caret, text, text, printing)?.kind).toBe('refuse')
            for (let line = 1; line < lineCount; line += 1) caret = movedTo(press('ArrowUp', caret, text, text, printing))
            expect(press('ArrowUp', caret, text, text, printing)?.kind).toBe('refuse')
         }
      }
      expect(steps).toBeGreaterThan(5)
   })

   it('leaves on Escape, types a line break on Enter, and leaves characters to the input', () => {
      expect(press('Escape', spot(4))).toEqual({ kind: 'leave' })
      expect(press('Enter', spot(4))).toEqual({ kind: 'splice', splice: { offset: 4, deleteLength: 0, insert: '\n' } })
      expect(press('a', spot(4))).toBeNull()
      expect(isTypedKey(key('a'))).toBe(true)
      expect(isTypedKey(key('@', { ctrlKey: true, altKey: true }))).toBe(true)
      expect(isTypedKey(key('d', { ctrlKey: true }))).toBe(false)
      expect(isTypedKey(key('ArrowUp'))).toBe(false)
   })
})
