/*
 * The colors of the data-bound properties pass test, built by hand as a model (no UI): a brand sheet whose five color
 * properties read the data. Its cards repeat over `brands`, two per line, each with a swatch frame (fill and border
 * read from the item, a fill and a border of its own as fallbacks), an outline frame with no border of its own (one
 * read from the item prints at 1 pt, none when the item gives no color) and a callout colored by the item over its
 * preset. Its papers print as a repeated grid row, the first cell filled from the item, the last from the root. A table
 * repeats over the papers with its lines in each paper's color, a second one in the sheet's accent, and a row of tiles
 * repeats over an array of plain colors. Two samples: Brands, whose colors take every form Typst reads (with and
 * without `#`, 3, 4, 6 and 8 digits, spaces around) and a few it refuses, and No colors, where every color is missing
 * or unreadable and each property prints its own.
 */

// -- Utils Imports --
import { FIELD_CHIP_TEXT } from '../../inline'
import { typstPageWords } from '../pageWords'

// -- Type Imports --
import type { InlineRun } from '../../../types'
import type { TypstEnvelope } from '../emitDocument'
import type { BlockNode, DataField, DataSample, FlowNode, GridNode, PlacedNode, RepeatNode, TypstDocument } from '../model/types'

// #############
// # CONSTANTS #
// #############

/** The ids of the Repeat, the repeated grid rows and the tables. */
export const BRAND_CARDS_ID = 'brand-cards'
export const PAPER_ROW_ID = 'paper-row'
export const TILES_ID = 'tiles-row'
export const PAPER_TABLE_ID = 'paper-table'
export const ACCENT_TABLE_ID = 'accent-table'

/** The frames and the callout of a card. */
export const SWATCH_ID = 'card-swatch'
export const OUTLINE_ID = 'card-outline'
export const CALLOUT_ID = 'card-callout'

/** The stored colors, each the fallback of its property. */
export const SWATCH_FILL = '#eeeeee'
export const SWATCH_BORDER = '#000000'
export const PAPER_CELL_FILL = '#f4f4f4'
export const NAME_CELL_FILL = '#fafafa'

/** The ids of the two samples. */
export const COLOR_SAMPLES = { brands: 'brands', none: 'no-colors' } as const

const FIELDS: DataField[] = [
   { key: 'sheet', type: 'object', fields: [{ key: 'title', type: 'string' }, { key: 'accent', type: 'color' }] },
   { key: 'brands', type: 'array', itemType: 'object', fields: [
      { key: 'name', type: 'string' },
      { key: 'brand', type: 'color' },
      { key: 'tint', type: 'color' },
   ] },
   { key: 'papers', type: 'array', itemType: 'object', fields: [{ key: 'name', type: 'string' }, { key: 'color', type: 'color' }] },
   { key: 'tiles', type: 'array', itemType: 'color' },
]

// Every form Typst reads, item by item: 6 digits with an 8-digit tint (opacity), no `#` with 3 digits, a word it
// refuses with no tint at all, spaces around with 4 digits, and an 8-digit opaque one.
const BRANDS = [
   { name: 'Moulin Vallis', brand: '#2f6b4f', tint: '#2f6b4f1f' },
   { name: 'Encres Delorme', brand: '1a5fb4', tint: 'abc' },
   { name: 'Reliure Ferrand', brand: 'red' },
   { name: 'Studio Pli', brand: ' #e66100 ', tint: '#fc0a' },
   { name: 'Atelier Grain', brand: '#613583ff', tint: '#ffffff' },
]

const PAPERS = [
   { name: 'Rives BFK', color: '#ffd8a8' },
   { name: 'Munken Pure', color: 'a0c4ff' },
   { name: 'Washi Kozo', color: 'nope' },
   { name: 'Somerset Velvet' },
]

const TILES = ['#c01c28', '26a269', '#fff', 'blue', null]

function sampleJson(data: object): string {
   return `${JSON.stringify(data, null, 2)}\n`
}

/** Every color in every form. */
export const BRANDS_SAMPLE_JSON = sampleJson({ sheet: { title: 'Brand sheet', accent: '#1c71d8' }, brands: BRANDS, papers: PAPERS, tiles: TILES })

/** No color reads: missing, null, a number, a word, a hex of the wrong length. */
export const NO_COLORS_SAMPLE_JSON = sampleJson({
   sheet: { title: 'Brand sheet', accent: 'accent' },
   brands: BRANDS.map(({ name }, index) => (index === 0 ? { name } : { name, brand: index === 1 ? null : index === 2 ? 42 : '#12345', tint: 'none' })),
   papers: PAPERS.map(({ name }) => ({ name, color: '' })),
   tiles: ['#1234567', 'white'],
})

const SAMPLES: DataSample[] = [
   { id: COLOR_SAMPLES.brands, name: 'Brands', json: BRANDS_SAMPLE_JSON },
   { id: COLOR_SAMPLES.none, name: 'No colors', json: NO_COLORS_SAMPLE_JSON },
]

// ###########
// # HELPERS #
// ###########

function chip(path: string): InlineRun {
   return { text: FIELD_CHIP_TEXT, field: path }
}

