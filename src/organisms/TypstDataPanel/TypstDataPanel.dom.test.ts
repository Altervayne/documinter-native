// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../../contexts/LangContext'
import { SampleWindowProvider } from '../../contexts/SampleWindowContext'
import { ToastProvider } from '../../contexts/ToastContext'
import { TypstEditingProvider, type TypstEditing } from '../../contexts/TypstEditingContext'
import { blankTypstDocument } from '../../lib/typst/model/blank'
import { sequentialIds } from '../../lib/typst/model/fixtures'
import { removeField } from '../../lib/typst/model/pressFieldOperations'
import { addSeededField } from '../../lib/typst/model/pressFieldSeeding'
import { buildColorsDocument } from '../../lib/typst/pressGate/colorsDocument'
import { TypstDataPanel } from './index'
import type { TypstDocument } from '../../lib/typst/model/types'

// The Data panel over a stand-in editing seam that never commits: what it shows for the document it is given.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root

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

function mount(typstDocument: TypstDocument): void {
   const editing = { document: typstDocument, commit: () => [], applyView: () => {}, reveal: () => {} } as unknown as TypstEditing
   const panel = createElement(TypstEditingProvider, { value: editing, children: createElement(SampleWindowProvider, { children: createElement(TypstDataPanel) }) })
   act(() => root.render(createElement(LangProvider, { lang: 'en', setLang: () => {}, children: createElement(ToastProvider, { children: panel }) })))
}

describe('TypstDataPanel', () => {
   it('shows the empty state again once the last field is deleted, the sample kept under it', () => {
      const options = { today: '2026-10-11', firstSample: { id: 'sample-1', name: 'Kept sample' }, language: 'en' }
      const blank = blankTypstDocument({ masterName: 'Page', newId: sequentialIds('n') })
      const withField = addSeededField(blank, null, 0, { key: 'field', type: 'string' }, options).document
      mount(removeField(withField, 'field').document)
      expect(container.textContent).toContain('No data fields yet.')
      expect(container.textContent).toContain('Kept sample')
   })

   it('shows a Color field with its swatch and hex, an Image field by its file name, and offers both types', () => {
      const sheet = buildColorsDocument()
      const press = sheet.press!
      mount({
         ...sheet,
         press: {
            ...press,
            fields: [...press.fields, { key: 'logo', type: 'image' }],
            samples: press.samples.map((sample, index) => (index === 0 ? { ...sample, json: sample.json.replace('{', '{"logo": "samples/acme-logo.png", ') } : sample)),
         },
      })
      const row = (path: string): HTMLElement => container.querySelector(`[data-field-row="${path}"]`) as HTMLElement
      expect(row('sheet.accent').title).toBe('Color')
      expect(row('sheet.accent').querySelector('[data-swatch]')?.getAttribute('data-swatch')).toBe('#1c71d8')
      expect(row('sheet.accent').textContent).toContain('#1c71d8')
      expect(row('brands[].tint').querySelector('[data-swatch]')?.getAttribute('data-swatch')).toBe('#2f6b4f1f')
      expect(row('logo').title).toBe('Image')
      expect(row('logo').textContent).toContain('acme-logo.png')
      expect(row('logo').textContent).not.toContain('samples/')
      expect(row('logo').querySelector('[data-swatch]')).toBeNull()
      act(() => row('logo').click())
      const types = [...container.querySelectorAll('[role="radiogroup"][aria-label="Type"] [role="radio"]')].map(option => option.textContent)
      expect(types).toEqual(['String', 'Number', 'Date', 'Boolean', 'Color', 'Image', 'Object', 'Array'])
   })
})
