// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { FieldChipProvider, useFieldChips, type FieldChipSupport } from './FieldChipContext'
import { LangProvider } from './LangContext'
import { TypstEditingProvider, type TypstEditing } from './TypstEditingContext'
import type { Lang } from '../lib/i18n'
import type { TypstDocument } from '../lib/typst/model/types'

// How a chip shows: a path the Press declares keeps the data field title, one it does not is marked unknown.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root
let support: FieldChipSupport | null

function Probe() {
   const chips = useFieldChips()
   useEffect(() => { support = chips })
   return null
}

function render(lang: Lang = 'en'): void {
   const document: TypstDocument = {
      styles: { base: 'plain' }, masters: [], flow: [], assets: {},
      press: {
         fields: [
            { key: 'customer', type: 'object', fields: [{ key: 'name', type: 'string' }] },
            { key: 'lines', type: 'array', fields: [{ key: 'qty', type: 'number' }] },
         ],
         samples: [],
      },
   }
   const editing = { document, commit: () => [] } as unknown as TypstEditing
   act(() => root.render(createElement(LangProvider, {
      lang, setLang: () => {},
      children: createElement(TypstEditingProvider, { value: editing, children: createElement(FieldChipProvider, { children: createElement(Probe) }) }),
   })))
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
   support = null
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
})

describe('the chip of an undeclared path', () => {
   it('is marked unknown with the title "Unknown field", ahead of the rules it carries', () => {
      render()
      const view = support!.chipView('customer.age')
      expect(view.isUnknown).toBe(true)
      expect(view.title).toBe('Unknown field')
      expect(view.prefix + view.name).toBe('customer.age')
   })

   it('leaves a declared path, an item field and a row number as ordinary chips', () => {
      render()
      for (const path of ['customer.name', 'lines[].qty', 'lines[].#']) {
         const view = support!.chipView(path)
         expect(view.isUnknown, path).toBeUndefined()
         expect(view.title, path).toContain('Data field:')
      }
   })

   it('says it in French', () => {
      render('fr')
      expect(support!.chipView('nowhere').title).toBe('Champ inconnu')
   })
})
