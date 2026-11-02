// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement, Fragment, useState } from 'react'
import type { RefObject } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../../contexts/LangContext'
import { LengthUnitContext } from '../../contexts/LengthUnitContext'
import { TypstEditingProvider, type TypstEditing, type TypstGuideRef } from '../../contexts/TypstEditingContext'
import { flowDocument, testMaster } from '../../lib/typst/emitTestDocuments'
import { TypstTemplateSettings } from '../TypstTemplateSettings'
import { useBlockPanelFolds } from '../../hooks/useBlockPanelFolds'
import { useTypstGuideKeys } from '../../hooks/useTypstGuideKeys'
import type { Lang } from '../../lib/i18n'
import type { LengthUnit } from '../../lib/lengthUnits'
import type { GuideCategory, OperationResult, PageGuide, PageMaster, TypstDocument } from '../../lib/typst/model/types'

// The Guides section of the template "Letter" (A4): guides grouped by category over a stand-in editing seam that
// applies each commit and each view choice; a stand-in page runs the guide keys where the canvas does.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root
let commits: string[]
let structural: boolean[]
let views: number
const scene: { document: TypstDocument; guidesOnly: boolean; selectedGuide: TypstGuideRef | null; withPage: boolean } = {
   document:      flowDocument([]),
   guidesOnly:    false,
   selectedGuide: null,
   withPage:      false,
}

/** Runs an operation on the latest document and shows the result; false when it changed nothing. */
function applyOperation(operation: (current: TypstDocument) => OperationResult, show: (document: TypstDocument) => void): boolean {
   const result = operation(scene.document)
   if (result.document === scene.document) return false
   scene.document = result.document
   show(result.document)
   return true
}

/** A view choice: applied like an edit, but counted apart. */
function applyViewChoice(operation: (current: TypstDocument) => OperationResult, show: (document: TypstDocument) => void): void {
   if (applyOperation(operation, show)) views += 1
}

/** Selects a guide and records it, so a test reads the selection. */
function applySelectGuide(guide: TypstGuideRef | null, show: (guide: TypstGuideRef | null) => void): void {
   scene.selectedGuide = guide
   show(guide)
}

function Harness() {
   const [document, setDocument] = useState(scene.document)
   const [selectedGuide, setSelectedGuide] = useState<TypstGuideRef | null>(scene.selectedGuide)
   const [guideFieldFocus, focusGuideField] = useState<string | null>(null)
   const editing = {
      document,
      commit: (undoKind: string, operation: (current: TypstDocument) => OperationResult, options?: { coalesce?: boolean }) => {
         if (applyOperation(operation, setDocument)) {
            commits.push(undoKind)
            structural.push(options?.coalesce === false)
         }
         return []
      },
      applyView: (operation: (current: TypstDocument) => OperationResult) => applyViewChoice(operation, setDocument),
      canvasFacts: { pageMasterIds: ['letter'], warnOverflowCount: 0, columns: null },
      selectedGuide,
      selectGuide: (guide: TypstGuideRef | null) => applySelectGuide(guide, setSelectedGuide),
      guideFieldFocus,
      focusGuideField,
      noteGuideCategory: () => {},
   } as unknown as TypstEditing
   const folds = useBlockPanelFolds()
   const settings = createElement(TypstTemplateSettings, { masterId: 'letter', folds, guidesOnly: scene.guidesOnly })
   const children = scene.withPage ? createElement(Fragment, null, settings, createElement(Page)) : settings
   return createElement(TypstEditingProvider, { value: editing, children })
}

const pageRef: RefObject<HTMLDivElement | null> = { current: null }

/** The scroll area of the Typst page as far as keys go: focusable, its key handler running the guide keys first. */
function Page() {
   const keys = useTypstGuideKeys({ scrollRef: pageRef, onRefused: () => {} })
   return createElement('div', { 'ref': pageRef, 'data-typst-canvas': '', 'tabIndex': -1, 'onKeyDown': keys.handleKey })
}

function render(lang: Lang = 'en', unit: LengthUnit = 'mm'): void {
   const harness = createElement(LengthUnitContext.Provider, { value: { unit, setUnit: () => {} } }, createElement(Harness))
   act(() => root.render(createElement(LangProvider, { lang, setLang: () => {}, children: harness })))
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
   commits = []
   structural = []
   views = 0
   scene.guidesOnly = false
   scene.selectedGuide = null
   scene.withPage = false
   localStorage.clear()
   scene.document = flowDocument([], { masters: [testMaster({ id: 'letter', name: 'Letter', margins: { top: 25, right: 20, bottom: 25, left: 20 } })] })
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   document.body.innerHTML = ''
})

