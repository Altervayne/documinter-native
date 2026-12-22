/*
 * Test fixtures for the Typst model: a Documint document exercising every block type and document feature
 * promotion maps, and a small Typst document exercising every node kind and master region. Ids are fixed
 * strings so assertions can name them. Non-ASCII text is built from escapes. The Press fixture is an
 * invoice filled from two samples kept as JSON text, and the Repeat fixture adds a Repeat and a repeated grid row
 * to it. Rules are written through the short builders below.
 */

// -- Utils Imports --
import { FIELD_CHIP_TEXT } from '../../inline'

// -- Type Imports --
import type { Block, InlineContent, InlineRun, ListItem } from '../../../types'
import type { DocumintSource } from './promote'
import type { Comparison, ComparisonOperand, ComparisonOperator, Condition, ConditionTerm, StyleEffects, StyleRule, TargetRules, VisibilityMode } from './ruleTypes'
import type { BlockNode, DataField, DataPath, GridNode, NodeId, RepeatNode, TypstDocument } from './types'

// A valid 1x1 grayscale PNG and the first 32 hex digits of its SHA-256 (the compiler's asset name).
export const PNG_DATA_URL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNoAAAAggCBd81ytgAAAABJRU5ErkJggg=='
export const PNG_KEY = 'a1abfd410973b0111c215baa879b9edc'
export const GIF_DATA_URL = 'data:image/gif;base64,R0lGODlhAQABAAAAACw='
export const SVG_DATA_URL = 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciLz4='

// "Rapport d'activite ete" with the typographic apostrophe and accented e, and "Presentation" accented.
export const FRENCH_TITLE = 'Rapport d\u2019activit\u00e9 \u00e9t\u00e9'
export const FRENCH_SECTION = 'Pr\u00e9sentation g\u00e9n\u00e9rale'

// #################
// # RULE BUILDERS #
// #################

/** A comparison; a bare literal or list becomes its operand, `{ field }` a right-hand field. */
export function compare(path: DataPath, operator: ComparisonOperator, operand?: string | number | boolean | string[] | { field: DataPath }): Comparison {
   const comparison: Comparison = { path, operator }
   if (operand === undefined) return comparison
   let written: ComparisonOperand
   if (Array.isArray(operand)) written = { values: operand }
   else if (typeof operand === 'object') written = { field: operand.field }
   else written = { value: operand }
   return { ...comparison, operand: written }
}

export function allOf(...terms: ConditionTerm[]): Condition {
   return { join: 'all', terms }
}

export function anyOf(...terms: ConditionTerm[]): Condition {
   return { join: 'any', terms }
}

/** A visibility of one condition (a bare comparison is a condition of one term). */
export function visibility(mode: VisibilityMode, condition: Condition | Comparison, name?: string): TargetRules {
   const written = 'terms' in condition ? condition : allOf(condition)
   return { visibility: { ...(name === undefined ? {} : { name }), mode, condition: written } }
}

/** "Shown when present": the one rule a data binding took before rules. */
export function shownWhenPresent(path: DataPath): TargetRules {
   return visibility('showWhen', compare(path, 'present'))
}

export function styleRule(condition: Condition | Comparison, effects: StyleEffects, name?: string): StyleRule {
   return { ...(name === undefined ? {} : { name }), condition: 'terms' in condition ? condition : allOf(condition), effects }
}

/** An id generator yielding `<prefix>-1`, `<prefix>-2`, ... */
export function sequentialIds(prefix: string): () => NodeId {
   let count = 0
   return () => {
      count += 1
      return `${prefix}-${count}`
   }
}

function plain(text: string): InlineContent {
   return [{ text }]
}

const nestedList: ListItem[] = [
   {
      id: 'item-one', richText: plain('Un'), childMarker: 'lower-alpha', children: [
         { id: 'item-one-a', richText: [{ text: 'Sous-\u00e9l\u00e9ment', italic: true }], children: [] },
      ],
   },
   { id: 'item-two', richText: plain('Deux'), children: [] },
]

