/*
 * Test fixtures for the Typst model: a Documint document exercising every block type and document feature
 * promotion maps, and a small Typst document exercising every node kind and master region. Ids are fixed
 * strings so assertions can name them. Non-ASCII text is built from escapes.
 */

// -- Type Imports --
import type { Block, InlineContent, ListItem } from '../../../types'
import type { DocumintSource } from './promote'
import type { NodeId, TypstDocument } from './types'

// A valid 1x1 grayscale PNG and the first 32 hex digits of its SHA-256 (the compiler's asset name).
export const PNG_DATA_URL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNoAAAAggCBd81ytgAAAABJRU5ErkJggg=='
export const PNG_KEY = 'a1abfd410973b0111c215baa879b9edc'
export const GIF_DATA_URL = 'data:image/gif;base64,R0lGODlhAQABAAAAACw='
export const SVG_DATA_URL = 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciLz4='

// "Rapport d'activite ete" with the typographic apostrophe and accented e, and "Presentation" accented.
export const FRENCH_TITLE = 'Rapport d\u2019activit\u00e9 \u00e9t\u00e9'
export const FRENCH_SECTION = 'Pr\u00e9sentation g\u00e9n\u00e9rale'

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

/** A Typst document with every node kind: two masters (the first with a header grid holding a page
 *  number, a footer and a placed item, the second with a first-page header), and a flow holding a title,
 *  leaves, a grid, columns, a placed node, a break, raw source and a slot. */
export function buildTypstFixture(): TypstDocument {
   return {
      version: 1,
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
               layer: 'background', body: [{ kind: 'block', id: 'stamp-text', type: 'p', richText: plain('Brouillon') }],
            }],
         },
         {
            id: 'master-wide', name: 'Wide', paper: 'a4', landscape: true, margins: { top: 10, right: 10, bottom: 10, left: 10 },
            items: [],
            firstPage: { header: [{ kind: 'block', id: 'wide-first-header', type: 'p', richText: plain('Premi\u00e8re') }] },
         },
      ],
      flow: [
         { kind: 'title', id: 'title', text: FRENCH_TITLE },
         { kind: 'block', id: 'heading', type: 'h2', richText: plain('Section') },
         { kind: 'block', id: 'paragraph', type: 'p', richText: [{ text: 'Bonjour ' }, { text: 'monde', bold: true }] },
         {
            kind: 'grid', id: 'grid', columns: [{ kind: 'percent', value: 50 }, { kind: 'percent', value: 50 }], columnGap: { unit: 'em', value: 1 },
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
            kind: 'placed', id: 'placed', align: 'top-left', dx: { unit: 'mm', value: 5 }, dy: { unit: 'pt', value: 3 },
            body: [{ kind: 'block', id: 'placed-text', type: 'p', richText: plain('Ancr\u00e9') }],
         },
         { kind: 'break', id: 'break', break: 'page', master: 'master-wide' },
         {
            kind: 'block', id: 'table', type: 'table',
            richHeaders: [plain('H1'), plain('H2')], richRows: [[plain('a'), plain('b')]], caption: 'Tableau',
         },
         { kind: 'raw', id: 'raw', source: '#lorem(5)' },
         { kind: 'slot', id: 'slot', label: 'Client', placeholder: 'Nom du client', richText: [] },
      ],
      assets: { [PNG_KEY]: { src: PNG_DATA_URL, widthPx: 1, heightPx: 1 } },
   }
}
