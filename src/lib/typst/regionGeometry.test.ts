import { describe, it, expect } from 'vitest'

import { containerWidthOf, regionsInContainers } from './regionGeometry'
import { flowDocument, imageLeaf, leaf, testMaster } from './emitTestDocuments'
import { regionNodeId } from './model/nodeIndex'
import type { ClickRegion, TypstPageDescriptor } from './compilePreview'
import type { FlowNode, GridNode, PageMaster } from './model/types'

// ###########
// # HELPERS #
// ###########

const MM = 72 / 25.4
const A4: TypstPageDescriptor = { hash: 'a', widthPt: 595.2756, heightPt: 841.8898 }
const MARGIN = 20 * MM
const CONTENT = A4.widthPt - 2 * MARGIN
const GUTTER = 11

function regions(measuredRegions: ClickRegion[], flow: FlowNode[], masters?: PageMaster[], pages: TypstPageDescriptor[] = [A4]): ClickRegion[] {
   return regionsInContainers(measuredRegions, pages, flowDocument(flow, { masters }))
}

function text(id: string, fields = {}): FlowNode {
   return leaf(id, 'p', { richText: [{ text: id }], ...fields })
}

/** A glyph-sized box, as the compiler measures a short line of text. */
function measured(id: string, x = MARGIN, width = 31): ClickRegion {
   return { id, page: 0, x, y: 100, width, height: 13 }
}

function spanOf(region: ClickRegion | undefined): [number, number, number | undefined] {
   if (region === undefined) throw new Error('the region is kept')
   return [Number(region.x.toFixed(2)), Number(region.width.toFixed(2)), region.containerWidth === undefined ? undefined : Number(region.containerWidth.toFixed(2))]
}

const round = (value: number): number => Number(value.toFixed(2))

function twoColumns(leftPercent: number, left: FlowNode[], right: FlowNode[]): GridNode {
   return {
      kind: 'grid', id: 'box', columns: [{ kind: 'percent', value: leftPercent }, { kind: 'percent', value: 100 - leftPercent }],
      columnGap: { unit: 'em', value: 1 },
      cells: [{ id: 'box-left', body: left }, { id: 'box-right', body: right }],
   }
}

// ############
// # GEOMETRY #
// ############

