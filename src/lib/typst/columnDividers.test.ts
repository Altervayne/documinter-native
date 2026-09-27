import { describe, expect, it } from 'vitest'

import {
   columnEdgesOn, columnNamesOf, columnPartsOf, columnTracksOf, equalColumnTracks, fittedColumnTracks, setColumnTracks,
} from './columnDividers'
import { columnDividerViews } from './columnDividerView'
import { flowDocument, leaf } from './emitTestDocuments'
import { findNode } from './model/nodeIndex'
import { translations } from '../i18n'
import type { ClickRegion } from './compilePreview'
import type { ColumnViewWords } from './columnDividerView'
import type { FlowNode, GridNode, TrackSize } from './model/types'

const MM = 72 / 25.4
const fr = (value: number): TrackSize => ({ kind: 'fr', value })
const mm = (value: number): TrackSize => ({ kind: 'length', length: { unit: 'mm', value } })
const auto: TrackSize = { kind: 'auto' }
const t = translations.en

const grid: GridNode = {
   kind: 'grid', id: 'parties', columns: [fr(1), fr(1)], columnGap: { unit: 'mm', value: 10 },
   cells: [
      { id: 'bill-cell', body: [leaf('bill', 'p', { richText: [{ text: 'Bill to' }] })] },
      { id: 'details-cell', body: [leaf('details', 'p', { richText: [] })] },
   ],
}

const items = leaf('items', 'table', {
   richHeaders: [[{ text: '#' }], [{ text: 'Description' }], [{ text: 'Qty' }]],
   richRows: [[[{ text: '1' }], [{ text: 'Design' }], [{ text: '2' }]]],
   columnWidths: [auto, fr(1), auto],
})

const flow: FlowNode[] = [grid, items]
const document = flowDocument(flow)

const REGIONS: ClickRegion[] = [
   { id: 'parties', page: 0, x: 50, y: 100, width: 480, height: 60, containerWidth: 480 },
   { id: 'items', page: 0, x: 50, y: 200, width: 480, height: 400, containerWidth: 480, columnLines: [50, 70, 470, 530] },
   { id: 'items', page: 1, x: 50, y: 60, width: 480, height: 100, containerWidth: 480, columnLines: [50, 70, 470, 530] },
   // A table inside a placed body, whose extent only the compiler knows, and which draws no lines.
   { id: 'floating', page: 1, x: 300, y: 300, width: 100, height: 40 },
]

const WORDS: ColumnViewWords = {
   share: t.typstColumnKindShare, percent: t.typstColumnKindPercent, auto: t.typstColumnKindAuto, fixed: t.typstColumnKindFixed,
   chip: t.typstColumnChip, named: t.typstColumnChipNamed, decimalSeparator: t.decimalSeparator,
}

describe('columnPartsOf', () => {
   it('gives a grid one part per page and its boundary from the model', () => {
      const [part] = columnPartsOf(document, document, 'parties', REGIONS)
      expect(part.kind).toBe('grid')
      expect(part.gutterPt).toBeCloseTo(10 * MM, 6)
      expect(part.layout.boundaries[0].x).toBeCloseTo(50 + 240, 6)
   })

   it('outlines the cells of a grid as the page drew them, while its dividers follow the model', () => {
      const wider = setColumnTracks(document, 'parties', [fr(3), fr(1)]).document
      const [part] = columnPartsOf(wider, document, 'parties', REGIONS)
      expect(part.layout.boundaries[0].x).toBeCloseTo(50 + (480 - 10 * MM) * 3 / 4 + 5 * MM, 6)
      expect(part.drawnColumns[0].x).toBeCloseTo(50, 6)
      expect(part.drawnColumns[0].width).toBeCloseTo((480 - 10 * MM) / 2, 6)
      expect(part.drawnColumns[1].x).toBeCloseTo(290 + 5 * MM, 6)
      expect(columnPartsOf(document, document, 'items', REGIONS)[0].drawnColumns).toEqual([])
   })

   it('gives a table a part on every page it spans, its boundaries from its lines', () => {
      const parts = columnPartsOf(document, document, 'items', REGIONS)
      expect(parts.map(part => part.page)).toEqual([0, 1])
      expect(parts[1].layout.boundaries.map(boundary => [boundary.x, boundary.resolved])).toEqual([[70, true], [470, true]])
   })

   it('leaves out a part the page cannot place, and a node without columns', () => {
      const floating = leaf('floating', 'table', { richHeaders: [[{ text: 'A' }], [{ text: 'B' }]], columnWidths: [auto, auto] })
      expect(columnPartsOf(flowDocument([...flow, floating]), null, 'floating', REGIONS)).toEqual([])
      expect(columnPartsOf(document, document, 'bill', REGIONS)).toEqual([])
   })

   it('collects the other column edges on a page for snapping', () => {
      const edges = columnEdgesOn(document, document, REGIONS, 0, 'items')
      expect(edges[0]).toBe(50)
      expect(edges[1]).toBe(530)
      expect(edges[2]).toBeCloseTo(290, 6)
   })
})

