import { describe, it, expect } from 'vitest'

import { breakMarkerBox, pageBreakMarkers, BREAK_MARKER_GAP_PX, BREAK_MARKER_HEIGHT_PX } from './pageBreakMarkers'
import { REGION_PADDING_PX } from './svgMetrics'
import type { ClickRegion, TypstPageDescriptor } from './compilePreview'
import type { BreakNode, FlowNode, PageMaster, TypstDocument } from './model/types'

// ###########
// # HELPERS #
// ###########

const MM = 72 / 25.4
const A4: TypstPageDescriptor = { hash: 'a', widthPt: 595.2756, heightPt: 841.8898 }
const round = (value: number): number => Number(value.toFixed(2))

function master(id: string, margin: number): PageMaster {
   return { id, name: id, paper: 'a4', margins: { top: margin, right: margin, bottom: margin, left: margin }, items: [] }
}

function documentOf(flow: FlowNode[], masters: PageMaster[] = [master('master', 20)]): TypstDocument {
   return { styles: { base: 'plain' }, masters, flow, assets: {} }
}

function text(id: string): FlowNode {
   return { kind: 'block', id, type: 'p', richText: [{ text: id }] }
}

function pageBreak(id: string, masterId?: string): BreakNode {
   return masterId === undefined ? { kind: 'break', id, break: 'page' } : { kind: 'break', id, break: 'page', master: masterId }
}

function box(id: string, page: number, y: number, height = 14): ClickRegion {
   return { id, page, x: 20 * MM, y, width: 100, height }
}

function pagesOf(count: number): TypstPageDescriptor[] {
   return Array.from({ length: count }, () => A4)
}

/** Each marker as [node id, page, y, follows content], y rounded. */
function placesOf(document: TypstDocument, clickMap: ClickRegion[], pageCount: number): [string, number, number, boolean][] {
   return pageBreakMarkers(document, clickMap, pagesOf(pageCount)).map(marker => [marker.nodeId, marker.page, round(marker.y), marker.followsContent])
}

// ###########
// # PLACING #
// ###########

