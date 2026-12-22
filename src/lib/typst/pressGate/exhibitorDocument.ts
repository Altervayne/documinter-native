/*
 * The exhibitor guide of the repeat pass test, built by hand as a model (no UI): one template for any fair. Its exhibitors
 * print as cards, a Repeat over `exhibitors` two per line, each card numbered, its offer shown only when the
 * exhibitor makes one, a featured exhibitor's card on a tinted background. After a page break its papers print as
 * one grid row repeated over `papers`, its columns shared by every paper, an Auto column among them. Three samples:
 * Spring fair, Long texts (one description far longer than a page) and No exhibitors (an empty array). The same
 * template in English and in French. A variant places a badge in the card's template, a placed item drawn in every
 * copy, in front of the text or behind it; another a mark behind the text in the papers' `auto` number cell. Non-ASCII labels are written as escapes.
 */

// -- Utils Imports --
import { FIELD_CHIP_TEXT } from '../../inline'
import { compare, shownWhenPresent, styleRule, visibility } from '../model/fixtures'
import { typstPageWords } from '../pageWords'

// -- Type Imports --
import type { InlineContent, InlineRun } from '../../../types'
import type { TypstEnvelope } from '../emitDocument'
import type { TargetRules } from '../model/ruleTypes'
import type { BlockNode, DataField, DataSample, FlowNode, GridNode, PlacedNode, RepeatNode, SampleId, TypstDocument } from '../model/types'

// #############
// # CONSTANTS #
// #############

export type ExhibitorLanguage = 'en' | 'fr'

/** The ids of the three samples. */
export const EXHIBITOR_SAMPLES = { spring: 'spring-fair', long: 'long-texts', empty: 'no-exhibitors' } as const satisfies Record<string, SampleId>

/** The ids of the Repeat and of the repeated grid row, which name their copies' labels in the preview. */
export const CARDS_ID = 'exhibitor-cards'
export const PAPERS_ID = 'papers-row'

/** The badge placed in the card's template, and the block it moves with. */
export const BADGE_ID = 'card-badge'
export const BADGE_ANCHOR_ID = 'card-stand'

/** The mark set behind the text in the papers' number cell. */
export const ROW_MARK_ID = 'paper-mark'

/** The background of a featured exhibitor's card and of a paper above five euros. */
export const FEATURED_BACKGROUND = '#f6f1e4'
export const PREMIUM_BACKGROUND = '#eef1f0'

/** The template's own words in each language. */
const LABELS: Record<ExhibitorLanguage, Record<string, string>> = {
   en: {
      title: 'Exhibitor guide', exhibitors: 'Exhibitors', stand: 'Stand ', hall: ', Hall ', offer: 'Fair offer: ',
      papers: 'Featured papers', paperList: 'Paper list', badge: 'Hall ',
   },
   fr: {
      title: 'Guide des exposants', exhibitors: 'Exposants', stand: 'Stand ', hall: ', hall ', offer: 'Offre du salon : ',
      papers: 'Papiers à l’honneur', paperList: 'Liste des papiers', badge: 'Hall ',
   },
}

const EXHIBITOR_FIELDS: DataField[] = [
   { key: 'fair', type: 'object', fields: [
      { key: 'name', type: 'string' },
      { key: 'city', type: 'string' },
      { key: 'dates', type: 'string' },
   ] },
   { key: 'exhibitors', type: 'array', itemType: 'object', fields: [
      { key: 'name', type: 'string' },
      { key: 'stand', type: 'string' },
      { key: 'hall', type: 'string' },
      { key: 'description', type: 'string' },
      { key: 'offer', type: 'string' },
      { key: 'featured', type: 'boolean' },
   ] },
   { key: 'papers', type: 'array', itemType: 'object', fields: [
      { key: 'name', type: 'string' },
      { key: 'maker', type: 'string' },
      { key: 'weights', type: 'string' },
      { key: 'price', type: 'number', format: 'money', currency: 'EUR' },
   ] },
]

const FAIR = { name: 'Paper & Print Fair 2026', city: 'Lyon', dates: '12-14 March 2026' }

