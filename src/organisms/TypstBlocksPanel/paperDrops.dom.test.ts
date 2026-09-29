// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { flowDocument, leaf, testMaster } from '../../lib/typst/emitTestDocuments'
import { REGION_PADDING_PX } from '../../lib/typst/svgMetrics'
import { PT_PER_MM } from '../../lib/typst/pageContentArea'
import { readPlacedDrop, readTemplateDrop } from './canvasGeometry'
import type { CatalogDropTarget } from '../../lib/typst/catalogDropTarget'
import type { PageRect } from '../../lib/typst/pageContentArea'

// A catalog card dropped near the paper's edge, read off a page drawn as the canvas draws it (one A4 page 760 px
// wide, its template's margins 20 mm): in template mode a card held over the header band still joins the band,
// and a page item made anywhere else, however close to the edge the pointer is, lands with its whole frame on the
// paper; a Placed item card held there in content mode does too.

const A4 = { widthPt: 595.28, heightPt: 841.89 }
const PAGE_LEFT = 120
const PAGE_TOP = 32
const PAGE_WIDTH_PX = 760
const SCALE = PAGE_WIDTH_PX / A4.widthPt

const document = flowDocument([leaf('intro', 'p', { richText: [{ text: 'The first paragraph.' }] })], { masters: [testMaster({ id: 'master' })] })

let canvas: HTMLDivElement

function rect(left: number, top: number, width: number, height: number): DOMRect {
   return { left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) } as DOMRect
}

/** The screen point of a page point. */
function screen(x: number, y: number): [number, number] {
   return [PAGE_LEFT + x * SCALE, PAGE_TOP + y * SCALE]
}

function isOnPaper(frame: PageRect): boolean {
   return frame.x >= -0.01 && frame.y >= -0.01 && frame.x + frame.width <= A4.widthPt + 0.01 && frame.y + frame.height <= A4.heightPt + 0.01
}

function pageItemFrame(target: CatalogDropTarget | null): PageRect {
   if (target?.kind !== 'pageItem') throw new Error(`a page item drop, not ${target?.kind ?? 'none'}`)
   return target.drop.framePt
}

beforeEach(() => {
   canvas = window.document.createElement('div')
   canvas.setAttribute('data-typst-canvas', '')
   const page = window.document.createElement('div')
   page.setAttribute('data-page-index', '0')
   page.setAttribute('data-page-width-pt', String(A4.widthPt))
   page.setAttribute('data-page-height-pt', String(A4.heightPt))
   page.setAttribute('data-page-master', 'master')
   page.getBoundingClientRect = () => rect(PAGE_LEFT, PAGE_TOP, PAGE_WIDTH_PX, A4.heightPt * SCALE)
   // The opening paragraph's box across the text width, one line tall, drawn with the region ring's padding.
   const intro = window.document.createElement('button')
   intro.setAttribute('data-region-id', 'intro')
   const introTop = 20 * PT_PER_MM
   intro.getBoundingClientRect = () => rect(
      PAGE_LEFT + 20 * PT_PER_MM * SCALE - REGION_PADDING_PX,
      PAGE_TOP + introTop * SCALE - REGION_PADDING_PX,
      170 * PT_PER_MM * SCALE + REGION_PADDING_PX * 2,
      14 * SCALE + REGION_PADDING_PX * 2,
   )
   page.append(intro)
   canvas.append(page)
   window.document.body.append(canvas)
})

afterEach(() => {
   canvas.remove()
})

describe('a card dropped near the paper\'s edge', () => {
   it('joins the header band when held over the top margin, even at the paper\'s corner', () => {
      expect(readTemplateDrop(document, canvas, 'master', 'image', ...screen(590, 4), false)?.kind).toBe('band')
      expect(readTemplateDrop(document, canvas, 'master', 'image', ...screen(40, 30), false)?.kind).toBe('band')
   })

   it('makes a page item whose whole frame is on the paper, at every edge, snapped or free', () => {
      // A block card over a margin joins its band, so a page item reaches the top and bottom edges as a Placed item
      // card, which never joins a band.
      const drops = [['paragraph', 592, 400], ['paragraph', 3, 400], ['placed', 300, 2], ['placed', 300, 839], ['placed', 593, 839]] as const
      for (const free of [false, true]) {
         for (const [kind, x, y] of drops) {
            const frame = pageItemFrame(readTemplateDrop(document, canvas, 'master', kind, ...screen(x, y), free))
            expect(isOnPaper(frame), `${kind} at ${x}, ${y}, free ${free}: ${JSON.stringify(frame)}`).toBe(true)
         }
      }
   })

   it('keeps a page item where the pointer holds it when its frame already fits', () => {
      const frame = pageItemFrame(readTemplateDrop(document, canvas, 'master', 'paragraph', ...screen(300, 400), true))
      expect(frame.x + frame.width / 2).toBeCloseTo(300, 1)
      expect(frame.y + frame.height / 2).toBeCloseTo(400, 1)
   })

   it('holds a Placed item card on the paper in content mode', () => {
      for (const free of [false, true]) {
         const drop = readPlacedDrop(document, canvas, ...screen(593, 70), free)
         expect(drop).not.toBeNull()
         expect(isOnPaper(drop?.framePt ?? { x: -1, y: 0, width: 0, height: 0 }), JSON.stringify(drop?.framePt)).toBe(true)
      }
   })
})
