/*
 * The payment reminder of the rules pass test, built by hand as a model (no UI): the amount chip turns bold red
 * from the second reminder, the collection warning prints on a third reminder or a second one over 5,000, and
 * two ranges of text inside the paragraphs carry rules of their own: the words naming the invoice leave the
 * sentence when the data has no invoice number, and the delay turns bold on a third reminder.
 */

// -- Utils Imports --
import { FIELD_CHIP_TEXT } from '../../inline'
import { anyOf, compare, styleRule, visibility } from '../model/fixtures'
import { typstPageWords } from '../pageWords'

// -- Type Imports --
import type { InlineRun } from '../../../types'
import type { TypstEnvelope } from '../emitDocument'
import type { DataField, TypstDocument } from '../model/types'

export const REMINDER_RED = '#b3261e'

export const REMINDER_SAMPLE_JSON = `{
  "reminder": { "level": 2, "date": "2026-10-20" },
  "invoice": { "number": "2026-0142", "dueDate": "2026-10-14" },
  "balanceDue": 19890
}
`

const REMINDER_FIELDS: DataField[] = [
   { key: 'reminder', type: 'object', fields: [
      { key: 'level', type: 'number' },
      { key: 'date', type: 'date' },
   ] },
   { key: 'invoice', type: 'object', fields: [
      { key: 'number', type: 'string' },
      { key: 'dueDate', type: 'date' },
   ] },
   { key: 'balanceDue', type: 'number', format: 'money', currency: 'EUR' },
]

function chip(path: string, extra: Partial<InlineRun> = {}): InlineRun {
   return { ...extra, text: FIELD_CHIP_TEXT, field: path }
}

/** The reminder, in English, its sample active. */
export function buildReminderDocument(): TypstDocument {
   const escalated = compare('reminder.level', 'greaterOrEqual', 2)
   return {
      styles:  { base: 'plain', text: { lang: 'en', sizePt: 10 } },
      masters: [{ id: 'reminder-master', name: 'Letter', paper: 'a4', margins: { top: 30, right: 25, bottom: 30, left: 25 }, items: [] }],
      flow: [
         { kind: 'title', id: 'title', richText: [{ text: 'Payment reminder' }] },
         {
            kind: 'block', id: 'amount', type: 'p',
            richText: [
               { text: 'The amount of ' },
               chip('balanceDue', { rules: { styles: [styleRule(escalated, { bold: true, color: REMINDER_RED }, 'escalated')] } }),
               { text: ' on invoice ', range: 'invoice-words' },
               chip('invoice.number', { range: 'invoice-words' }),
               { text: ' remains unpaid.' },
            ],
            ranges: [{ id: 'invoice-words', rules: visibility('hideWhen', compare('invoice.number', 'absent'), 'no-invoice-number') }],
         },
         {
            kind: 'block', id: 'warning', type: 'p',
            richText: [
               { text: 'Without payment within ' },
               { text: '8 days', range: 'delay' },
               { text: ', we will refer the matter to our collection agency.' },
            ],
            ranges: [{ id: 'delay', rules: { styles: [styleRule(compare('reminder.level', 'greaterOrEqual', 3), { bold: true }, 'final-notice')] } }],
            rules:  visibility('showWhen', anyOf(
               compare('reminder.level', 'greaterOrEqual', 3),
               { join: 'all', comparisons: [escalated, compare('balanceDue', 'greater', 5000)] },
            ), 'collection-warning'),
         },
         { kind: 'block', id: 'closing', type: 'p', richText: [{ text: 'Reminder of ' }, chip('reminder.date'), { text: '.' }] },
      ],
      assets:  {},
      press: {
         fields:       REMINDER_FIELDS,
         samples:      [{ id: 'reminder', name: 'reminder', json: REMINDER_SAMPLE_JSON }],
         activeSample: 'reminder',
      },
   }
}

export function reminderEnvelope(): TypstEnvelope {
   return { title: 'Reminder', docTheme: 'light', docAccent: '#2dcea8', pageWords: typstPageWords('en', 'en') }
}
