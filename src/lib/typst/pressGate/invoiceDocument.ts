/*
 * The invoice of the Press pass test, built by hand as a model (no UI): the same template in English and in
 * French, filled from the two sample files the developer hands over (short.json: one page, unpaid, two VAT
 * rates, markup characters in text; long.json: eighteen rows over two pages, paid). Its rules are the invoice
 * cases of the rules pass test: a due-date line for an unpaid invoice, a late total in red and bold, an OVERDUE
 * stamp, a DRAFT watermark on the first page, a discount line, large lines in bold, zero VAT lines hidden and the
 * EU reverse-charge mention. Its Folder export is the checked-in folder the native suite compiles the way stock
 * Typst does. Non-ASCII labels are written as escapes.
 */

// -- Utils Imports --
import { FIELD_CHIP_TEXT } from '../../inline'
import { allOf, compare, PNG_DATA_URL, PNG_KEY, shownWhenPresent, styleRule, visibility } from '../model/fixtures'
import { typstPageWords } from '../pageWords'

// -- Asset Imports --
import longSample from './long.json?raw'
import shortSample from './short.json?raw'

// -- Type Imports --
import type { InlineContent, InlineRun } from '../../../types'
import type { TypstEnvelope } from '../emitDocument'
import type { BlockNode, DataField, FlowNode, TrackSize, TypstDocument } from '../model/types'

export type InvoiceLanguage = 'en' | 'fr'

export const INVOICE_LANGUAGES: readonly InvoiceLanguage[] = ['en', 'fr']

export const LONG_SAMPLE_JSON = longSample
export const SHORT_SAMPLE_JSON = shortSample

const MINUS_SIGN = '\u{2212}'

/** The colors of the rules: a late or overdue red, and the watermark's pale grey. */
export const RULE_RED = '#b3261e'
const WATERMARK_GREY = '#d9d9d9'

/** The invoice's column widths: its tables fit their content, and the item description takes the rest of the
 *  line. */
const CONTENT: TrackSize = { kind: 'auto' }
const REST: TrackSize = { kind: 'fr', value: 1 }

/** The template's own words in each language. */
const LABELS: Record<InvoiceLanguage, Record<string, string>> = {
   en: {
      title: 'Invoice', number: 'No.', billTo: 'Bill to', attention: 'Attn.', invoiceNumber: 'Invoice no.',
      issueDate: 'Issue date', dueDate: 'Due date', purchaseOrder: 'Purchase order', project: 'Project',
      description: 'Description', quantity: 'Qty', unitPrice: 'Unit price', amount: 'Amount', subtotal: 'Subtotal',
      vat: 'VAT', total: 'Total', paidOn: 'Paid on', balanceDue: 'Balance due', continued: 'continued', paid: 'PAID',
      terms: 'Payment within 30 days of the issue date, by bank transfer. Late payment carries a penalty of three times the legal interest rate.',
      thanks: 'Thank you for your trust.',
      dueBy: 'Payment due by ', overdue: 'OVERDUE', draft: 'DRAFT', discount: 'Discount',
      reverseCharge: 'VAT reverse charge, Article 196 of Directive 2006/112/EC.',
      seller: 'Atelier Moreau\n8 rue des Capucins\n69001 Lyon, France',
      legal: 'Atelier Moreau SARL, capital 10,000 EUR, SIRET 812 345 678 00021, VAT FR42 812345678',
      bank: 'IBAN FR76 3000 4000 0312 3456 7890 143, BIC BNPAFRPP',
   },
   fr: {
      title: 'Facture', number: 'N\u00b0', billTo: 'Factur\u00e9 \u00e0', attention: '\u00c0 l\'attention de',
      invoiceNumber: 'N\u00b0 de facture', issueDate: 'Date d\'\u00e9mission', dueDate: 'Date d\'\u00e9ch\u00e9ance',
      purchaseOrder: 'Bon de commande', project: 'Projet', description: 'D\u00e9signation', quantity: 'Qt\u00e9',
      unitPrice: 'Prix unitaire', amount: 'Montant', subtotal: 'Sous-total', vat: 'TVA', total: 'Total',
      paidOn: 'Pay\u00e9 le', balanceDue: 'Reste \u00e0 payer', continued: 'suite', paid: 'PAY\u00c9',
      terms: 'Paiement \u00e0 30 jours de la date d\'\u00e9mission, par virement. Tout retard entra\u00eene une p\u00e9nalit\u00e9 de trois fois le taux d\'int\u00e9r\u00eat l\u00e9gal.',
      thanks: 'Merci de votre confiance.',
      dueBy: '\u{c0} r\u{e9}gler avant le ', overdue: 'EN RETARD', draft: 'BROUILLON', discount: 'Remise',
      reverseCharge: 'Autoliquidation, article 196 de la directive 2006/112/CE.',
      seller: 'Atelier Moreau\n8 rue des Capucins\n69001 Lyon, France',
      legal: 'Atelier Moreau SARL, capital 10\u00a0000 EUR, SIRET 812 345 678 00021, TVA FR42 812345678',
      bank: 'IBAN FR76 3000 4000 0312 3456 7890 143, BIC BNPAFRPP',
   },
}

