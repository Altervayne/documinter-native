// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createEchoLayer, type EchoLayer } from './echoLayer'
import { setPerfTraceEnabled } from '../../lib/typst/perfTrace'
import { textCaretView, type EditedField, type TextCaretState } from '../../hooks/useTypstTextEditing'
import type { FieldGeometry } from '../../lib/typst/compilePreview'
import { flowDocument, leaf } from '../../lib/typst/emitTestDocuments'
import type { TypstDocument } from '../../lib/typst/model/types'

// The echo layer over one page whose surface is a canvas, as a page shows it once a strip landed, with the canvas
// drawing calls recorded (jsdom has no 2D context) and every glyph 5 pt wide in the echo's font. A landing is the page
// surface replaced and the field's shown geometry moved, in either order.

vi.mock('../../lib/typst/echo/echoFonts', () => ({
   echoFont:        () => ({ weight: 400, cssFamily: 'Echo test' }),
   nativeAdvanceEm: () => null,
}))

// #########
// # STAGE #
// #########

const GLYPH = 5
const LEFT = 10

/** A one-line field printing `text`, one cluster per character from x 10. */
function geometryOf(text: string): FieldGeometry[] {
   const clusters = [...text].map((_, index) => [index, index + 1, LEFT + index * GLYPH, GLYPH] as [number, number, number, number])
   return [{
      page: 0, node: 'paragraph', field: 'body',
      lines: [{ top: 20, baseline: 28, height: 10, clusters, runs: [{ x: LEFT, width: text.length * GLYPH, font: 1, size: 10, fill: '#000000' }] }],
   }]
}

const PARAGRAPH: TypstDocument = flowDocument([leaf('paragraph', 'p', { richText: [{ text: 'Hello' }] })])

function fieldOf(shownText: string, modelText: string): EditedField {
   return {
      target: { nodeId: 'paragraph', field: { kind: 'richText' }, copy: null }, key: 'body', modelText, shownText,
      fields: geometryOf(shownText), defaultPage: 0, document: PARAGRAPH,
   }
}

let layer: EchoLayer
let holder: HTMLDivElement
let written: string[]
let spacings: string[]
let frames: (() => void)[]

function showSurface(): void {
   const surface = document.createElement('canvas')
   surface.dataset.pageSurface = ''
   surface.width = 600
   surface.height = 800
   holder.replaceChildren(surface)
}

/** Lets the landing watch run, then the frames it asked for. */
async function settleFrames(): Promise<void> {
   await Promise.resolve()
   await Promise.resolve()
   const due = frames
   frames = []
   due.forEach(frame => frame())
}

function caretX(): number | null {
   return layer.caret()?.rect.x ?? null
}

beforeEach(() => {
   written = []
   spacings = []
   frames = []
   vi.stubGlobal('requestAnimationFrame', (callback: () => void) => {
      frames.push(callback)
      return frames.length
   })
   vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ({
      set letterSpacing(value: string) { spacings.push(value) },
      setTransform: () => {}, clearRect: () => {}, drawImage: () => {}, fillRect: () => {},
      fillText: (text: string) => { written.push(text) },
      measureText: (text: string) => ({ width: [...text].length * GLYPH }),
      getImageData: () => { throw new Error('unreadable') },
   }) as unknown as CanvasRenderingContext2D)
   const canvas = document.createElement('div')
   const page = document.createElement('div')
   page.dataset.pageIndex = '0'
   page.dataset.pageWidthPt = '600'
   holder = document.createElement('div')
   page.appendChild(holder)
   canvas.appendChild(page)
   document.body.appendChild(canvas)
   showSurface()
   const created = createEchoLayer('all')
   if (created === null) throw new Error('no layer')
   layer = created
   layer.attach(canvas)
})

afterEach(() => {
   setPerfTraceEnabled(false)
   layer.dispose()
   document.body.innerHTML = ''
   vi.unstubAllGlobals()
   vi.restoreAllMocks()
})

// #########
// # TESTS #
// #########

describe('the trace lines', () => {
   it('are written only while the perf trace is on', async () => {
      const log = vi.spyOn(console, 'log').mockImplementation(() => {})
      layer.draw(fieldOf('Hello', 'HelloX'), 1)
      layer.follow(fieldOf('HelloX', 'HelloX'))
      await settleFrames()
      expect(log).not.toHaveBeenCalled()
      setPerfTraceEnabled(true)
      layer.draw(fieldOf('HelloX', 'HelloXY'), 2)
      await settleFrames()
      expect(log).toHaveBeenCalled()
   })
})

