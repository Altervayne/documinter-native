import { describe, expect, it } from 'vitest'

import { flowDocument, leaf, testMaster } from '../emitTestDocuments'
import { cellAlignOf, cellOfNode, setCellAlign } from './cellAlign'
import { findCell } from './nodeIndex'
import { parseTypstDocument } from './parse'
import { serializeTypstDocument } from './serialize'
import type { GridNode, TypstDocument } from './types'

// A grid cell's Align content: a side across, the left stored absent, and a side down that follows the grid row's
// Vertical align until the cell sets its own.

function footer(extra: Partial<GridNode> = {}): TypstDocument {
   const grid: GridNode = {
      kind: 'grid', id: 'footer', columns: [{ kind: 'fr', value: 1 }, { kind: 'length', length: { unit: 'mm', value: 40 } }],
      cells: [
         { id: 'legal', body: [leaf('lines', 'p', { richText: [{ text: 'Atelier Brune' }] })] },
         { id: 'number-cell', body: [{ kind: 'pageNumber', id: 'number', style: 'pageOf' }] },
      ],
      ...extra,
   }
   return flowDocument([leaf('body', 'p', { richText: [{ text: 'Body' }] })], { masters: [testMaster({ footer: [grid] })] })
}

function cell(document: TypstDocument, id = 'number-cell') {
   const location = findCell(document, id)
   if (location === null) throw new Error(`no cell ${id}`)
   return location.cell
}

describe('cellOfNode', () => {
   it('finds the cell a node sits straight in, with its grid', () => {
      const document = footer()
      expect(cellOfNode(document, 'number')?.cell.id).toBe('number-cell')
      expect(cellOfNode(document, 'number')?.grid.id).toBe('footer')
      expect(cellOfNode(document, 'footer')).toBeNull()
   })
})

describe('cellAlignOf', () => {
   it('follows the grid row\'s Vertical align until the cell sets its own', () => {
      const document = footer({ verticalAlign: 'bottom' })
      const home = cellOfNode(document, 'number')
      if (home === null) throw new Error('no cell')
      expect(cellAlignOf(home.cell, home.grid)).toEqual({ horizontal: 'left', vertical: 'bottom', followsRow: true })
      const own = setCellAlign(document, 'number-cell', { vertical: 'top' }).document
      const ownHome = cellOfNode(own, 'number')
      if (ownHome === null) throw new Error('no cell')
      expect(cellAlignOf(ownHome.cell, ownHome.grid)).toEqual({ horizontal: 'left', vertical: 'top', followsRow: false })
   })
})

describe('setCellAlign', () => {
   it('sets a side across, the left stored absent, one change touching the grid', () => {
      const right = setCellAlign(footer(), 'number-cell', { horizontal: 'right' })
      expect(right.touched).toEqual(['footer'])
      expect(cell(right.document).align).toBe('right')
      expect(cell(right.document, 'legal')).toEqual(cell(footer(), 'legal'))
      const left = setCellAlign(right.document, 'number-cell', { horizontal: 'left' }).document
      expect('align' in cell(left)).toBe(false)
   })

   it('sets a side down of its own, the top included, and follows the row again on null', () => {
      const top = setCellAlign(footer({ verticalAlign: 'horizon' }), 'number-cell', { vertical: 'top' }).document
      expect(cell(top).verticalAlign).toBe('top')
      const following = setCellAlign(top, 'number-cell', { vertical: null }).document
      expect('verticalAlign' in cell(following)).toBe(false)
   })

   it('changes nothing for a value it already has or a cell it does not know', () => {
      const document = footer()
      expect(setCellAlign(document, 'number-cell', { horizontal: 'left' }).document).toBe(document)
      expect(setCellAlign(document, 'number-cell', { vertical: null }).document).toBe(document)
      expect(setCellAlign(document, 'nowhere', { horizontal: 'right' }).document).toBe(document)
   })

   it('saves and reads back a cell\'s vertical, and refuses one Typst does not know', () => {
      const document = setCellAlign(footer(), 'number-cell', { vertical: 'bottom' }).document
      const stored = JSON.parse(JSON.stringify(serializeTypstDocument(document)))
      const read = parseTypstDocument(stored)
      expect(read.status === 'ok' && cell(read.document).verticalAlign).toBe('bottom')
      stored.masters[0].footer[0].cells[1].verticalAlign = 'middle'
      expect(parseTypstDocument(stored)).toMatchObject({ status: 'malformed', path: 'typst.masters[0].footer[0].cells[1].verticalAlign' })
   })
})