const EXHIBITORS = [
   { name: 'Atelier Pli', stand: '12', hall: 'A', description: 'Folded books and pop-up cards, made by hand in Lyon.', offer: '10% off every pop-up card', featured: true },
   { name: 'Encres Delorme', stand: '7', hall: 'B', description: 'Inks ground from mineral pigments, sold by the gram.', featured: false },
   { name: 'Reliure Ferrand', stand: '21', hall: 'A', description: 'Leather and cloth bindings, restored or new.', offer: 'Initials gilded for free', featured: false },
   { name: 'Papeterie du Rhône', stand: '3', hall: 'B', description: 'Paper made from cotton rag, in forty colors.', featured: true },
   { name: 'Studio Grain', stand: '15', hall: 'A', description: 'Letterpress posters printed on a Heidelberg platen.', offer: '' },
   { name: 'Les Cahiers Bleus', stand: '9', hall: 'C', description: 'Notebooks sewn by hand, every one numbered.' },
]

const PAPERS = [
   { name: 'Rives BFK', maker: 'Arches', weights: '250 g, 280 g', price: 4.8 },
   { name: 'Munken Pure', maker: 'Arctic Paper', weights: '120 g, 150 g, 300 g', price: 1.2 },
   { name: 'Tintoretto Gesso', maker: 'Fedrigoni', weights: '250 g', price: 3.4 },
   { name: 'Somerset Velvet', maker: 'St Cuthberts Mill', weights: '250 g, 300 g', price: 6.5 },
   { name: 'Pop’Set', maker: 'Arjowiggins', weights: '170 g, 240 g', price: 2.1 },
   { name: 'Washi Kozo', maker: 'Awagami', weights: '45 g', price: 7.9 },
   { name: 'Conqueror Laid', maker: 'Antalis', weights: '100 g, 120 g', price: 1.6 },
   { name: 'Keaykolour', maker: 'Arjowiggins', weights: '120 g, 300 g', price: 2.9 },
]

/** A description far longer than a page: its card cannot fit any page whole. */
const LONG_DESCRIPTION = Array.from({ length: 70 }, (_unused, index) =>
   `Volume ${index + 1}: a binding sewn on raised cords, covered in goatskin, its boards lined and its edges gilded by hand.`,
).join(' ')

function sampleJson(data: object): string {
   return `${JSON.stringify(data, null, 2)}\n`
}

/** The Spring fair sample, the one each document shows. */
export const SPRING_SAMPLE_JSON = sampleJson({ fair: FAIR, exhibitors: EXHIBITORS, papers: PAPERS })

/** Reliure Ferrand's description runs over a page. */
export const LONG_SAMPLE_JSON = sampleJson({
   fair: FAIR,
   exhibitors: EXHIBITORS.map(exhibitor => exhibitor.name === 'Reliure Ferrand' ? { ...exhibitor, description: LONG_DESCRIPTION } : exhibitor),
   papers: PAPERS,
})

/** No exhibitor at all: the Repeat prints nothing. */
export const EMPTY_SAMPLE_JSON = sampleJson({ fair: FAIR, exhibitors: [], papers: PAPERS })

const SAMPLES: DataSample[] = [
   { id: EXHIBITOR_SAMPLES.spring, name: 'Spring fair', json: SPRING_SAMPLE_JSON },
   { id: EXHIBITOR_SAMPLES.long, name: 'Long texts', json: LONG_SAMPLE_JSON },
   { id: EXHIBITOR_SAMPLES.empty, name: 'No exhibitors', json: EMPTY_SAMPLE_JSON },
]

// #########
// # TYPES #
// #########

export interface ExhibitorOptions {
   language?:     ExhibitorLanguage
   /** Copies per line; 1 stacks the cards one under the other. */
   columns?:      number
   /** Only the exhibitors of hall A print, numbered from 1. */
   filtered?:     boolean
   /** The Repeat's array is not chosen yet. */
   noArray?:      boolean
   activeSample?: SampleId
   /** A badge naming the exhibitor's hall is placed in the card's template, at the top right of every card. */
   badge?:        boolean
   /** The badge's layer: behind the text, where a featured card's background must not hide it. */
   badgeLayer?:   'background'
}

// ###########
// # HELPERS #
// ###########

function chip(path: string): InlineRun {
   return { text: FIELD_CHIP_TEXT, field: path }
}

function paragraph(id: string, richText: InlineContent, extra: Partial<BlockNode> = {}): BlockNode {
   return { kind: 'block', id, type: 'p', richText, ...extra }
}

