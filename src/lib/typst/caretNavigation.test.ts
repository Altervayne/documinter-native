import { describe, expect, it } from 'vitest'

import { FIELD_CHIP_TEXT } from '../inline'
import { readTestsFile } from './pressGate/goldenFolder'
import { arrowStepOf, caretCrossing, caretKeyResult, crossingSpot, tabStepOf, type CaretKeyResult, type CaretSelection, type CaretSpot } from './caretNavigation'
import { caretAt, caretPlace, isOnChipEdge, offsetAtPoint, printingsOf, type FieldPrinting } from './textGeometry'
import type { FieldGeometry } from './compilePreview'

// The caret's keys over the geometry the native walk gives the typing fixtures (typing-geometry/captured/): the
// letter's first paragraph prints on three lines, 0 to 88, 89 to 180 and 181 to 263, each soft break after a space.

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

const PARAGRAPH = textsOf('letter').get('p1|body') ?? ''
const [PRINTING] = printingsOf(fieldsOf('letter'), 'p1', 'body')

function spot(offset: number, prefersEnd = false, goalX: number | null = null): CaretSpot {
   return { offset, prefersEnd, goalX }
}

function caretOf(offset: number, anchor = offset, prefersEnd = false, goalX: number | null = null): CaretSelection {
   return { anchor, caret: spot(offset, prefersEnd, goalX) }
}

interface Press {
   shift?:     boolean
   ctrl?:      boolean
   alt?:       boolean
   modelText?: string
   shownText?: string
   printing?:  FieldPrinting | null
}

function press(key: string, selection: CaretSelection, options: Press = {}): CaretKeyResult {
   const { shift = false, ctrl = false, alt = false, modelText = PARAGRAPH, shownText = PARAGRAPH, printing = PRINTING } = options
   return caretKeyResult({ key, shiftKey: shift, ctrlKey: ctrl, altKey: alt, metaKey: false }, selection, { modelText, shownText, printing })
}

function moved(result: CaretKeyResult): CaretSelection {
   if (result === null || result === 'stay') throw new Error(`not a move: ${JSON.stringify(result)}`)
   return result
}

function lineOfSpot(caret: CaretSpot): number | undefined {
   return caretPlace(PRINTING, caret.offset, caret.prefersEnd)?.line
}

