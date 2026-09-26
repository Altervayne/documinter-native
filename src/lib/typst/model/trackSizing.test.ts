import { describe, it, expect } from 'vitest'
import { buildTypstFixture, sequentialIds } from './fixtures'
import { findNode } from './nodeIndex'
import { resizeAdjacentTracks, setGridColumns, setGridColumnWidths, setTableColumnWidths } from './trackSizing'
import type { GridNode, TrackSize, TypstDocument } from './types'

const fr = (value: number): TrackSize => ({ kind: 'fr', value })
const mm = (value: number): TrackSize => ({ kind: 'length', length: { unit: 'mm', value } })
const MM = 72 / 25.4

function gridIn(document: TypstDocument, id = 'grid'): GridNode {
   const node = findNode(document, id)?.node
   if (node?.kind !== 'grid') throw new Error('no grid')
   return node
}

function cellTexts(grid: GridNode): string[][] {
   return grid.cells.map(cell => cell.body.map(node => node.id))
}

describe('resizeAdjacentTracks', () => {
   it('shares the change between the two tracks, each keeping its kind', () => {
      expect(resizeAdjacentTracks([fr(1), fr(1)], 0, 50, [200, 200])).toEqual([fr(1.25), fr(0.75)])
      expect(resizeAdjacentTracks([{ kind: 'percent', value: 50 }, mm(40)], 0, -20 * MM, [300, 40 * MM])).toEqual([{ kind: 'percent', value: 40.6 }, mm(60)])
   })

   it('turns a dragged auto track into a length and leaves the others alone', () => {
      expect(resizeAdjacentTracks([fr(2), { kind: 'auto' }, fr(1)], 1, 10 * MM, [200, 30 * MM, 100])).toEqual([fr(2), mm(40), fr(0.72)])
   })

   it('keeps both tracks at their minimum width, and ignores a boundary that does not exist', () => {
      expect(resizeAdjacentTracks([fr(1), fr(1)], 0, 500, [100, 100], 50)).toEqual([fr(1.5), fr(0.5)])
      expect(resizeAdjacentTracks([fr(1), fr(1)], 1, 10, [100, 100])).toEqual([fr(1), fr(1)])
      expect(resizeAdjacentTracks([fr(1), fr(1)], 0, 10, [100])).toEqual([fr(1), fr(1)])
   })
})

describe('setGridColumns', () => {
   it('adds a one-share column with an empty cell in every row', () => {
      const result = setGridColumns(buildTypstFixture(), 'grid', 3, sequentialIds('new'))
      const grid = gridIn(result.document)
      expect(result.touched).toEqual(['grid'])
      expect(grid.columns).toEqual([{ kind: 'percent', value: 50 }, { kind: 'percent', value: 50 }, fr(1)])
      expect(grid.cells.map(cell => cell.id)).toEqual(['cell-left', 'cell-right', 'new-1'])
      expect(grid.cells[2].body).toEqual([{ kind: 'block', id: 'new-2', type: 'p', richText: [] }])
   })

   it('hands a removed column\'s nodes to the last cell kept in its row', () => {
      let document = setGridColumns(buildTypstFixture(), 'grid', 3, sequentialIds('new')).document
      document = setGridColumns(document, 'grid', 1, sequentialIds('unused')).document
      expect(gridIn(document).columns).toEqual([{ kind: 'percent', value: 50 }])
      expect(cellTexts(gridIn(document))).toEqual([['cell-image', 'cell-text', 'new-2']])
   })

   it('refuses a spanning grid, a count below one, a reused id and a no-op', () => {
      const document = buildTypstFixture()
      expect(setGridColumns(document, 'grid', 2, sequentialIds('new')).document).toBe(document)
      expect(setGridColumns(document, 'grid', 0, sequentialIds('new')).document).toBe(document)
      expect(setGridColumns(document, 'grid', 3, () => 'paragraph').document).toBe(document)
      const spanning = setGridColumnWidths(document, 'grid', [fr(1), fr(1)]).document
      const withSpan = { ...spanning, flow: spanning.flow.map(node => node.kind === 'grid' ? { ...node, cells: [{ ...node.cells[0], colSpan: 2 }] } : node) }
      expect(setGridColumns(withSpan, 'grid', 3, sequentialIds('new')).document).toBe(withSpan)
   })
})

describe('column widths set at once', () => {
   it('sets a grid\'s tracks, one valid track per column', () => {
      const document = buildTypstFixture()
      expect(gridIn(setGridColumnWidths(document, 'grid', [fr(2), mm(30)]).document).columns).toEqual([fr(2), mm(30)])
      expect(setGridColumnWidths(document, 'grid', [fr(1)]).document).toBe(document)
      expect(setGridColumnWidths(document, 'grid', [fr(0), fr(1)]).document).toBe(document)
      expect(setGridColumnWidths(document, 'grid', [{ kind: 'percent', value: 50 }, { kind: 'percent', value: 50 }]).document).toBe(document)
   })

   it('sets a table\'s widths, storing none when every column is one share', () => {
      const document = buildTypstFixture()
      const sized = setTableColumnWidths(document, 'table', [{ kind: 'auto' }, mm(30)])
      expect(sized.touched).toEqual(['table'])
      expect(findNode(sized.document, 'table')?.node).toMatchObject({ columnWidths: [{ kind: 'auto' }, mm(30)] })
      const shared = setTableColumnWidths(sized.document, 'table', [fr(1), fr(1)])
      expect(findNode(shared.document, 'table')?.node).not.toHaveProperty('columnWidths')
      expect(setTableColumnWidths(document, 'table', [fr(1), fr(1)]).document).toBe(document)
      expect(setTableColumnWidths(document, 'table', [fr(1)]).document).toBe(document)
      expect(setTableColumnWidths(document, 'paragraph', [fr(1)]).document).toBe(document)
   })
})
