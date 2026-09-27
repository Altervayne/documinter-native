import { describe, it, expect } from 'vitest'

import { translations } from '../i18n'
import { blankTypstDocument } from './model/blank'
import { insertCatalogNode, newCatalogNode } from './catalogInsertion'
import { columnPartsOf, columnTracksOf, fittedColumnTracks, setColumnTracks } from './columnDividers'
import { findNode, masterRegionParent } from './model/nodeIndex'
import { updateLeaf, updateNode } from './model/operations'
import { appendTableColumn } from './model/tableShape'
import { resizeAdjacentTracks } from './model/trackSizing'
import { parseTypstDocument } from './model/parse'
import { serializeTypstDocument } from './model/serialize'
import { typstDocumentSource } from './emitDocument'
import { TEST_ENVELOPE } from './emitTestDocuments'
import { canResize } from './editPermissions'
import type { ClickRegion } from './compilePreview'
import type { BlockNode, GridNode, NodeId, OperationResult, TrackSize, TypstDocument } from './model/types'

// Gate C's invoice, the steps Phase 3 adds to the flow, through the operations the page's column dividers and the
// Block panel call, from a blank Typst document: D2, the Bill to / Invoice details grid row at 1.2 : 1 with a 10 mm
// gap; D4, the items table with Description taking the free width and the other columns fitting their content
// (check P5). Each step is one commit, as each gesture or field is one undo step. The page is stood in for by the
// regions a compile would report: the A4 content area between 20 mm margins, and the lines a stroked table draws.

const t = translations.en
const MM = 72 / 25.4
const MIN_COLUMN_PT = 8 * MM

// The content area of an A4 page with 20 mm margins, in points.
const CONTENT = { x: 20 * MM, width: 170 * MM }

let serial = 0
function newId(): string {
   serial += 1
   return `invoice-${serial}`
}

function commit(document: TypstDocument, operation: (document: TypstDocument) => OperationResult): TypstDocument {
   const result = operation(document)
   expect(result.touched.length).toBeGreaterThan(0)
   return result.document
}

function tracksOf(document: TypstDocument, id: NodeId): TrackSize[] | undefined {
   const node = findNode(document, id)?.node
   return node?.kind === 'grid' ? node.columns : node?.kind === 'block' ? node.columnWidths : undefined
}

/** A divider dragged to `x` on the page, as the page's drag writes it on release. */
function dragDivider(document: TypstDocument, id: NodeId, regions: ClickRegion[], index: number, x: number): TypstDocument {
   const [part] = columnPartsOf(document, document, id, regions)
   const boundary = part.layout.boundaries[index]
   expect(boundary.resolved).toBe(true)
   const tracks = resizeAdjacentTracks(part.tracks, index, x - boundary.x, part.layout.widthsPt, MIN_COLUMN_PT)
   return commit(document, current => setColumnTracks(current, id, tracks))
}

/** One row of the Block panel's Column widths list set to a new track, as its kind toggle or its field writes it. */
function setColumn(document: TypstDocument, id: NodeId, column: number, track: TrackSize): TypstDocument {
   const node = findNode(document, id)?.node
   const tracks = (node === undefined ? [] : columnTracksOf(node) ?? []).map((current, index) => (index === column ? track : current))
   return commit(document, current => setColumnTracks(current, id, tracks))
}