describe('the caret keys', () => {
   it('steps Left and Right by one code point and stops at the field\'s ends', () => {
      expect(moved(press('ArrowRight', caretOf(10)))).toEqual(caretOf(11))
      expect(moved(press('ArrowLeft', caretOf(10)))).toEqual(caretOf(9))
      expect(press('ArrowLeft', caretOf(0))).toBe('stay')
      expect(press('ArrowRight', caretOf(PARAGRAPH.length))).toBe('stay')
      const astral = 'a\u{1F600}b'
      expect(moved(press('ArrowRight', caretOf(1), { modelText: astral, shownText: astral, printing: null })).caret.offset).toBe(3)
      expect(moved(press('ArrowLeft', caretOf(3), { modelText: astral, shownText: astral, printing: null })).caret.offset).toBe(1)
      const combining = 'e\u0301t'
      expect(moved(press('ArrowRight', caretOf(0), { modelText: combining, shownText: combining, printing: null })).caret.offset).toBe(1)
   })

   it('steps over a chip in one press', () => {
      const text = `ab${FIELD_CHIP_TEXT}cd`
      expect(moved(press('ArrowRight', caretOf(2), { modelText: text, shownText: text, printing: null })).caret.offset).toBe(3)
      expect(moved(press('ArrowLeft', caretOf(3), { modelText: text, shownText: text, printing: null })).caret.offset).toBe(2)
   })

   it('moves by word with Ctrl, to the start of the next or the previous word', () => {
      const text = 'Designer produit depuis'
      const options = { modelText: text, shownText: text, printing: null }
      expect(moved(press('ArrowRight', caretOf(2), { ...options, ctrl: true })).caret.offset).toBe(9)
      expect(moved(press('ArrowRight', caretOf(17), { ...options, ctrl: true })).caret.offset).toBe(text.length)
      expect(moved(press('ArrowLeft', caretOf(12), { ...options, ctrl: true })).caret.offset).toBe(9)
      expect(moved(press('ArrowLeft', caretOf(9), { ...options, ctrl: true })).caret.offset).toBe(0)
   })

   it('extends the selection with Shift, and collapses it to its edge without', () => {
      expect(moved(press('ArrowRight', caretOf(10), { shift: true }))).toEqual(caretOf(11, 10))
      expect(moved(press('ArrowLeft', caretOf(11, 10), { shift: true }))).toEqual(caretOf(10, 10))
      expect(moved(press('ArrowRight', caretOf(12, 20, false), { shift: true, ctrl: true })).anchor).toBe(20)
      expect(moved(press('ArrowLeft', caretOf(20, 12)))).toEqual(caretOf(12))
      expect(moved(press('ArrowRight', caretOf(12, 20)))).toEqual(caretOf(20))
      expect(moved(press('End', caretOf(10), { shift: true })).anchor).toBe(10)
   })

   it('selects the field with Ctrl+A', () => {
      expect(press('a', caretOf(10), { ctrl: true })).toEqual(caretOf(PARAGRAPH.length, 0))
      expect(press('A', caretOf(10), { ctrl: true })).toEqual(caretOf(PARAGRAPH.length, 0))
   })

   it('moves Up and Down one line at the nearest x, keeping the x, and stops at the first and last lines', () => {
      const startX = caretAt(PRINTING, 120)?.x ?? 0
      const up = moved(press('ArrowUp', caretOf(120)))
      const down = moved(press('ArrowDown', caretOf(120)))
      expect([lineOfSpot(up.caret), lineOfSpot(down.caret)]).toEqual([0, 2])
      expect(Math.abs((caretAt(PRINTING, up.caret.offset)?.x ?? 0) - startX)).toBeLessThan(8)
      expect(up.caret.goalX).toBe(startX)
      expect(press('ArrowUp', up)).toBe('stay')
      expect(press('ArrowDown', down)).toBe('stay')
      expect(moved(press('ArrowDown', up)).caret.goalX).toBe(startX)
   })

   it('goes to the line\'s start with Home and its end with End, drawn on that line; Ctrl to the field\'s', () => {
      expect(moved(press('Home', caretOf(120)))).toEqual(caretOf(89))
      const end = moved(press('End', caretOf(10)))
      expect(end).toEqual(caretOf(89, 89, true))
      expect(lineOfSpot(end.caret)).toBe(0)
      expect(lineOfSpot(spot(89))).toBe(1)
      expect(lineOfSpot(moved(press('ArrowDown', end)).caret)).toBe(1)
      expect(moved(press('End', caretOf(10), { ctrl: true }))).toEqual(caretOf(PARAGRAPH.length))
      expect(moved(press('Home', caretOf(120), { ctrl: true }))).toEqual(caretOf(0))
   })

   it('moves on the shown compile while it lags the model, and rebases back', () => {
      const typed = `${PARAGRAPH.slice(0, 100)}XYZ${PARAGRAPH.slice(100)}`
      expect(moved(press('ArrowUp', caretOf(123), { modelText: typed })).caret.offset).toBe(moved(press('ArrowUp', caretOf(120))).caret.offset)
      expect(moved(press('ArrowDown', caretOf(50), { modelText: typed })).caret.offset).toBe(moved(press('ArrowDown', caretOf(50))).caret.offset + 3)
   })

   it('takes the line keys without geometry and moves nothing', () => {
      expect(press('ArrowUp', caretOf(10), { printing: null })).toBe('stay')
      expect(press('Home', caretOf(10), { shownText: undefined, printing: null })).toBe('stay')
   })

   it.each(['letter', 'memoir-20'])('walks every line of the %s down and back up without leaving the field', name => {
      const fields = fieldsOf(name)
      let steps = 0
      for (const [key, text] of textsOf(name)) {
         const [node, fieldKey] = key.split('|')
         for (const printing of printingsOf(fields, node, fieldKey)) {
            const lineCount = printing.reduce((count, page) => count + page.lines.length, 0)
            let selection = caretOf(Math.min(...printing[0].lines[0].clusters.map(cluster => cluster[0])))
            const options = { modelText: text, shownText: text, printing }
            for (let line = 1; line < lineCount; line += 1) {
               selection = moved(press('ArrowDown', selection, options))
               expect(selection.caret.offset).toBeLessThanOrEqual(text.length)
               steps += 1
            }
            expect(press('ArrowDown', selection, options)).toBe('stay')
            for (let line = 1; line < lineCount; line += 1) selection = moved(press('ArrowUp', selection, options))
            expect(press('ArrowUp', selection, options)).toBe('stay')
         }
      }
      expect(steps).toBeGreaterThan(5)
   })

   it('leaves every other key to the text keys, and Alt to the canvas', () => {
      expect(press('a', caretOf(4))).toBeNull()
      expect(press('Enter', caretOf(4))).toBeNull()
      expect(press('Escape', caretOf(4))).toBeNull()
      expect(press('ArrowUp', caretOf(4), { alt: true })).toBeNull()
   })
})