describe('the letters of the echo', () => {
   const headed = (sections: Partial<TypstDocument['styles']>): TypstDocument => ({
      ...PARAGRAPH, styles: { base: 'documint', ...sections }, flow: [leaf('paragraph', 'h4', { richText: [{ text: 'Hello' }] })],
   })

   it('are capitals with their tracking in a heading printed in capitals, the text and caret offsets as typed', () => {
      layer.draw({ ...fieldOf('Hello', 'Hellostra\u00dfe'), document: headed({}) }, 1)
      expect(written).toEqual(['STRASSE'])
      expect(spacings.at(-1)).toBe('0.8px')
      expect(layer.caret()).toMatchObject({ offset: 11, modelText: 'Hellostra\u00dfe' })
   })

   it('are as typed once the style turns the capitals off, and in a paragraph', () => {
      layer.draw({ ...fieldOf('Hello', 'Hellox'), document: headed({ named: { h3: { capitals: false } } }) }, 1)
      layer.draw(fieldOf('Hello', 'Hellox'), 2)
      expect(written).toEqual(['x', 'x'])
      expect(spacings.at(-1)).toBe('0px')
   })
})

describe('the caret over the echo', () => {
   it('stands after one echoed key, and after three', () => {
      layer.draw(fieldOf('Hello', 'HelloX'), 1)
      expect(caretX()).toBe(LEFT + 6 * GLYPH)
      layer.draw(fieldOf('Hello', 'HelloXY'), 2)
      layer.draw(fieldOf('Hello', 'HelloXYZ'), 3)
      expect(caretX()).toBe(LEFT + 8 * GLYPH)
      expect(layer.caret()).toMatchObject({ offset: 8, modelText: 'HelloXYZ', rect: { top: 20, height: 10 } })
   })

   it('holds at the third key when the page of the first lands, the second and third echoed over it', async () => {
      layer.draw(fieldOf('Hello', 'HelloX'), 1)
      layer.draw(fieldOf('Hello', 'HelloXY'), 2)
      layer.draw(fieldOf('Hello', 'HelloXYZ'), 3)
      written = []
      // The surface lands first: the echo stands as drawn until the geometry follows.
      showSurface()
      await settleFrames()
      expect(caretX()).toBe(LEFT + 8 * GLYPH)
      layer.follow(fieldOf('HelloX', 'HelloXYZ'))
      await settleFrames()
      expect(written).toEqual(['YZ'])
      expect(caretX()).toBe(LEFT + 8 * GLYPH)
   })

   it('hands back to the page once the page carrying the typed text lands', async () => {
      layer.draw(fieldOf('Hello', 'HelloXY'), 1)
      layer.follow(fieldOf('HelloXY', 'HelloXY'))
      await settleFrames()
      // Geometry alone is half a landing.
      expect(caretX()).toBe(LEFT + 7 * GLYPH)
      showSurface()
      await settleFrames()
      expect(layer.caret()).toBeNull()
      expect(document.querySelectorAll('canvas')).toHaveLength(1)
   })
})

describe('a deletion', () => {
   it('is echoed with the caret at the deleted range, and a key typed after it rides on', () => {
      layer.draw(fieldOf('Hello', 'Hell'), 1)
      expect(caretX()).toBe(LEFT + 4 * GLYPH)
      expect(written).toEqual([])
      layer.draw(fieldOf('Hello', 'Hellp'), 2)
      expect(caretX()).toBe(LEFT + 5 * GLYPH)
      expect(written).toEqual(['p'])
   })

   it('drops to the page when it leaves what the echo draws', () => {
      layer.draw(fieldOf('Hello', 'HelloX'), 1)
      layer.draw(fieldOf('Hello', ''), 2)
      expect(layer.caret()).toBeNull()
      expect(document.querySelectorAll('canvas')).toHaveLength(1)
   })
})

// #################
// # A GATED BURST #
// #################

// A paragraph of two lines, typed at the end of its last line: the gate shows the echo while the line has room before
// the first line's right edge (95 pt), and holds it once the line would pass it.
const FIRST_LINE = 'Lorem ipsum dolor'
const BURST_START = `${FIRST_LINE} Hi`

function twoLineGeometryOf(text: string): FieldGeometry[] {
   const lastStart = FIRST_LINE.length + 1
   const clustersFrom = (start: number, end: number): [number, number, number, number][] =>
      Array.from({ length: end - start }, (_, index) => [start + index, start + index + 1, LEFT + index * GLYPH, GLYPH])
   const run = (count: number): { x: number; width: number; font: number; size: number; fill: string }[] => [{ x: LEFT, width: count * GLYPH, font: 1, size: 10, fill: '#000000' }]
   return [{
      page: 0, node: 'paragraph', field: 'body',
      lines: [
         { top: 0, baseline: 8, height: 10, clusters: clustersFrom(0, lastStart), runs: run(lastStart) },
         { top: 20, baseline: 28, height: 10, clusters: clustersFrom(lastStart, text.length), runs: run(text.length - lastStart) },
      ],
   }]
}

