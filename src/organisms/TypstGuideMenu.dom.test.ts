// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../contexts/LangContext'
import { LengthUnitContext } from '../contexts/LengthUnitContext'
import { TypstEditingProvider, type TypstEditing, type TypstGuideRef } from '../contexts/TypstEditingContext'
import { TypstGuideMenu } from './TypstGuideMenu'
import type { Lang } from '../lib/i18n'
import type { LengthUnit } from '../lib/lengthUnits'
import type { OperationResult, PageMaster, TypstDocument } from '../lib/typst/model/types'

// The right-click menu of the vertical guide at 115 mm on the template "Letterhead".

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root
let latestDocument: TypstDocument
let commits: string[]
let selected: TypstGuideRef | null
let focused: string | null
let closed: number

function letterhead(extra: Partial<PageMaster> = {}): TypstDocument {
   return {
      styles:  { base: 'plain' },
      masters: [{
         id: 'letterhead', name: 'Letterhead', paper: 'a4', margins: { top: 42, right: 20, bottom: 24, left: 20 }, items: [],
         guides: [{ id: 'totals', axis: 'vertical', at: { unit: 'mm', value: 115 } }], ...extra,
      }],
      flow:    [],
      assets:  {},
   }
}

function render(document: TypstDocument, lang: Lang = 'en', unit: LengthUnit = 'mm'): void {
   latestDocument = document
   const editing = {
      document,
      commit: (undoKind: string, operation: (current: TypstDocument) => OperationResult) => {
         const result = operation(latestDocument)
         if (result.document !== latestDocument) {
            commits.push(undoKind)
            latestDocument = result.document
         }
         return result.touched
      },
      selectGuide:     (guide: TypstGuideRef | null) => { selected = guide },
      focusGuideField: (guideId: string | null) => { focused = guideId },
   } as unknown as TypstEditing
   const menu = createElement(TypstGuideMenu, { request: { guide: { masterId: 'letterhead', guideId: 'totals' }, x: 200, y: 200 }, onClose: () => { closed += 1 } })
   const tree = createElement(LengthUnitContext.Provider, { value: { unit, setUnit: () => {} } }, createElement(TypstEditingProvider, { value: editing, children: menu }))
   act(() => root.render(createElement(LangProvider, { lang, setLang: () => {}, children: tree })))
}

function item(label: string): HTMLButtonElement | undefined {
   return Array.from(document.body.querySelectorAll<HTMLButtonElement>('button')).find(button => button.textContent?.startsWith(label))
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
   commits = []
   selected = null
   focused = null
   closed = 0
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   document.body.innerHTML = ''
})

describe('a guide menu', () => {
   it('is titled with the guide and its position in the unit, and offers no Clear guides', () => {
      render(letterhead())
      expect(document.body.textContent).toContain('Vertical guide, 115 mm')
      expect(item('Clear guides')).toBeUndefined()
      render(letterhead(), 'fr', 'in')
      expect(document.body.textContent).toContain('Repère vertical, 4,53 po')
   })

   it('opens the guide field on Edit position', () => {
      render(letterhead())
      act(() => { item('Edit position')?.click() })
      expect(selected).toEqual({ masterId: 'letterhead', guideId: 'totals' })
      expect(focused).toBe('totals')
      expect(closed).toBe(1)
   })

   it('deletes the guide in one step', () => {
      render(letterhead())
      expect(item('Delete guide')?.textContent).toContain('Delete')
      act(() => { item('Delete guide')?.click() })
      expect(commits).toEqual(['typst-master:letterhead:guides'])
      expect(latestDocument.masters[0].guides).toBeUndefined()
   })

   it('locks and unlocks the template guides, Delete greyed while locked', () => {
      render(letterhead())
      act(() => { item('Lock guides')?.click() })
      expect(commits).toEqual(['typst-master:letterhead:guidesLocked'])
      expect(latestDocument.masters[0].guidesLocked).toBe(true)
      render(latestDocument)
      expect(item('Delete guide')?.getAttribute('aria-disabled')).toBe('true')
      act(() => { item('Lock guides')?.click() })
      expect(latestDocument.masters[0].guidesLocked).toBeUndefined()
   })
})
