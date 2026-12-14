/*
 * Test support for the block clipboard: one block of every Documint type, with the fields each one holds, and the
 * image data URLs a paste is checked against.
 */

// -- Type Imports --
import type { Block, InlineContent, Section } from '../../types'

// A valid 1x1 grayscale PNG, and an SVG drawing.
export const PNG_DATA_URL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNoAAAAggCBd81ytgAAAABJRU5ErkJggg=='
export const SVG_DATA_URL = `data:image/svg+xml;base64,${btoa('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 2"><rect width="4" height="2"/></svg>')}`

function plain(text: string): InlineContent {
   return [{ text }]
}

/** One block per Documint block type, keyed by type. */
export function everyBlockType(): Block[] {
   return [
      { id: 'p-1', type: 'p', richText: [{ text: 'plain ' }, { text: 'bold', bold: true, link: 'https://example.com' }], keepTogether: true },
      { id: 'h3-1', type: 'h3', richText: plain('Heading'), handle: 'heading' },
      { id: 'h4-1', type: 'h4', richText: plain('Sub heading'), spaceAbove: 1.5 },
      { id: 'callout-1', type: 'callout', style: 'warning', calloutColor: '#ff8800', richText: plain('Careful') },
      { id: 'quote-1', type: 'quote', richText: plain('A passage'), richAttribution: plain('Someone') },
      { id: 'code-1', type: 'code', lang: 'ts', code: 'const answer = 42' },
      { id: 'math-1', type: 'math', latex: 'x^2', mathLang: 'typst', typstMath: 'x^2', mathScale: 1.5 },
      {
         id: 'graph-1', type: 'graph',
         graph: {
            type: 'bar',
            data: { labels: ['A', 'B'], series: [{ name: 'S', values: [1, null], color: '#123456' }], categoryColors: [undefined, '#ff0000'] },
            options: { title: 'Chart', legend: false, overlays: [{ kind: 'mean', series: 'all' }], axisOrigin: { x: 0, y: 0 } },
            source: { handle: 'numbers', orient: 'rows' },
         },
      },
      {
         id: 'diagram-1', type: 'diagram',
         diagram: {
            nodes: [{ id: 'n1', x: 0, y: 0, width: 120, height: 56, shape: 'rounded', label: 'Start' }, { id: 'n2', x: 200, y: 0, width: 120, height: 56, shape: 'diamond', label: 'End' }],
            edges: [{ id: 'e1', from: 'n1', to: 'n2', arrow: 'both', waypoints: [{ x: 100, y: 20 }], dashed: true }],
            options: { canvas: { width: 400, height: 100 } },
         },
      },
      {
         id: 'list-1', type: 'list', listMarker: 'decimal',
         items: [{ id: 'item-1', richText: plain('one'), childMarker: 'lower-alpha', children: [{ id: 'item-1-a', richText: plain('one a'), children: [] }] }],
      },
      { id: 'checklist-1', type: 'checklist', items: [{ id: 'check-1', richText: plain('done'), checked: true, children: [] }] },
      { id: 'table-1', type: 'table', handle: 'numbers', richHeaders: [plain('Name'), plain('Value')], richRows: [[plain('a'), [{ text: '1', italic: true }]]] },
      {
         id: 'image-1', type: 'image', src: PNG_DATA_URL, alt: 'Pixel', caption: 'A pixel', align: 'left', imageHeight: 120, blockWidth: 50,
         imageMarkup: { width: 1, height: 1, elements: [
            { id: 'mark-1', kind: 'arrow', x1: 0, y1: 0, x2: 1, y2: 1, arrowhead: 'chevron' },
            { id: 'mark-2', kind: 'text', x: 0.5, y: 0.5, text: 'Here', fontSize: 20 },
            { id: 'mark-3', kind: 'freehand', points: [{ x: 0, y: 0 }, { x: 0.2, y: 0.3 }], strokeStyle: 'dashed' },
         ] },
      },
      {
         id: 'container-1', type: 'container', ratio: 0.4,
         left:  [{ id: 'inner-left', type: 'p', richText: plain('left') }],
         right: [{ id: 'inner-right', type: 'list', items: [{ id: 'inner-item', richText: plain('right'), children: [] }] }],
      },
      { id: 'hr-1', type: 'hr', keepWithNext: true },
   ]
}

export function blockOfType(type: Block['type']): Block {
   const block = everyBlockType().find(candidate => candidate.type === type)
   if (block === undefined) throw new Error(`no fixture block of type ${type}`)
   return block
}

/** Two sections: every block type in the first, one paragraph in the second. */
export function fixtureSections(): Section[] {
   return [
      { id: 'section-1', title: 'First', collapsed: false, blocks: everyBlockType() },
      { id: 'section-2', title: 'Second', collapsed: false, blocks: [{ id: 'p-2', type: 'p', richText: plain('second') }] },
   ]
}

/** A fresh id source counting up from 1, for predictable ids. */
export function countingIds(prefix = 'fresh'): () => string {
   let issued = 0
   return () => `${prefix}-${++issued}`
}
