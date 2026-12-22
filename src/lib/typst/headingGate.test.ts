import { describe, it } from 'vitest'

import { typstDocumentSource } from './emitDocument'
import { flowDocument, leaf, TEST_ENVELOPE } from './emitTestDocuments'
import { expectGolden, GATE_FOLDER } from './pressGate/goldenFolder'
import { resolvedStyle } from './styles/resolve'
import type { FlowNode, HeadingStyleId, LeafBlock, LeafType, NamedLooks, TypstDocument, TypstStyles } from './model/types'

// The heading pass test, first half: Documint headings on the last lines of their pages, bare and inside each
// wrapper a leaf can take, then a heading in a grid cell, in a Repeat and before a table and an image. Beside it, the
// three levels of the plain base, and of both bases with every heading style set. The exports are written to a
// checked-in folder; the native suite (typst_heading_tests.rs) compiles them. Run with UPDATE_PRESS_GATE=1 to write
// the folder again after a deliberate change.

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

// ==== The levels of a base ====

const STYLED_LEVELS: NamedLooks = {
   h1: { font: 'serif', sizePt: 24, spaceAbovePt: 30, spaceBelowPt: 14, lineBelow: true },
   h2: { sizePt: 16, italic: true, spaceAbovePt: 20, lineBelow: true },
   h3: { weight: 'bold', color: 'accent', spaceBelowPt: 9, lineBelow: true },
}

const LEVEL_STYLES: Record<string, TypstStyles> = {
   'plain':           { base: 'plain' },
   'plain-styled':    { base: 'plain', text: { justify: true, sizePt: 12 }, named: STYLED_LEVELS, headingNumbering: 'all' },
   'documint-styled': { base: 'documint', text: { justify: true, sizePt: 12 }, named: STYLED_LEVELS, headingNumbering: 'all' },
}

const LEVEL_CASES: Array<[LeafType, HeadingStyleId, Partial<LeafBlock>]> = [
   ['h2', 'h1', {}],
   ['h3', 'h2', {}],
   ['h4', 'h3', {}],
   ['h3', 'h2', { spaceAbovePt: 11 }],
]

/** The text area of an A4 page under the test margins, in points. */
const AREA_POINTS = 257 / 25.4 * 72

/** Room for the heading of a case at the foot of its page, and not for its text: the space above it, a line of its
 *  own size with the line under it, and less than the text after it needs. */
function levelSpacer(styles: TypstStyles, styleId: HeadingStyleId, fields: Partial<LeafBlock>): string {
   const look = resolvedStyle({ styles }, styleId)
   const above = fields.spaceAbovePt ?? look.spaceAbovePt.value
   return `${Math.floor(AREA_POINTS - above - 1.2 * look.sizePt.value - 3)}pt`
}

function levelDocument(styles: TypstStyles): TypstDocument {
   return flowDocument(LEVEL_CASES.flatMap(([type, styleId, fields], index): FlowNode[] => [
      ...(index === 0 ? [] : [pageBreak(`break-${index}`)]),
      spacer(`spacer-${index}`, `Top ${index + 1}`, levelSpacer(styles, styleId, fields)),
      heading(`heading-${index}`, type, `Head ${index + 1}`, fields),
      paragraph(`body-${index}`, `Body ${index + 1}`),
   ]), { styles })
}

describe('the heading pass test', () => {
   it('writes the exports to the checked-in golden folder', () => {
      const encoder = new TextEncoder()
      const levels = Object.entries(LEVEL_STYLES).map(([name, styles]) => [`${name}.typ`, encoder.encode(typstDocumentSource(levelDocument(styles), TEST_ENVELOPE))] as const)
      expectGolden(HEADING_FOLDER, new Map([['standalone.typ', encoder.encode(typstDocumentSource(headingDocument(), TEST_ENVELOPE))], ...levels]))
   })
})
