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
})
