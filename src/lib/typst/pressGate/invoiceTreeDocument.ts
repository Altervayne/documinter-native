/*
 * The tree invoice of the nested repeats pass test (scene 15), built by hand as a model (no UI): a bookbinder's
 * invoice whose lines hold sub-lines of the same shape under `sub_lines`, printed as one table range that walks the
 * tree. Its outline number heads each row, the description steps in one indent per level, a parent prints its own
 * total. Three samples from the scene: March invoice (18 lines on 3 levels, line 3 hidden by a rule because it bills
 * nothing, the die engraving filtered out because it is not billed), Full order (34 lines) and Deep scope (8 levels,
 * past the indent's cap). Variants: the rules reading the built-in fields (a filter on the level, looks on the
 * number and the outline, and a flat table of the top-level lines reading them too), data with no lines, null lines
 * and odd sub-lines, and the same invoice in French with its outline in letters (1.a.i). The filter and rule variant
 * gives the tree the scene's items filter (only the lines whose `billed` is true, every line of its samples saying so
 * but the die engraving) beside its hide rule (total 0), and a flat table of the large top-level orders with its own
 * filter (reading the level) and rule, so both a tree and a flat range test the two together. The sweep (TR4) is a
 * narrower page: a generated tree of 64 lines on 6 levels (two chains to the full depth, lines filtered out at every
 * level, top-level leaves after subtrees) in a three-column table closed by a static total row, the page-break keeps
 * set per variant. A variant with the table's lines set to none draws the tree with no stroke but the preview's
 * invisible probes. The numbering variant prints the outline by rules per level, one level printing no number, and
 * colors two lines by a rule on the outline, which tests the decimal path whatever the outline prints.
 */

// -- Utils Imports --
import { FIELD_CHIP_TEXT } from '../../inline'
import { allOf, anyOf, compare, styleRule, visibility } from '../model/fixtures'
import { typstPageWords } from '../pageWords'

// -- Type Imports --
import type { InlineContent, InlineRun } from '../../../types'
import type { TypstEnvelope } from '../emitDocument'
import type { TargetRules, Visibility } from '../model/ruleTypes'
import type {
   BlockNode, DataField, DataSample, FlowNode, NumberingRules, SampleId, TableLines, TableRowBinding, TrackSize, TreeKeeps, TreeNumbering, TypstDocument,
} from '../model/types'

// #############
// # CONSTANTS #
// #############

export type TreeInvoiceLanguage = 'en' | 'fr'

/** The ids of the samples, each the name of its file under samples/ in the Folder. */
export const TREE_SAMPLES = {
   march: 'march-invoice', full: 'full-order', deep: 'deep-scope',
   noLines: 'no-lines', nullLines: 'null-lines', odd: 'odd-sub-lines', sweep: 'sweep-tree',
} as const satisfies Record<string, SampleId>

/** The table printing the tree, whose lines carry the labels `rep-<id>-<path>` in the preview. */
export const TREE_TABLE_ID = 'invoice-lines'

/** The flat table of the top-level lines of the rules variant. */
export const SUMMARY_TABLE_ID = 'invoice-summary'

/** The flat table of the large orders in the filter and rule variant. */
export const LARGE_ORDERS_TABLE_ID = 'large-orders'

/** The colour the rules variant writes the second top-level line's outline in. */
export const OUTLINE_RED = '#b3261e'

/** Rules per level for the numbering variant: Art. 1, 1-A, 1-A-a), no number on level 4, (1-A-a-I) on level 5 and below. */
export const CUSTOM_NUMBERING: NumberingRules = {
   levels: [
      { style: 'decimal', before: 'Art. ' },
      { style: 'upperAlpha', parents: true },
      { style: 'lowerAlpha', parents: true, after: ')' },
      { style: 'none' },
      { style: 'upperRoman', parents: true, before: '(', after: ')' },
   ],
   join: '-',
}

/** The sweep's margins in mm, all round: the native gate reads the page body from them. */
export const SWEEP_MARGIN_MM = 10
const SWEEP_MARGINS = { top: SWEEP_MARGIN_MM, right: SWEEP_MARGIN_MM, bottom: SWEEP_MARGIN_MM, left: SWEEP_MARGIN_MM }