const checklist: ListItem[] = [
   { id: 'check-done', richText: plain('Fait'), checked: true, children: [] },
   { id: 'check-open', richText: plain('\u00c0 faire'), checked: false, children: [] },
]

const presentationBlocks: Block[] = [
   { id: 'paragraph-rich', type: 'p', richText: [{ text: 'Texte ' }, { text: 'gras', bold: true }, { text: ' et ' }, { text: 'lien', link: 'https://example.com' }], keepTogether: true },
   { id: 'heading-three', type: 'h3', richText: plain('Sous-titre'), handle: 'sous-titre' },
   { id: 'heading-four', type: 'h4', richText: plain('Petit titre') },
   { id: 'callout-info', type: 'callout', style: 'info', richText: plain('Info') },
   { id: 'callout-valid', type: 'callout', style: 'valid', richText: plain('Valide') },
   { id: 'callout-warning', type: 'callout', style: 'warning', richText: plain('Attention') },
   { id: 'callout-danger', type: 'callout', style: 'danger', richText: plain('Danger') },
   { id: 'callout-custom', type: 'callout', calloutColor: '#7c3aed', richText: plain('Violet') },
   { id: 'code-block', type: 'code', lang: 'ts', code: 'const answer = 42' },
   { id: 'math-latex', type: 'math', latex: '\\frac{a}{b}' },
   { id: 'math-typst', type: 'math', mathLang: 'typst', latex: '', typstMath: 'a / b', mathScale: 1.5 },
   {
      id: 'graph-block', type: 'graph',
      graph: { type: 'bar', data: { labels: ['A', 'B'], series: [{ name: 'S', values: [1, 2] }] }, options: { legend: true } },
      blockWidth: 60, align: 'center',
   },
   {
      id: 'diagram-block', type: 'diagram',
      diagram: {
         nodes: [{ id: 'node-a', x: 0, y: 0, width: 80, height: 40, shape: 'rectangle', label: 'A' }],
         edges: [],
         options: {},
      },
   },
   { id: 'list-block', type: 'list', listMarker: 'decimal', items: nestedList },
   { id: 'checklist-block', type: 'checklist', items: checklist },
   {
      id: 'table-block', type: 'table', handle: 'chiffres',
      richHeaders: [plain('Mois'), plain('Total')],
      richRows: [[plain('Janvier'), plain('12')], [plain('F\u00e9vrier'), [{ text: '15', bold: true }]]],
   },
   { id: 'rule', type: 'hr' },
   { id: 'image-png', type: 'image', src: PNG_DATA_URL, alt: 'Logo', caption: 'L\u00e9gende', align: 'left', imageHeight: 120, keepWithNext: true },
   { id: 'image-gif', type: 'image', src: GIF_DATA_URL },
   {
      id: 'image-markup', type: 'image', src: PNG_DATA_URL,
      imageMarkup: { width: 1, height: 1, elements: [{ id: 'mark-1', kind: 'rect', x: 0.1, y: 0.1, w: 0.5, h: 0.5 }] },
   },
   { id: 'image-empty', type: 'image', src: '' },
   { id: 'image-svg', type: 'image', src: SVG_DATA_URL },
]

const columnBlocks: Block[] = [
   {
      id: 'container-narrow', type: 'container', ratio: 0.3, blockWidth: 80, align: 'center',
      left:  [{ id: 'nested-image', type: 'image', src: PNG_DATA_URL }, { id: 'nested-left-text', type: 'p', richText: plain('Gauche') }],
      right: [{ id: 'nested-list', type: 'list', items: [{ id: 'nested-item', richText: plain('Droite'), children: [] }] }],
   },
   {
      id: 'container-plain', type: 'container',
      left:  [{ id: 'plain-left', type: 'p', richText: plain('A') }],
      right: [],
   },
   { id: 'closing', type: 'p', richText: plain('Fin') },
]