/** The card of one exhibitor: the Repeat's template. */
function cardTemplate(label: Record<string, string>): FlowNode[] {
   return [
      { kind: 'block', id: 'card-name', type: 'h4', richText: [chip('exhibitors[].#'), { text: '. ' }, chip('exhibitors[].name')] },
      paragraph('card-stand', [{ text: label.stand }, chip('exhibitors[].stand'), { text: label.hall }, chip('exhibitors[].hall')]),
      paragraph('card-description', [chip('exhibitors[].description')]),
      {
         kind: 'block', id: 'card-offer', type: 'callout', style: 'info',
         richText: [{ text: label.offer }, chip('exhibitors[].offer')],
         rules: shownWhenPresent('exhibitors[].offer'),
      },
   ]
}

/** The badge of a card: a framed hall name in the card's top right corner, moving with the stand line (the heading
 *  before it is kept with it). One item of the template, drawn in every copy. */
function cardBadge(label: Record<string, string>, layer: 'background' | undefined): PlacedNode {
   return {
      kind: 'placed', id: BADGE_ID, label: 'Badge',
      ...(layer === undefined ? {} : { layer }),
      dx: { unit: 'mm', value: 56 }, dy: { unit: 'mm', value: 0.5 },
      width: { unit: 'mm', value: 20 }, height: { unit: 'mm', value: 7 },
      frame: { stroke: { widthPt: 0.75, color: '#2f6b4f' }, radius: { unit: 'mm', value: 1.5 }, inset: { unit: 'mm', value: 1 } },
      contentAlign: { horizontal: 'center', vertical: 'horizon' },
      body: [paragraph('card-badge-text', [{ text: label.badge }, chip('exhibitors[].hall')])],
   }
}

/** A small framed mark set behind the text in the papers' number cell, an `auto` column: held by its row's cell, it
 *  must leave the column its width. */
function rowMark(): PlacedNode {
   return {
      kind: 'placed', id: ROW_MARK_ID, label: 'Mark', layer: 'background',
      dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 0 },
      width: { unit: 'mm', value: 9 }, height: { unit: 'mm', value: 5 },
      frame: { stroke: { widthPt: 0.75, color: '#2f6b4f' }, fill: '#eef1f0' },
      body: [],
   }
}

/** The papers as one grid row repeated over `papers`: the number and the name size their columns, the weights take
 *  the rest of the line and the price sits right. `mark` sets a mark behind the text in the number cell. */
function papersRow(mark = false): GridNode {
   return {
      kind: 'grid', id: PAPERS_ID,
      columns: [{ kind: 'auto' }, { kind: 'auto' }, { kind: 'fr', value: 1 }, { kind: 'auto' }],
      columnGap: { unit: 'mm', value: 4 },
      rowGap: { unit: 'mm', value: 2 },
      cells: [
         { id: 'paper-number', body: [...(mark ? [rowMark()] : []), paragraph('paper-number-text', [chip('papers[].#')])] },
         { id: 'paper-name', body: [paragraph('paper-name-text', [chip('papers[].name')]), paragraph('paper-maker-text', [chip('papers[].maker')])] },
         { id: 'paper-weights', body: [paragraph('paper-weights-text', [chip('papers[].weights')])] },
         { id: 'paper-price', align: 'right', body: [paragraph('paper-price-text', [chip('papers[].price')])] },
      ],
      repeat: {
         array: 'papers',
         itemRules: { styles: [styleRule(compare('papers[].price', 'greater', 5), { background: PREMIUM_BACKGROUND }, 'premium')] },
      },
   }
}

function exhibitorDocumentOf(language: ExhibitorLanguage, flow: FlowNode[], activeSample: SampleId | undefined): TypstDocument {
   return {
      styles:  { base: 'plain', text: { lang: language, sizePt: 10 } },
      masters: [{ id: 'guide', name: 'Guide', paper: 'a4', margins: { top: 20, right: 20, bottom: 22, left: 20 }, items: [] }],
      flow,
      assets:  {},
      press: {
         fields:       EXHIBITOR_FIELDS,
         samples:      SAMPLES,
         activeSample: activeSample ?? EXHIBITOR_SAMPLES.spring,
      },
   }
}