function crossing(key: string, selection: CaretSelection, options: Press = {}): ReturnType<typeof caretCrossing> {
   const { shift = false, ctrl = false, alt = false, modelText = PARAGRAPH, shownText = PARAGRAPH, printing = PRINTING } = options
   return caretCrossing({ key, shiftKey: shift, ctrlKey: ctrl, altKey: alt, metaKey: false }, selection, { modelText, shownText, printing })
}

describe('the arrows at a field\'s edge', () => {
   it('cross back with Left at the start and forward with Right at the end, and not inside the field', () => {
      expect(crossing('ArrowLeft', caretOf(0))).toEqual({ step: -1, isVertical: false, goalX: null })
      expect(crossing('ArrowRight', caretOf(PARAGRAPH.length))).toEqual({ step: 1, isVertical: false, goalX: null })
      expect(crossing('ArrowLeft', caretOf(1))).toBeNull()
      expect(crossing('ArrowRight', caretOf(PARAGRAPH.length - 1))).toBeNull()
   })

   it('cross with Up on the first line and Down on the last, carrying the caret\'s x and the line it leaves from', () => {
      const place = caretPlace(PRINTING, 5)
      const up = crossing('ArrowUp', caretOf(5))
      const first = PRINTING[0].lines[0]
      expect(up).toEqual({ step: -1, isVertical: true, goalX: place?.x, line: { page: PRINTING[0].page, top: first.top, height: first.height } })
      const lastLine = caretOf(PARAGRAPH.length)
      expect(crossing('ArrowDown', lastLine)?.step).toBe(1)
      expect(crossing('ArrowUp', lastLine)).toBeNull()
      expect(crossing('ArrowDown', caretOf(5))).toBeNull()
   })

   it('keep the remembered x of a run of Up and Down', () => {
      expect(crossing('ArrowUp', caretOf(5, 5, false, 123))?.goalX).toBe(123)
   })

   it('stay inside the field for Shift, Alt, a selection, a missing geometry, and any other key', () => {
      expect(crossing('ArrowLeft', caretOf(0), { shift: true })).toBeNull()
      expect(crossing('ArrowRight', caretOf(PARAGRAPH.length), { alt: true })).toBeNull()
      expect(crossing('ArrowLeft', caretOf(3, 0))).toBeNull()
      expect(crossing('ArrowUp', caretOf(5), { printing: null })).toBeNull()
      expect(crossing('ArrowUp', caretOf(5), { ctrl: true })).toBeNull()
      expect(crossing('Home', caretOf(0))).toBeNull()
      expect(crossing('a', caretOf(0))).toBeNull()
   })

   it('land at the end of the field they go back into and the start of the one they go forward into', () => {
      const field = { modelText: PARAGRAPH, shownText: PARAGRAPH, printing: null }
      expect(crossingSpot({ step: -1, isVertical: false, goalX: null }, field)).toEqual(spot(PARAGRAPH.length))
      expect(crossingSpot({ step: 1, isVertical: false, goalX: null }, field)).toEqual(spot(0))
   })

   it('land on the last line going up and the first going down, at the carried x', () => {
      const field = { modelText: PARAGRAPH, shownText: PARAGRAPH, printing: PRINTING }
      const goalX = caretPlace(PRINTING, 5)?.x ?? 0
      const up = crossingSpot({ step: -1, isVertical: true, goalX }, field)
      const down = crossingSpot({ step: 1, isVertical: true, goalX }, field)
      expect(lineOfSpot(up)).toBe(2)
      expect(lineOfSpot(down)).toBe(0)
      expect(up.goalX).toBe(goalX)
      expect(down.offset).toBe(5)
   })

   it('land at an end when the field has no geometry yet, even for a vertical key', () => {
      const field = { modelText: 'abc', shownText: null, printing: null }
      expect(crossingSpot({ step: -1, isVertical: true, goalX: 40 }, field).offset).toBe(3)
      expect(crossingSpot({ step: 1, isVertical: true, goalX: 40 }, field).offset).toBe(0)
   })
})

