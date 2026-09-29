import { describe, it, expect } from 'vitest'

import { moveIndexOf, moveNodeInto } from './nodeMoves'
import { buildTypstFixture } from './model/fixtures'
import { findNode } from './model/nodeIndex'
import type { FlowNode, NodeId, ParentRef, TypstDocument } from './model/types'

const cellRight = { kind: 'cell', gridId: 'grid', cellId: 'cell-right' } as const
const cellLeft = { kind: 'cell', gridId: 'grid', cellId: 'cell-left' } as const

function listOf(document: TypstDocument, parent: ParentRef): NodeId[] {
   if (parent.kind === 'flow') return document.flow.map(node => node.id)
   if (parent.kind === 'cell') {
      const grid = findNode(document, parent.gridId)?.node
      return grid?.kind === 'grid' ? grid.cells.find(cell => cell.id === parent.cellId)?.body.map(node => node.id) ?? [] : []
   }
   const node = parent.kind === 'body' ? findNode(document, parent.nodeId)?.node : undefined
   return node?.kind === 'placed' || node?.kind === 'columns' ? node.body.map(child => child.id) : []
}

/** The fixture with the right cell holding only an empty paragraph, and a placed item anchored to the paragraph
 *  (a heading never anchors one: the block after it does). */
function fixture(): TypstDocument {
   const document = buildTypstFixture()
   const empty: FlowNode = { kind: 'block', id: 'empty', type: 'p', richText: [] }
   const note: FlowNode = { kind: 'placed', id: 'note', dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 0 }, body: [] }
   const flow = document.flow.flatMap((node): FlowNode[] => {
      if (node.kind === 'grid') return [{ ...node, cells: node.cells.map(cell => (cell.id === 'cell-right' ? { ...cell, body: [empty] } : cell)) }]
      return node.id === 'heading' ? [note, node] : [node]
   })
   return { ...document, flow }
}

describe('moving a block by its grip', () => {
   it('counts the index after the block left its list', () => {
      const document = fixture()
      expect(moveIndexOf(document, 'paragraph', { kind: 'flow' }, 6)).toBe(5)
      expect(moveIndexOf(document, 'paragraph', { kind: 'flow' }, 1)).toBe(1)
      expect(moveIndexOf(document, 'paragraph', cellRight, 1)).toBe(1)
   })

   it('takes the place of a lone empty paragraph, as one change', () => {
      const result = moveNodeInto(fixture(), 'table', cellRight, 0, 'empty')
      expect(listOf(result.document, cellRight)).toEqual(['table'])
      expect(findNode(result.document, 'empty')).toBeNull()
      expect(result.touched).toEqual(['table', 'empty'])
   })

   it('keeps the paragraph when it holds something by now, and lands at the index', () => {
      const typed = moveNodeInto(fixture(), 'cell-image', cellRight, 0, 'cell-text')
      expect(listOf(typed.document, cellRight)).toEqual(['cell-image', 'empty'])
   })

   it('leaves a cell the block leaves holding nothing, and a body', () => {
      const result = moveNodeInto(fixture(), 'cell-image', { kind: 'flow' }, 0, null)
      expect(listOf(result.document, { kind: 'flow' })[0]).toBe('cell-image')
      expect(listOf(result.document, cellLeft)).toEqual([])
      expect(result.touched).toEqual(['cell-image'])
      const outOfBody = moveNodeInto(fixture(), 'placed-text', cellLeft, 1, null)
      expect(listOf(outOfBody.document, cellLeft)).toEqual(['cell-image', 'placed-text'])
      expect(listOf(outOfBody.document, { kind: 'body', nodeId: 'placed' })).toEqual([])
   })

   it('carries the placed items anchored to the block', () => {
      const result = moveNodeInto(fixture(), 'paragraph', cellLeft, 1, null)
      expect(listOf(result.document, cellLeft)).toEqual(['cell-image', 'note', 'paragraph'])
      expect(listOf(result.document, { kind: 'flow' })).not.toContain('note')
   })

   it('changes nothing for a move the model refuses, even over an empty paragraph', () => {
      const document = fixture()
      expect(moveNodeInto(document, 'grid', cellRight, 0, 'empty')).toEqual({ document, touched: [] })
      expect(moveNodeInto(document, 'break', cellRight, 0, 'empty')).toEqual({ document, touched: [] })
      expect(moveNodeInto(document, 'empty', cellRight, 0, 'empty')).toEqual({ document, touched: [] })
   })
})
