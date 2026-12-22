import { describe, it } from 'vitest'

import { typstDocumentSource } from './emitDocument'
import { flowDocument, leaf, TEST_ENVELOPE } from './emitTestDocuments'
import { expectGolden, GATE_FOLDER } from './pressGate/goldenFolder'
import type { FlowNode, LeafBlock, LeafType, TypstDocument } from './model/types'

// The heading pass test, first half: Documint headings on the last lines of their pages, bare and inside each
// wrapper a leaf can take, then a heading in a grid cell, in a Repeat and before a table and an image. The export
// is written to a checked-in folder; the native suite (typst_heading_tests.rs) compiles it. Run with
// UPDATE_PRESS_GATE=1 to write the folder again after a deliberate change.

const HEADING_FOLDER = new URL('headings/', GATE_FOLDER)

/** Each case page holds `Top N`, a spacer of the case's height leaving room for the heading but not for its text,
 *  `Head N` and `Body N`. */
const CASES: Array<[LeafType, string, Partial<LeafBlock>]> = [
   ['h2', '242mm', {}],
   ['h3', '245mm', {}],
   ['h4', '248mm', {}],
   ['h2', '244mm', { spaceAbovePt: 11 }],
   ['h3', '246mm', { blockWidth: 50 }],
   ['h4', '247mm', { spaceBelowPt: 11, blockWidth: 60, align: 'center' }],
]

function spacer(id: string, label: string, height: string): FlowNode {
   return { kind: 'raw', id, source: `#block(height: ${height})[${label}]` }
}

function paragraph(id: string, text: string): FlowNode {
   return leaf(id, 'p', { richText: [{ text }] })
}

function heading(id: string, type: LeafType, text: string, fields: Partial<LeafBlock> = {}): FlowNode {
   return leaf(id, type, { richText: [{ text }], ...fields })
}

function pageBreak(id: string): FlowNode {
   return { kind: 'break', id, break: 'page' }
}

function headingDocument(): TypstDocument {
   const cases = CASES.flatMap(([type, height, fields], index): FlowNode[] => [
      ...(index === 0 ? [] : [pageBreak(`break-${index}`)]),
      spacer(`spacer-${index}`, `Top ${index + 1}`, height),
      heading(`heading-${index}`, type, `Head ${index + 1}`, fields),
      paragraph(`body-${index}`, `Body ${index + 1}`),
   ])
   return {
      ...flowDocument([
         ...cases,
         pageBreak('break-grid'),
         spacer('spacer-grid', 'Grid top', '244mm'),
         {
            kind: 'grid', id: 'grid', columns: [{ kind: 'fr', value: 1 }, { kind: 'fr', value: 1 }],
            cells: [
               { id: 'cell-heading', body: [heading('heading-cell', 'h2', 'Cell head', { spaceAbovePt: 11 }), paragraph('body-cell', 'Cell body')] },
               { id: 'cell-text', body: [paragraph('beside', 'Beside')] },
            ],
         },
         pageBreak('break-repeat'),
         spacer('spacer-repeat', 'Repeat top', '244mm'),
         { kind: 'repeat', id: 'repeat', array: 'items', body: [heading('heading-item', 'h3', 'Item head', { spaceAbovePt: 11 }), paragraph('body-item', 'Item body')] },
         pageBreak('break-table'),
         spacer('spacer-table', 'Table top', '244mm'),
         heading('heading-table', 'h2', 'Table head', { spaceAbovePt: 11 }),
         leaf('table', 'table', { richHeaders: [[{ text: 'Table cell' }]], richRows: [[[{ text: 'Table row' }]]] }),
         pageBreak('break-image'),
         spacer('spacer-image', 'Image top', '244mm'),
         heading('heading-image', 'h2', 'Image head', { spaceAbovePt: 11 }),
         spacer('image', 'Image body', '60mm'),
      ]),
      press: { fields: [{ key: 'items', type: 'array', fields: [] }], samples: [{ id: 'items', name: 'Items', json: '{"items": [{}, {}, {}]}' }], activeSample: 'items' },
   }
}

describe('the heading pass test', () => {
   it('writes the export to the checked-in golden folder', () => {
      const source = typstDocumentSource(headingDocument(), TEST_ENVELOPE)
      expectGolden(HEADING_FOLDER, new Map([['standalone.typ', new TextEncoder().encode(source)]]))
   })
})
