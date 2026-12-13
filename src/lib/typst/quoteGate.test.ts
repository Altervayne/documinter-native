import { describe, it, expect } from 'vitest'

import { FIELD_CHIP_TEXT } from '../inline'
import { emitTypstDocument, previewEmitOptions, typstDocumentSource } from './emitDocument'
import { flowDocument, leaf, TEST_ENVELOPE } from './emitTestDocuments'
import { expectGolden, GATE_FOLDER } from './pressGate/goldenFolder'
import { nodeTable, type NodeTableEntry, type SourceMap } from './sourceMap'
import { bundleFiles } from './sourceWriter'
import type { InlineRun } from '../../types'
import type { DataField, FlowNode, Length, TypstDocument } from './model/types'

// The quote pass test, first half: a document of quotes (a passage with an italic run and a line break under a source
// holding an italic run, a passage alone, hostile strings in both fields, an empty quote beside a one-line one, a
// quote in an auto grid column, one in a placed item, and a slot whose source is left empty in a fixed frame that
// shrinks it) is written to a checked-in folder twice: the preview bundle with its node table and one row per text
// field of each quote, and the standalone export. The native suite (typst_quote_tests.rs) compiles both, and the stock
// check compiles the export with the official binary. Beside them, in chips/, the standalone export of a document filled
// from data whose quotes take their source from a chip: one that reads a value, one an empty string, one a key the
// sample lacks (in an italic run), one with text before such a chip, between quotes without a source. Run with
// UPDATE_PRESS_GATE=1 to write the folder again after a deliberate change.

const QUOTE_FOLDER = new URL('quote/', GATE_FOLDER)

const encoder = new TextEncoder()

const HOSTILE = '])[#panic("x") *bold* _i_ $x$ <l> @r \\ // c'

function millimeters(value: number): Length {
   return { unit: 'mm', value }
}

function paragraph(id: string, text: string): FlowNode {
   return leaf(id, 'p', { richText: [{ text }] })
}

function quoteDocument(): TypstDocument {
   return flowDocument([
      paragraph('before', 'Before the quotes.'),
      leaf('quote-typical', 'quote', {
         richText: [{ text: 'We kept the heating off for ' }, { text: 'most of January', italic: true }, { text: ' and the flat stayed warm.\nThe work was worth every day of it.' }],
         richAttribution: [{ text: 'Member, ' }, { text: 'Doulon building', italic: true }],
      }),
      leaf('quote-plain', 'quote', { richText: [{ text: 'A passage without a source.' }] }),
      leaf('quote-hostile', 'quote', { richText: [{ text: HOSTILE }], richAttribution: [{ text: HOSTILE }] }),
      paragraph('mark-1', 'Mark 1'),
      leaf('quote-empty', 'quote', { richText: [] }),
      paragraph('mark-2', 'Mark 2'),
      leaf('quote-line', 'quote', { richText: [{ text: 'Hg' }] }),
      paragraph('mark-3', 'Mark 3'),
      {
         kind: 'grid', id: 'grid', columns: [{ kind: 'auto' }, { kind: 'fr', value: 1 }],
         cells: [
            { id: 'grid-quote', body: [leaf('quote-cell', 'quote', { richText: [{ text: 'In a cell' }], richAttribution: [{ text: 'Cell source' }] })] },
            { id: 'grid-text', body: [paragraph('beside', 'Beside the cell.')] },
         ],
      },
      paragraph('after', 'After the quotes.'),
      // Placed items take no room in the flow: side by side below the last line, they cover no text.
      {
         kind: 'placed', id: 'placed', dx: millimeters(0), dy: millimeters(10), width: millimeters(80),
         body: [leaf('quote-placed', 'quote', { richText: [{ text: 'In a placed item' }], richAttribution: [{ text: 'Placed source' }] })],
      },
      {
         kind: 'placed', id: 'frame', dx: millimeters(90), dy: millimeters(10), width: millimeters(80), height: millimeters(30),
         body: [leaf('quote-slot', 'quote', {
            richText: [{ text: 'A filled testimonial whose source is left empty.' }],
            slot: { label: 'Testimonial', placeholder: 'The testimonial', sourcePlaceholder: 'Its author', overflow: 'shrink' },
         })],
      },
   ])
}

const CHIP_FIELDS: DataField[] = [
   { key: 'author', type: 'string' },
   { key: 'blank', type: 'string' },
   { key: 'missing', type: 'string' },
]

const CHIP_SAMPLE = '{"author": "Ada Lopez", "blank": ""}'

