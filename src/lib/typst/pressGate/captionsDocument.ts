/*
 * The documents of the captions pass test, built by hand as models (no UI). `long`: one table past two pages, plain,
 * repeated per item or printing a tree with its runs kept, sharing out the width or fitting its content. `places`: a
 * captioned image or table in every container, at every side and size, some read from the data, some empty, on pages
 * whose header, footer and placed item hold one too. `fields`: an image and a table between paragraphs, under any
 * styles.
 */

// -- Utils Imports --
import { FIELD_CHIP_TEXT } from '../../inline'
import { flowDocument, imageLeaf, leaf, testMaster } from '../emitTestDocuments'

// -- Type Imports --
import type { InlineRun } from '../../../types'
import type { BlockNode, DataField, FlowNode, LeafBlock, PlacedNode, PressLayer, TrackSize, TypstDocument, TypstStyles } from '../model/types'

// #############
// # CONSTANTS #
// #############

export const CAPTIONED_TABLES = ['plain', 'repeat', 'tree'] as const

export type CaptionedTable = typeof CAPTIONED_TABLES[number]

const LONG_CAPTION = 'Longmark of a caption that says a good deal more than its picture does and so runs on to a second line'
/** Typst's own characters, which a caption prints as they are. */
export const ODD_CAPTION = 'Oddmark #pagebreak() *b* _i_ $x$ [a] "q" \\ <l> @r // end'

const AUTO: TrackSize = { kind: 'auto' }
const MARGINS = { top: 10, right: 10, bottom: 10, left: 10 }

