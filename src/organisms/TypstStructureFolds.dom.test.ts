// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { FieldChipProvider } from '../contexts/FieldChipContext'
import { LangProvider } from '../contexts/LangContext'
import { RuleBuilderProvider } from '../contexts/RuleBuilderContext'
import { SampleWindowProvider } from '../contexts/SampleWindowContext'
import { ToastProvider } from '../contexts/ToastContext'
import { TypstEditingProvider, type TypstEditing } from '../contexts/TypstEditingContext'
import { TypstShellProvider } from '../contexts/TypstShellContext'
import { resetStructureFolds } from '../hooks/useStructureFolds'
import { useTypstEditingState } from '../hooks/useTypstEditingState'
import { translations, type Lang } from '../lib/i18n'
import { buildExhibitorDocument, CARDS_ID, PAPERS_ID } from '../lib/typst/pressGate/exhibitorDocument'
import { TypstStructurePanel } from './TypstStructurePanel'
import type { CanvasZoom } from '../lib/typst/canvasZoom'
import type { TypstDocument } from '../lib/typst/model/types'

// The fold arrow of a Repeat and of a repeated grid row in Structure: open by default, folds the blocks of the
// template under the row, remembered across the panel unmounting, labelled in both languages.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root

function Harness({ initial }: { initial: TypstDocument }) {
   const [document] = useState(initial)
   const state = useTypstEditingState('tab', document)
   const editing: TypstEditing = {
      ...state,
      document,
      commit: () => [],
      applyView: () => {},
      highlightDataFields: true,
      zoom: { kind: 'fitWidth' } as CanvasZoom,
      setZoom: () => {},
      showRulers: false,
      setShowRulers: () => {},
      showGuides: false,
      setShowGuides: () => {},
   }
   return createElement(TypstEditingProvider, { value: editing, children: createElement(RuleBuilderProvider, { children:
      createElement(FieldChipProvider, { children: createElement(SampleWindowProvider, { children: createElement(TypstStructurePanel) }) }) }) })
}

function render(lang: Lang = 'en'): void {
   act(() => root.render(createElement(LangProvider, { lang, setLang: () => {}, children: createElement(ToastProvider, { children:
      createElement(TypstShellProvider, { revealPanel: () => {}, children: createElement(Harness, { initial: buildExhibitorDocument() }) }) }) })))
}

function row(nodeId: string): HTMLElement | null {
   return document.body.querySelector<HTMLElement>(`[data-structure-row="${nodeId}"]`)
}

function arrow(nodeId: string): HTMLButtonElement {
   const found = document.body.querySelector<HTMLButtonElement>(`[data-structure-fold="${nodeId}"]`)
   if (found === null) throw new Error(`no fold arrow on ${nodeId}`)
   return found
}

function click(element: HTMLElement): void {
   act(() => element.click())
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   Object.assign(globalThis, { CSS: { escape: (value: string) => value } })
   localStorage.clear()
   resetStructureFolds()
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   document.body.innerHTML = ''
})

describe('folding a Repeat in Structure', () => {
   it('opens by default, with an arrow on a Repeat and on a repeated grid row and none on other rows', () => {
      render()
      expect(row('card-name')).not.toBeNull()
      expect(arrow(CARDS_ID).getAttribute('aria-expanded')).toBe('true')
      expect(arrow(PAPERS_ID).getAttribute('aria-expanded')).toBe('true')
      expect(row('card-name')!.parentElement!.querySelector('[data-structure-fold]')).toBeNull()
      expect(row('exhibitors-heading')!.parentElement!.querySelector('[data-structure-fold]')).toBeNull()
   })

   it('hides the blocks under a Repeat when folded and shows them again when opened', () => {
      render()
      click(arrow(CARDS_ID))
      expect(row('card-name')).toBeNull()
      expect(row('card-offer')).toBeNull()
      expect(row(CARDS_ID)).not.toBeNull()
      expect(arrow(CARDS_ID).getAttribute('aria-expanded')).toBe('false')
      click(arrow(CARDS_ID))
      expect(row('card-name')).not.toBeNull()
   })

   it('folds a repeated grid row without touching the Repeat', () => {
      render()
      click(arrow(PAPERS_ID))
      expect(row('paper-name-text')).toBeNull()
      expect(row('card-name')).not.toBeNull()
   })

   it('keeps a fold across the panel unmounting, and forgets it with the session', () => {
      render()
      click(arrow(CARDS_ID))
      act(() => root.render(createElement('div')))
      render()
      expect(row('card-name')).toBeNull()
      resetStructureFolds()
      render()
      expect(row('card-name')).not.toBeNull()
   })

   it('does not write the fold to disk', () => {
      render()
      click(arrow(CARDS_ID))
      expect(Object.keys(localStorage).filter(key => localStorage.getItem(key)?.includes(CARDS_ID))).toEqual([])
   })

   it('labels the arrow for its state, in English and in French', () => {
      render()
      expect(arrow(CARDS_ID).getAttribute('aria-label')).toBe(translations.en.typstStructureFoldRepeated)
      click(arrow(CARDS_ID))
      expect(arrow(CARDS_ID).getAttribute('aria-label')).toBe(translations.en.typstStructureUnfoldRepeated)
      render('fr')
      expect(arrow(CARDS_ID).getAttribute('aria-label')).toBe(translations.fr.typstStructureUnfoldRepeated)
      expect(translations.fr.typstStructureFoldRepeated).toBe('Replier les blocs répétés')
   })

   it('is a button of its own, reachable by keyboard, beside the row button rather than inside it', () => {
      render()
      const toggle = arrow(CARDS_ID)
      expect(toggle.tagName).toBe('BUTTON')
      expect(toggle.tabIndex).toBe(0)
      expect(row(CARDS_ID)!.contains(toggle)).toBe(false)
   })
})
