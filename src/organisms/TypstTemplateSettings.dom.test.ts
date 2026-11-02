// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../contexts/LangContext'
import { LengthUnitContext } from '../contexts/LengthUnitContext'
import { TypstEditingProvider, type TypstEditing, type TypstGuideRef } from '../contexts/TypstEditingContext'
import { flowDocument, testMaster } from '../lib/typst/emitTestDocuments'
import { TypstTemplateSettings } from './TypstTemplateSettings'
import { useBlockPanelFolds } from '../hooks/useBlockPanelFolds'
import type { Lang } from '../lib/i18n'
import type { LengthUnit } from '../lib/lengthUnits'
import type { NodeId, OperationResult, PageMaster, TypstDocument } from '../lib/typst/model/types'

// A page template's settings: Paper as the compact trigger over the paper cards, Custom's sides under it, the
// Orientation toggle turning the page, and the warning when kept margins leave little room for text on the new
// paper, with its one-step fix. Over a stand-in editing seam that applies each commit. The Guides section has its
// own tests (TypstGuidesSection).

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root
let commits: string[]
let structural: boolean[]
const scene: { document: TypstDocument; selectedGuide: TypstGuideRef | null } = {
   document:      flowDocument([]),
   selectedGuide: null,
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
      noteGuideCategory: () => {},
   } as unknown as TypstEditing
   const folds = useBlockPanelFolds()
   const settings = createElement(TypstTemplateSettings, { masterId: 'letter', folds })
   return createElement(TypstEditingProvider, { value: editing, children: settings })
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
   scene.selectedGuide = null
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