describe('pageBreakMarkers', () => {
   it('places a break after content under the lowest box of the page it ends', () => {
      const document = documentOf([text('a'), text('b'), pageBreak('break'), text('c')])
      const clickMap = [box('a', 0, 60), box('b', 0, 80, 20), box('c', 1, 60)]
      expect(placesOf(document, clickMap, 2)).toEqual([['break', 0, 100, true]])
   })

   it('follows content that ran onto a later page before the break', () => {
      const document = documentOf([text('long'), pageBreak('break'), text('next')])
      const clickMap = [box('long', 0, 60, 700), box('long', 1, 57, 40), box('next', 2, 57)]
      expect(placesOf(document, clickMap, 3)).toEqual([['break', 1, 97, true]])
   })

   it('spans the content column between the margins', () => {
      const [marker] = pageBreakMarkers(documentOf([text('a'), pageBreak('break')]), [box('a', 0, 60)], [A4])
      expect([round(marker.x), round(marker.width)]).toEqual([round(20 * MM), round(A4.widthPt - 40 * MM)])
   })

   it('puts a break first in the flow at the top of the first page', () => {
      const document = documentOf([pageBreak('break'), text('a')])
      expect(placesOf(document, [box('a', 1, 57)], 2)).toEqual([['break', 0, round(20 * MM), false]])
   })

   it('puts the second of two consecutive breaks at the top of the empty page between them', () => {
      const document = documentOf([text('a'), pageBreak('first'), pageBreak('second'), text('b')])
      const clickMap = [box('a', 0, 60), box('b', 2, 57)]
      expect(placesOf(document, clickMap, 3)).toEqual([['first', 0, 74, true], ['second', 1, round(20 * MM), false]])
   })

   it('places a break at the very end of the flow on the last page with content', () => {
      const document = documentOf([text('a'), pageBreak('break')])
      expect(placesOf(document, [box('a', 0, 60)], 1)).toEqual([['break', 0, 74, true]])
   })

   it('skips a break whose page the compile did not produce', () => {
      const document = documentOf([text('a'), pageBreak('first'), pageBreak('second')])
      expect(placesOf(document, [box('a', 0, 60)], 1)).toEqual([['first', 0, 74, true]])
   })

   it('reads the boxes of the nodes inside a container as the container\'s', () => {
      const grid: FlowNode = { kind: 'grid', id: 'grid', columns: [{ kind: 'fr', value: 1 }], cells: [{ id: 'cell', body: [text('inner')] }] }
      const document = documentOf([grid, pageBreak('break')])
      expect(placesOf(document, [box('inner', 0, 60, 30)], 1)).toEqual([['break', 0, 90, true]])
   })

   it('gives no marker to a break nested in a container, which Typst refuses', () => {
      const columns: FlowNode = { kind: 'columns', id: 'columns', count: 2, body: [text('inner'), pageBreak('nested')] }
      const document = documentOf([columns, text('after')])
      expect(placesOf(document, [box('columns', 0, 60), box('inner', 0, 60), box('after', 0, 90)], 1)).toEqual([])
   })

   it('ignores header and footer boxes, which print on every page', () => {
      const withHeader: PageMaster = { ...master('master', 20), header: [text('header')] }
      const document = documentOf([pageBreak('break'), text('a')], [withHeader])
      expect(placesOf(document, [box('header', 0, 20), box('a', 1, 57), box('header', 1, 20)], 2)).toEqual([['break', 0, round(20 * MM), false]])
   })

   it('never lets a placed node lift the marker', () => {
      const placed: FlowNode = { kind: 'placed', id: 'stamp', align: 'bottom-right', dx: { unit: 'pt', value: 0 }, dy: { unit: 'pt', value: 0 }, body: [] }
      const document = documentOf([text('a'), placed, pageBreak('break')])
      expect(placesOf(document, [box('a', 0, 60), box('stamp', 0, 780, 30)], 1)).toEqual([['break', 0, 74, true]])
   })

   it('lays a template switch on an empty page out with the new template, starting no page', () => {
      const wide = master('wide', 10)
      const document = documentOf([pageBreak('plain'), pageBreak('switch', 'wide'), text('a'), pageBreak('last')], [master('master', 20), wide])
      const [plain, onEmpty, last] = pageBreakMarkers(document, [box('a', 1, 30)], pagesOf(2))
      expect([plain.page, onEmpty.page, last.page]).toEqual([0, 1, 1])
      expect(round(onEmpty.x)).toBe(round(10 * MM))
      expect(round(last.x)).toBe(round(10 * MM))
   })

   it('ends the page with a template switch after content, the page keeping its own template', () => {
      const document = documentOf([text('a'), pageBreak('switch', 'wide'), text('b')], [master('master', 20), master('wide', 10)])
      const [marker] = pageBreakMarkers(document, [box('a', 0, 60), box('b', 1, 30)], pagesOf(2))
      expect([marker.page, round(marker.x), marker.followsContent]).toEqual([0, round(20 * MM), true])
   })
})

// ##########
// # SCREEN #
// ##########

describe('breakMarkerBox', () => {
   it('sits a gap under the content, padded across the column like a selection box', () => {
      const marker = { nodeId: 'break', page: 0, x: 50, width: 400, y: 100, followsContent: true }
      expect(breakMarkerBox(marker, 2)).toEqual({
         left:   100 - REGION_PADDING_PX,
         top:    200 + BREAK_MARKER_GAP_PX,
         width:  800 + REGION_PADDING_PX * 2,
         height: BREAK_MARKER_HEIGHT_PX,
      })
   })

   it('sits at the top of the content area on an empty page', () => {
      expect(breakMarkerBox({ nodeId: 'break', page: 1, x: 50, width: 400, y: 56, followsContent: false }, 1).top).toBe(56)
   })
})