// ###########
// # HELPERS #
// ###########

const VERTICAL: PageGuide = { id: 'totals', axis: 'vertical', at: { unit: 'mm', value: 115 } }
const HORIZONTAL: PageGuide = { id: 'terms', axis: 'horizontal', at: { unit: 'mm', value: 130 } }
const LETTER_HEAD: GuideCategory = { id: 'head', name: 'Letter head', color: '#c2410c' }
const COLUMNS: GuideCategory = { id: 'columns', name: 'Columns', color: '#be185d' }

function master(): PageMaster {
   return scene.document.masters[0]
}

function withGuides(guides: PageGuide[], extra: Partial<PageMaster> = {}): void {
   scene.document = { ...scene.document, masters: [{ ...master(), guides, ...extra }] }
}

function withCategories(categories: GuideCategory[], extra: Partial<TypstDocument> = {}): void {
   scene.document = { ...scene.document, guideCategories: categories, ...extra }
}

function guidesSection(): HTMLElement {
   const element = container.querySelector<HTMLElement>('[data-panel-section="guides"]')
   if (element === null) throw new Error('no Guides section')
   return element
}

function group(id: string | null): HTMLElement {
   const element = guidesSection().querySelector<HTMLElement>(`[data-guide-category="${id ?? ''}"]`)
   if (element === null) throw new Error(`no category ${id}`)
   return element
}

function groups(): string[] {
   return [...guidesSection().querySelectorAll('[data-guide-category]')].map(element => element.getAttribute('data-guide-category') ?? '')
}

function rows(inside: ParentNode = guidesSection()): string[] {
   return [...inside.querySelectorAll('[data-guide-row]')].map(row => row.getAttribute('data-guide-row') ?? '')
}

function guideField(id: string): HTMLInputElement {
   const element = guidesSection().querySelector<HTMLInputElement>(`[data-guide-row="${id}"] input`)
   if (element === null) throw new Error(`no field for ${id}`)
   return element
}

function inside(parent: ParentNode, label: string): HTMLButtonElement {
   const found = [...parent.querySelectorAll<HTMLButtonElement>('button')]
      .find(candidate => candidate.textContent === label || candidate.getAttribute('aria-label') === label)
   if (found === undefined) throw new Error(`no ${label} button`)
   return found
}

function sectionButton(label: string): HTMLButtonElement {
   return inside(guidesSection(), label)
}

function bodyButton(label: string): HTMLButtonElement | undefined {
   return [...document.body.querySelectorAll<HTMLButtonElement>('button')].find(candidate => candidate.textContent?.startsWith(label))
}

function typeInto(element: HTMLInputElement, text: string, key = 'Enter'): void {
   const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
   act(() => { element.dispatchEvent(new FocusEvent('focusin', { bubbles: true })) })
   act(() => {
      setter?.call(element, text)
      element.dispatchEvent(new Event('input', { bubbles: true }))
   })
   act(() => { element.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })) })
}

function nameOf(id: string): HTMLElement {
   const element = group(id).querySelector<HTMLElement>('[data-category-name]')
   if (element === null) throw new Error(`no name for ${id}`)
   return element
}

function renameInput(): HTMLInputElement | null {
   return container.querySelector<HTMLInputElement>('input[aria-label="Category name"]')
}

function startRename(id: string): void {
   act(() => { nameOf(id).dispatchEvent(new MouseEvent('dblclick', { bubbles: true })) })
}

function sectionOrder(): (string | null)[] {
   return [...container.querySelectorAll('[data-panel-section]')].map(element => element.getAttribute('data-panel-section'))
}

// ###########
// # SECTION #
// ###########

