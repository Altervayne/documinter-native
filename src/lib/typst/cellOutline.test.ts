import { describe, expect, it } from 'vitest'

import { selectedCellBox } from './cellOutline'
import { flowDocument, leaf } from './emitTestDocuments'
import type { ClickRegion } from './compilePreview'
import type { GridNode } from './model/types'

// The outline of the grid cell the selected node sits in: across, its column; down, its row, which is as tall as the
// row's tallest cell.

const GRID: GridNode = {
   kind: 'grid', id: 'footer', columns: [{ kind: 'fr', value: 1 }, { kind: 'length', length: { unit: 'pt', value: 100 } }],
   columnGap: { unit: 'pt', value: 10 },
   cells: [
      { id: 'legal', body: [leaf('lines', 'p', { richText: [{ text: 'Atelier Brune' }] })] },
      { id: 'number-cell', body: [leaf('number', 'p', { richText: [{ text: 'Page 1 of 2' }] })] },
   ],
}

const REGIONS: ClickRegion[] = [
   { id: 'footer', page: 0, x: 50, y: 700, width: 400, height: 40 },
   { id: 'lines', page: 0, x: 50, y: 700, width: 290, height: 40 },
   { id: 'number', page: 0, x: 350, y: 700, width: 100, height: 13 },
]

describe('selectedCellBox', () => {
   it('boxes the selected node\'s cell: its column across, its row down', () => {
      expect(selectedCellBox(flowDocument([GRID]), 'number', REGIONS)).toEqual({ x: 350, y: 700, width: 100, height: 40 })
   })

   it('has nothing for a node outside a cell, nothing selected, or a grid not on the page', () => {
      const document = flowDocument([GRID])
      expect(selectedCellBox(document, 'footer', REGIONS)).toBeNull()
      expect(selectedCellBox(document, null, REGIONS)).toBeNull()
      expect(selectedCellBox(document, 'number', REGIONS.filter(region => region.id !== 'footer'))).toBeNull()
   })
})