/** The data fields: the developer's keys, typed and formatted by the typographer. Money is in euros. */
export const INVOICE_FIELDS: DataField[] = [
   { key: 'invoice', type: 'object', fields: [
      { key: 'number', type: 'string' },
      { key: 'issueDate', type: 'date' },
      { key: 'dueDate', type: 'date' },
      { key: 'purchaseOrder', type: 'string' },
      { key: 'project', type: 'string' },
      { key: 'status', type: 'string', note: 'draft, open, overdue, disputed or paid.' },
   ] },
   { key: 'client', type: 'object', fields: [
      { key: 'name', type: 'string' },
      { key: 'attention', type: 'string' },
      { key: 'street', type: 'string' },
      { key: 'city', type: 'string' },
      { key: 'country', type: 'string' },
      { key: 'vatNumber', type: 'string' },
      { key: 'countryCode', type: 'string' },
      { key: 'isEU', type: 'boolean' },
   ] },
   { key: 'items', type: 'array', itemType: 'object', fields: [
      { key: 'description', type: 'string' },
      { key: 'detail', type: 'string' },
      { key: 'quantity', type: 'number' },
      { key: 'unitPrice', type: 'number', format: 'amount' },
      { key: 'amount', type: 'number', format: 'amount' },
   ] },
   { key: 'subtotal', type: 'number', format: 'money' },
   { key: 'discount', type: 'number', format: 'money' },
   { key: 'taxes', type: 'array', itemType: 'object', fields: [
      { key: 'rate', type: 'number', format: 'percent' },
      { key: 'amount', type: 'number', format: 'money' },
   ] },
   { key: 'total', type: 'number', format: 'money' },
   { key: 'payment', type: 'object', fields: [
      { key: 'date', type: 'date' },
      { key: 'amount', type: 'number', format: 'money' },
      { key: 'balanceDue', type: 'number', format: 'money' },
   ] },
]

// ###########
// # HELPERS #
// ###########

function chip(path: string, marks: Omit<InlineRun, 'text' | 'field'> = {}): InlineRun {
   return { ...marks, text: FIELD_CHIP_TEXT, field: path }
}

function plain(text: string): InlineContent {
   return [{ text }]
}

function paragraph(id: string, richText: InlineContent, extra: Partial<BlockNode> = {}): BlockNode {
   return { kind: 'block', id, type: 'p', richText, ...extra }
}

// ############
// # DOCUMENT #
// ############