function burstFieldOf(shownText: string, modelText: string): EditedField {
   return { ...fieldOf(shownText, modelText), fields: twoLineGeometryOf(shownText) }
}

function collapsedStateOf(field: EditedField): TextCaretState {
   const offset = field.modelText.length
   return { target: field.target, selection: { anchor: offset, caret: { offset, prefersEnd: false, goalX: null } }, page: 0, serial: 0 }
}

describe('a burst of keys with compiles landing late', () => {
   it('never moves the caret or the echoed letters back, in any state between two keys', async () => {
      layer.dispose()
      const gated = createEchoLayer('gated')
      if (gated === null) throw new Error('no layer')
      layer = gated
      layer.attach(document.body.firstElementChild as HTMLElement)

      setPerfTraceEnabled(true)
      const log = vi.spyOn(console, 'log').mockImplementation(() => {})
      let model = BURST_START
      // What the page shows: its geometry (the shown compile React renders) and the text its pixels print.
      let geometryText = BURST_START
      let pixelsText = BURST_START
      let lastCaretX = -Infinity
      let hasEchoed = false
      const history: string[] = []

      function echoCanvases(): number {
         return document.querySelectorAll('canvas').length - 1
      }

      /** Checks the screen as it would paint now: the caret where the page's caret layer would draw it. */
      function check(moment: string): void {
         const field = burstFieldOf(geometryText, model)
         const caret = textCaretView(field, collapsedStateOf(field), layer.caret()).caret
         history.push(`${moment}: caret ${caret?.x ?? 'none'}, echo ${echoCanvases()}`)
         expect(caret, history.join('\n')).not.toBeNull()
         expect(caret?.x ?? 0, history.join('\n')).toBeGreaterThanOrEqual(lastCaretX)
         lastCaretX = caret?.x ?? lastCaretX
         // Once an echo stood, every state with keys the pixels do not print keeps one over the page.
         if (hasEchoed && pixelsText !== model) expect(echoCanvases(), history.join('\n')).toBe(1)
      }

      async function after(moment: string): Promise<void> {
         await Promise.resolve()
         await Promise.resolve()
         check(moment)
         await settleFrames()
         check(`${moment}, a frame later`)
      }

      async function key(letter: string): Promise<void> {
         model += letter
         const drawnBefore = written.length
         layer.draw(burstFieldOf(geometryText, model), performance.now())
         if (written.length > drawnBefore) {
            hasEchoed = true
            // A draw writes every letter the pixels under it do not print.
            expect(written[written.length - 1]).toBe(model.slice(pixelsText.length))
         }
         await after(`key ${model.length - BURST_START.length}`)
      }

      async function landGeometry(text: string): Promise<void> {
         geometryText = text
         layer.follow(burstFieldOf(geometryText, model))
         await after(`geometry of ${text.length - BURST_START.length}`)
      }

      async function landPixels(text: string): Promise<void> {
         pixelsText = text
         showSurface()
         await after(`pixels of ${text.length - BURST_START.length}`)
      }

      const letters = 'abcdefghijklmnopqrst'
      const typed = (count: number): string => BURST_START + letters.slice(0, count)
      for (let index = 0; index < letters.length; index += 1) {
         await key(letters[index])
         const count = index + 1
         // The compile of the key typed three keys ago lands, its pixels and geometry in either order; once, a key
         // comes between its geometry and its pixels.
         if (count % 3 !== 0) continue
         const landed = typed(count - 3)
         if (count % 6 === 0) {
            await landPixels(landed)
            await landGeometry(landed)
         } else if (count === 9) {
            await landGeometry(landed)
            await key(letters[++index])
            await landPixels(landed)
         } else {
            await landGeometry(landed)
            await landPixels(landed)
         }
      }
      // The compile of the last key lands: the page takes over where the echo stood.
      await landGeometry(model)
      await landPixels(model)
      expect(layer.caret()).toBeNull()
      expect(echoCanvases()).toBe(0)
      expect(lastCaretX).toBe(LEFT + (model.length - FIRST_LINE.length - 1) * GLYPH)
      // The line ran out of room mid-burst: the gate held keys, and the echo stood through them.
      expect(log.mock.calls.some(([line]) => String(line).includes('held standing | held'))).toBe(true)
   })
})