// ##############
// # PUBLIC API #
// ##############

/** The exhibitor guide: the cards, two per line unless `columns` says otherwise, then the papers' repeated row. */
export function buildExhibitorDocument(options: ExhibitorOptions = {}): TypstDocument {
   const language = options.language ?? 'en'
   const label = LABELS[language]
   const itemRules: TargetRules = {
      ...(options.filtered === true ? visibility('showWhen', compare('exhibitors[].hall', 'equals', 'A'), 'hall-a') : {}),
      styles: [styleRule(compare('exhibitors[].featured', 'isTrue'), { background: FEATURED_BACKGROUND }, 'featured')],
   }
   const columns = options.columns ?? 2
   const cards: RepeatNode = {
      kind: 'repeat', id: CARDS_ID,
      ...(options.noArray === true ? {} : { array: 'exhibitors' }),
      itemRules,
      ...(columns === 1 ? {} : { columns }),
      gap: { unit: 'mm', value: 4 },
      spaceAbovePt: 10,
      body: options.badge === true ? [cardBadge(label, options.badgeLayer), ...cardTemplate(label)] : cardTemplate(label),
   }
   return exhibitorDocumentOf(language, [
      { kind: 'title', id: 'title', richText: [{ text: label.title }] },
      paragraph('intro', [chip('fair.name'), { text: ', ' }, chip('fair.city'), { text: ', ' }, chip('fair.dates'), { text: '.' }]),
      { kind: 'block', id: 'exhibitors-heading', type: 'h2', richText: [{ text: label.exhibitors }] },
      cards,
      { kind: 'break', id: 'papers-break', break: 'page' },
      { kind: 'block', id: 'papers-heading', type: 'h2', richText: [{ text: label.papers }] },
      papersRow(),
   ], options.activeSample)
}

/** A document holding only the papers' repeated row; `mark` sets a mark behind the text in its number cell. */
export function buildPapersDocument(language: ExhibitorLanguage = 'en', mark = false): TypstDocument {
   const label = LABELS[language]
   return exhibitorDocumentOf(language, [
      { kind: 'title', id: 'title', richText: [{ text: label.paperList }] },
      papersRow(mark),
   ], undefined)
}

/** The papers row with no row gap of its own, as the catalog inserts a grid: its copies keep the flow's block spacing
 *  between them. */
export function buildPapersWithoutRowGapDocument(): TypstDocument {
   const { rowGap: _rowGap, ...row } = papersRow()
   return exhibitorDocumentOf('en', [
      { kind: 'title', id: 'title', richText: [{ text: LABELS.en.paperList }] },
      row,
   ], undefined)
}

/** The papers with the name cell left empty, in the repeated row and in a static grid of the same columns above it:
 *  an empty cell of an `auto` column takes one hidden glyph's width, so every other column keeps its place. */
export function buildEmptyCellDocument(): TypstDocument {
   const row = papersRow()
   const emptied = (cell: GridNode['cells'][number]): GridNode['cells'][number] => (cell.id === 'paper-name' ? { ...cell, body: [] } : cell)
   const legend: GridNode = {
      kind: 'grid', id: 'papers-legend', columns: row.columns, columnGap: row.columnGap,
      cells: [
         { id: 'legend-number', body: [paragraph('legend-number-text', [{ text: 'No.' }])] },
         { id: 'legend-name', body: [] },
         { id: 'legend-weights', body: [paragraph('legend-weights-text', [{ text: 'Weights in grams per square metre' }])] },
         { id: 'legend-price', align: 'right', body: [paragraph('legend-price-text', [{ text: 'Price' }])] },
      ],
   }
   return exhibitorDocumentOf('en', [
      { kind: 'title', id: 'title', richText: [{ text: LABELS.en.paperList }] },
      legend,
      { ...row, cells: row.cells.map(emptied) },
   ], undefined)
}

/** The envelope the guide is exported under. */
export function exhibitorEnvelope(language: ExhibitorLanguage = 'en', title: string = LABELS[language].title): TypstEnvelope {
   return { title, docTheme: 'light', docAccent: '#2dcea8', pageWords: typstPageWords(language, 'en') }
}

/** The title of the papers-only document. */
export function papersTitle(language: ExhibitorLanguage = 'en'): string {
   return LABELS[language].paperList
}
