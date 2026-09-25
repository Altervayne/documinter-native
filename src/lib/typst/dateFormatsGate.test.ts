import { describe, it, expect } from 'vitest'

import { FIELD_CHIP_TEXT } from '../inline'
import { typstDocumentSource } from './emitDocument'
import { TEST_ENVELOPE } from './emitTestDocuments'
import { expectGolden, GATE_FOLDER } from './pressGate/goldenFolder'
import { formatFieldValue } from './model/pressFormat'
import type { PressLocale } from './model/pressFormat'
import type { DataField, TypstDocument } from './model/types'

// The date formats as a developer compiles them: a single .typ per language holding a date in each format, with
// its sample, written to a checked-in folder that the native suite compiles on the stock stand-in and reads back
// (typst_dates_gate_tests.rs). The long form is the default and its source is the one the other gates hold.

const DATES_FOLDER = new URL('dates/', GATE_FOLDER)

const FIELDS: DataField[] = [
   { key: 'issued', type: 'date' },
   { key: 'due', type: 'date', format: 'shortDate' },
   { key: 'later', type: 'date', format: 'shortDate' },
   { key: 'sent', type: 'date', format: 'isoDate' },
]

const SAMPLE = '{"issued": "2026-10-01", "due": "2026-02-01", "later": "2026-12-24", "sent": "2026-08-14T09:30:00Z"}'

/** What each line prints, per language: the chrome's formatting, which the native suite holds the page to. */
const EXPECTED_LINES: Record<PressLocale, string[]> = {
   en: ['Long: 1 October 2026', 'Short: 1 Feb 2026', 'Short: 24 Dec 2026', 'ISO: 2026-08-14'],
   fr: ['Long: 1er octobre 2026', 'Short: 1er f\u{E9}vr. 2026', 'Short: 24 d\u{E9}c. 2026', 'ISO: 2026-08-14'],
}

function line(id: string, label: string, path: string): TypstDocument['flow'][number] {
   return { kind: 'block', id, type: 'p', richText: [{ text: `${label}: ` }, { text: FIELD_CHIP_TEXT, field: path }] }
}

function datesDocument(locale: PressLocale): TypstDocument {
   return {
      styles:  { base: 'plain', text: { lang: locale } },
      masters: [{ id: 'master', name: 'Main', paper: 'a4', margins: { top: 20, right: 20, bottom: 20, left: 20 }, items: [] }],
      flow:    [line('issued', 'Long', 'issued'), line('due', 'Short', 'due'), line('later', 'Short', 'later'), line('sent', 'ISO', 'sent')],
      assets:  {},
      press:   { fields: FIELDS, samples: [{ id: 'dates', name: 'Dates', json: SAMPLE }], activeSample: 'dates' },
   }
}

describe('the date formats', () => {
   it('writes a single .typ per language, checked in for the native suite', () => {
      const encoder = new TextEncoder()
      expectGolden(DATES_FOLDER, new Map([
         ['en.typ', encoder.encode(typstDocumentSource(datesDocument('en'), TEST_ENVELOPE))],
         ['fr.typ', encoder.encode(typstDocumentSource(datesDocument('fr'), TEST_ENVELOPE))],
      ]))
   })

   it('formats each line in the chrome as the page prints it', () => {
      const sample = JSON.parse(SAMPLE) as Record<string, string>
      for (const locale of ['en', 'fr'] as const) {
         const printed = datesDocument(locale).flow.map((node, index) => {
            const field = FIELDS[index]
            const label = node.kind === 'block' ? node.richText?.[0].text ?? '' : ''
            return `${label}${formatFieldValue(field, sample[field.key], locale)}`
         })
         expect(printed).toEqual(EXPECTED_LINES[locale])
      }
   })
})
