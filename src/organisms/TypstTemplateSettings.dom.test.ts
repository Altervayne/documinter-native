// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement, Fragment, useState } from 'react'
import type { RefObject } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../contexts/LangContext'
import { LengthUnitContext } from '../contexts/LengthUnitContext'
import { TypstEditingProvider, type TypstEditing, type TypstGuideRef } from '../contexts/TypstEditingContext'
import { flowDocument, testMaster } from '../lib/typst/emitTestDocuments'
import { TypstTemplateSettings } from './TypstTemplateSettings'
import { useBlockPanelFolds } from '../hooks/useBlockPanelFolds'
import { useTypstGuideKeys } from '../hooks/useTypstGuideKeys'
import type { Lang } from '../lib/i18n'
import type { LengthUnit } from '../lib/lengthUnits'
import type { NodeId, OperationResult, PageGuide, PageMaster, TypstDocument } from '../lib/typst/model/types'

// A page template's settings: Paper as the compact trigger over the paper cards, Custom's sides under it, the
// Orientation toggle turning the page, and the warning when kept margins leave little room for text on the new
// paper, with its one-step fix, and the Guides section. Over a stand-in editing seam that applies each commit; a
// stand-in page runs the guide keys where the canvas does.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root
let commits: string[]
let structural: boolean[]
const scene: { document: TypstDocument; guidesOnly: boolean; selectedGuide: TypstGuideRef | null; withPage: boolean } = {
   document:      flowDocument([]),
   guidesOnly:    false,
   selectedGuide: null,
   withPage:      false,
}

/** Runs a commit on the latest document and records it when it changes anything, as the app's edit choke point
 *  does. */