describe('the Guides section', () => {
   it('follows Margins with its count and Uncategorized, its empty line and the hint, with nothing to clear', () => {
      render()
      expect(sectionOrder()).toEqual(['paper', 'margins', 'guides', 'usedBy'])
      expect(guidesSection().textContent).toContain('Guides0')
      expect(groups()).toEqual([''])
      expect(guidesSection().textContent).toContain('No guides yet. Drag one out of a ruler, or add one here.')
      expect(guidesSection().textContent).toContain('Shown on every page that uses this template. Never printed or exported.')
      expect(sectionButton('Clear guides').disabled).toBe(true)
      expect(container.querySelector('select')).toBeNull()
   })

   it('groups the guides by category in the document order, Uncategorized last without a More button, each vertical first', () => {
      withCategories([LETTER_HEAD, COLUMNS])
      withGuides([
         { ...HORIZONTAL, category: 'head' },
         { ...VERTICAL, id: 'right', at: { unit: 'mm', value: 150 }, category: 'columns' },
         { ...VERTICAL, category: 'head' },
         { id: 'loose', axis: 'horizontal', at: { unit: 'mm', value: 200 } },
      ])
      render()
      expect(groups()).toEqual(['head', 'columns', ''])
      expect(rows(group('head'))).toEqual(['totals', 'terms'])
      expect(rows(group('columns'))).toEqual(['right'])
      expect(rows(group(null))).toEqual(['loose'])
      expect(guidesSection().textContent).toContain('Guides4')
      expect(group('head').querySelector('[data-category-count]')?.textContent).toBe('2')
      expect(group('head').querySelector('[aria-label="More actions"]')).not.toBeNull()
      expect(group(null).querySelector('[aria-label="More actions"]')).toBeNull()
      expect(group(null).querySelector('[data-category-name]')?.textContent).toBe('Uncategorized')
   })

   it('counts only the guides of this template, and says so for a category with none', () => {
      withCategories([LETTER_HEAD, COLUMNS])
      withGuides([{ ...VERTICAL, category: 'head' }])
      render()
      expect(group('head').querySelector('[data-category-count]')?.textContent).toBe('1')
      expect(group('columns').querySelector('[data-category-count]')?.textContent).toBe('0')
      expect(group('columns').textContent).toContain('No guides yet.')
   })

   it('collapses a category to its header, and keeps the fold for the next time', () => {
      withCategories([COLUMNS])
      withGuides([{ ...VERTICAL, category: 'columns' }])
      render()
      act(() => inside(group('columns'), 'Columns').click())
      expect(rows(group('columns'))).toEqual([])
      expect(group('columns').querySelector('[data-category-head]')).not.toBeNull()
      expect(group('columns').querySelector('[data-category-count]')?.textContent).toBe('1')
      expect(rows(group(null))).toEqual([])
      act(() => root.unmount())
      root = createRoot(container)
      render()
      expect(rows(group('columns'))).toEqual([])
   })

   it('adds a guide at the page center in one step, selected, its field focused, in Uncategorized', () => {
      render()
      act(() => sectionButton('Vertical').click())
      expect(commits).toEqual(['typst-master:letter:guides'])
      expect(structural).toEqual([true])
      const added = master().guides ?? []
      expect(added).toHaveLength(1)
      expect(added[0]).toMatchObject({ axis: 'vertical', at: { unit: 'mm', value: 105 } })
      expect('category' in added[0]).toBe(false)
      expect(scene.selectedGuide).toEqual({ masterId: 'letter', guideId: added[0].id })
      expect(document.activeElement).toBe(guideField(added[0].id))
      expect(guidesSection().querySelector(`[data-guide-row="${added[0].id}"] [data-selected]`)).not.toBeNull()
      act(() => sectionButton('Horizontal').click())
      expect(master().guides?.[1]).toMatchObject({ axis: 'horizontal', at: { unit: 'mm', value: 148.5 } })
      // A second press at the center selects the guide already there instead of adding one.
      act(() => sectionButton('Vertical').click())
      expect(commits).toHaveLength(2)
      expect(scene.selectedGuide?.guideId).toBe(added[0].id)
   })

   it('adds to the category of the selected guide, and to Uncategorized when that one is locked or none is selected', () => {
      withCategories([COLUMNS, { ...LETTER_HEAD, locked: true }])
      withGuides([{ ...VERTICAL, category: 'columns' }, { ...HORIZONTAL, category: 'head' }])
      scene.selectedGuide = { masterId: 'letter', guideId: 'totals' }
      render()
      act(() => sectionButton('Horizontal').click())
      expect(master().guides?.[2]).toMatchObject({ axis: 'horizontal', at: { unit: 'mm', value: 148.5 }, category: 'columns' })
      act(() => (guidesSection().querySelector('[data-guide-row="terms"] > div') as HTMLElement).click())
      expect(scene.selectedGuide?.guideId).toBe('terms')
      act(() => sectionButton('Vertical').click())
      expect(master().guides?.[3]).toMatchObject({ axis: 'vertical', at: { unit: 'mm', value: 105 } })
      expect('category' in (master().guides?.[3] ?? {})).toBe(false)
   })

   it('turns a hidden category back on when a guide is added to it, so the guide is seen', () => {
      withCategories([], { uncategorizedGuides: { hidden: true } })
      render()
      act(() => sectionButton('Vertical').click())
      expect(views).toBe(1)
      expect(scene.document.uncategorizedGuides).toBeUndefined()
   })

   it('clears the guides of the unlocked categories in one step, the list dropped when emptied', () => {
      withCategories([{ ...LETTER_HEAD, locked: true }])
      withGuides([{ ...VERTICAL, category: 'head' }, HORIZONTAL])
      render()
      act(() => sectionButton('Clear guides').click())
      expect(rows()).toEqual(['totals'])
      expect(commits).toEqual(['typst-master:letter:guides'])
      expect(sectionButton('Clear guides').disabled).toBe(true)
   })

   it('says when a guide lies past the paper, and keeps it', () => {
      withGuides([{ ...VERTICAL, at: { unit: 'mm', value: 250 } }, HORIZONTAL], { paper: 'a5' })
      render()
      const offPaper = [...guidesSection().querySelectorAll('[data-guide-off-paper]')]
         .map(line => line.closest('[data-guide-row]')?.getAttribute('data-guide-row'))
      expect(offPaper).toEqual(['totals'])
      expect(guidesSection().textContent).toContain('Off the paper')
   })

   it('selects a guide from its row, and opens the section and its category on a guide selected elsewhere', () => {
      withCategories([COLUMNS])
      withGuides([{ ...VERTICAL, category: 'columns' }, HORIZONTAL])
      render()
      act(() => (guidesSection().querySelector('[data-guide-row="terms"] > div') as HTMLElement).click())
      expect(scene.selectedGuide).toEqual({ masterId: 'letter', guideId: 'terms' })
      act(() => inside(group('columns'), 'Columns').click())
      act(() => (guidesSection().querySelector('button[aria-expanded]') as HTMLButtonElement).click())
      expect(guidesSection().hasAttribute('data-collapsed')).toBe(true)
      scene.selectedGuide = { masterId: 'letter', guideId: 'totals' }
      act(() => root.unmount())
      root = createRoot(container)
      render()
      expect(guidesSection().hasAttribute('data-collapsed')).toBe(false)
      expect(rows(group('columns'))).toEqual(['totals'])
      expect(guidesSection().querySelector('[data-guide-row="totals"] [data-selected]')).not.toBeNull()
   })

   it('hands the keys to the page on a row click, so Delete removes the guide, and leaves them to a clicked field', () => {
      withGuides([VERTICAL, HORIZONTAL])
      scene.withPage = true
      render()
      const page = container.querySelector<HTMLElement>('[data-typst-canvas]')
      // A click in a field: the caret stays there, and Delete edits the text, never the guide.
      act(() => guideField('totals').focus())
      act(() => guideField('totals').click())
      expect(scene.selectedGuide).toEqual({ masterId: 'letter', guideId: 'totals' })
      expect(document.activeElement).toBe(guideField('totals'))
      act(() => { guideField('totals').dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true })) })
      expect(rows()).toEqual(['totals', 'terms'])
      // A click on the row beside its field: the press takes the focus from the field, and the page takes the keys.
      act(() => guideField('totals').blur())
      act(() => (guidesSection().querySelector('[data-guide-row="terms"] > div') as HTMLElement).click())
      expect(scene.selectedGuide).toEqual({ masterId: 'letter', guideId: 'terms' })
      expect(document.activeElement).toBe(page)
      act(() => { page?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true })) })
      expect(rows()).toEqual(['totals'])
      expect(commits).toEqual(['typst-master:letter:guides'])
   })

   it('shows the Guides section alone for a guide selected outside template mode, the name not renamed', () => {
      withGuides([VERTICAL])
      scene.guidesOnly = true
      scene.selectedGuide = { masterId: 'letter', guideId: 'totals' }
      render()
      expect(sectionOrder()).toEqual(['guides'])
      expect(container.querySelector('[data-panel-name]')?.textContent).toBe('Letter')
      expect(container.querySelector('[data-panel-header] button')).toBeNull()
      expect(container.textContent).not.toContain('Changes apply to every page')
   })

   it('reads in French', () => {
      withCategories([COLUMNS])
      withGuides([{ ...VERTICAL, at: { unit: 'mm', value: 115.5 } }, { ...HORIZONTAL, at: { unit: 'mm', value: 400 } }])
      render('fr')
      expect(guidesSection().textContent).toContain('Repères2')
      expect(guidesSection().textContent).toContain('Non classés')
      expect(guidesSection().textContent).toContain('VerticalDepuis la gauche')
      expect(guidesSection().textContent).toContain('HorizontalDepuis le haut')
      expect(guidesSection().textContent).toContain('Hors du papier')
      expect(guideField('totals').value).toBe('115,5')
      expect(sectionButton('Effacer les repères')).toBeDefined()
      expect(sectionButton('Catégorie')).toBeDefined()
      expect(group('columns').querySelector('[aria-label="Masquer cette catégorie"]')).not.toBeNull()
      expect(guidesSection().textContent).toContain('Affichés sur chaque page qui utilise ce modèle. Jamais imprimés ni exportés.')
   })
})