/** A paged Documint document covering every block type and every document feature promotion maps. */
export function buildRichDocumintSource(): DocumintSource {
   return {
      meta: {
         title: FRENCH_TITLE,
         fields: [
            { id: 'module', label: 'Module', value: 'Finances', position: 'above', color: 'accent' },
            { id: 'author', label: 'Auteur', value: 'Ren\u00e9e', position: 'below', color: '#b91c1c' },
            { id: 'date', label: 'Date', value: '2026-09-24', position: 'below' },
            { id: 'bare', label: 'Hidden', value: 'Valeur seule', position: 'below', showLabel: false },
            { id: 'empty', label: '', value: '', position: 'below' },
         ],
      },
      sections: [
         { id: 'section-untitled', title: '', collapsed: false, blocks: [{ id: 'intro', type: 'p', richText: plain('Introduction') }] },
         { id: 'section-presentation', title: FRENCH_SECTION, collapsed: true, blocks: presentationBlocks },
         { id: 'section-columns', title: 'Colonnes', collapsed: false, blocks: columnBlocks },
      ],
      docTheme: 'light',
      docAccent: '#2dcea8',
      presentation: {
         header: { src: PNG_DATA_URL, placement: 'beside', align: 'left', maxHeight: 48, logoSide: 'right' },
         watermark: {
            src: GIF_DATA_URL, opacity: 0.08, fit: 'contain', tile: false, position: 'center', rotation: 0, tileSize: 160,
            spacingX: 40, spacingY: 40, aspectRatio: 1, offsetX: 0, offsetY: 0,
         },
         nav: { entries: [{ kind: 'auto', sectionId: 'section-presentation' }] },
      },
      format: {
         kind: 'a4-portrait',
         margins: { top: 15, right: 18, bottom: 22, left: 25 },
         pages: [
            { id: 'page-leading', after: null },
            { id: 'page-after-container', after: { sectionId: 'section-columns', blockId: 'container-narrow' } },
            { id: 'page-after-rule-1', after: { sectionId: 'section-presentation', blockId: 'rule' } },
            { id: 'page-after-rule-2', after: { sectionId: 'section-presentation', blockId: 'rule' }, orientationOverride: 'a4-landscape' },
            { id: 'page-dangling', after: { sectionId: 'section-presentation', blockId: 'gone' } },
         ],
         header: {
            left:  { kind: 'content', text: 'Soci\u00e9t\u00e9', image: { src: GIF_DATA_URL, width: 1, height: 1 } },
            right: { kind: 'pageNumber', style: 'pageOf' },
         },
         footer: {
            center: { kind: 'pageNumber', style: 'plain' },
            right:  { kind: 'credit' },
         },
      },
   }
}

/** A Typst document with every node kind: two masters (the first with a header grid holding a page number, a
 *  footer, a framed and locked placed item, a page number item on the following pages and a first-page content
 *  start, the second with a header added on its first page), and a flow holding a title, leaves, a grid, columns,
 *  a placed node, a break, raw source and a slot paragraph. */
