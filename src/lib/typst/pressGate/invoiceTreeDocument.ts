/*
 * The tree invoice of the nested repeats pass test (scene 15), built by hand as a model (no UI): a bookbinder's
 * invoice whose lines hold sub-lines of the same shape under `sub_lines`, printed as one table range that walks the
 * tree. Its outline number heads each row, the description steps in one indent per level, a parent prints its own
 * total. Three samples from the scene: March invoice (18 lines on 3 levels, line 3 hidden by a rule because it bills
 * nothing, the die engraving filtered out because it is not billed), Full order (34 lines) and Deep scope (8 levels,
 * past the indent's cap). Variants: the rules reading the built-in fields (a filter on the level, looks on the
 * number and the outline, and a flat table of the top-level lines reading them too), data with no lines, null lines
 * and odd sub-lines, and the same invoice in French with its outline in letters (1.a.i).
 */

// -- Utils Imports --
import { FIELD_CHIP_TEXT } from '../../inline'
import { anyOf, compare, styleRule, visibility } from '../model/fixtures'
import { typstPageWords } from '../pageWords'

// -- Type Imports --
import type { InlineContent, InlineRun } from '../../../types'
import type { TypstEnvelope } from '../emitDocument'
import type { TargetRules } from '../model/ruleTypes'
import type { BlockNode, DataField, DataSample, FlowNode, SampleId, TableRowBinding, TrackSize, TreeNumbering, TypstDocument } from '../model/types'

// #############
// # CONSTANTS #
// #############

export type TreeInvoiceLanguage = 'en' | 'fr'

/** The ids of the samples, each the name of its file under samples/ in the Folder. */
export const TREE_SAMPLES = {
   march: 'march-invoice', full: 'full-order', deep: 'deep-scope',
   noLines: 'no-lines', nullLines: 'null-lines', odd: 'odd-sub-lines',
} as const satisfies Record<string, SampleId>

/** The table printing the tree, whose lines carry the labels `rep-<id>-<path>` in the preview. */
export const TREE_TABLE_ID = 'invoice-lines'

/** The flat table of the top-level lines of the rules variant. */
export const SUMMARY_TABLE_ID = 'invoice-summary'

/** The colour the rules variant writes the second top-level line's outline in. */
export const OUTLINE_RED = '#b3261e'

const CONTENT: TrackSize = { kind: 'auto' }
const REST: TrackSize = { kind: 'fr', value: 1 }

/** The template's own words in each language. */
const LABELS: Record<TreeInvoiceLanguage, Record<string, string>> = {
   en: {
      title: 'Invoice', issued: 'Issued ', due: ', due ', number: 'No.', description: 'Description', quantity: 'Qty',
      total: 'Total', level: 'Level', summary: 'Top-level lines',
   },
   fr: {
      title: 'Facture', issued: 'Émise le ', due: ', à régler le ', number: 'N°', description: 'Désignation',
      quantity: 'Qté', total: 'Montant', level: 'Niveau', summary: 'Lignes principales',
   },
}

export const TREE_INVOICE_FIELDS: DataField[] = [
   { key: 'invoice', type: 'object', fields: [
      { key: 'number', type: 'string' },
      { key: 'issued', type: 'date' },
      { key: 'due', type: 'date' },
   ] },
   { key: 'customer', type: 'object', fields: [
      { key: 'name', type: 'string' },
      { key: 'address', type: 'string' },
   ] },
   { key: 'lines', type: 'array', itemType: 'object', fields: [
      { key: 'label', type: 'string' },
      { key: 'qty', type: 'number' },
      { key: 'total', type: 'number', format: 'amount' },
      { key: 'billed', type: 'boolean', required: false },
      { key: 'sub_lines', type: 'array', itemType: 'object', recursive: true },
   ] },
]

// ########
// # DATA #
// ########

interface InvoiceLine {
   label:     string
   qty:       number
   total:     number
   billed?:   boolean
   sub_lines: InvoiceLine[]
}

/** A line; a parent given no total bills the sum of its sub-lines, as the sender precomputes it. */
function line(label: string, qty: number, total: number | null, subLines: InvoiceLine[] = [], billed?: boolean): InvoiceLine {
   const sum = Math.round(subLines.reduce((running, subLine) => running + subLine.total, 0) * 100) / 100
   return { label, qty, total: total ?? sum, ...(billed === undefined ? {} : { billed }), sub_lines: subLines }
}

const HEAD = {
   invoice:  { number: '2026-031', issued: '2026-03-03', due: '2026-04-02' },
   customer: { name: 'Moulin de Vallis', address: '14 rue du Moulin, 69007 Lyon' },
}

