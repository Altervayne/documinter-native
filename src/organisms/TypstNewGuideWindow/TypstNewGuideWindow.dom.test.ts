// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement, useEffect, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { TypstNewGuideWindow } from '.'
import { LangProvider } from '../../contexts/LangContext'
import { LengthUnitContext } from '../../contexts/LengthUnitContext'
import { TypstEditingProvider, type TypstEditing } from '../../contexts/TypstEditingContext'
import { useTypstEditingState, type TypstEditingState } from '../../hooks/useTypstEditingState'
import { flowDocument, testMaster } from '../../lib/typst/emitTestDocuments'
import { newGuideAtCenter, type NewGuideAsk } from '../../lib/typst/newGuideDefaults'
import { TYPST_GUIDE_CATEGORIES_UNDO_KIND, typstMasterUndoKind } from '../../lib/typst/model/undoKinds'
import type { Lang } from '../../lib/i18n'
import type { GuideCategory, OperationResult, PageGuide, PageMaster, TypstDocument } from '../../lib/typst/model/types'

// The New guide window over the tab's real editing state, with a stand-in seam that applies each commit and each view
// choice, records the document each commit started from, and holds the View menu's Show guides.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root
let commits: { kind: string; before: TypstDocument }[]
let views: number
let tab: TypstEditingState
let shown: { guides: boolean }
const scene: { document: TypstDocument; showGuides: boolean } = { document: flowDocument([]), showGuides: true }

const COLUMNS: GuideCategory = { id: 'columns', name: 'Columns', color: '#be185d' }
const LETTER_HEAD: GuideCategory = { id: 'head', name: 'Letter head', color: '#c2410c', locked: true }
const LETTER: PageMaster = testMaster({ id: 'letter', name: 'Letter' })

/** Runs an operation on the latest document and shows it; the document it started from, or null when it changed
 *  nothing. */
function applyOperation(operation: (current: TypstDocument) => OperationResult, show: (document: TypstDocument) => void): TypstDocument | null {
   const result = operation(scene.document)
   if (result.document === scene.document) return null
   const before = scene.document
   scene.document = result.document
   show(result.document)
   return before
}

function applyCommit(undoKind: string, operation: (current: TypstDocument) => OperationResult, show: (document: TypstDocument) => void): void {
   const before = applyOperation(operation, show)
   if (before !== null) commits.push({ kind: undoKind, before })
}

/** A view choice: applied like an edit, but counted apart from the commits. */
function applyViewChoice(operation: (current: TypstDocument) => OperationResult, show: (document: TypstDocument) => void): void {
   if (applyOperation(operation, show) !== null) views += 1
}

function Harness() {
   const [document, setDocument] = useState(scene.document)
   const [showGuides, setShowGuides] = useState(scene.showGuides)
   const state = useTypstEditingState('tab', document)
   useEffect(() => {
      tab = state
      shown = { guides: showGuides }
   })
   const editing = {
      ...state,
      document,
      commit:    (undoKind: string, operation: (current: TypstDocument) => OperationResult) => {
         applyCommit(undoKind, operation, setDocument)
         return []
      },
      applyView: (operation: (current: TypstDocument) => OperationResult) => applyViewChoice(operation, setDocument),
      showGuides,
      setShowGuides,
   } as unknown as TypstEditing
   return createElement(TypstEditingProvider, { value: editing, children: createElement(TypstNewGuideWindow) })
}

function render(lang: Lang = 'en'): void {
   const harness = createElement(LengthUnitContext.Provider, { value: { unit: 'mm', setUnit: () => {} } }, createElement(Harness))
   act(() => root.render(createElement(LangProvider, { lang, setLang: () => {}, children: harness })))
}

function open(ask: NewGuideAsk, lastCategory: string | null = null): void {
   act(() => tab.noteGuideCategory(lastCategory))
   act(() => tab.openNewGuide(ask))
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
   commits = []
   views = 0
   scene.showGuides = true
   scene.document = { ...flowDocument([], { masters: [LETTER] }), guideCategories: [COLUMNS, LETTER_HEAD] }
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   document.body.innerHTML = ''
})

// ###########
// # HELPERS #
// ###########

function guideWindow(): HTMLElement | null {
   return document.body.querySelector<HTMLElement>('[role="dialog"]')
}

function positionInput(): HTMLInputElement {
   return guideWindow()!.querySelector<HTMLInputElement>('.guide-position-field input')!
}