describe('the spaces ending a line', () => {
   // "yapping" in letters 5 pt wide from x 10, then two spaces 2.5 pt wide each, as the walk gives them.
   const text = 'yapping  '
   const clusters: [number, number, number, number][] = [
      ...Array.from({ length: 7 }, (_, index): [number, number, number, number] => [index, index + 1, 10 + index * 5, 5]),
      [7, 8, 45, 2.5], [8, 9, 47.5, 2.5],
   ]
   const printing: FieldPrinting = [{ page: 0, node: 'p', field: 'body', lines: [{ top: 0, baseline: 8, height: 10, clusters }] }]
   const options = { modelText: text, shownText: text, printing }
   const drawnX = (selection: CaretSelection): number | undefined => caretAt(printing, selection.caret.offset, selection.caret.prefersEnd)?.x

   it('step the drawn caret across each space with the arrows', () => {
      const left = moved(press('ArrowLeft', caretOf(9), options))
      const again = moved(press('ArrowLeft', left, options))
      expect([drawnX(caretOf(9)), drawnX(left), drawnX(again)]).toEqual([50, 47.5, 45])
      expect(drawnX(moved(press('ArrowRight', again, options)))).toBe(47.5)
   })

   it('take End past the spaces and Home back to the line\'s start', () => {
      const end = moved(press('End', caretOf(2), options))
      expect([end.caret.offset, drawnX(end)]).toEqual([9, 50])
      expect(drawnX(moved(press('Home', end, options)))).toBe(10)
   })
})

describe('the keys that walk the fields', () => {
   const event = (key: string, init: Partial<Parameters<typeof tabStepOf>[0]> = {}): Parameters<typeof tabStepOf>[0] => ({ key, shiftKey: false, ctrlKey: false, altKey: false, metaKey: false, ...init })

   it('read Tab as forward and Shift+Tab as back, and nothing with another modifier', () => {
      expect(tabStepOf(event('Tab'))).toBe(1)
      expect(tabStepOf(event('Tab', { shiftKey: true }))).toBe(-1)
      expect(tabStepOf(event('Tab', { ctrlKey: true }))).toBeNull()
      expect(tabStepOf(event('Enter'))).toBeNull()
   })

   it('read a plain arrow as a step off a selected image', () => {
      expect(arrowStepOf(event('ArrowLeft'))).toEqual({ step: -1, isVertical: false })
      expect(arrowStepOf(event('ArrowDown'))).toEqual({ step: 1, isVertical: true })
      expect(arrowStepOf(event('ArrowDown', { shiftKey: true }))).toBeNull()
      expect(arrowStepOf(event('Home'))).toBeNull()
   })
})