/** A drawing 60 wide and 40 tall in one plain color, so it is found on the page. */
function drawing(color: string): string {
   return `data:image/svg+xml;base64,${btoa(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 40"><rect width="60" height="40" fill="${color}"/></svg>`)}`
}

const PICTURE = drawing('#1f5f4f')

const FIELDS: DataField[] = [
   { key: 'rows', type: 'array', itemType: 'object', fields: [
      { key: 'name', type: 'string' },
      { key: 'count', type: 'number' },
      { key: 'parts', type: 'array', itemType: 'object', recursive: true },
   ] },
   { key: 'cards', type: 'array', itemType: 'object', fields: [{ key: 'name', type: 'string' }, { key: 'picture', type: 'image' }] },
   { key: 'cover', type: 'image' },
]

interface Row {
   name:  string
   count: number
   parts: Row[]
}

function row(name: string, parts: Row[] = []): Row {
   return { name, count: name.length, parts }
}

/** Twelve lines of three, each second one holding two more: a line opening a run is never far from a page's end. */
const TREE: Row[] = Array.from({ length: 12 }, (_, first) => row(`Row${first}`, Array.from({ length: 3 }, (_unused, second) => (
   row(`Row${first}x${second}`, second === 1 ? [row(`Row${first}x${second}x0`), row(`Row${first}x${second}x1`)] : [])
))))

const FLAT: Row[] = Array.from({ length: 60 }, (_, index) => row(`Row${index}`))

function pressOf(data: object): PressLayer {
   return { fields: FIELDS, samples: [{ id: 'sample', name: 'Sample', json: `${JSON.stringify(data, null, 1)}\n` }], activeSample: 'sample' }
}

function chip(path: string): InlineRun {
   return { text: FIELD_CHIP_TEXT, field: path }
}

function text(id: string, value: string, fields: Partial<LeafBlock> = {}): BlockNode {
   return leaf(id, 'p', { richText: [{ text: value }], ...fields })
}

function image(id: string, fields: Partial<LeafBlock>): BlockNode {
   return imageLeaf(id, PICTURE, fields)
}

function table(id: string, fields: Partial<LeafBlock>): BlockNode {
   return leaf(id, 'table', { richHeaders: [[{ text: `${id}-head` }], [{ text: 'N' }]], richRows: [[[{ text: `${id}-cell` }], [{ text: '1' }]]], ...fields })
}

function placed(id: string, body: FlowNode[], fields: Pick<PlacedNode, 'dx' | 'dy'> & Partial<PlacedNode>): PlacedNode {
   return { kind: 'placed', id, body, ...fields }
}

// ##############
// # PUBLIC API #
// ##############

/** A table past two pages under a caption, or with none; `fits` gives it columns as wide as their content. */
export function longTableDocument(kind: CaptionedTable, fits: boolean, caption: string | undefined): TypstDocument {
   const rows = kind === 'plain'
      ? FLAT.map(entry => [[{ text: entry.name }], [{ text: String(entry.count) }]])
      : [[[chip('rows[].name')], [chip('rows[].count')]], [[{ text: 'Total' }], [{ text: '60' }]]]
   const binding = kind === 'plain' ? {} : { rowBindings: [{ row: 0, repeat: 'rows', ...(kind === 'tree' ? { nested: 'rows[].parts' } : {}) }] }
   const long = leaf('long', 'table', {
      richHeaders: [[{ text: 'Name' }], [{ text: 'Count' }]], richRows: rows, ...binding,
      ...(fits ? { columnWidths: [AUTO, AUTO] } : {}), ...(caption === undefined ? {} : { caption }),
   })
   const document = flowDocument([text('before', 'Before'), long, text('after', 'After')], {
      styles: { base: 'plain' }, masters: [testMaster({ paper: { width: 120, height: 130 }, margins: MARGINS })],
   })
   return kind === 'plain' ? document : { ...document, press: pressOf({ rows: kind === 'tree' ? TREE : FLAT }) }
}

/** Every place a caption prints in. Each is named by the first word of its caption, `<place>mark`. */
export function captionPlacesDocument(styles: TypstStyles = { base: 'plain' }): TypstDocument {
   const captioned = (name: string, fields: Partial<LeafBlock> = {}): Partial<LeafBlock> => ({ caption: `${name}mark`, ...fields })
   const flow: FlowNode[] = [
      image('wide', captioned('Wide', { blockWidth: 60 })),
      image('left', captioned('Left', { blockWidth: 25, align: 'left' })),
      image('right', captioned('Right', { blockWidth: 25, align: 'right' })),
      image('tall', captioned('Tall', { imageHeight: 80, align: 'right' })),
      image('wrapped', { caption: LONG_CAPTION, blockWidth: 30, align: 'left' }),
      image('odd', { caption: ODD_CAPTION, blockWidth: 20 }),
      image('spaces', { caption: '   ', blockWidth: 10 }),
      table('shared', captioned('Shared', { blockWidth: 60, align: 'right' })),
      table('fitted', captioned('Fitted', { columnWidths: [AUTO, AUTO] })),
      table('ended', captioned('Ended', { columnWidths: [AUTO, AUTO], align: 'right', columnAlign: ['center', 'right'] })),
      { kind: 'grid', id: 'grid', columns: [{ kind: 'fr', value: 1 }, AUTO], cells: [
         { id: 'cell-share', body: [table('celled', captioned('Celled'))], align: 'right', verticalAlign: 'horizon' },
         { id: 'cell-auto', body: [image('auto', captioned('Auto', { imageHeight: 60 }))] },
      ] },
      { kind: 'columns', id: 'columns', count: 2, body: [image('column', captioned('Column', { blockWidth: 50 })), table('columned', captioned('Columned'))] },
      { kind: 'repeat', id: 'cards', array: 'cards', body: [
         image('card', captioned('Card', { from: { image: 'cards[].picture' }, blockWidth: 15 })),
         table('counted', captioned('Counted', { blockWidth: 40 })),
      ] },
      image('kept', captioned('Kept', { from: { image: 'cover' }, blockWidth: 15 })),
      leaf('gone', 'image', captioned('Gone', { from: { image: 'cover' }, blockWidth: 15 })),
      leaf('empty', 'image', captioned('Empty')),
      leaf('hollow', 'table', captioned('Hollow')),
      { kind: 'break', id: 'break', break: 'page' },
      text('host', 'Host'),
      placed('both', [image('filled', captioned('Filled', { fit: 'cover' }))], { width: { unit: 'mm', value: 50 }, height: { unit: 'mm', value: 40 }, dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 20 } }),
      placed('high', [image('raised', captioned('Raised'))], { height: { unit: 'mm', value: 40 }, dx: { unit: 'mm', value: 60 }, dy: { unit: 'mm', value: 20 } }),
      placed('narrow', [image('followed', captioned('Followed'))], { width: { unit: 'mm', value: 40 }, dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 80 } }),
      placed('loose', [table('floated', captioned('Floated'))], { dx: { unit: 'mm', value: 60 }, dy: { unit: 'mm', value: 80 } }),
      image('last', captioned('Last', { blockWidth: 20 })),
      table('final', captioned('Final')),
   ]
   const master = testMaster({
      margins: { top: 45, right: 20, bottom: 40, left: 20 },
      header:  [image('head', captioned('Head', { blockWidth: 60, align: 'left' }))],
      footer:  [table('foot', captioned('Foot'))],
      items:   [placed('stamp', [image('stamped', captioned('Stamped'))], { align: 'top-left', width: { unit: 'mm', value: 15 }, dx: { unit: 'mm', value: 180 }, dy: { unit: 'mm', value: 100 } })],
   })
   const document = flowDocument(flow, { styles, masters: [master] })
   return { ...document, press: pressOf({
      rows: [], cover: '', cards: [{ name: 'A', picture: drawing('#b3261e') }, { name: 'B', picture: '' }, { name: 'C', picture: drawing('#1c71d8') }],
   }) }
}

/** An image and a table between paragraphs, each under a caption, in `styles`. */
export function captionFieldsDocument(styles: TypstStyles): TypstDocument {
   return flowDocument([
      text('first', 'First'),
      image('picture', { caption: 'Picturemark', blockWidth: 30 }),
      text('second', 'Second'),
      table('table', { caption: 'Tablemark' }),
      text('third', 'Third'),
   ], { styles, masters: [testMaster({ paper: { width: 210, height: 300 } })] })
}