// ##########
// # FIELDS #
// ##########

describe('a guide row', () => {
   it('moves a guide from its field in one step, any unit typed, and writes nothing on a mere pass through', () => {
      withGuides([VERTICAL])
      render('en', 'in')
      expect(guideField('totals').value).toBe('4.53')
      act(() => { guideField('totals').dispatchEvent(new FocusEvent('focusin', { bubbles: true })) })
      act(() => { guideField('totals').dispatchEvent(new FocusEvent('focusout', { bubbles: true })) })
      expect(commits).toEqual([])
      typeInto(guideField('totals'), '120mm')
      expect(commits).toEqual(['typst-master:letter:guides'])
      expect(master().guides).toEqual([{ ...VERTICAL, at: { unit: 'mm', value: 120 } }])
      typeInto(guideField('totals'), '5')
      expect(master().guides?.[0].at).toEqual({ unit: 'mm', value: 127 })
      // Past the paper's side: refused with the range, nothing written.
      typeInto(guideField('totals'), '300mm')
      expect(commits).toHaveLength(2)
      expect(guidesSection().textContent).toContain('From 0 in to 8.27 in.')
   })

   it('merges a guide moved onto another of its direction', () => {
      withGuides([VERTICAL, { ...VERTICAL, id: 'right', at: { unit: 'mm', value: 150 } }])
      render()
      typeInto(guideField('right'), '115')
      expect(rows()).toEqual(['totals'])
      expect(commits).toEqual(['typst-master:letter:guides'])
   })

   it('deletes one guide in one step, the list dropped when emptied', () => {
      withGuides([VERTICAL])
      render()
      act(() => sectionButton('Delete guide').click())
      expect(rows()).toEqual([])
      expect('guides' in master()).toBe(false)
      expect(commits).toEqual(['typst-master:letter:guides'])
      expect(structural).toEqual([true])
   })

   it('changes the unit shown without touching the guide, and moves to a percent in place as one step', () => {
      withGuides([VERTICAL])
      render()
      const chooser = () => guidesSection().querySelector<HTMLButtonElement>('[data-guide-row="totals"] [role="combobox"]') as HTMLButtonElement
      expect(chooser().textContent).toBe('mm')
      const choose = (label: string) => {
         act(() => chooser().click())
         const option = [...document.body.querySelectorAll<HTMLElement>('[role="option"]')].find(candidate => candidate.textContent === label)
         if (option === undefined) throw new Error(`no ${label} option`)
         act(() => option.click())
      }
      choose('cm')
      expect(guideField('totals').value).toBe('11.5')
      expect(commits).toEqual([])
      choose('%')
      expect(commits).toEqual(['typst-master:letter:guides'])
      expect(master().guides?.[0].at).toEqual({ unit: 'percent', value: 54.7619 })
      expect(guideField('totals').value).toBe('54.7619')
      expect(chooser().textContent).toBe('%')
      choose('mm')
      expect(master().guides?.[0].at).toEqual({ unit: 'mm', value: 115 })
      expect(guideField('totals').value).toBe('115')
   })

   it('reads a percent as "50", "50 %" or "50%", refuses past 100, and keeps the guide a percent', () => {
      withGuides([{ ...VERTICAL, at: { unit: 'percent', value: 25 } }])
      render()
      expect(guideField('totals').value).toBe('25')
      typeInto(guideField('totals'), '50 %')
      expect(master().guides?.[0].at).toEqual({ unit: 'percent', value: 50 })
      typeInto(guideField('totals'), '75%')
      expect(master().guides?.[0].at).toEqual({ unit: 'percent', value: 75 })
      typeInto(guideField('totals'), '120')
      expect(master().guides?.[0].at).toEqual({ unit: 'percent', value: 75 })
      expect(guidesSection().textContent).toContain('From 0 % to 100 %.')
      typeInto(guideField('totals'), 'abc')
      expect(guidesSection().textContent).toContain('Not a number')
      expect(commits).toHaveLength(2)
   })

   it('shows the swatch muted while the guide follows its category, and resets an own color from the picker', () => {
      withCategories([COLUMNS])
      withGuides([{ ...VERTICAL, category: 'columns' }, { ...HORIZONTAL, category: 'columns', color: '#0e7490' }])
      render()
      const swatch = (id: string) => guidesSection().querySelector<HTMLElement>(`[data-guide-row="${id}"] [data-color-swatch-trigger]`) as HTMLElement
      expect(swatch('totals').hasAttribute('data-following')).toBe(true)
      expect(swatch('totals').style.background).toBe('rgb(190, 24, 93)')
      expect(swatch('terms').hasAttribute('data-following')).toBe(false)
      expect(swatch('terms').getAttribute('aria-label')).toBe('Color of this guide. Reset it from the picker.')
      act(() => swatch('terms').click())
      act(() => bodyButton('Follow the category')?.click())
      expect(commits).toEqual(['typst-guide-color:letter:terms'])
      expect(master().guides?.[1]).toEqual({ id: 'terms', axis: 'horizontal', at: { unit: 'mm', value: 130 }, category: 'columns' })
      expect(swatch('terms').hasAttribute('data-following')).toBe(true)
   })

   it('gives a guide its own color from the picker', () => {
      withGuides([VERTICAL])
      render()
      const swatch = guidesSection().querySelector<HTMLElement>('[data-guide-row="totals"] [data-color-swatch-trigger]') as HTMLElement
      expect(swatch.getAttribute('aria-label')).toBe('Follows the category. Click to give this guide its own color.')
      act(() => swatch.click())
      act(() => document.body.querySelector<HTMLButtonElement>('.pqc-root button[aria-label="#4d7c0f"]')?.click())
      expect(master().guides?.[0].color).toBe('#4d7c0f')
      expect(structural).toEqual([false])
   })

   it('disables the row of a locked category: its field, its swatch and its delete', () => {
      withCategories([{ ...LETTER_HEAD, locked: true }])
      withGuides([{ ...VERTICAL, category: 'head' }])
      render()
      expect(guideField('totals').disabled).toBe(true)
      expect(inside(guidesSection(), 'Delete guide').disabled).toBe(true)
      expect((guidesSection().querySelector('[data-guide-row="totals"] [data-color-swatch-trigger]') as HTMLButtonElement).disabled).toBe(true)
      expect(group('head').hasAttribute('data-locked')).toBe(true)
   })
})

