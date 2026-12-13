// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createEchoLayer, type EchoLayer } from './echoLayer'
import type { EditedField } from '../../hooks/useTypstTextEditing'
import type { FieldGeometry } from '../../lib/typst/compilePreview'
import type { TypstDocument } from '../../lib/typst/model/types'

// The echo layer over one page whose surface is a canvas, as a page shows it once a strip landed, with the canvas
// drawing calls recorded (jsdom has no 2D context) and every glyph 5 pt wide in the echo's font. A landing is the page
// surface replaced and the field's shown geometry moved, in either order.

vi.mock('../../lib/typst/echoSpike/echoFonts', () => ({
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

function fieldOf(shownText: string, modelText: string): EditedField {
   return {
      target: { nodeId: 'paragraph', field: { kind: 'richText' }, copy: null }, key: 'body', modelText, shownText,
      fields: geometryOf(shownText), defaultPage: 0, document: {} as TypstDocument,
   }
}

let layer: EchoLayer
let holder: HTMLDivElement
let written: string[]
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
   frames = []
   vi.stubGlobal('requestAnimationFrame', (callback: () => void) => {
      frames.push(callback)
      return frames.length
   })
   vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ({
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
   layer.dispose()
   document.body.innerHTML = ''
   vi.unstubAllGlobals()
   vi.restoreAllMocks()
})

// #########
// # TESTS #
// #########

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
