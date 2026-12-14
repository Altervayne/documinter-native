import { describe, expect, it } from 'vitest'

import { buildTypstFixture } from './model/fixtures'
import { geometryKeyOf } from './pageTextField'
import { readingOrder, stopIndexOf, type FieldStop, type ReadingStop } from './typableFields'
import { verticalNeighbour, type CaretLine } from './verticalCrossing'
import type { FieldGeometry } from './compilePreview'
import type { TextFieldRef } from './model/textEdits'
import type { FlowNode, TypstDocument } from './model/types'

// ###########
// # FIXTURE #
// ###########

function documentOf(flow: FlowNode[], isPress = false): TypstDocument {
   const fixture = buildTypstFixture()
   return { ...fixture, ...(isPress ? { press: { fields: [], samples: [] } } : {}), masters: fixture.masters.map(master => ({ ...master, items: [] })), flow }
}

function paragraph(id: string): FlowNode {
   return { kind: 'block', id, type: 'p', richText: [{ text: id }] }
}

/** One line per top, a cluster of one character at `left`. */
function geometryOf(document: TypstDocument, nodeId: string, field: TextFieldRef, page: number, tops: readonly number[], left = 10): FieldGeometry {
   const key = geometryKeyOf(document, nodeId, field)
   if (key === null) throw new Error(nodeId)
   return { page, node: nodeId, field: key, lines: tops.map(top => ({ top, baseline: top + 8, height: 10, clusters: [[0, 1, left, 5]] })) }
}

function neighbourOf(document: TypstDocument, pages: FieldGeometry[], from: FieldStop, line: CaretLine, goalX: number, step: -1 | 1 = 1): ReadingStop | undefined {
   const order = readingOrder(document, pages)
   return verticalNeighbour(document, order, stopIndexOf(order, from), line, goalX, step, pages, [])
}

const RICH_TEXT: TextFieldRef = { kind: 'richText' }

function fieldAt(nodeId: string, field: TextFieldRef = RICH_TEXT, print?: number): FieldStop {
   return { kind: 'field', nodeId, field, copy: null, isSlot: false, isInList: false, isTemplate: false, ...(print === undefined ? {} : { print }) }
}

// #########
// # TESTS #
// #########

describe('verticalNeighbour', () => {
   it('goes down a repeated row\'s column to the next print of the same cell', () => {
      const table: FlowNode = {
         kind: 'block', id: 'table', type: 'table', headerRow: false,
         richHeaders: [[{ text: 'A' }], [{ text: 'B' }]], richRows: [[[{ text: 'x' }], [{ text: 'y' }]]], rowBindings: [{ row: 0, repeat: 'items' }],
      }
      const document = documentOf([table], true)
      const left: TextFieldRef = { kind: 'tableCell', row: 0, column: 0 }
      const right: TextFieldRef = { kind: 'tableCell', row: 0, column: 1 }
      const pages = [geometryOf(document, 'table', left, 0, [50, 70]), geometryOf(document, 'table', right, 0, [50, 70], 100)]
      expect(neighbourOf(document, pages, fieldAt('table', right, 0), { page: 0, top: 50, height: 10 }, 102)).toMatchObject({ field: right, print: 1 })
      expect(neighbourOf(document, pages, fieldAt('table', left, 1), { page: 0, top: 70, height: 10 }, 12, -1)).toMatchObject({ field: left, print: 0 })
   })

   it('enters a reading order neighbour placed nowhere before a field on a later page, and a field below on the same page before it', () => {
      const document = documentOf([paragraph('one'), paragraph('two'), paragraph('three')])
      const line: CaretLine = { page: 0, top: 10, height: 10 }
      const far = [geometryOf(document, 'one', RICH_TEXT, 0, [10]), geometryOf(document, 'three', RICH_TEXT, 2, [10])]
      expect(neighbourOf(document, far, fieldAt('one'), line, 12)).toMatchObject({ nodeId: 'two' })
      const near = [geometryOf(document, 'one', RICH_TEXT, 0, [10]), geometryOf(document, 'three', RICH_TEXT, 0, [40])]
      expect(neighbourOf(document, near, fieldAt('one'), line, 12)).toMatchObject({ nodeId: 'three' })
   })

   it('finds nothing past the last field printed', () => {
      const document = documentOf([paragraph('one'), paragraph('two')])
      const pages = [geometryOf(document, 'one', RICH_TEXT, 0, [10]), geometryOf(document, 'two', RICH_TEXT, 0, [40])]
      expect(neighbourOf(document, pages, fieldAt('two'), { page: 0, top: 40, height: 10 }, 12)).toBeUndefined()
      expect(neighbourOf(document, pages, fieldAt('one'), { page: 0, top: 10, height: 10 }, 12, -1)).toBeUndefined()
   })
})