// ###########
// # HEADERS #
// ###########

describe('a category header', () => {
   it('locks and unlocks its category in one step each', () => {
      withCategories([COLUMNS])
      withGuides([{ ...VERTICAL, category: 'columns' }])
      render()
      act(() => inside(group('columns'), 'Lock this category').click())
      expect(commits).toEqual(['typst-guide-category:columns:locked'])
      expect(scene.document.guideCategories?.[0].locked).toBe(true)
      expect(guideField('totals').disabled).toBe(true)
      act(() => inside(group('columns'), 'Unlock this category').click())
      expect(scene.document.guideCategories?.[0].locked).toBeUndefined()
      expect(structural).toEqual([true, true])
   })

   it('locks Uncategorized as it does a category', () => {
      withGuides([VERTICAL])
      render()
      act(() => inside(group(null), 'Lock this category').click())
      expect(scene.document.uncategorizedGuides).toEqual({ locked: true })
      expect(sectionButton('Vertical').disabled).toBe(true)
      expect(guideField('totals').disabled).toBe(true)
   })

   it('hides and shows its category as a view choice outside the undo history, with a note and its rows dimmed', () => {
      withCategories([COLUMNS])
      withGuides([{ ...VERTICAL, category: 'columns' }])
      render()
      act(() => inside(group('columns'), 'Hide this category').click())
      expect(commits).toEqual([])
      expect(views).toBe(1)
      expect(scene.document.guideCategories?.[0].hidden).toBe(true)
      expect(group('columns').hasAttribute('data-hidden')).toBe(true)
      expect(group('columns').textContent).toContain('Hidden: not drawn, no snapping.')
      expect(rows(group('columns'))).toEqual(['totals'])
      act(() => inside(group('columns'), 'Show this category').click())
      expect(scene.document.guideCategories?.[0].hidden).toBeUndefined()
      expect(group('columns').textContent).not.toContain('Hidden:')
   })

   it('changes the category color from the picker, coalescing while it drags', () => {
      withCategories([COLUMNS])
      render()
      act(() => inside(group('columns'), 'Category color').click())
      act(() => document.body.querySelector<HTMLButtonElement>('.pqc-root button[aria-label="#0e7490"]')?.click())
      expect(commits).toEqual(['typst-guide-category:columns:color'])
      expect(structural).toEqual([false])
      expect(scene.document.guideCategories?.[0].color).toBe('#0e7490')
      expect((inside(group('columns'), 'Category color')).style.background).toBe('rgb(14, 116, 144)')
   })
})