/** The invoice in one language, the long sample active. */
export function buildInvoiceDocument(language: InvoiceLanguage): TypstDocument {
   const label = LABELS[language]
   const flow: FlowNode[] = [
      {
         kind: 'grid', id: 'masthead', columns: [{ kind: 'fr', value: 1 }, { kind: 'fr', value: 1 }],
         cells: [
            { id: 'masthead-logo', body: [{ kind: 'block', id: 'logo', type: 'image', asset: PNG_KEY, imageHeight: 48, align: 'left' }] },
            { id: 'masthead-seller', body: [paragraph('seller', plain(label.seller), { align: 'right' })] },
         ],
      },
      { kind: 'title', id: 'title', richText: [{ text: `${label.title} ${label.number} ` }, chip('invoice.number')] },
      // Built unvalidated with a page alignment, the form the checked-in gate folders print; validation drops it
      // from a flow item, which then prints on its anchor's side.
      {
         kind: 'placed', id: 'overdue-stamp', align: 'top-right', dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 0 },
         body: [paragraph('overdue-text', [{ text: label.overdue, bold: true, color: RULE_RED }])],
         rules: visibility('showWhen', compare('invoice.status', 'equals', 'overdue'), 'overdue'),
      },
      {
         kind: 'grid', id: 'parties', columns: [{ kind: 'fr', value: 1 }, { kind: 'fr', value: 1 }], columnGap: { unit: 'em', value: 2 },
         cells: [
            { id: 'parties-client', body: [
               paragraph('bill-to', [{ text: label.billTo, bold: true }]),
               paragraph('client-name', [chip('client.name')]),
               paragraph('client-attention', [{ text: `${label.attention} ` }, chip('client.attention')], { rules: shownWhenPresent('client.attention') }),
               paragraph('client-street', [chip('client.street')]),
               paragraph('client-city', [chip('client.city'), { text: ', ' }, chip('client.country')]),
               paragraph('client-vat', [{ text: `${label.vat} ` }, chip('client.vatNumber')], { rules: shownWhenPresent('client.vatNumber') }),
            ] },
            { id: 'parties-details', body: [{
               kind: 'block', id: 'details', type: 'table',
               richRows: [
                  [plain(label.invoiceNumber), [chip('invoice.number')]],
                  [plain(label.issueDate), [chip('invoice.issueDate')]],
                  [plain(label.dueDate), [chip('invoice.dueDate')]],
                  [plain(label.purchaseOrder), [chip('invoice.purchaseOrder')]],
                  [plain(label.project), [chip('invoice.project')]],
               ],
               rowBindings: [{ row: 3, rules: shownWhenPresent('invoice.purchaseOrder') }],
               columnWidths: [CONTENT, CONTENT],
            }] },
         ],
      },
      {
         kind: 'block', id: 'items', type: 'table',
         richHeaders: [plain('#'), plain(label.description), plain(label.quantity), plain(label.unitPrice), plain(label.amount)],
         richRows: [[
            [chip('items[].#')],
            [chip('items[].description'), { text: '\n' }, chip('items[].detail', { italic: true })],
            [chip('items[].quantity')],
            [chip('items[].unitPrice')],
            [chip('items[].amount')],
         ]],
         rowBindings: [{
            row: 0, repeat: 'items',
            rules: { styles: [styleRule(compare('items[].amount', 'greaterOrEqual', 1000), { bold: true }, 'large-amount')] },
         }],
         columnAlign: ['right', 'left', 'right', 'right', 'right'],
         columnWidths: [CONTENT, REST, CONTENT, CONTENT, CONTENT],
      },
      {
         kind: 'block', id: 'totals', type: 'table', align: 'right',
         richRows: [
            [plain(label.subtotal), [chip('subtotal')]],
            [plain(label.discount), [{ text: MINUS_SIGN }, chip('discount')]],
            [[{ text: `${label.vat} ` }, chip('taxes[].rate')], [chip('taxes[].amount')]],
            [[{ text: label.total, bold: true }], [chip('total', { bold: true })]],
            [[{ text: `${label.paidOn} ` }, chip('payment.date')], [{ text: MINUS_SIGN }, chip('payment.amount')]],
            [plain(label.balanceDue), [chip('payment.balanceDue')]],
         ],
         rowBindings: [
            { row: 1, rules: visibility('showWhen', compare('discount', 'greater', 0), 'has-discount') },
            { row: 2, repeat: 'taxes', rules: visibility('hideWhen', compare('taxes[].amount', 'equals', 0), 'zero-vat') },
            { row: 3, rules: { styles: [styleRule(compare('invoice.status', 'oneOf', ['overdue', 'disputed']), { color: RULE_RED, bold: true }, 'late')] } },
            { row: 4, rowCount: 2, rules: shownWhenPresent('payment') },
         ],
         columnAlign: ['left', 'right'],
         columnWidths: [CONTENT, CONTENT],
      },
      paragraph('due-by', [{ text: label.dueBy }, chip('invoice.dueDate'), { text: '.' }], {
         rules: visibility('showWhen', compare('payment', 'absent'), 'unpaid'),
      }),
      paragraph('reverse-charge', plain(label.reverseCharge), {
         rules: visibility('showWhen', allOf(
            compare('client.vatNumber', 'present'),
            compare('client.countryCode', 'notEquals', 'FR'),
            compare('client.isEU', 'isTrue'),
         ), 'reverse-charge'),
      }),
      {
         kind: 'block', id: 'paid-stamp', type: 'callout', style: 'valid', rules: shownWhenPresent('payment'),
         richText: [{ text: label.paid, bold: true }, { text: ' ' }, chip('payment.date')],
      },
      paragraph('terms', plain(label.terms)),
      paragraph('thanks', plain(label.thanks)),
   ]
   return {
      styles:  { base: 'plain', text: { lang: language, sizePt: 10 } },
      masters: [{
         id: 'invoice-master', name: 'Invoice', paper: 'a4', margins: { top: 24, right: 18, bottom: 28, left: 18 },
         footer: [
            paragraph('footer-legal', [{ text: `${label.legal}\n${label.bank}` }]),
            { kind: 'pageNumber', id: 'footer-page', style: 'pageOf' },
         ],
         items: [],
         following: {
            header: [paragraph('running-header', [{ text: `${label.title} ` }, chip('invoice.number'), { text: `, ${label.continued}` }])],
         },
         first: {
            items: [{
               kind: 'placed', id: 'draft-watermark', align: 'center', dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 0 },
               layer: 'background', rotation: -30,
               body: [paragraph('draft-text', [{ text: label.draft, bold: true, color: WATERMARK_GREY }])],
               rules: visibility('showWhen', compare('invoice.status', 'equals', 'draft'), 'draft'),
            }],
         },
      }],
      flow,
      assets:  { [PNG_KEY]: { src: PNG_DATA_URL, widthPx: 1, heightPx: 1 } },
      press: {
         fields:  INVOICE_FIELDS,
         samples: [
            { id: 'short', name: 'short', json: SHORT_SAMPLE_JSON },
            { id: 'long', name: 'long', json: LONG_SAMPLE_JSON },
         ],
         activeSample: 'long',
      },
   }
}

/** The envelope the invoice is exported under: its title, the light theme, and the page words of its language. */
export function invoiceEnvelope(language: InvoiceLanguage): TypstEnvelope {
   return { title: LABELS[language].title, docTheme: 'light', docAccent: '#2dcea8', pageWords: typstPageWords(language, 'en') }
}