export function buildTypstFixture(): TypstDocument {
   return {
      styles: { base: 'plain' },
      masters: [
         {
            id: 'master-main', name: 'Main', paper: 'a4', margins: { top: 20, right: 20, bottom: 20, left: 20 },
            header: [{
               kind: 'grid', id: 'header-grid', columns: [{ kind: 'fr', value: 1 }, { kind: 'fr', value: 1 }],
               cells: [
                  { id: 'header-cell-left', body: [{ kind: 'block', id: 'header-text', type: 'p', richText: plain('En-t\u00eate') }] },
                  { id: 'header-cell-right', body: [{ kind: 'pageNumber', id: 'header-page-number', style: 'plain' }] },
               ],
            }],
            footer: [{ kind: 'block', id: 'footer-text', type: 'p', richText: plain('Pied') }],
            items: [{
               kind: 'placed', id: 'stamp', align: 'top-right', dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 0 },
               layer: 'background', lock: 'position',
               frame: { stroke: { widthPt: 2, color: '#b3261e' }, radius: { unit: 'mm', value: 2 }, fill: '#fff4f2', inset: { unit: 'mm', value: 3 } },
               body: [{ kind: 'block', id: 'stamp-text', type: 'p', richText: plain('Brouillon') }],
            }],
            following: {
               items: [{
                  kind: 'placed', id: 'folio', align: 'bottom-right', dx: { unit: 'mm', value: -10 }, dy: { unit: 'mm', value: -8 },
                  body: [{ kind: 'pageNumber', id: 'folio-number', style: 'slash' }],
               }],
            },
            firstContentTop: { unit: 'mm', value: 51 },
         },
         {
            id: 'master-wide', name: 'Wide', paper: 'a4', landscape: true, margins: { top: 10, right: 10, bottom: 10, left: 10 },
            items: [],
            first: { header: [{ kind: 'block', id: 'wide-first-header', type: 'p', richText: plain('Premi\u00e8re') }] },
         },
      ],
      flow: [
         { kind: 'title', id: 'title', richText: plain(FRENCH_TITLE) },
         { kind: 'block', id: 'heading', type: 'h2', richText: plain('Section') },
         { kind: 'block', id: 'paragraph', type: 'p', richText: [{ text: 'Bonjour ' }, { text: 'monde', bold: true }] },
         {
            kind: 'grid', id: 'grid', columns: [{ kind: 'percent', value: 50 }, { kind: 'percent', value: 50 }], columnGap: { unit: 'em', value: 1 },
            verticalAlign: 'bottom',
            cells: [
               { id: 'cell-left', body: [{ kind: 'block', id: 'cell-image', type: 'image', asset: PNG_KEY }] },
               { id: 'cell-right', body: [{ kind: 'block', id: 'cell-text', type: 'p', richText: plain('Droite') }] },
            ],
         },
         {
            kind: 'columns', id: 'columns', count: 2,
            body: [{ kind: 'block', id: 'columns-list', type: 'list', items: [
               { id: 'list-a', richText: plain('A'), children: [{ id: 'list-a-1', richText: plain('A1'), children: [] }] },
            ] }],
         },
         {
            kind: 'placed', id: 'placed', dx: { unit: 'mm', value: 5 }, dy: { unit: 'pt', value: 3 },
            body: [{ kind: 'block', id: 'placed-text', type: 'p', richText: plain('Ancr\u00e9') }],
         },
         { kind: 'break', id: 'break', break: 'page', master: 'master-wide' },
         {
            kind: 'block', id: 'table', type: 'table',
            richHeaders: [plain('H1'), plain('H2')], richRows: [[plain('a'), plain('b')]], caption: 'Tableau',
         },
         { kind: 'raw', id: 'raw', source: '#lorem(5)' },
         { kind: 'block', id: 'slot', type: 'p', richText: [], slot: { label: 'Client', placeholder: 'Nom du client' } },
      ],
      assets: { [PNG_KEY]: { src: PNG_DATA_URL, widthPx: 1, heightPx: 1 } },
   }
}

// #########
// # PRESS #
// #########

/** U+202F, the narrow no-break space French puts in grouped numbers and before a percent sign. */
export const NARROW_NO_BREAK_SPACE = String.fromCodePoint(0x202F)
/** U+00A0, the no-break space French puts before a currency sign. */
export const NO_BREAK_SPACE = String.fromCodePoint(0x00A0)
const E_ACUTE = String.fromCodePoint(0x00E9)
const A_CIRCUMFLEX = String.fromCodePoint(0x00E2)

/** "Macon" with its circumflex, and a note holding the two French spaces, as a developer's JSON would. */
export const FRENCH_CITY = `71000 M${A_CIRCUMFLEX}con`
export const FRENCH_NOTE = `Remise 1${NARROW_NO_BREAK_SPACE}400,00${NO_BREAK_SPACE}\u20ac, soit 5${NARROW_NO_BREAK_SPACE}%`