// ##########
// # RENAME #
// ##########

describe('renaming a category', () => {
   beforeEach(() => withCategories([LETTER_HEAD, COLUMNS]))

   it('edits the name in place on a double-click, Enter commits it trimmed as one step', () => {
      render()
      startRename('columns')
      const input = renameInput() as HTMLInputElement
      expect(document.activeElement).toBe(input)
      expect(input.value).toBe('Columns')
      typeInto(input, '  Grid  ')
      expect(commits).toEqual(['typst-guide-category:columns:name'])
      expect(scene.document.guideCategories?.[1].name).toBe('Grid')
      expect(renameInput()).toBeNull()
      expect(nameOf('columns').textContent).toBe('Grid')
   })

   it('puts the old name back on Escape', () => {
      render()
      startRename('columns')
      typeInto(renameInput() as HTMLInputElement, 'Grid', 'Escape')
      expect(commits).toEqual([])
      expect(renameInput()).toBeNull()
      expect(nameOf('columns').textContent).toBe('Columns')
   })

   it('refuses an empty name and a taken one, accents and case ignored, and stays in edit with the reason', () => {
      render()
      startRename('columns')
      typeInto(renameInput() as HTMLInputElement, '   ')
      expect(container.textContent).toContain('Name the category.')
      expect(renameInput()).not.toBeNull()
      typeInto(renameInput() as HTMLInputElement, 'letter HEAD')
      expect(container.textContent).toContain('A category with this name already exists.')
      expect(renameInput()).not.toBeNull()
      expect(commits).toEqual([])
   })

   it('is not offered on Uncategorized', () => {
      render()
      act(() => { nameOf('').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })) })
      expect(renameInput()).toBeNull()
   })
})