const MARCH_LINES = [
   line('Guest books, bound', 12, null, [
      line('Cover, cloth', 12, 600),
      line('Sewn text block', 12, null, [line('Folding and gathering', 12, 180), line('Sewing on tapes', 12, 360)]),
      line('Endpapers, marbled', 12, 300),
   ]),
   line('Slipcases', 12, null, [
      line('Board and cloth', 12, 480),
      line('Foil stamping', 12, null, [line('Die engraving', 1, 150, [], false), line('Stamping run', 12, 138)]),
      line('Assembly', 12, 192),
   ]),
   line('Proofs and samples', 2, 0, [line('Proof, hand-set', 1, 0), line('Colour swatches', 1, 0)]),
   line('Delivery, two pickups', 2, null, [line('Courier, Lyon', 1, 60), line('Courier, Paris', 1, 120)]),
]

const FULL_LINES = [
   line('Guest books, bound', 12, null, [
      line('Cover, cloth', 12, 600),
      line('Sewn text block', 12, null, [line('Folding and gathering', 12, 180), line('Sewing on tapes', 12, 360)]),
      line('Endpapers, marbled', 12, 300), line('Headbands', 12, 96), line('Packing', 1, 60),
   ]),
   line('Slipcases', 12, null, [
      line('Board and cloth', 12, 480),
      line('Foil stamping', 12, null, [line('Die engraving', 1, 150), line('Stamping run', 12, 138)]),
      line('Assembly', 12, 192),
   ]),
   line('Boxes, made to order', 6, null, [
      line('Lid and base', 6, 420), line('Lining, linen', 6, 240), line('Ribbon pulls', 6, 36),
      line('Foil label', 6, null, [line('Die engraving', 1, 90), line('Stamping run', 6, 54)]),
   ]),
   line('Portfolios', 8, null, [
      line('Spine and boards', 8, 320), line('Corner protectors', 8, 128),
      line('Fittings', 8, null, [line('Rings', 8, 64), line('Rivets', 8, 24)]),
   ]),
   line('Repairs', 5, null, [line('Re-backing', 3, 210), line('Re-sewing', 2, 160), line('Leather dressing', 5, 75)]),
   line('Delivery', 2, null, [line('Courier, Lyon', 1, 60), line('Courier, Paris', 1, 120)]),
]

const DEEP_LINES = [
   line('Display stand', 1, null, [line('Frame', 1, null, [line('Timber', 1, null, [line('Oak battens', 1, null, [line('Finishing', 1, null, [
      line('Sanding', 1, 400),
      line('Oiling', 1, null, [line('First coat', 1, null, [line('Dilution test', 1, 300)]), line('Second coat', 1, 200)]),
   ])])])])]),
   line('Delivery', 1, 60),
]

/** Sub-lines the data gets wrong: null, text, an object, missing, and items that are not lines (each a leaf, or a
 *  row with nothing to print), beside a line with no label. */
const ODD_LINES: unknown[] = [
   { label: 'Binding, null sub-lines', qty: 1, total: 10, sub_lines: null },
   { label: 'Binding, text sub-lines', qty: 1, total: 20, sub_lines: 'none' },
   { label: 'Binding, object sub-lines', qty: 1, total: 30, sub_lines: { label: 'Not an array' } },
   { label: 'Binding, no sub-lines', qty: 1, total: 40 },
   { label: 'Binding, odd items', qty: 3, total: 50, sub_lines: ['Plain text', 5, null, { label: 'Real sub-line', qty: 1, total: 50, sub_lines: [] }] },
   { qty: 2, total: 60, sub_lines: [{ label: 'Under a line with no label', qty: 2, total: 60 }] },
]

function sampleJson(data: object): string {
   return `${JSON.stringify(data, null, 2)}\n`
}

export const MARCH_SAMPLE_JSON = sampleJson({ ...HEAD, lines: MARCH_LINES })
export const FULL_SAMPLE_JSON = sampleJson({ ...HEAD, lines: FULL_LINES })
export const DEEP_SAMPLE_JSON = sampleJson({ ...HEAD, lines: DEEP_LINES })

const INVOICE_SAMPLES: DataSample[] = [
   { id: TREE_SAMPLES.march, name: 'March invoice', json: MARCH_SAMPLE_JSON },
   { id: TREE_SAMPLES.full, name: 'Full order', json: FULL_SAMPLE_JSON },
   { id: TREE_SAMPLES.deep, name: 'Deep scope', json: DEEP_SAMPLE_JSON },
]

const EMPTY_SAMPLES: DataSample[] = [
   { id: TREE_SAMPLES.odd, name: 'Odd sub-lines', json: sampleJson({ ...HEAD, lines: ODD_LINES }) },
   { id: TREE_SAMPLES.noLines, name: 'No lines', json: sampleJson({ ...HEAD, lines: [] }) },
   { id: TREE_SAMPLES.nullLines, name: 'Null lines', json: sampleJson({ ...HEAD, lines: null }) },
]

// #########
// # TYPES #
// #########

export interface TreeInvoiceOptions {
   language?:     TreeInvoiceLanguage
   numbering?:    TreeNumbering
   activeSample?: SampleId
   /** The scene's rules: lines not billed or billing nothing are left out, the top level prints in bold. */
   sceneRules?:   boolean
   /** The rules reading the built-in fields, and a flat table of the top-level lines reading them too. */
   builtInRules?: boolean
   /** The samples with no lines, null lines and odd sub-lines in place of the invoice's. */
   emptySamples?: boolean
}

