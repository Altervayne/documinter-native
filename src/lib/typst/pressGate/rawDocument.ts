/*
 * The raw pass document: raw Typst blocks in a document filled from data. A good raw block, a broken one between two
 * marker paragraphs, one reading the data through `data` and `value-at`, and one in a Repeat's template reading the
 * current item. Test support only, shared by the raw pass test and the raw scope tests.
 */

// -- Utils Imports --
import { flowDocument, leaf } from '../emitTestDocuments'

// -- Type Imports --
import type { TypstEnvelope } from '../emitDocument'
import type { DataField, FlowNode, RawNode, TypstDocument } from '../model/types'

// #############
// # CONSTANTS #
// #############

export const RAW_GOOD_ID = 'raw-good'
export const RAW_BROKEN_ID = 'raw-broken'
export const RAW_DATA_ID = 'raw-data'
export const RAW_ITEM_ID = 'raw-item'
export const LINES_ID = 'lines'

/** The height the broken block held on the page before it broke, in points. */
export const RAW_BROKEN_HEIGHT_PT = 40

export const RAW_FIELDS: DataField[] = [
   { key: 'client', type: 'string' },
   { key: 'items', type: 'array', itemType: 'object', fields: [
      { key: 'name', type: 'string' },
      { key: 'qty', type: 'number' },
   ] },
]

export const RAW_SAMPLE_JSON = '{"client": "Atelier Brune", "items": [{"name": "Paper", "qty": 3}, {"name": "Ink", "qty": 5}]}'

export const RAW_ENVELOPE: TypstEnvelope = { title: 'Raw blocks', docTheme: 'light', docAccent: '#2dcea8' }

// ############
// # DOCUMENT #
// ############

function paragraph(id: string, text: string): FlowNode {
   return leaf(id, 'p', { richText: [{ text }] })
}

function raw(id: string, source: string): RawNode {
   return { kind: 'raw', id, source }
}

/** The raw pass document, with a Press unless `withPress` is false (the item block then prints nothing: a Repeat
 *  needs a Press). */
export function buildRawDocument(withPress = true): TypstDocument {
   const document = flowDocument([
      paragraph('before', 'Before the raw blocks.'),
      raw(RAW_GOOD_ID, '#rect(width: 2cm, height: 1cm, fill: luma(200), stroke: none)\nGood raw.'),
      paragraph('mark-1', 'Mark 1'),
      raw(RAW_BROKEN_ID, 'Broken #(1 +'),
      paragraph('mark-2', 'Mark 2'),
      raw(RAW_DATA_ID, 'Client: #data.client, again #value-at("client").'),
      { kind: 'repeat', id: LINES_ID, array: 'items', body: [raw(RAW_ITEM_ID, 'Line #item.name x #item.qty')] },
      paragraph('after', 'After the raw blocks.'),
   ])
   if (!withPress) return document
   return { ...document, press: { fields: RAW_FIELDS, samples: [{ id: 'sample', name: 'Sample', json: RAW_SAMPLE_JSON }], activeSample: 'sample' } }
}