const CONTENT: TrackSize = { kind: 'auto' }
const REST: TrackSize = { kind: 'fr', value: 1 }

/** The template's own words in each language. */
const LABELS: Record<TreeInvoiceLanguage, Record<string, string>> = {
   en: {
      title: 'Invoice', issued: 'Issued ', due: ', due ', number: 'No.', description: 'Description', quantity: 'Qty',
      total: 'Total', level: 'Level', summary: 'Top-level lines', totalDue: 'Total due', largeOrders: 'Large orders',
   },
   fr: {
      title: 'Facture', issued: 'Émise le ', due: ', à régler le ', number: 'N°', description: 'Désignation',
      quantity: 'Qté', total: 'Montant', level: 'Niveau', summary: 'Lignes principales', totalDue: 'Total à régler',
      largeOrders: 'Grosses commandes',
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

export interface InvoiceLine {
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

/** A generator of small numbers: the same tree on every run (a linear congruential sequence). */
function sequence(seed: number): (bound: number) => number {
   let state = BigInt(seed)
   return bound => {
      state = (state * 1103515245n + 12345n) % 2147483648n
      return Number(state >> 8n) % bound
   }
}

/** The sweep's tree: `total` lines on at most `levels` levels, breadth first under each top-level line, with the
 *  second and the fifth top-level lines heading a chain to the full depth (a line, its sub-line, and so on), two
 *  top-level leaves after each subtree from the second on, every 17th line not billed and every 19th billing nothing
 *  (both left out by the scene's rules, with their sub-lines, at every level). */
function sweepLines(total: number, levels: number): InvoiceLine[] {
   const next = sequence(7)
   let count = 0
   let roots = 0
   const chains = new Set([1, 4])
   const make = (): InvoiceLine => {
      count += 1
      const billed = count % 17 === 0 ? false : undefined
      const amount = count % 19 === 0 ? 0 : 12.5 * (1 + (count % 13))
      return { label: `L${count}`, qty: 1 + (count % 9), total: amount, ...(billed === undefined ? {} : { billed }), sub_lines: [] }
   }
   const top: InvoiceLine[] = []
   while (count < total) {
      const root = make()
      top.push(root)
      roots += 1
      if (roots > 1) for (let leaf = 0; leaf < 2 && count < total; leaf += 1) top.push(make())
      if (chains.has(roots - 1)) {
         let node = root
         for (let depth = 1; depth < levels && count < total; depth += 1) {
            const child = make()
            node.sub_lines.push(child)
            node = child
         }
         continue
      }
      const frontier: { node: InvoiceLine; depth: number }[] = [{ node: root, depth: 0 }]
      while (frontier.length > 0 && count < total) {
         const { node, depth } = frontier.shift() as { node: InvoiceLine; depth: number }
         if (depth + 1 >= levels) continue
         const children = depth < 2 ? next(4) : next(3)
         for (let child = 0; child < children && count < total; child += 1) {
            const line = make()
            node.sub_lines.push(line)
            frontier.push({ node: line, depth: depth + 1 })
         }
      }
   }
   return top
}

/** A tree of `tops` top-level lines, each with `children` sub-lines holding `grandchildren` lines each (8, 4, 3 is the
 *  136-line invoice, 25, 3, 6 the 550-line table); every parent bills the sum of its sub-lines. */
export function generatedInvoiceLines(tops: number, children: number, grandchildren: number): InvoiceLine[] {
   const leaf = (label: string, index: number): InvoiceLine => ({ label, qty: 1 + (index % 5), total: 25, sub_lines: [] })
   return Array.from({ length: tops }, (_top, top) => {
      const subs = Array.from({ length: children }, (_child, child) => {
         const leaves = Array.from({ length: grandchildren }, (_leaf, index) => leaf(`Item ${top + 1}.${child + 1}.${index + 1}`, index))
         return { label: `Group ${top + 1}.${child + 1}`, qty: 1, total: 25 * grandchildren, sub_lines: leaves }
      })
      return { label: `Order ${top + 1}`, qty: 1, total: 25 * grandchildren * children, sub_lines: subs }
   })
}

/** The deepest tree Typst reads: one line under another, `levels` deep, each billing the same amount. */
export function chainInvoiceLines(levels: number): InvoiceLine[] {
   let chain: InvoiceLine = { label: `Level ${levels}`, qty: 1, total: 12.5, sub_lines: [] }
   for (let depth = levels - 1; depth >= 1; depth -= 1) chain = { label: `Level ${depth}`, qty: 1, total: 12.5, sub_lines: [chain] }
   return [chain]
}

/** A sample's text for lines of the invoice: its head and the given lines. */
export function invoiceSampleJson(lines: unknown): string {
   return sampleJson({ ...HEAD, lines })
}

function sampleJson(data: object): string {
   return `${JSON.stringify(data, null, 2)}\n`
}

export const MARCH_SAMPLE_JSON = sampleJson({ ...HEAD, lines: MARCH_LINES })
export const FULL_SAMPLE_JSON = sampleJson({ ...HEAD, lines: FULL_LINES })
export const DEEP_SAMPLE_JSON = sampleJson({ ...HEAD, lines: DEEP_LINES })
export const SWEEP_SAMPLE_JSON = sampleJson({ ...HEAD, lines: sweepLines(64, 6) })

const INVOICE_SAMPLES: DataSample[] = [
   { id: TREE_SAMPLES.march, name: 'March invoice', json: MARCH_SAMPLE_JSON },
   { id: TREE_SAMPLES.full, name: 'Full order', json: FULL_SAMPLE_JSON },
   { id: TREE_SAMPLES.deep, name: 'Deep scope', json: DEEP_SAMPLE_JSON },
]

/** The lines with `billed` written on each, true unless the line says otherwise. */
function billedLines(lines: readonly InvoiceLine[]): InvoiceLine[] {
   return lines.map(entry => ({ ...entry, billed: entry.billed ?? true, sub_lines: billedLines(entry.sub_lines) }))
}

/** The invoice's samples for the filter and rule variant, every line saying whether it is billed. */
const BILLED_SAMPLES: DataSample[] = [
   { id: TREE_SAMPLES.march, name: 'March invoice', json: sampleJson({ ...HEAD, lines: billedLines(MARCH_LINES) }) },
   { id: TREE_SAMPLES.full, name: 'Full order', json: sampleJson({ ...HEAD, lines: billedLines(FULL_LINES) }) },
   { id: TREE_SAMPLES.deep, name: 'Deep scope', json: sampleJson({ ...HEAD, lines: billedLines(DEEP_LINES) }) },
]

const SWEEP_SAMPLES: DataSample[] = [{ id: TREE_SAMPLES.sweep, name: 'Sweep', json: SWEEP_SAMPLE_JSON }]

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
   /** A single rule on the tree: the lines whose outline path is 2 or 2.1 print in red. */
   outlineRule?:  boolean
   /** The scene's items filter beside a hide rule on the tree, and a flat table of the large orders filtered and
    *  ruled the same way. */
   filterAndRule?: boolean
   /** The samples with no lines, null lines and odd sub-lines in place of the invoice's. */
   emptySamples?: boolean
   /** The tree's page-break keeps, as the binding stores them. */
   keeps?:        TreeKeeps
   /** The tree table's line preset: 'none' draws no stroke at all (the preview's probes still mark its edges). */
   lines?:        TableLines
   /** The sweep: its generated tree in a three-column table (No., Description, Total) closed by a total row, on a
    *  page the native gate steps the height of. */
   sweep?:        boolean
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
   if (options.outlineRule === true) return { styles: [styleRule(compare('lines[].#outline', 'oneOf', ['2', '2.1']), { color: OUTLINE_RED }, 'second-branch')] }
   if (options.filterAndRule === true) {
      return {
         ...visibility('hideWhen', compare('lines[].total', 'equals', 0), 'bills-nothing'),
         styles: [styleRule(compare('lines[].#level', 'equals', 1), { bold: true }, 'top-level')],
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

/** The tree's items filter in the filter and rule variant: "Only items where billed is true". */
function treeFilter(options: TreeInvoiceOptions): Visibility | undefined {
   if (options.filterAndRule !== true) return undefined
   return { name: 'billed-lines', mode: 'showWhen', condition: allOf(compare('lines[].billed', 'isTrue')) }
}

/** The flat table of the filter and rule variant: the top-level lines ordered by more than two, filtered on their
 *  quantity and their level (always 1 there), a line over 1000 hidden by its rule; the lines left are numbered. */
function largeOrdersTable(label: Record<string, string>): FlowNode[] {
   return [
      { kind: 'block', id: 'large-orders-heading', type: 'h3', richText: plain(label.largeOrders) },
      {
         kind: 'block', id: LARGE_ORDERS_TABLE_ID, type: 'table',
         richHeaders: [plain('#'), plain(label.description), plain(label.total)],
         richRows: [[[chip('lines[].#')], [chip('lines[].label')], [chip('lines[].total')]]],
         rowBindings: [{
            row: 0, repeat: 'lines',
            rules: visibility('hideWhen', compare('lines[].total', 'greater', 1000), 'over-a-thousand'),
            filter: { name: 'large-orders', mode: 'showWhen', condition: allOf(compare('lines[].qty', 'greater', 2), compare('lines[].#level', 'equals', 1)) },
         }],
         columnAlign: ['left', 'left', 'right'],
         columnWidths: [CONTENT, REST, CONTENT],
      },
   ]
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
   const filter = treeFilter(options)
   const binding: TableRowBinding = {
      row: 0, repeat: 'lines', ...(rules === undefined ? {} : { rules }), ...(filter === undefined ? {} : { filter }), nested: 'lines[].sub_lines',
      ...(options.numbering === undefined ? {} : { numbering: options.numbering }),
      ...(options.keeps === undefined ? {} : { keeps: options.keeps }),
   }
   const samples = options.sweep === true ? SWEEP_SAMPLES
      : options.emptySamples === true ? EMPTY_SAMPLES
      : options.filterAndRule === true ? BILLED_SAMPLES
      : INVOICE_SAMPLES
   const sweep = options.sweep === true
   const flow: FlowNode[] = [
      { kind: 'title', id: 'title', richText: [{ text: `${label.title} ` }, chip('invoice.number')] },
      paragraph('customer', [chip('customer.name'), { text: ', ' }, chip('customer.address')]),
      paragraph('dates', [{ text: label.issued }, chip('invoice.issued'), { text: label.due }, chip('invoice.due')]),
      {
         kind: 'block', id: TREE_TABLE_ID, type: 'table',
         ...(options.lines === undefined ? {} : { lines: options.lines }),
         ...(sweep
            ? {
               richHeaders: [plain(label.number), plain(label.description), plain(label.total)],
               richRows: [[[chip('lines[].#outline')], [chip('lines[].label')], [chip('lines[].total')]], [[], plain(label.totalDue), []]],
               columnAlign: ['left', 'left', 'right'] as const,
               columnWidths: [CONTENT, REST, CONTENT],
            }
            : {
               richHeaders: [plain(label.number), plain(label.description), plain(label.quantity), plain(label.total)],
               richRows: [[[chip('lines[].#outline')], [chip('lines[].label')], [chip('lines[].qty')], [chip('lines[].total')]]],
               columnAlign: ['left', 'left', 'right', 'right'] as const,
               columnWidths: [CONTENT, REST, CONTENT, CONTENT],
            }),
         rowBindings: [binding],
      },
      ...(options.builtInRules === true ? summaryTable(label) : []),
      ...(options.filterAndRule === true ? largeOrdersTable(label) : []),
   ]
   return {
      styles:  { base: 'plain', text: { lang: language, sizePt: 10 } },
      masters: [sweep
         ? { id: 'tree-invoice', name: 'Invoice', paper: 'a5', margins: SWEEP_MARGINS, items: [] }
         : { id: 'tree-invoice', name: 'Invoice', paper: 'a4', margins: { top: 20, right: 18, bottom: 22, left: 18 }, items: [] }],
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
