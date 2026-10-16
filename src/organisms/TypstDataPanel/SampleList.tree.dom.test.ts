// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../../contexts/LangContext'
import { SampleWindowProvider } from '../../contexts/SampleWindowContext'
import { ToastProvider } from '../../contexts/ToastContext'
import { TypstEditingProvider, type TypstEditing } from '../../contexts/TypstEditingContext'
import { type Lang } from '../../lib/i18n'
import { buildTreeInvoiceDocument } from '../../lib/typst/pressGate/invoiceTreeDocument'
import { TypstDataPanel } from './index'
import type { TypstDocument } from '../../lib/typst/model/types'

// The Data panel's list of samples for a document with a tree: each sample's count says its levels, and the amber tag
// counts its warnings (items past four levels, a total that is not its sub-items' sum).

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root

function show(document: TypstDocument, lang: Lang = 'en'): void {
   const editing = { document, commit: () => [], applyView: () => {}, reveal: () => {} } as unknown as TypstEditing
   act(() => root.render(createElement(LangProvider, {
      lang, setLang: () => {},
      children: createElement(ToastProvider, {
         children: createElement(TypstEditingProvider, { value: editing, children: createElement(SampleWindowProvider, { children: createElement(TypstDataPanel) }) }),
      }),
   })))
}

function sampleRow(name: string): HTMLElement {
   const found = Array.from(container.querySelectorAll<HTMLElement>('[role="button"]')).find(candidate => candidate.textContent?.includes(name))
   if (found === undefined) throw new Error(`no sample ${name}`)
   return found
}

function withTotal(document: TypstDocument, sampleId: string, change: (lines: { label: string; total: number }[]) => void): TypstDocument {
   const press = document.press!
   return {
      ...document,
      press: {
         ...press,
         samples: press.samples.map(sample => {
            if (sample.id !== sampleId) return sample
            const data = JSON.parse(sample.json)
            change(data.lines)
            return { ...sample, json: JSON.stringify(data) }
         }),
      },
   }
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   document.body.innerHTML = ''
})

describe('the Data panel\'s sample list over a tree', () => {
   it('counts each sample\'s items and levels', () => {
      show(buildTreeInvoiceDocument())
      expect(sampleRow('March invoice').textContent).toContain('18 items, 3 levels')
      expect(sampleRow('Deep scope').textContent).toMatch(/\d+ items, 8 levels/)
   })

   it('tags the warnings of a sample, and none on a sound one', () => {
      show(buildTreeInvoiceDocument())
      expect(sampleRow('March invoice').querySelector('[data-sample-warnings]')).toBeNull()
      expect(sampleRow('Deep scope').querySelector('[data-sample-warnings]')?.textContent).toBe('1 warning')
      expect(sampleRow('Full order').querySelector('[data-sample-warnings]')).toBeNull()
   })

   it('counts a total that does not add up with the deep warning', () => {
      show(withTotal(buildTreeInvoiceDocument(), 'march-invoice', lines => { lines[0].total = 1 }))
      expect(sampleRow('March invoice').querySelector('[data-sample-warnings]')?.textContent).toBe('1 warning')
      show(withTotal(buildTreeInvoiceDocument(), 'deep-scope', lines => { lines[0].total = 1 }))
      expect(sampleRow('Deep scope').querySelector('[data-sample-warnings]')?.textContent).toBe('2 warnings')
   })

   it('says it in French', () => {
      show(buildTreeInvoiceDocument(), 'fr')
      expect(sampleRow('March invoice').textContent).toContain('18 éléments, 3 niveaux')
      expect(sampleRow('Deep scope').querySelector('[data-sample-warnings]')?.textContent).toBe('1 avertissement')
   })

   it('keeps a plain count for a flat array', () => {
      const document = buildTreeInvoiceDocument()
      const flat: TypstDocument = {
         ...document,
         press: {
            ...document.press!,
            samples: document.press!.samples.map(sample => {
               const data = JSON.parse(sample.json)
               data.lines = data.lines.map((line: { sub_lines?: unknown }) => ({ ...line, sub_lines: [] }))
               return { ...sample, json: JSON.stringify(data) }
            }),
         },
      }
      show(flat)
      expect(sampleRow('March invoice').textContent).toContain('4 items')
      expect(sampleRow('March invoice').textContent).not.toContain('levels')
   })
})