// ########
// # MENU #
// ########

describe('the category menu', () => {
   beforeEach(() => {
      withCategories([LETTER_HEAD, COLUMNS])
      withGuides([{ ...VERTICAL, category: 'columns' }, { ...HORIZONTAL, category: 'columns', color: '#0e7490' }])
   })

   function menu(): HTMLElement | null {
      return document.body.querySelector<HTMLElement>('[role="menu"]')
   }

   it('opens from More, a right-click on the header and the Menu key, titled with the category, with Rename and Delete', () => {
      render()
      act(() => inside(group('columns'), 'More actions').click())
      expect(menu()?.textContent).toContain('Columns')
      expect(bodyButton('Rename')).toBeDefined()
      expect(bodyButton('Delete category')).toBeDefined()
      act(() => inside(group('columns'), 'More actions').click())
      expect(menu()).toBeNull()
      const head = group('columns').querySelector('[data-category-head]') as HTMLElement
      act(() => { head.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 20, clientY: 20 })) })
      expect(menu()?.textContent).toContain('Delete category')
      act(() => { document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })) })
      expect(menu()).toBeNull()
      act(() => { inside(group('columns'), 'Columns').dispatchEvent(new KeyboardEvent('keydown', { key: 'ContextMenu', bubbles: true, cancelable: true })) })
      expect(menu()?.textContent).toContain('Rename')
   })

   it('has none on Uncategorized', () => {
      render()
      const head = group(null).querySelector('[data-category-head]') as HTMLElement
      act(() => { head.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })) })
      act(() => { inside(group(null), 'Uncategorized').dispatchEvent(new KeyboardEvent('keydown', { key: 'ContextMenu', bubbles: true, cancelable: true })) })
      expect(menu()).toBeNull()
   })

   it('starts the rename from Rename', () => {
      render()
      act(() => inside(group('columns'), 'More actions').click())
      act(() => bodyButton('Rename')?.click())
      expect(renameInput()?.value).toBe('Columns')
   })

   it('asks before deleting, with the number of guides, and moves them to Uncategorized in one step, colors kept', () => {
      render()
      act(() => inside(group('columns'), 'More actions').click())
      act(() => bodyButton('Delete category')?.click())
      expect(document.body.textContent).toContain('Delete the category "Columns"? Its 2 guides move to Uncategorized. They stay on the page.')
      expect(commits).toEqual([])
      act(() => bodyButton('Cancel')?.click())
      expect(document.body.textContent).not.toContain('Delete the category')
      expect(scene.document.guideCategories).toHaveLength(2)
      act(() => inside(group('columns'), 'More actions').click())
      act(() => bodyButton('Delete category')?.click())
      act(() => [...document.body.querySelectorAll<HTMLButtonElement>('button')].filter(button => button.textContent === 'Delete category').at(-1)?.click())
      expect(commits).toEqual(['typst-guide-categories'])
      expect(structural).toEqual([true])
      expect(groups()).toEqual(['head', ''])
      expect(rows(group(null))).toEqual(['totals', 'terms'])
      expect(master().guides).toEqual([VERTICAL, { ...HORIZONTAL, color: '#0e7490' }])
   })

   it('words the question for one guide and for none', () => {
      withGuides([{ ...VERTICAL, category: 'columns' }])
      render()
      act(() => inside(group('columns'), 'More actions').click())
      act(() => bodyButton('Delete category')?.click())
      expect(document.body.textContent).toContain('Delete the category "Columns"? Its guide moves to Uncategorized. It stays on the page.')
      act(() => bodyButton('Cancel')?.click())
      act(() => inside(group('head'), 'More actions').click())
      act(() => bodyButton('Delete category')?.click())
      expect(document.body.textContent).toContain('Delete the category "Letter head"?')
      expect(document.body.textContent).not.toContain('move')
   })

   it('words the question in French', () => {
      render('fr')
      act(() => inside(group('columns'), 'Plus d\'actions').click())
      act(() => bodyButton('Supprimer la catégorie')?.click())
      expect(document.body.textContent).toContain('Supprimer la catégorie « Columns » ? Ses 2 repères passent dans Non classés. Ils restent sur la page.')
   })

   it('greys Delete category while the category is locked', () => {
      withCategories([LETTER_HEAD, { ...COLUMNS, locked: true }])
      render()
      act(() => inside(group('columns'), 'More actions').click())
      expect(bodyButton('Delete category')?.getAttribute('aria-disabled')).toBe('true')
   })
})

// ################
// # NEW CATEGORY #
// ################

describe('adding a category', () => {
   it('adds "Category 2" with the first free color in one step and puts its name in edit', () => {
      withCategories([LETTER_HEAD])
      render()
      act(() => sectionButton('Category').click())
      expect(commits).toEqual(['typst-guide-categories'])
      expect(structural).toEqual([true])
      const added = scene.document.guideCategories?.[1]
      expect(added).toMatchObject({ name: 'Category 2', color: '#be185d' })
      expect(groups()).toEqual(['head', added?.id, ''])
      expect(document.activeElement).toBe(renameInput())
      expect(renameInput()?.value).toBe('Category 2')
   })

   it('names the next one "Category 3" when 2 is taken', () => {
      withCategories([{ ...LETTER_HEAD, name: 'Category 2' }])
      render()
      act(() => sectionButton('Category').click())
      expect(scene.document.guideCategories?.[1].name).toBe('Category 3')
   })
})