describe('column names and writes', () => {
   it('names a table column by its header and a grid column by its first-row text, else by number', () => {
      const fallback = (number: number): string => t.typstColumnFallbackName.replace('{number}', String(number))
      expect(columnNamesOf(items, fallback)).toEqual(['#', 'Description', 'Qty'])
      expect(columnNamesOf(grid, fallback)).toEqual(['Bill to', 'Column 2'])
   })

   it('reads a table without widths as one share per column', () => {
      expect(columnTracksOf(leaf('plain', 'table', { richHeaders: [[], []] }))).toEqual([fr(1), fr(1)])
      expect(columnTracksOf(leaf('text', 'p'))).toBeNull()
   })

   it('writes a grid and a table through the one write, equal widths and a fitted column included', () => {
      const equal = setColumnTracks(document, 'parties', equalColumnTracks(2))
      expect(equal.touched).toEqual([])
      const wider = setColumnTracks(document, 'parties', [fr(1.2), fr(1)])
      expect((findNode(wider.document, 'parties')?.node as GridNode).columns).toEqual([fr(1.2), fr(1)])
      const fitted = setColumnTracks(document, 'items', fittedColumnTracks([mm(20), fr(1), auto], 0))
      expect(findNode(fitted.document, 'items')?.node).toMatchObject({ columnWidths: [auto, fr(1), auto] })
   })
})

describe('columnDividerViews', () => {
   it('draws a table divider named chip by chip, and a grid a chip under each column', () => {
      const tableViews = columnDividerViews(columnPartsOf(document, document, 'items', REGIONS), null, ['#', 'Description', 'Qty'], WORDS)
      expect(tableViews.get(1)?.dividers[0]).toMatchObject({ resolved: true, leftChip: '#: auto, 7.1 mm', rightChip: 'Description: 1fr, 141.1 mm' })
      expect(tableViews.get(1)?.columnChips).toEqual([])
      const gridViews = columnDividerViews(columnPartsOf(document, document, 'parties', REGIONS), null, [], WORDS)
      expect(gridViews.get(0)?.columnChips.map(chip => chip.text)).toEqual(['1fr, 79.7 mm', '1fr, 79.7 mm'])
   })

   it('moves only the dragged boundary and its two columns while a divider is dragged', () => {
      const parts = columnPartsOf(document, document, 'items', REGIONS)
      const tracks = [mm(10), fr(1), auto]
      const views = columnDividerViews(parts, { parts, page: 0, index: 0, x: 70 + 10 * MM, y: 300, tracks }, ['#', 'Description', 'Qty'], WORDS)
      const page = views.get(0)
      expect(page?.chipY).toBe(300)
      expect(views.get(1)?.chipY).toBeNull()
      expect(page?.dividers.map(divider => divider.isDragging)).toEqual([true, false])
      expect(page?.dividers[1].x).toBe(470)
      expect(page?.dividers[0].leftChip).toBe('#: fixed, 17.1 mm')
   })
})