// ###########
// # HELPERS #
// ###########

function chip(path: string, marks: Omit<InlineRun, 'text' | 'field'> = {}): InlineRun {
   return { ...marks, text: FIELD_CHIP_TEXT, field: path }
}

function plain(text: string): InlineContent {
   return [{ text }]
}

function paragraph(id: string, richText: InlineContent): BlockNode {
   return { kind: 'block', id, type: 'p', richText }
}

/** The range rules of the tree. */
function treeRules(options: TreeInvoiceOptions): TargetRules | undefined {
   if (options.builtInRules === true) {
      return {
         ...visibility('hideWhen', anyOf(compare('lines[].total', 'equals', 0), compare('lines[].#level', 'greater', 2)), 'two-levels'),
         styles: [
            styleRule(compare('lines[].#', 'equals', 1), { italic: true }, 'first-of-its-level'),
            styleRule(compare('lines[].#outline', 'oneOf', ['2', '2.1']), { color: OUTLINE_RED }, 'second-branch'),
         ],
      }
   }
   if (options.sceneRules === true) {
      return {
         ...visibility('hideWhen', anyOf(compare('lines[].billed', 'isFalse'), compare('lines[].total', 'equals', 0)), 'not-printed'),
         styles: [styleRule(compare('lines[].#level', 'equals', 1), { bold: true }, 'top-level')],
      }
   }
   return undefined
}

/** The flat table of the rules variant: the top-level lines with their number, level and outline. Its filter reads
 *  the level (always 1 there) with the tree's own condition. */
function summaryTable(label: Record<string, string>): FlowNode[] {
   return [
      { kind: 'block', id: 'summary-heading', type: 'h3', richText: plain(label.summary) },
      {
         kind: 'block', id: SUMMARY_TABLE_ID, type: 'table',
         richHeaders: [plain('#'), plain(label.level), plain(label.number), plain(label.description)],
         richRows: [[[chip('lines[].#')], [chip('lines[].#level')], [chip('lines[].#outline')], [chip('lines[].label')]]],
         rowBindings: [{
            row: 0, repeat: 'lines',
            rules: {
               ...visibility('hideWhen', anyOf(compare('lines[].total', 'equals', 0), compare('lines[].#level', 'greater', 2)), 'two-levels'),
               styles: [styleRule(compare('lines[].#outline', 'oneOf', ['2', '2.1']), { color: OUTLINE_RED }, 'second-branch')],
            },
         }],
         columnWidths: [CONTENT, CONTENT, CONTENT, REST],
      },
   ]
}

// ##############
// # PUBLIC API #
// ##############

/** The tree invoice: its head, then the tree table (and the flat summary in the rules variant). */
export function buildTreeInvoiceDocument(options: TreeInvoiceOptions = {}): TypstDocument {
   const language = options.language ?? 'en'
   const label = LABELS[language]
   const rules = treeRules(options)
   const binding: TableRowBinding = {
      row: 0, repeat: 'lines', ...(rules === undefined ? {} : { rules }), nested: 'lines[].sub_lines',
      ...(options.numbering === undefined ? {} : { numbering: options.numbering }),
   }
   const samples = options.emptySamples === true ? EMPTY_SAMPLES : INVOICE_SAMPLES
   const flow: FlowNode[] = [
      { kind: 'title', id: 'title', richText: [{ text: `${label.title} ` }, chip('invoice.number')] },
      paragraph('customer', [chip('customer.name'), { text: ', ' }, chip('customer.address')]),
      paragraph('dates', [{ text: label.issued }, chip('invoice.issued'), { text: label.due }, chip('invoice.due')]),
      {
         kind: 'block', id: TREE_TABLE_ID, type: 'table',
         richHeaders: [plain(label.number), plain(label.description), plain(label.quantity), plain(label.total)],
         richRows: [[[chip('lines[].#outline')], [chip('lines[].label')], [chip('lines[].qty')], [chip('lines[].total')]]],
         rowBindings: [binding],
         columnAlign: ['left', 'left', 'right', 'right'],
         columnWidths: [CONTENT, REST, CONTENT, CONTENT],
      },
      ...(options.builtInRules === true ? summaryTable(label) : []),
   ]
   return {
      styles:  { base: 'plain', text: { lang: language, sizePt: 10 } },
      masters: [{ id: 'tree-invoice', name: 'Invoice', paper: 'a4', margins: { top: 20, right: 18, bottom: 22, left: 18 }, items: [] }],
      flow,
      assets:  {},
      press: {
         fields:       TREE_INVOICE_FIELDS,
         samples,
         activeSample: options.activeSample ?? samples[0].id,
      },
   }
}

/** The envelope the invoice is exported under. */
export function treeInvoiceEnvelope(language: TreeInvoiceLanguage = 'en'): TypstEnvelope {
   return { title: language === 'fr' ? 'Facture en arbre' : 'Tree invoice', docTheme: 'light', docAccent: '#2dcea8', pageWords: typstPageWords(language, 'en') }
}