function combobox(label: string): HTMLButtonElement {
   return guideWindow()!.querySelector<HTMLButtonElement>(`[role="combobox"][aria-label="${label}"]`)!
}

function buttonNamed(label: string): HTMLButtonElement {
   return Array.from(guideWindow()!.querySelectorAll<HTMLButtonElement>('button')).find(button => button.textContent === label)!
}

function options(): HTMLElement[] {
   return Array.from(document.body.querySelectorAll<HTMLElement>('[role="option"]'))
}

function choose(label: string, option: string): void {
   act(() => combobox(label).click())
   act(() => options().find(candidate => candidate.textContent === option)!.click())
}

function typeInto(input: HTMLInputElement, text: string): void {
   const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
   act(() => {
      setter.call(input, text)
      input.dispatchEvent(new Event('input', { bubbles: true }))
   })
}

function help(): string {
   return guideWindow()!.querySelector('[data-new-guide-help]')!.textContent ?? ''
}

function guides(): readonly PageGuide[] {
   return scene.document.masters[0].guides ?? []
}

// ###########
// # TESTS   #
// ###########

describe('the New guide window', () => {
   it('opens from the View menu on a vertical guide at 50 % in Uncategorized, drawn dashed on the page', () => {
      render()
      open(newGuideAtCenter(null))
      expect(guideWindow()?.getAttribute('aria-label')).toBe('New guide')
      expect(positionInput().value).toBe('50')
      expect(combobox('Unit').textContent).toBe('%')
      expect(help()).toBe('50 % of the paper width: 105 mm from the left edge')
      expect(combobox('Category').textContent).toBe('Uncategorized')
      expect(guideWindow()!.querySelector('[data-new-guide-icon]')?.getAttribute('data-new-guide-icon')).toBe('vertical')
      expect(tab.newGuidePreview).toEqual({ masterId: 'letter', axis: 'vertical', mm: 105, color: '#1d4ed8' })
   })

   it('opens from a ruler on the pressed position in the unit, in the last category used', () => {
      render()
      open({ axis: 'vertical', at: { unit: 'mm', value: 71.5 }, masterId: 'letter' }, 'columns')
      expect(positionInput().value).toBe('71.5')
      expect(combobox('Unit').textContent).toBe('mm')
      expect(help()).toBe('71.5 mm from the left edge')
      expect(combobox('Category').textContent).toBe('Columns')
      expect(tab.newGuidePreview).toMatchObject({ mm: 71.5, color: '#be185d' })
   })

   it('turns the guide horizontal with the title icon and the help line, in French too', () => {
      render('fr')
      open(newGuideAtCenter(null))
      expect(help()).toBe('50 % de la largeur du papier : 105 mm depuis le bord gauche')
      act(() => Array.from(guideWindow()!.querySelectorAll<HTMLButtonElement>('[role="radio"]')).find(radio => radio.textContent === 'Horizontal')!.click())
      expect(help()).toBe('50 % de la hauteur du papier : 148,5 mm depuis le bord supérieur')
      expect(guideWindow()!.querySelector('[data-new-guide-icon]')?.getAttribute('data-new-guide-icon')).toBe('horizontal')
      expect(tab.newGuidePreview).toMatchObject({ axis: 'horizontal', mm: 148.5 })
   })

   it('offers % among the units, and moves the preview with the field', () => {
      render()
      open({ axis: 'vertical', at: { unit: 'mm', value: 40 }, masterId: 'letter' })
      act(() => combobox('Unit').click())
      expect(options().map(option => option.textContent)).toEqual(['mm', 'cm', 'in', 'pt', '%'])
      act(() => options().at(-1)!.click())
      expect(positionInput().value).toBe('19.0476')
      typeInto(positionInput(), '25')
      act(() => { positionInput().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })) })
      expect(tab.newGuidePreview?.mm).toBeCloseTo(52.5, 6)
   })

   it('shows locked categories disabled, with their lock, and New category... last', () => {
      render()
      open(newGuideAtCenter(null))
      act(() => combobox('Category').click())
      expect(options().map(option => option.textContent)).toEqual(['Columns', 'Letter head', 'Uncategorized', 'New category...'])
      const locked = options()[1]
      expect(locked.getAttribute('aria-disabled')).toBe('true')
      expect(locked.title).toBe('Locked: a locked category takes no new guide')
      expect(locked.querySelector('.lucide-lock')).not.toBeNull()
   })

   it('refuses an empty or taken name for a new category, with Add disabled', () => {
      render()
      open(newGuideAtCenter(null))
      choose('Category', 'New category...')
      const name = guideWindow()!.querySelector<HTMLInputElement>('input[aria-label="Category name"]')!
      expect(name.value).toBe('Category 2')
      expect(buttonNamed('Add guide').disabled).toBe(false)
      typeInto(name, '  ')
      expect(guideWindow()!.querySelector('[data-category-name-problem]')?.textContent).toBe('Name the category.')
      expect(buttonNamed('Add guide').disabled).toBe(true)
      typeInto(name, 'columns')
      expect(guideWindow()!.querySelector('[data-category-name-problem]')?.textContent).toBe('A category with this name already exists.')
      expect(buttonNamed('Add guide').disabled).toBe(true)
   })

   it('shows the Template row only when the document has more than one template', () => {
      render()
      open(newGuideAtCenter(null))
      expect(guideWindow()!.querySelector('[data-new-guide-template]')).toBeNull()
      act(() => root.unmount())
      root = createRoot(container)
      scene.document = { ...scene.document, masters: [LETTER, testMaster({ id: 'cover', name: 'Cover' })] }
      render()
      open(newGuideAtCenter('cover'))
      expect(combobox('Page template').textContent).toBe('Cover')
      expect(tab.newGuidePreview?.masterId).toBe('cover')
   })

   it('selects a guide already at that position and adds nothing', () => {
      scene.document = { ...scene.document, masters: [{ ...LETTER, guides: [{ id: 'middle', axis: 'vertical', at: { unit: 'mm', value: 105 } }] }] }
      render()
      open(newGuideAtCenter(null))
      act(() => buttonNamed('Add guide').click())
      expect(commits).toEqual([])
      expect(tab.selectedGuide).toEqual({ masterId: 'letter', guideId: 'middle' })
      expect(guideWindow()).toBeNull()
   })

   it('writes nothing on Cancel or Escape, and takes the preview away', () => {
      render()
      open(newGuideAtCenter(null))
      act(() => buttonNamed('Cancel').click())
      expect(guideWindow()).toBeNull()
      expect(tab.newGuidePreview).toBeNull()
      open(newGuideAtCenter(null))
      act(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
      expect(guideWindow()).toBeNull()
      expect(commits).toEqual([])
      expect(views).toBe(0)
   })

   it('adds the guide in its category as one step, shows the guides, selects it and notes the category', () => {
      scene.showGuides = false
      render()
      open({ axis: 'horizontal', at: { unit: 'mm', value: 138 }, masterId: 'letter' }, 'columns')
      act(() => buttonNamed('Add guide').click())
      expect(commits.map(commit => commit.kind)).toEqual([typstMasterUndoKind('letter', 'guides')])
      expect(guides()).toEqual([{ id: expect.any(String), axis: 'horizontal', at: { unit: 'mm', value: 138 }, category: 'columns' }])
      expect(shown.guides).toBe(true)
      expect(tab.selectedGuide).toEqual({ masterId: 'letter', guideId: guides()[0].id })
      expect(tab.lastGuideCategory).toBe('columns')
      expect(guideWindow()).toBeNull()
   })

   it('adds a new category with its guide in one undo step', () => {
      render()
      open(newGuideAtCenter(null))
      choose('Category', 'New category...')
      typeInto(guideWindow()!.querySelector<HTMLInputElement>('input[aria-label="Category name"]')!, 'Fold marks')
      act(() => buttonNamed('Add guide').click())
      expect(commits.map(commit => commit.kind)).toEqual([TYPST_GUIDE_CATEGORIES_UNDO_KIND])
      const added = scene.document.guideCategories?.at(-1)
      expect(added).toMatchObject({ name: 'Fold marks' })
      expect(guides()).toEqual([{ id: expect.any(String), axis: 'vertical', at: { unit: 'percent', value: 50 }, category: added?.id }])
      // Undoing the one step brings back the document before both.
      expect(commits[0].before.guideCategories).toEqual([COLUMNS, LETTER_HEAD])
      expect(commits[0].before.masters[0].guides).toBeUndefined()
      expect(tab.lastGuideCategory).toBe(added?.id)
   })

   it('shows a hidden category again when a guide is added to it', () => {
      scene.document = { ...scene.document, guideCategories: [{ ...COLUMNS, hidden: true }] }
      render()
      open(newGuideAtCenter(null), 'columns')
      act(() => buttonNamed('Add guide').click())
      expect(views).toBe(1)
      expect(scene.document.guideCategories?.[0].hidden).toBeUndefined()
      expect(guides()).toHaveLength(1)
   })
})
