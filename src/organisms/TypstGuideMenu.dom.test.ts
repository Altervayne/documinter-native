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

function letterhead(extra: Partial<PageMaster> = {}, document: Partial<TypstDocument> = {}): TypstDocument {
   return {
      styles:  { base: 'plain' },
      masters: [{
         id: 'letterhead', name: 'Letterhead', paper: 'a4', margins: { top: 42, right: 20, bottom: 24, left: 20 }, items: [],
         guides: [{ id: 'totals', axis: 'vertical', at: { unit: 'mm', value: 115 } }], ...extra,
      }],
      flow:    [],
      assets:  {},
      ...document,
   }
}

const COLUMNS = { id: 'columns', name: 'Columns', color: '#be185d' }
const LETTER_HEAD = { id: 'head', name: 'Letter head', color: '#c2410c', locked: true }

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

   it('names the category with its chip under the title: Uncategorized, or the category of the guide', () => {
      render(letterhead())
      expect(document.body.querySelector('[data-menu-subtitle]')?.textContent).toBe('Uncategorized')
      expect(document.body.querySelector('[data-menu-subtitle] [data-guide-chip]')?.getAttribute('style')).toContain('rgb(29, 78, 216)')
      render(letterhead({ guides: [{ id: 'totals', axis: 'vertical', at: { unit: 'mm', value: 115 }, category: 'columns' }] }, { guideCategories: [COLUMNS] }))
      expect(document.body.querySelector('[data-menu-subtitle]')?.textContent).toBe('Columns')
      expect(document.body.querySelector('[data-menu-subtitle] [data-guide-chip]')?.getAttribute('style')).toContain('rgb(190, 24, 93)')
   })

   it('titles a percent guide as typed', () => {
      render(letterhead({ guides: [{ id: 'totals', axis: 'vertical', at: { unit: 'percent', value: 75 } }] }))
      expect(document.body.textContent).toContain('Vertical guide, 75 %')
   })

   it('locks and unlocks the guide category, Delete greyed while locked', () => {
      render(letterhead())
      act(() => { item('Lock category')?.click() })
      expect(commits).toEqual(['typst-guide-category::locked'])
      expect(latestDocument.uncategorizedGuides).toEqual({ locked: true })
      render(latestDocument)
      expect(item('Delete guide')?.getAttribute('aria-disabled')).toBe('true')
      expect(item('Category')?.getAttribute('aria-disabled')).toBe('true')
      act(() => { item('Lock category')?.click() })
      expect(latestDocument.uncategorizedGuides).toBeUndefined()
   })

   it('locks the category of the guide, not Uncategorized', () => {
      render(letterhead({ guides: [{ id: 'totals', axis: 'vertical', at: { unit: 'mm', value: 115 }, category: 'columns' }] }, { guideCategories: [COLUMNS] }))
      act(() => { item('Lock category')?.click() })
      expect(commits).toEqual(['typst-guide-category:columns:locked'])
      expect(latestDocument.guideCategories?.[0].locked).toBe(true)
      expect(latestDocument.uncategorizedGuides).toBeUndefined()
   })

   it('moves the guide to another category from the Category submenu, in one step, its own color kept', () => {
      const guide = { id: 'totals', axis: 'vertical' as const, at: { unit: 'mm' as const, value: 115 }, color: '#0e7490' }
      render(letterhead({ guides: [guide] }, { guideCategories: [COLUMNS, LETTER_HEAD] }))
      act(() => { item('Category')?.click() })
      const rows = [...document.body.querySelectorAll<HTMLElement>('[role="menu"]')].at(-1)?.querySelectorAll('button')
      const labels = [...(rows ?? [])].map(row => row.textContent)
      expect(labels).toEqual(['Columns', 'Letter head', 'Uncategorized'])
      // The current category is checked; a locked one takes no guide.
      expect(rows?.[2].querySelector('svg.lucide-check')).not.toBeNull()
      expect(rows?.[1].getAttribute('aria-disabled')).toBe('true')
      act(() => { rows?.[0].click() })
      expect(commits).toEqual(['typst-master:letterhead:guides'])
      expect(latestDocument.masters[0].guides).toEqual([{ ...guide, category: 'columns' }])
      expect(closed).toBe(1)
   })
})