describe('Gate C: the invoice flow, grid row and items table', () => {
   it('D2: the parties grid row at 1.2 : 1 with a 10 mm gap', () => {
      let document = blankTypstDocument({ masterName: t.typstDefaultMasterName, newId })
      const grid = newCatalogNode('grid-row', t, newId) as GridNode
      document = commit(document, current => insertCatalogNode(current, grid, { kind: 'end' }))
      const [billTo, details] = grid.cells.map(cell => cell.body[0].id)
      document = commit(document, current => updateLeaf(current, billTo, { richText: [{ text: 'Bill to' }] }))
      document = commit(document, current => updateLeaf(current, details, { richText: [{ text: 'Invoice details' }] }))
      expect(tracksOf(document, grid.id)).toEqual([{ kind: 'fr', value: 1 }, { kind: 'fr', value: 1 }])
      expect(canResize(document, grid.id, 'content')).toBe(true)

      // The divider drag: the boundary pulled to where the left column is 1.2 times the right.
      const regions: ClickRegion[] = [{ id: grid.id, page: 0, x: CONTENT.x, y: 150, width: CONTENT.width, height: 60, containerWidth: CONTENT.width }]
      const gap = 4 * MM
      const target = CONTENT.x + (CONTENT.width - gap) * 1.2 / 2.2 + gap / 2
      document = dragDivider(document, grid.id, regions, 0, target)
      const [left, right] = tracksOf(document, grid.id) ?? []
      expect(left.kind === 'fr' && right.kind === 'fr' ? left.value + right.value : 0).toBeCloseTo(2, 6)
      expect(left.kind === 'fr' && right.kind === 'fr' ? left.value / right.value : 0).toBeCloseTo(1.2, 1)

      // The Block panel: the exact shares typed in, then the gap.
      document = setColumn(document, grid.id, 0, { kind: 'fr', value: 1.2 })
      document = setColumn(document, grid.id, 1, { kind: 'fr', value: 1 })
      document = commit(document, current => updateNode(current, grid.id, 'grid', { columnGap: { unit: 'mm', value: 10 } }))
      const source = typstDocumentSource(document, TEST_ENVELOPE)
      expect(source).toContain('columns: (1.2fr, 1fr)')
      expect(source).toContain('column-gutter: 10mm')
   })

   it('D4 and P5: the items table, Description taking the free width, the figures fitting their content', () => {
      let document = blankTypstDocument({ masterName: t.typstDefaultMasterName, newId })
      const table = newCatalogNode('table', t, newId) as BlockNode
      document = commit(document, current => insertCatalogNode(current, table, { kind: 'end' }))
      while ((findNode(document, table.id)?.node as BlockNode).richHeaders?.length !== 5) {
         document = commit(document, current => appendTableColumn(current, table.id, []))
      }
      const headers = ['#', 'Description', 'Qty', 'Unit price', 'Amount'].map(text => [{ text }])
      document = commit(document, current => updateLeaf(current, table.id, { richHeaders: headers }))

      // The Block panel: every column but Description set to Auto, one row at a time.
      for (const column of [0, 2, 3, 4]) document = setColumn(document, table.id, column, { kind: 'auto' })
      expect(typstDocumentSource(document, TEST_ENVELOPE)).toContain('columns: (auto, 1fr, auto, auto, auto)')

      // On the page, a stroked table gives every boundary: drag Description | Qty 8 mm to the left. Qty takes the
      // dragged width, Description, the lone share, absorbs it and keeps its value.
      const lines = [51.02, 72.10, 403.15, 432.86, 488.67, 544.25]
      const regions: ClickRegion[] = [{ id: table.id, page: 0, x: 51.02, y: 300, width: 493.23, height: 400, containerWidth: 493.23, columnLines: lines }]
      document = dragDivider(document, table.id, regions, 1, 403.15 - 8 * MM)
      expect(tracksOf(document, table.id)).toEqual([
         { kind: 'auto' }, { kind: 'fr', value: 1 }, { kind: 'length', length: { unit: 'mm', value: 18.5 } }, { kind: 'auto' }, { kind: 'auto' },
      ])

      // A double-click on the Qty | Unit price divider fits Qty to its content again: P5 as shipped.
      document = commit(document, current => setColumnTracks(current, table.id, fittedColumnTracks(tracksOf(current, table.id) ?? [], 2)))
      expect(tracksOf(document, table.id)).toEqual([{ kind: 'auto' }, { kind: 'fr', value: 1 }, { kind: 'auto' }, { kind: 'auto' }, { kind: 'auto' }])

      // E7: saved and reopened, the widths come back.
      const reopened = parseTypstDocument(JSON.parse(JSON.stringify(serializeTypstDocument(document))))
      expect(reopened.status === 'ok' ? tracksOf(reopened.document, table.id) : reopened).toEqual(tracksOf(document, table.id))
   })

   it('resizes the columns of a grid in the page template in template mode only', () => {
      let document = blankTypstDocument({ masterName: t.typstDefaultMasterName, newId })
      const masterId = document.masters[0].id
      const grid = newCatalogNode('grid-row', t, newId) as GridNode
      document = commit(document, current => insertCatalogNode(current, grid, { kind: 'body', parent: masterRegionParent(masterId, 'header', null), index: 0, replaces: null }))
      expect(canResize(document, grid.id, 'content')).toBe(false)
      expect(canResize(document, grid.id, 'template')).toBe(true)
      const regions: ClickRegion[] = [{ id: grid.id, page: 0, x: CONTENT.x, y: 30, width: CONTENT.width, height: 40, containerWidth: CONTENT.width }]
      document = dragDivider(document, grid.id, regions, 0, CONTENT.x + CONTENT.width / 3)
      expect(findNode(document, grid.id)?.region).toBe('header')
      expect(tracksOf(document, grid.id)?.every(track => track.kind === 'fr')).toBe(true)
   })
})