describe('regionsInContainers', () => {
   it('spans a short one-line paragraph across the page between its margins, keeping its height', () => {
      const [region] = regions([measured('p')], [text('p')])
      expect(spanOf(region)).toEqual([round(MARGIN), round(CONTENT), round(CONTENT)])
      expect([region.y, region.height]).toEqual([100, 13])
   })

   it('spans the box of a grid cell holding nothing across its cell', () => {
      const result = regions([measured('box'), measured('box-right', 300, 12)], [twoColumns(25, [text('left')], [])])
      expect(spanOf(result[1])).toEqual([round(MARGIN + CONTENT * 0.25 + GUTTER), round(CONTENT * 0.75), round(CONTENT * 0.75)])
      expect(regionNodeId(flowDocument([twoColumns(25, [text('left')], [])]), 'box-right')).toBe('box')
      expect(regionNodeId(flowDocument([twoColumns(25, [text('left')], [])]), 'left')).toBe('left')
   })

   it('spans a paragraph in a grid cell across its cell, the grid across the page', () => {
      const result = regions([measured('box'), measured('left'), measured('right', 300)], [twoColumns(25, [text('left')], [text('right')])])
      expect(spanOf(result[0])).toEqual([round(MARGIN), round(CONTENT), round(CONTENT)])
      expect(spanOf(result[1])).toEqual([round(MARGIN), round(CONTENT * 0.25), round(CONTENT * 0.25)])
      expect(spanOf(result[2])).toEqual([round(MARGIN + CONTENT * 0.25 + GUTTER), round(CONTENT * 0.75), round(CONTENT * 0.75)])
   })

   it('shares fr tracks after fixed tracks and gutters, and spans a cell across its columns', () => {
      const grid: GridNode = {
         kind: 'grid', id: 'g', columnGap: { unit: 'pt', value: 10 },
         columns: [{ kind: 'length', length: { unit: 'pt', value: 100 } }, { kind: 'fr', value: 1 }, { kind: 'fr', value: 3 }],
         cells: [
            { id: 'c1', body: [text('a')] }, { id: 'c2', body: [text('b')] }, { id: 'c3', body: [text('c')] },
            { id: 'c4', body: [text('wide')], colSpan: 2 }, { id: 'c5', body: [text('last')] },
         ],
      }
      const fraction = (CONTENT - 100 - 20) / 4
      const result = regions(['a', 'b', 'c', 'wide', 'last'].map(id => measured(id)), [grid])
      expect(spanOf(result[1])).toEqual([round(MARGIN + 110), round(fraction), round(fraction)])
      expect(spanOf(result[2])).toEqual([round(MARGIN + 120 + fraction), round(3 * fraction), round(3 * fraction)])
      expect(spanOf(result[3])).toEqual([round(MARGIN), round(110 + fraction), round(110 + fraction)])
      expect(spanOf(result[4])).toEqual([round(MARGIN + 120 + fraction), round(3 * fraction), round(3 * fraction)])
   })

   it('spans a cell of an auto column as the page drew it, from the grid probe lines', () => {
      const grid: GridNode = {
         kind: 'grid', id: 'footer-grid', columns: [{ kind: 'fr', value: 1 }, { kind: 'auto' }],
         cells: [{ id: 'cell-left', body: [text('left')] }, { id: 'cell-right', body: [text('number')] }],
      }
      const right = MARGIN + CONTENT
      const autoLeft = right - 40
      const drawnGrid: ClickRegion = { ...measured('footer-grid'), columnLines: [MARGIN, autoLeft, right] }
      const result = regions([drawnGrid, measured('left'), measured('number', autoLeft, 38)], [grid])
      expect(spanOf(result[1])).toEqual([round(MARGIN), round(autoLeft - MARGIN), round(autoLeft - MARGIN)])
      expect(spanOf(result[2])).toEqual([round(autoLeft), 40, 40])
      // Without the lines, the auto column takes a one-fr share: half the grid.
      const undrawn = regions([measured('footer-grid'), measured('left'), measured('number', autoLeft, 38)], [grid])
      expect(spanOf(undrawn[2])[1]).toEqual(round(CONTENT / 2))
   })

   it('reads both sides of each column from the lines of a grid with a gutter', () => {
      const grid: GridNode = {
         kind: 'grid', id: 'gutter-grid', columns: [{ kind: 'auto' }, { kind: 'fr', value: 1 }], columnGap: { unit: 'pt', value: 20 },
         cells: [{ id: 'cell-a', body: [text('a')] }, { id: 'cell-b', body: [] }],
      }
      const drawnGrid: ClickRegion = { ...measured('gutter-grid'), columnLines: [MARGIN, MARGIN + 60, MARGIN + 80, MARGIN + CONTENT] }
      const result = regions([drawnGrid, measured('a'), measured('cell-b', 300, 12)], [grid])
      expect(spanOf(result[1])).toEqual([round(MARGIN), 60, 60])
      expect(spanOf(result[2])).toEqual([round(MARGIN + 80), round(CONTENT - 80), round(CONTENT - 80)])
   })

   it('gives a narrower leaf its real width at its alignment', () => {
      const flow = [
         text('center', { blockWidth: 50, align: 'center' }),
         leaf('right', 'callout', { richText: [{ text: 'Third' }], blockWidth: 30, align: 'right', spaceAbovePt: 11 }),
         text('left', { blockWidth: 25 }),
      ]
      const result = regions(flow.map(node => measured(node.id)), flow)
      expect(spanOf(result[0])).toEqual([round(MARGIN + CONTENT / 4), round(CONTENT / 2), round(CONTENT)])
      expect(spanOf(result[1])).toEqual([round(MARGIN + CONTENT * 0.7), round(CONTENT * 0.3), round(CONTENT)])
      expect(spanOf(result[2])).toEqual([round(MARGIN), round(CONTENT / 4), round(CONTENT)])
   })

   it('sits a narrower leaf with no alignment of its own at its grid cell\'s Align content', () => {
      const grid = twoColumns(50, [text('follows', { blockWidth: 50 }), text('own', { blockWidth: 50, align: 'left' })], [])
      const aligned: GridNode = { ...grid, cells: [{ ...grid.cells[0], align: 'right' }, grid.cells[1]] }
      const cellWidth = CONTENT / 2
      const result = regions([measured('box'), measured('follows'), measured('own')], [aligned])
      expect(spanOf(result[1])).toEqual([round(MARGIN + cellWidth / 2), round(cellWidth / 2), round(cellWidth)])
      expect(spanOf(result[2])).toEqual([round(MARGIN), round(cellWidth / 2), round(cellWidth)])
   })

   it('keeps the measured size of a figure, with its container', () => {
      const [region] = regions([measured('img', 200, 150)], [imageLeaf('img', 'data:image/png;base64,AAAA', { blockWidth: 40, align: 'center' })])
      expect(spanOf(region)).toEqual([200, 150, round(CONTENT)])
   })

   it('reads the margins of the first master, on a landscape or growing page too', () => {
      const custom = regions([measured('p')], [text('p')], [testMaster({ margins: { top: 10, right: 25, bottom: 10, left: 15 } })])
      expect(spanOf(custom[0])).toEqual([round(15 * MM), round(A4.widthPt - 40 * MM), round(A4.widthPt - 40 * MM)])
      const landscape: TypstPageDescriptor = { hash: 'l', widthPt: A4.heightPt, heightPt: A4.widthPt }
      expect(spanOf(regions([measured('p')], [text('p')], [testMaster({ landscape: true })], [landscape])[0]))
         .toEqual([round(MARGIN), round(landscape.widthPt - 2 * MARGIN), round(landscape.widthPt - 2 * MARGIN)])
   })

   it('spans header and footer content across the page, and leaves placed and column content as measured', () => {
      const master = testMaster({ header: [text('head')] })
      expect(spanOf(regions([measured('head')], [], [master])[0])).toEqual([round(MARGIN), round(CONTENT), round(CONTENT)])
      const inColumns: FlowNode = { kind: 'columns', id: 'cols', count: 2, body: [text('inside')] }
      const kept = measured('inside', 300, 40)
      expect(regions([kept], [inColumns])).toEqual([kept])
   })

   it('leaves a placed item as wide as its own frame', () => {
      const item: FlowNode = { kind: 'placed', id: 'stamp', dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 0 }, body: [text('inside')] }
      const frame = measured('stamp', 300, 120)
      expect(regions([frame], [item, text('after')])).toEqual([frame])
   })

   it('leaves each copy of a Repeat and the nodes of its template as measured, and spans the Repeat as a whole', () => {
      const cards: FlowNode = { kind: 'repeat', id: 'cards', array: 'items', columns: 2, body: [text('card-name')] }
      const whole = measured('cards', MARGIN, 200)
      const copies = [{ ...measured('cards', MARGIN, 230), copy: [0] }, { ...measured('cards', MARGIN + 250, 230), copy: [1] }]
      const name = { ...measured('card-name', MARGIN + 250, 60), copy: [1] }
      const laid = regions([whole, ...copies, name], [cards])
      expect(spanOf(laid[0])).toEqual([round(MARGIN), round(CONTENT), round(CONTENT)])
      expect(laid.slice(1)).toEqual([...copies, name])
   })

   it('leaves a region it cannot place as it is', () => {
      const unknown = measured('gone')
      expect(regions([unknown], [])).toEqual([unknown])
      const offPage = { ...measured('p'), page: 3 }
      expect(regions([offPage], [text('p')])).toEqual([offPage])
   })
})

// ##########
// # RESIZE #
// ##########

describe('containerWidthOf', () => {
   it('reads the container back from the percentage when none is known', () => {
      const region: ClickRegion = { id: 'p', page: 0, x: MARGIN, y: 0, width: 100, height: 13 }
      expect(containerWidthOf(region, 50)).toBe(200)
      expect(containerWidthOf({ ...region, containerWidth: CONTENT }, 50)).toBe(CONTENT)
   })
})