/** A long invoice (paid): two-space JSON, a key order of its own, a number spelled with a trailing zero. */
export const LONG_SAMPLE_JSON = `{
  "invoice": { "number": "2026-0142", "issueDate": "2026-09-14", "purchaseOrder": "PO-DA-2291" },
  "client": { "name": "Domaine des Aubiers", "city": "69430 Beaujeu", "vatNumber": "FR17 482116390" },
  "items": [
    { "description": "Label design", "quantity": 1, "unitPrice": 1400, "amount": 1400 },
    { "description": "Print run", "quantity": 500, "unitPrice": 4.60, "amount": 2300 }
  ],
  "total": 3700,
  "payment": { "date": "2026-10-09", "amount": 3700 }
}`

/** A short invoice (unpaid): the optional keys absent, French text, markup characters, compact JSON. */
export const SHORT_SAMPLE_JSON = `{"invoice":{"number":"2026-0157","issueDate":"2026-10-01"},`
   + `"client":{"name":"Librairie L'Atelier & Fils","city":"${FRENCH_CITY}","note":"${FRENCH_NOTE}"},`
   + `"items":[{"description":"Affiche *mat* #P_12 [v2]","quantity":2.5,"unitPrice":65,"amount":162.5}],"total":162.5}`

export const INVOICE_FIELDS: DataField[] = [
   { key: 'invoice', type: 'object', fields: [
      { key: 'number', type: 'string', label: 'Invoice number' },
      { key: 'issueDate', type: 'date' },
      { key: 'purchaseOrder', type: 'string' },
   ] },
   { key: 'client', type: 'object', fields: [
      { key: 'name', type: 'string' },
      { key: 'city', type: 'string' },
      { key: 'vatNumber', type: 'string' },
   ] },
   { key: 'items', type: 'array', itemType: 'object', fields: [
      { key: 'description', type: 'string' },
      { key: 'quantity', type: 'number' },
      { key: 'unitPrice', type: 'number', format: 'amount' },
      { key: 'amount', type: 'number', format: 'money', currency: 'EUR', note: 'Quantity times unit price.' },
   ] },
   { key: 'total', type: 'number', format: 'money', currency: 'EUR' },
   { key: 'payment', type: 'object', fields: [
      { key: 'date', type: 'date' },
      { key: 'amount', type: 'number', format: 'money', currency: 'EUR' },
   ] },
]

function chip(path: string): InlineRun {
   return { text: FIELD_CHIP_TEXT, field: path }
}

/** A small invoice filled from data: a chip in the title, the footer and the flow, a table whose first body row
 *  repeats over the items (row number, description, amount) with the amount column right-aligned, a total
 *  row, and a "Paid" callout shown when the payment is present. Two samples, the long one active. */
export function buildPressFixture(): TypstDocument {
   return {
      styles: { base: 'plain', text: { lang: 'fr' } },
      masters: [{
         id: 'master', name: 'Main', paper: 'a4', margins: { top: 20, right: 20, bottom: 20, left: 20 },
         footer: [{ kind: 'block', id: 'footer-text', type: 'p', richText: [{ text: 'Facture ' }, chip('invoice.number')] }],
         items: [],
      }],
      flow: [
         { kind: 'title', id: 'title', richText: [{ text: 'Facture ' }, chip('invoice.number')] },
         { kind: 'block', id: 'bill-to', type: 'p', richText: [{ text: 'Client : ' }, { ...chip('client.name'), bold: true }, { text: ', ' }, chip('client.city')] },
         {
            kind: 'block', id: 'items-table', type: 'table',
            richHeaders: [[{ text: '#' }], [{ text: 'D' + E_ACUTE + 'signation' }], [{ text: 'Montant' }]],
            richRows: [
               [[chip('items[].#')], [chip('items[].description')], [chip('items[].amount')]],
               [[], [{ text: 'Total' }], [chip('total')]],
            ],
            rowBindings: [{ row: 0, repeat: 'items' }],
            columnAlign: ['left', 'left', 'right'],
         },
         { kind: 'block', id: 'paid', type: 'callout', style: 'valid', richText: [{ text: 'Pay' + E_ACUTE + ' le ' }, chip('payment.date')], rules: shownWhenPresent('payment') },
      ],
      assets: {},
      press: {
         fields: INVOICE_FIELDS,
         samples: [
            { id: 'long', name: 'Two pages', json: LONG_SAMPLE_JSON },
            { id: 'short', name: 'One page', json: SHORT_SAMPLE_JSON },
         ],
         activeSample: 'long',
      },
   }
}