function chip(path: string): InlineRun {
   return { text: FIELD_CHIP_TEXT, field: path }
}

/** Quotes whose source is a chip, each between two marker paragraphs: a value, an empty string, a missing key in an
 *  italic run, a quote without a source, and text before a missing key. Only the first and the last print a source. */
function chipQuoteDocument(): TypstDocument {
   const passage = (id: string, source: InlineRun[]): FlowNode => leaf(id, 'quote', { richText: [{ text: 'A passage' }], richAttribution: source })
   return {
      ...flowDocument([
         paragraph('mark-1', 'Mark 1'),
         passage('quote-value', [chip('author')]),
         paragraph('mark-2', 'Mark 2'),
         passage('quote-blank', [chip('blank')]),
         paragraph('mark-3', 'Mark 3'),
         passage('quote-missing', [{ ...chip('missing'), italic: true }]),
         paragraph('mark-4', 'Mark 4'),
         passage('quote-none', []),
         paragraph('mark-5', 'Mark 5'),
         passage('quote-prefix', [{ text: 'For ' }, chip('missing')]),
         paragraph('mark-6', 'Mark 6'),
      ]),
      press: { fields: CHIP_FIELDS, samples: [{ id: 'chips', name: 'Chips', json: CHIP_SAMPLE }], activeSample: 'chips' },
   }
}

/** One atom row per text field of every quote, over the field's whole source, under `<node>/<field>`. A field holding
 *  only the preview's caret marker prints nothing and has no row. */
function quoteFieldRows(map: SourceMap): NodeTableEntry[] {
   return map.leaves
      .filter(mapped => mapped.nodeId.startsWith('quote-') && mapped.segments.some(segment => segment.kind !== 'blank' && segment.kind !== 'syntax'))
      .map(mapped => ({
         id:    `${mapped.nodeId}/${mapped.field.kind}`,
         file:  mapped.file,
         start: mapped.segments[0].sourceStart,
         end:   mapped.segments[mapped.segments.length - 1].sourceEnd,
         atom:  true,
      }))
}

describe('the quote pass test', () => {
   it('writes the preview bundle, its node table, the field rows and the export to the checked-in golden folder', () => {
      const document = quoteDocument()
      const bundle = emitTypstDocument(document, TEST_ENVELOPE, previewEmitOptions(() => null))
      const files = new Map<string, Uint8Array>(bundleFiles(bundle).map(file => [`bundle${file.path}`, encoder.encode(file.text)]))
      files.set('nodes.json', encoder.encode(`${JSON.stringify(nodeTable(bundle.sourceMap), null, 2)}\n`))
      files.set('fields.json', encoder.encode(`${JSON.stringify(quoteFieldRows(bundle.sourceMap), null, 2)}\n`))
      files.set('standalone.typ', encoder.encode(typstDocumentSource(document, TEST_ENVELOPE)))
      files.set('chips/standalone.typ', encoder.encode(typstDocumentSource(chipQuoteDocument(), TEST_ENVELOPE)))
      expectGolden(QUOTE_FOLDER, files)
   })

   it('gives the passage and the source of every quote with a source a row each', () => {
      const bundle = emitTypstDocument(quoteDocument(), TEST_ENVELOPE, previewEmitOptions(() => null))
      const ids = quoteFieldRows(bundle.sourceMap).map(row => row.id)
      for (const id of ['quote-typical', 'quote-hostile', 'quote-cell', 'quote-placed']) expect(ids).toEqual(expect.arrayContaining([`${id}/body`, `${id}/attribution`]))
      expect(ids).toContain('quote-slot/body')
      expect(ids).not.toContain('quote-slot/attribution')
   })

   it('writes the export with one quote rule and no label of the app', () => {
      const source = typstDocumentSource(quoteDocument(), TEST_ENVELOPE)
      expect(source.match(/#show quote\.where\(block: true\)/g)).toHaveLength(1)
      expect(source).not.toMatch(/<blk-|<place-|metadata\(none\)/)
   })

   it('writes a source of chips as the attribution, whatever the chips read', () => {
      const source = typstDocumentSource(chipQuoteDocument(), TEST_ENVELOPE)
      expect(source).toContain('#quote(block: true, attribution: [#field("author")])[A passage]')
      expect(source).toContain('#quote(block: true, attribution: [#field("blank")])[A passage]')
      expect(source).toContain('#quote(block: true, attribution: [#emph[#field("missing")]])[A passage]')
      expect(source).toContain('#quote(block: true, attribution: [For #field("missing")])[A passage]')
      expect(source).toContain('#quote(block: true)[A passage]')
   })
})