function paragraph(id: string, richText: InlineRun[]): BlockNode {
   return { kind: 'block', id, type: 'p', richText }
}

/** A card of one brand: the swatch and the outline in its top right corner, its name, its callout. */
function cardTemplate(): FlowNode[] {
   const swatch: PlacedNode = {
      kind: 'placed', id: SWATCH_ID, label: 'Swatch',
      dx: { unit: 'mm', value: 50 }, dy: { unit: 'mm', value: 0 },
      width: { unit: 'mm', value: 14 }, height: { unit: 'mm', value: 8 },
      frame: { stroke: { widthPt: 2, color: SWATCH_BORDER }, fill: SWATCH_FILL },
      from: { fill: 'brands[].tint', strokeColor: 'brands[].brand' },
      body: [],
   }
   const outline: PlacedNode = {
      kind: 'placed', id: OUTLINE_ID, label: 'Outline',
      dx: { unit: 'mm', value: 66 }, dy: { unit: 'mm', value: 0 },
      width: { unit: 'mm', value: 8 }, height: { unit: 'mm', value: 8 },
      from: { strokeColor: 'brands[].brand' },
      body: [],
   }
   return [
      swatch,
      outline,
      { kind: 'block', id: 'card-name', type: 'h4', richText: [chip('brands[].name')] },
      { kind: 'block', id: CALLOUT_ID, type: 'callout', style: 'warning', richText: [{ text: 'Brand color' }], from: { calloutColor: 'brands[].brand' } },
   ]
}

/** One grid row per paper: its swatch cell filled from the item, its name, a cell filled from the sheet's accent. */
function paperRow(): GridNode {
   return {
      kind: 'grid', id: PAPER_ROW_ID,
      columns: [{ kind: 'length', length: { unit: 'mm', value: 12 } }, { kind: 'fr', value: 1 }, { kind: 'length', length: { unit: 'mm', value: 12 } }],
      columnGap: { unit: 'mm', value: 3 },
      cells: [
         { id: 'paper-swatch', body: [], from: { fill: 'papers[].color' } },
         { id: 'paper-name', fill: NAME_CELL_FILL, body: [paragraph('paper-name-text', [chip('papers[].name')])] },
         { id: 'paper-accent', fill: PAPER_CELL_FILL, body: [], from: { fill: 'sheet.accent' } },
      ],
      repeat: { array: 'papers' },
   }
}

/** One tile per color of the plain array, filled with the color itself. */
function tilesRow(): GridNode {
   return {
      kind: 'grid', id: TILES_ID,
      columns: [{ kind: 'length', length: { unit: 'mm', value: 10 } }, { kind: 'fr', value: 1 }],
      cells: [
         { id: 'tile-swatch', body: [], from: { fill: 'tiles[]' } },
         { id: 'tile-name', body: [paragraph('tile-name-text', [chip('tiles[]')])] },
      ],
      repeat: { array: 'tiles' },
   }
}

/** The papers as a table repeating its row, every line in the paper's color where a paper's row prints it. */
function paperTable(): BlockNode {
   return {
      kind: 'block', id: PAPER_TABLE_ID, type: 'table',
      richHeaders: [[{ text: 'Paper' }], [{ text: 'Color' }]],
      richRows: [[[chip('papers[].name')], [chip('papers[].color')]]],
      rowBindings: [{ row: 0, repeat: 'papers' }],
      from: { lineColor: 'papers[].color' },
   }
}

/** A table drawing every edge in the sheet's accent. */
function accentTable(): BlockNode {
   return {
      kind: 'block', id: ACCENT_TABLE_ID, type: 'table',
      richHeaders: [[{ text: 'Sheet' }], [{ text: 'Accent' }]],
      richRows: [[[chip('sheet.title')], [chip('sheet.accent')]]],
      lines: 'all',
      from: { lineColor: 'sheet.accent' },
   }
}

// ##############
// # PUBLIC API #
// ##############

/** The brand sheet, showing `activeSample` (Brands by default). */
export function buildColorsDocument(activeSample: string = COLOR_SAMPLES.brands): TypstDocument {
   const cards: RepeatNode = { kind: 'repeat', id: BRAND_CARDS_ID, array: 'brands', columns: 2, gap: { unit: 'mm', value: 4 }, body: cardTemplate() }
   return {
      styles:  { base: 'plain', text: { lang: 'en', sizePt: 10 } },
      masters: [{ id: 'sheet', name: 'Sheet', paper: 'a4', margins: { top: 20, right: 20, bottom: 20, left: 20 }, items: [] }],
      flow:    [
         { kind: 'title', id: 'title', richText: [chip('sheet.title')] },
         cards,
         paperRow(),
         tilesRow(),
         paperTable(),
         accentTable(),
      ],
      assets:  {},
      press:   { fields: FIELDS, samples: SAMPLES, activeSample },
   }
}

/** The envelope the sheet is exported under. */
export function colorsEnvelope(): TypstEnvelope {
   return { title: 'Brand sheet', docTheme: 'light', docAccent: '#2dcea8', pageWords: typstPageWords('en', 'en') }
}
