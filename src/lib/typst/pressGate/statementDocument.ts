/*
 * The statement of account of the rules pass test, built by hand as a model (no UI): a client's open invoices in
 * one table repeated over them. A disputed invoice prints its whole row in grey italic; an invoice due before the
 * statement date prints its due date in red bold, the cell's rule beating the row's where both set a color. The
 * data carries the reference date: nothing depends on the day the document is compiled.
 */

// -- Utils Imports --
import { FIELD_CHIP_TEXT } from '../../inline'
import { compare, styleRule } from '../model/fixtures'
import { typstPageWords } from '../pageWords'

// -- Type Imports --
import type { InlineRun } from '../../../types'
import type { TypstEnvelope } from '../emitDocument'
import type { DataField, TrackSize, TypstDocument } from '../model/types'

/** The colors of the statement's rules: an overdue red and a disputed grey. */
export const STATEMENT_RED = '#b3261e'
export const STATEMENT_GREY = '#6b6b6b'

/** A column as wide as its content. */
const CONTENT: TrackSize = { kind: 'auto' }

/** The statement's own sample. The last invoice's due date is not a date: it prints nothing and matches no
 *  rule. */
export const STATEMENT_SAMPLE_JSON = `{
  "statement": { "number": "S-2026-10", "date": "2026-10-15" },
  "client": { "name": "Domaine des Aubiers" },
  "invoices": [
    { "number": "2026-0118", "dueDate": "2026-09-19", "amount": 1240, "status": "open" },
    { "number": "2026-0131", "dueDate": "2026-10-02", "amount": 860, "status": "disputed" },
    { "number": "2026-0142", "dueDate": "2026-10-14T23:59:00Z", "amount": 19890, "status": "open" },
    { "number": "2026-0150", "dueDate": "2026-10-15", "amount": 410, "status": "open" },
    { "number": "2026-0157", "dueDate": "2026-10-31", "amount": 1449.1, "status": "open" },
    { "number": "2026-0161", "dueDate": "15/11/2026", "amount": 300, "status": "open" }
  ],
  "balance": 24149.1
}
`

const STATEMENT_FIELDS: DataField[] = [
   { key: 'statement', type: 'object', fields: [
      { key: 'number', type: 'string' },
      { key: 'date', type: 'date' },
   ] },
   { key: 'client', type: 'object', fields: [{ key: 'name', type: 'string' }] },
   { key: 'invoices', type: 'array', itemType: 'object', fields: [
      { key: 'number', type: 'string' },
      { key: 'dueDate', type: 'date' },
      { key: 'amount', type: 'number', format: 'money', currency: 'EUR' },
      { key: 'status', type: 'string' },
   ] },
   { key: 'balance', type: 'number', format: 'money', currency: 'EUR' },
]

function chip(path: string): InlineRun {
   return { text: FIELD_CHIP_TEXT, field: path }
}

/** The statement, in English, its sample active. */
export function buildStatementDocument(): TypstDocument {
   return {
      styles:  { base: 'plain', text: { lang: 'en', sizePt: 10 } },
      masters: [{ id: 'statement-master', name: 'Statement', paper: 'a4', margins: { top: 24, right: 18, bottom: 24, left: 18 }, items: [] }],
      flow: [
         { kind: 'title', id: 'title', richText: [{ text: 'Statement ' }, chip('statement.number'), { text: ', ' }, chip('statement.date')] },
         { kind: 'block', id: 'client', type: 'p', richText: [chip('client.name')] },
         {
            kind: 'block', id: 'invoices', type: 'table',
            richHeaders: [[{ text: 'Invoice' }], [{ text: 'Due date' }], [{ text: 'Amount' }]],
            richRows: [[[chip('invoices[].number')], [chip('invoices[].dueDate')], [chip('invoices[].amount')]]],
            rowBindings: [{
               row: 0, repeat: 'invoices',
               rules: { styles: [styleRule(compare('invoices[].status', 'equals', 'disputed'), { italic: true, color: STATEMENT_GREY }, 'disputed')] },
            }],
            cellRules: [{
               row: 0, column: 1,
               rules: { styles: [styleRule(compare('invoices[].dueDate', 'before', { field: 'statement.date' }), { color: STATEMENT_RED, bold: true }, 'overdue')] },
            }],
            columnAlign: ['left', 'left', 'right'],
            columnWidths: [CONTENT, CONTENT, CONTENT],
         },
         { kind: 'block', id: 'balance', type: 'p', richText: [{ text: 'Balance ' }, chip('balance')] },
      ],
      assets:  {},
      press: {
         fields:       STATEMENT_FIELDS,
         samples:      [{ id: 'statement', name: 'statement', json: STATEMENT_SAMPLE_JSON }],
         activeSample: 'statement',
      },
   }
}

export function statementEnvelope(): TypstEnvelope {
   return { title: 'Statement', docTheme: 'light', docAccent: '#2dcea8', pageWords: typstPageWords('en', 'en') }
}