// "Attn. NAME, STREET POSTCODE, COUNTRY" as the walk gives it when the street breaks: its one unit (9) has a cluster on
// both lines, and the second line says it goes on.
describe('a data value broken over two lines', () => {
   const chip = FIELD_CHIP_TEXT
   const text = `Attn. ${chip}, ${chip} ${chip}, ${chip}`
   const line = (top: number, clusters: [number, number, number, number][], continues = false): FieldGeometry['lines'][number] =>
      ({ top, baseline: top + 9, height: 12, clusters, ...(continues ? { continues } : {}) })
   const first = line(0, [[0, 1, 0, 6], [1, 2, 6, 6], [2, 3, 12, 6], [3, 4, 18, 6], [4, 5, 24, 3], [5, 6, 27, 3], [6, 7, 30, 80], [7, 8, 110, 3], [8, 9, 113, 3], [9, 10, 116, 80]])
   const second = line(14, [[9, 10, 0, 40], [10, 11, 40, 3], [11, 12, 43, 35], [12, 13, 78, 3], [13, 14, 81, 3], [14, 15, 84, 40]], true)
   const field = (lines: FieldGeometry['lines'], page = 0, key = 'body'): FieldGeometry => ({ page, node: 'address', field: key, lines })
   const texts = (): string => text

   it('is one printing, in a paragraph, in a table cell and across a page break', () => {
      expect(printingsOf([field([first, second])], 'address', 'body')).toHaveLength(1)
      expect(printingsOf([field([first, second], 0, 'cell:0:0')], 'address', 'cell:0:0')).toHaveLength(1)
      expect(printingsOf([field([first]), field([second], 1)], 'address', 'body')).toHaveLength(1)
   })

   it('still parts the rows of a repeated table whose cell is a single value', () => {
      const rows = field([line(0, [[0, 1, 0, 40]]), line(14, [[0, 1, 0, 20]]), line(26, [[0, 1, 0, 9]], true)], 0, 'cell:0:0')
      expect(printingsOf([rows], 'address', 'cell:0:0').map(([print]) => print.lines.length)).toEqual([1, 2])
   })

   const [printing] = printingsOf([field([first, second])], 'address', 'body')
   const keys = (key: string, selection: CaretSelection): CaretSelection => moved(press(key, selection, { modelText: text, shownText: text, printing }))
   const lineDrawn = ({ caret }: CaretSelection): number | undefined => caretPlace(printing, caret.offset, caret.prefersEnd)?.line

   it('is stepped into with Down from any place on the line above, and left with Up', () => {
      for (let offset = 0; offset <= 9; offset += 1) {
         const down = keys('ArrowDown', caretOf(offset))
         expect(lineDrawn(down), `down from ${offset}`).toBe(1)
         expect(lineDrawn(keys('ArrowUp', down)), `up again from ${offset}`).toBe(0)
      }
   })

   it('is walked through with Right, and Home and End stay on their line', () => {
      const walked = [9, 10, 11, 12, 13, 14, 15].map(offset => caretPlace(printing, offset))
      expect(walked.map(place => [place?.line, place?.x])).toEqual([[0, 116], [1, 40], [1, 43], [1, 78], [1, 81], [1, 84], [1, 124]])
      const home = keys('Home', caretOf(13))
      expect([home.caret.offset, lineDrawn(home)]).toEqual([10, 1])
      const end = keys('End', caretOf(2))
      expect([end.caret.offset, lineDrawn(end)]).toEqual([9, 0])
      expect(keys('End', caretOf(11)).caret.offset).toBe(15)
   })

   it('is passed over when it fills a whole line', () => {
      const [tall] = printingsOf([field([line(0, [[0, 1, 0, 6], [1, 2, 6, 80]]), line(14, [[1, 2, 0, 90]], true), line(28, [[1, 2, 0, 20], [2, 3, 20, 6]], true)])], 'address', 'body')
      const spanned = `a${chip}b`
      const down = moved(press('ArrowDown', caretOf(0), { modelText: spanned, shownText: spanned, printing: tall }))
      expect(caretPlace(tall, down.caret.offset, down.caret.prefersEnd)?.line).toBe(2)
      const up = moved(press('ArrowUp', down, { modelText: spanned, shownText: spanned, printing: tall }))
      expect(caretPlace(tall, up.caret.offset, up.caret.prefersEnd)?.line).toBe(0)
   })

   it('takes a click on the second line, past its end and beside its values', () => {
      const click = (x: number, y = 20): NonNullable<ReturnType<typeof offsetAtPoint>> => {
         const hit = offsetAtPoint([field([first, second])], 0, { x, y }, texts, 'address')
         if (hit === null) throw new Error('no hit')
         return hit
      }
      expect([click(300).offset, click(300).cluster, click(300).print]).toEqual([15, null, 0])
      expect([click(41.5).offset, click(79).offset]).toEqual([10, 12])
      expect([click(45).offset, isOnChipEdge(click(45), 45)]).toEqual([11, true])
      expect(isOnChipEdge(click(60), 60)).toBe(false)
      expect(isOnChipEdge(click(76), 76)).toBe(true)
      expect(isOnChipEdge(click(1), 1), 'the break is no edge').toBe(false)
      expect(isOnChipEdge(click(39), 39)).toBe(true)
   })
})