function applyCommit(
   undoKind:  string,
   operation: (current: TypstDocument) => OperationResult,
   coalesce:  boolean | undefined,
   show:      (document: TypstDocument) => void,
): readonly NodeId[] {
   const result = operation(scene.document)
   if (result.document === scene.document) return []
   commits.push(undoKind)
   structural.push(coalesce === false)
   scene.document = result.document
   show(result.document)
   return result.touched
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
   const selectGuide = (guide: TypstGuideRef | null): void => applySelectGuide(guide, setSelectedGuide)
   const editing = {
      document,
      commit: (undoKind: string, operation: (current: TypstDocument) => OperationResult, options?: { coalesce?: boolean }) => (
         applyCommit(undoKind, operation, options?.coalesce, setDocument)
      ),
      canvasFacts: { pageMasterIds: ['letter'], warnOverflowCount: 0, columns: null },
      selectedGuide,
      selectGuide,
      guideFieldFocus,
      focusGuideField,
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

function master(): PageMaster {
   return scene.document.masters[0]
}

function trigger(): HTMLButtonElement {
   const element = container.querySelector<HTMLButtonElement>('.paper-trigger')
   if (element === null) throw new Error('no paper trigger')
   return element
}

function pickCard(id: string): void {
   act(() => trigger().click())
   const card = document.body.querySelector<HTMLElement>(`[data-paper-card="${id}"]`)
   if (card === null) throw new Error(`no ${id} card`)
   act(() => card.click())
}

function button(label: string): HTMLButtonElement | undefined {
   return [...container.querySelectorAll('button')].find(candidate => candidate.textContent === label)
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
   commits = []
   structural = []
   scene.guidesOnly = false
   scene.selectedGuide = null
   scene.withPage = false
   localStorage.clear()
   scene.document = flowDocument([], { masters: [testMaster({ id: 'letter', name: 'Letter', margins: { top: 25, right: 20, bottom: 25, left: 20 } })] })
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
})

describe('TypstTemplateSettings paper', () => {
   it('shows the paper on the compact trigger, with no native select', () => {
      render()
      expect(container.querySelector('select')).toBeNull()
      expect(trigger().textContent).toBe('A4210 x 297 mm')
   })

   it('picks a paper in one undo step under the orientation rule', () => {
      render()
      pickCard('presentation-16-9')
      expect(commits).toEqual(['typst-master:letter:paper'])
      expect(master()).toMatchObject({ paper: 'presentation-16-9', landscape: true })
      expect(container.querySelector('[role="radio"][aria-checked="true"]')?.textContent).toBe('Landscape')
   })

   it('warns when kept margins leave little room on a smaller paper, and scales them in one step', () => {
      render()
      expect(container.textContent).not.toContain('for text on this paper')
      pickCard('eu-business-card')
      expect(container.textContent).toContain('These margins leave 45 x 5 mm for text on this paper.')
      const scale = button('Scale margins to the paper')
      expect(scale).toBeDefined()
      act(() => scale?.click())
      expect(commits).toEqual(['typst-master:letter:paper', 'typst-master:letter:margins'])
      expect(master().margins).toEqual({ top: 6.5, right: 6.5, bottom: 6.5, left: 6.5 })
      expect(container.textContent).not.toContain('for text on this paper')
   })

   it('says it in French with a decimal comma', () => {
      scene.document = flowDocument([], { masters: [testMaster({ id: 'letter', paper: 'a6', margins: { top: 60, right: 38.5, bottom: 60, left: 38.5 } })] })
      render('fr')
      expect(container.textContent).toContain('Ces marges laissent 28 x 28 mm pour le texte sur ce papier.')
      expect(button('Adapter les marges au papier')).toBeDefined()
   })

   it('shows Custom\'s Width and Height under the trigger, Width focused, and swaps them with the Orientation', () => {
      render()
      pickCard('custom')
      expect(master().paper).toEqual({ width: 210, height: 297 })
      const width = document.activeElement as HTMLInputElement
      expect(width.getAttribute('aria-label')).toBe('Paper: Width')
      expect(width.value).toBe('210')
      const landscape = [...container.querySelectorAll<HTMLButtonElement>('[role="radio"]')].find(radio => radio.textContent === 'Landscape')
      act(() => landscape?.click())
      expect(master().paper).toEqual({ width: 297, height: 210 })
      expect('landscape' in master()).toBe(false)
      expect(trigger().textContent).toBe('Custom297 x 210 mm')
   })
})

// ##########
// # GUIDES #
// ##########

const VERTICAL: PageGuide = { id: 'totals', axis: 'vertical', at: { unit: 'mm', value: 115 } }
const HORIZONTAL: PageGuide = { id: 'terms', axis: 'horizontal', at: { unit: 'mm', value: 130 } }

function withGuides(guides: PageGuide[], extra: Partial<PageMaster> = {}): void {
   scene.document = { ...scene.document, masters: [{ ...master(), guides, ...extra }] }
}

function guidesSection(): HTMLElement {
   const element = container.querySelector<HTMLElement>('[data-panel-section="guides"]')
   if (element === null) throw new Error('no Guides section')
   return element
}

function rows(): string[] {
   return [...guidesSection().querySelectorAll('[data-guide-row]')].map(row => row.getAttribute('data-guide-row') ?? '')
}

function guideField(id: string): HTMLInputElement {
   const element = guidesSection().querySelector<HTMLInputElement>(`[data-guide-row="${id}"] input`)
   if (element === null) throw new Error(`no field for ${id}`)
   return element
}

function sectionButton(label: string): HTMLButtonElement {
   const found = [...guidesSection().querySelectorAll<HTMLButtonElement>('button')]
      .find(candidate => candidate.textContent === label || candidate.getAttribute('aria-label') === label)
   if (found === undefined) throw new Error(`no ${label} button`)
   return found
}

function lockBox(): HTMLButtonElement {
   const box = guidesSection().querySelector<HTMLButtonElement>('[role="checkbox"]')
   if (box === null) throw new Error('no Lock guides checkbox')
   return box
}

function typeInto(element: HTMLInputElement, text: string): void {
   const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
   act(() => { element.dispatchEvent(new FocusEvent('focusin', { bubbles: true })) })
   act(() => {
      setter?.call(element, text)
      element.dispatchEvent(new Event('input', { bubbles: true }))
   })
   act(() => { element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })) })
}

function sectionOrder(): (string | null)[] {
   return [...container.querySelectorAll('[data-panel-section]')].map(element => element.getAttribute('data-panel-section'))
}