function paragraph(id: NodeId, ...runs: InlineRun[]): BlockNode {
   return { kind: 'block', id, type: 'p', richText: runs }
}

/** The Press fixture with two more nodes over the items: a Repeat of cards, two per line, printing only the items
 *  above 100 (its template a paragraph and a columns node holding a deeper one, reading the item and the root), and
 *  a grid whose one row repeats (the item's number and description). */
export function buildRepeatFixture(): TypstDocument {
   const press = buildPressFixture()
   const cards: RepeatNode = {
      kind: 'repeat', id: 'cards', array: 'items', columns: 2, gap: { unit: 'mm', value: 4 }, spaceAbovePt: 11, spaceBelowPt: 5.5,
      itemRules: visibility('showWhen', compare('items[].amount', 'greater', 100)),
      body: [
         paragraph('card-name', chip('items[].description')),
         { kind: 'columns', id: 'card-columns', count: 2, body: [paragraph('card-deep', chip('items[].amount'), { text: ' ' }, chip('client.name'))] },
      ],
   }
   const papers: GridNode = {
      kind: 'grid', id: 'papers', columns: [{ kind: 'auto' }, { kind: 'fr', value: 1 }],
      cells: [
         { id: 'paper-number', body: [paragraph('paper-number-text', chip('items[].#'))] },
         { id: 'paper-name', body: [paragraph('paper-name-text', chip('items[].description'))] },
      ],
      repeat: { array: 'items' },
   }
   return { ...press, flow: [...press.flow, cards, papers] }
}

// #######
// # PNG #
// #######

const CRC_TABLE = Array.from({ length: 256 }, (_unused, index) => {
   let crc = index
   for (let bit = 0; bit < 8; bit += 1) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1
   return crc >>> 0
})

function crc32(bytes: Uint8Array): number {
   let crc = 0xffffffff
   for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8)
   return (crc ^ 0xffffffff) >>> 0
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
   const chunk = new Uint8Array(12 + data.length)
   const view = new DataView(chunk.buffer)
   view.setUint32(0, data.length)
   chunk.set(Array.from(type, character => character.charCodeAt(0)), 4)
   chunk.set(data, 8)
   view.setUint32(8 + data.length, crc32(chunk.subarray(4, 8 + data.length)))
   return chunk
}

/** A valid PNG of one gray level, `width` x `height` pixels, as a data URL. Its rows are deflated by the platform,
 *  so a large image stays a few hundred bytes. */
export async function solidPngDataUrl(width: number, height: number, gray = 0x80): Promise<string> {
   const header = new Uint8Array(13)
   const headerView = new DataView(header.buffer)
   headerView.setUint32(0, width)
   headerView.setUint32(4, height)
   // 8-bit grayscale, deflate, adaptive filtering, no interlace.
   header.set([8, 0, 0, 0, 0], 8)
   const rows = new Uint8Array(height * (width + 1))
   for (let row = 0; row < height; row += 1) rows.fill(gray, row * (width + 1) + 1, (row + 1) * (width + 1))
   const deflated = new Uint8Array(await new Response(new Blob([rows]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer())
   const parts = [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), pngChunk('IHDR', header), pngChunk('IDAT', deflated), pngChunk('IEND', new Uint8Array())]
   const bytes = new Uint8Array(parts.reduce((total, part) => total + part.length, 0))
   let offset = 0
   for (const part of parts) {
      bytes.set(part, offset)
      offset += part.length
   }
   return `data:image/png;base64,${btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(''))}`
}