describe('a field printed more than once', () => {
   beforeEach(() => {
      layer.dispose()
      const gated = createEchoLayer('gated')
      if (gated === null) throw new Error('no layer')
      layer = gated
      layer.attach(document.body.firstElementChild as HTMLElement)
   })

   /** The two-line paragraph printed once per entry of `prints`: its copy and its page. */
   function printedFieldOf(shownText: string, modelText: string, prints: { copy?: number[]; page: number }[], copy: number[] | null): EditedField {
      const [geometry] = twoLineGeometryOf(shownText)
      return { ...fieldOf(shownText, modelText), target: { ...fieldOf('', '').target, copy }, fields: prints.map(print => ({ ...geometry, ...print })) }
   }

   it('is echoed in the copy typed in when each copy prints it once', () => {
      const prints = [{ copy: [0], page: 0 }, { copy: [1], page: 0 }]
      layer.draw(printedFieldOf(BURST_START, `${BURST_START}a`, prints, [1]), 1)
      expect(layer.caret()).not.toBeNull()
   })

   it('is echoed in a repeated row\'s print', () => {
      const prints = [{ copy: [0], page: 0 }, { copy: [0], page: 0 }]
      const field = printedFieldOf(BURST_START, `${BURST_START}a`, prints, [0])
      layer.draw({ ...field, target: { ...field.target, print: 0 } }, 1)
      expect(layer.caret()).not.toBeNull()
   })

   it('keeps refusing when the caret\'s own copy prints it again, a band on every page', () => {
      const prints = [{ copy: [1], page: 0 }, { copy: [1], page: 1 }]
      layer.draw(printedFieldOf(BURST_START, `${BURST_START}a`, prints, [1]), 1)
      expect(layer.caret()).toBeNull()
   })

   it('judges the landing on the caret\'s copy alone', async () => {
      const prints = [{ copy: [0], page: 0 }, { copy: [1], page: 0 }]
      layer.draw(printedFieldOf(BURST_START, `${BURST_START}a`, prints, [1]), 1)
      // The other copy lands a rewrapped line; the caret's copy lands the line as echoed.
      const landed = printedFieldOf(`${BURST_START}a`, `${BURST_START}a`, prints, [1])
      const [other, own] = landed.fields
      layer.follow({ ...landed, fields: [{ ...other, lines: [other.lines[0]] }, own] })
      showSurface()
      await settleFrames()
      await settleFrames()
      expect(layer.caret()).toBeNull()
   })
})

describe('the setting a field learns', () => {
   /** The two-line paragraph shown as `text`, its last line moved right by `shiftPt` and, with `isRewrapped`, split
    *  in two. */
   function shiftedGeometryOf(text: string, shiftPt: number, isRewrapped = false): FieldGeometry[] {
      const [geometry] = twoLineGeometryOf(text)
      const [first, last] = geometry.lines
      const moved = { ...last, clusters: last.clusters.map(([start, end, x, advance]) => [start, end, x + shiftPt, advance] as [number, number, number, number]) }
      const lines = isRewrapped ? [first, moved, { ...moved, top: 40, baseline: 48, clusters: [] }] : [first, moved]
      return [{ ...geometry, lines }]
   }

   async function landWith(fields: FieldGeometry[], text: string): Promise<void> {
      layer.follow({ ...burstFieldOf(text, text), fields })
      showSurface()
      await settleFrames()
      await settleFrames()
   }

   function drawsNextKey(shownText: string): boolean {
      layer.draw(burstFieldOf(shownText, `${shownText}z`), performance.now())
      const shows = layer.caret() !== null
      layer.draw(burstFieldOf(shownText, shownText), performance.now())
      return shows
   }

   beforeEach(() => {
      layer.dispose()
      const gated = createEchoLayer('gated')
      if (gated === null) throw new Error('no layer')
      layer = gated
      layer.attach(document.body.firstElementChild as HTMLElement)
   })

   it('learns nothing from a landing that rewrapped the line, and needs two moved landings to hold the field', async () => {
      layer.draw(burstFieldOf(BURST_START, `${BURST_START}a`), 1)
      await landWith(shiftedGeometryOf(`${BURST_START}a`, 2, true), `${BURST_START}a`)
      expect(drawsNextKey(`${BURST_START}a`)).toBe(true)

      layer.draw(burstFieldOf(`${BURST_START}a`, `${BURST_START}ab`), 2)
      await landWith(shiftedGeometryOf(`${BURST_START}ab`, 2), `${BURST_START}ab`)
      expect(drawsNextKey(`${BURST_START}ab`)).toBe(true)

      layer.draw(burstFieldOf(`${BURST_START}ab`, `${BURST_START}abc`), 3)
      await landWith(shiftedGeometryOf(`${BURST_START}abc`, 2), `${BURST_START}abc`)
      expect(drawsNextKey(`${BURST_START}abc`)).toBe(false)
   })
})