describe('TypstTemplateSettings guides', () => {
   it('follows Margins with its count, the empty line and the hint, with nothing to clear', () => {
      render()
      expect(sectionOrder()).toEqual(['paper', 'margins', 'guides', 'usedBy'])
      expect(guidesSection().textContent).toContain('Guides0')
      expect(guidesSection().textContent).toContain('No guides yet. Drag one out of a ruler, or add one here.')
      expect(guidesSection().textContent).toContain('Shown on every page that uses this template. Never printed or exported.')
      expect(sectionButton('Clear guides').disabled).toBe(true)
      expect(container.querySelector('select')).toBeNull()
   })

   it('lists vertical guides first, then by position, each with its direction and its length field', () => {
      withGuides([HORIZONTAL, { ...VERTICAL, id: 'right', at: { unit: 'mm', value: 150 } }, VERTICAL])
      render()
      expect(rows()).toEqual(['totals', 'right', 'terms'])
      expect(guidesSection().textContent).toContain('Guides3')
      expect(guidesSection().querySelector('[data-guide-row="totals"]')?.textContent).toContain('VerticalFrom the left')
      expect(guideField('totals').value).toBe('115')
      expect(guideField('totals').getAttribute('aria-label')).toBe('Vertical guide: From the left')
      expect(guideField('terms').getAttribute('aria-label')).toBe('Horizontal guide: From the top')
   })

   it('adds a guide at the page center in one step, selected, its field focused', () => {
      render()
      act(() => sectionButton('Vertical').click())
      expect(commits).toEqual(['typst-master:letter:guides'])
      expect(structural).toEqual([true])
      const added = master().guides ?? []
      expect(added).toHaveLength(1)
      expect(added[0]).toMatchObject({ axis: 'vertical', at: { unit: 'mm', value: 105 } })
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

   it('deletes one guide, and clears them all, each in one step, the list dropped when emptied', () => {
      withGuides([VERTICAL, HORIZONTAL])
      render()
      act(() => sectionButton('Delete guide').click())
      expect(rows()).toEqual(['terms'])
      act(() => sectionButton('Clear guides').click())
      expect(rows()).toEqual([])
      expect('guides' in master()).toBe(false)
      expect(commits).toEqual(['typst-master:letter:guides', 'typst-master:letter:guides'])
      expect(structural).toEqual([true, true])
   })

   it('locks the guides in one step, disabling every row and button but the checkbox, and unlocks them', () => {
      withGuides([VERTICAL])
      render()
      act(() => lockBox().click())
      expect(scene.document.uncategorizedGuides).toEqual({ locked: true })
      expect(commits).toEqual(['typst-guide-category::locked'])
      expect(guideField('totals').disabled).toBe(true)
      expect(['Delete guide', 'Vertical', 'Horizontal', 'Clear guides'].map(label => sectionButton(label).disabled)).toEqual([true, true, true, true])
      expect(lockBox().getAttribute('aria-checked')).toBe('true')
      act(() => lockBox().click())
      expect('uncategorizedGuides' in scene.document).toBe(false)
      expect(guideField('totals').disabled).toBe(false)
      expect(structural).toEqual([true, true])
   })

   it('says when a guide lies past the paper, and keeps it', () => {
      withGuides([{ ...VERTICAL, at: { unit: 'mm', value: 250 } }, HORIZONTAL], { paper: 'a5' })
      render()
      const offPaper = [...guidesSection().querySelectorAll('[data-guide-off-paper]')]
         .map(line => line.closest('[data-guide-row]')?.getAttribute('data-guide-row'))
      expect(offPaper).toEqual(['totals'])
      expect(guidesSection().textContent).toContain('Off the paper')
   })

   it('selects a guide from its row, and opens the section on a guide selected elsewhere', () => {
      withGuides([VERTICAL, HORIZONTAL])
      render()
      act(() => (guidesSection().querySelector('[data-guide-row="terms"] > div') as HTMLElement).click())
      expect(scene.selectedGuide).toEqual({ masterId: 'letter', guideId: 'terms' })
      act(() => (guidesSection().querySelector('button[aria-expanded]') as HTMLButtonElement).click())
      expect(guidesSection().hasAttribute('data-collapsed')).toBe(true)
      scene.selectedGuide = { masterId: 'letter', guideId: 'totals' }
      act(() => root.unmount())
      root = createRoot(container)
      render()
      expect(guidesSection().hasAttribute('data-collapsed')).toBe(false)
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
      // A click on the row beside its field: the press takes the focus from the field, as a mousedown does, and the
      // page takes the keys.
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
      withGuides([{ ...VERTICAL, at: { unit: 'mm', value: 115.5 } }, { ...HORIZONTAL, at: { unit: 'mm', value: 400 } }])
      render('fr')
      expect(guidesSection().textContent).toContain('Repères2')
      expect(guidesSection().textContent).toContain('VerticalDepuis la gauche')
      expect(guidesSection().textContent).toContain('HorizontalDepuis le haut')
      expect(guidesSection().textContent).toContain('Hors du papier')
      expect(guideField('totals').value).toBe('115,5')
      expect(sectionButton('Effacer les repères')).toBeDefined()
      expect(lockBox().textContent).toBe('Verrouiller les repères')
      expect(guidesSection().textContent).toContain('Affichés sur chaque page qui utilise ce modèle. Jamais imprimés ni exportés.')
   })
})
