// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../../contexts/LangContext'
import { translations, type T } from '../../lib/i18n'
import { leaf } from '../../lib/typst/emitTestDocuments'
import { DocumentPane } from './DocumentPane'
import { effectOf, withPlaces } from './reviewWords'

import type { ReviewEntry, ReviewRow, ReviewSnapshot, SchemaReview } from '../../lib/schemaReview'

// What a change takes away stands out from what is harmless.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root

function row(key: string, more: Partial<ReviewRow> = {}): ReviewRow {
   const field = { path: key, field: { key, type: 'string', schemaFieldId: key } }
   return {
      change: { fieldId: key, kind: 'retyped', before: field, after: { ...field, field: { ...field.field, type: 'number' } } }, mine: field,
      verdict: 'applies', answer: 'schema', uses: [], places: [], follows: [], takesAway: [], takenIn: [],
      samples: { kept: 1, cleared: 0, shortened: 0 }, lost: { chip: [], property: [], repeat: [], nested: [], rule: [] }, ...more,
   } as unknown as ReviewRow
}

function show(rows: ReviewRow[]): void {
   const entry = {
      key: 'one', kind: 'document', id: 'one', tabKey: null, title: 'One', version: 2, hasEdits: false, state: 'look', rows, signature: '', canUpdate: true,
      isStuck: false, differences: 0, problem: null, updatedAt: null, hasCopy: false, isUnsaved: false, restoreProblem: null,
   } as ReviewEntry
   const shown = { schema: { name: 'Invoice', version: 3 }, entries: [entry], isBusy: false } as unknown as ReviewSnapshot
   const pane = createElement(DocumentPane, { entry, shown, review: {} as SchemaReview, onSelect: () => {}, onGoTo: () => {}, onBack: () => {} })
   act(() => root.render(createElement(LangProvider, { lang: 'en', setLang: () => {}, children: pane })))
}

const cleared = { kept: 0, cleared: 2, shortened: 0 }

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
})

describe('the changes of a document', () => {
   it('draw in yellow the one that takes something away', () => {
      show([row('harmless'), row('losing', { samples: cleared })])
      const [harmless, losing] = [...container.querySelectorAll('[data-change-row]')]
      expect(harmless.querySelector('.text-yellow')).toBeNull()
      expect(losing.querySelector('.text-yellow')?.textContent).toContain('emptied')
   })

   it('draw in yellow what an answer takes, and only while it is the answer', () => {
      const hint = (): Element => container.querySelector('[data-decision]')!.lastElementChild!
      show([row('asked', { verdict: 'question', samples: cleared })])
      expect(hint().classList.contains('text-yellow')).toBe(true)
      show([row('asked', { verdict: 'question', answer: 'mine', samples: cleared })])
      expect(hint().classList.contains('text-yellow')).toBe(false)
      show([row('asked', { verdict: 'question' })])
      expect(hint().classList.contains('text-yellow')).toBe(false)
   })
})

describe('a place name cut short', () => {
   const long = leaf('p', 'p', { richText: [{ text: 'The invoice is due within thirty days' }] })
   const short = leaf('q', 'p', { richText: [{ text: 'Thank you' }] })

   it.each([translations.en as T, translations.fr as T])('ends its sentence without a period', t => {
      for (const words of [t.schemaReviewStillPrintedOne, t.schemaReviewStillPrintedTemplateOne]) {
         expect(withPlaces([long], words, words, t)).toMatch(/The invoice is due.*\w\u2026$/)
         expect(withPlaces([short], words, words, t)).toMatch(/Thank you\.$/)
      }
      const effect = (place: typeof long) => effectOf(row('total', { places: [place], follows: [place] }), { kind: 'document' } as ReviewEntry, t)
      expect(effect(long)).toMatch(/\u2026 \S/)
      expect(effect(short)).toContain('Thank you. ')
   })

   it('ends each line under a field that is removed all the same', () => {
      const takesAway = [long, short].map(place => ({ kind: 'chip', places: [place], count: 1 }))
      show([row('total', { verdict: 'kept', reason: 'stillUsed', takesAway } as unknown as Partial<ReviewRow>)])
      expect(container.textContent).toContain('Thank you.')
      expect(container.textContent).not.toContain('\u2026.')
   })
})
