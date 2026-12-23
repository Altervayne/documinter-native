// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { FieldChipProvider } from '../../contexts/FieldChipContext'
import { LangProvider } from '../../contexts/LangContext'
import { ToastProvider } from '../../contexts/ToastContext'
import { TypstEditingProvider, type TypstCommitOptions, type TypstEditing } from '../../contexts/TypstEditingContext'
import { RuleBuilderContext, type RuleBuilder } from '../../contexts/ruleBuilder'
import { TypstBlockPanel } from '.'
import { findNode } from '../../lib/typst/model/nodeIndex'
import { flowDocument, leaf } from '../../lib/typst/emitTestDocuments'
import type { Lang } from '../../lib/i18n'
import type { BlockNode, DividerLook, OperationResult, TypstDocument } from '../../lib/typst/model/types'

// The Divider section over a stand-in editing seam: which fields each form has, what each control stores, the reset of
// the color, and one undo step per release.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root
const scene: { document: TypstDocument } = { document: flowDocument([]) }
let commits: { kind: string; options: TypstCommitOptions | undefined }[]

function applyCommit(kind: string, operation: (document: TypstDocument) => OperationResult, options: TypstCommitOptions | undefined, show: (document: TypstDocument) => void): readonly string[] {
   const result = operation(scene.document)
   if (result.touched.length === 0) return []
   commits.push({ kind, options })
   scene.document = result.document
   show(result.document)
   return result.touched
}

function Harness() {
   const [document, setDocument] = useState(scene.document)
   const editing = {
      document,
      commit: (kind: string, operation: (document: TypstDocument) => OperationResult, options?: TypstCommitOptions) => applyCommit(kind, operation, options, setDocument),
      selectedId: 'rule', templateMode: null, positionNote: null, overlappingItem: null, deleteRefused: null, nameFocus: null,
      focusName: () => {}, selectedGuide: null, selectGuide: () => {}, guideFieldFocus: null, focusGuideField: () => {},
      openEditor: () => {}, select: () => {}, reveal: () => {}, requestPosition: () => {}, noteDeleteRefused: () => {},
   } as unknown as TypstEditing
   return createElement(RuleBuilderContext.Provider, { value: { request: null, visibilityPicker: null, focusedCell: null } as unknown as RuleBuilder, children:
      createElement(TypstEditingProvider, { value: editing, children: createElement(FieldChipProvider, { children: createElement(TypstBlockPanel) }) }) })
}

function show(divider?: DividerLook, lang: Lang = 'en', layout: Partial<BlockNode> = {}): void {
   scene.document = flowDocument([leaf('rule', 'hr', divider === undefined ? layout : { ...layout, divider })])
   act(() => root.render(createElement('div')))
   act(() => root.render(createElement(LangProvider, { lang, setLang: () => {}, children: createElement(ToastProvider, { children: createElement(Harness) }) })))
}

function stored(): DividerLook | undefined {
   return (findNode(scene.document, 'rule')?.node as BlockNode).divider
}

function section(): HTMLElement {
   return container.querySelector<HTMLElement>('[data-panel-section="divider"]') as HTMLElement
}

function labels(): string[] {
   return Array.from(section().querySelectorAll('[data-field-label]')).map(label => label.textContent ?? '')
}

function field(name: string): HTMLElement {
   return section().querySelector<HTMLElement>(`[data-style-field="${name}"]`) as HTMLElement
}

function click(element: Element | null | undefined): void {
   if (element === null || element === undefined) throw new Error('nothing to click')
   act(() => (element as HTMLElement).click())
}

function choose(name: string, label: string): void {
   click(Array.from(field(name).querySelectorAll('[role="radio"]')).find(option => option.textContent === label))
}

function typeWeight(value: string): void {
   const input = field('weightPt').querySelector('input') as HTMLInputElement
   act(() => input.focus())
   act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value)
      input.dispatchEvent(new Event('input', { bubbles: true }))
   })
   act(() => { input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })) })
   act(() => input.blur())
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   localStorage.clear()
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
   commits = []
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
})

describe('the Divider section', () => {
   it('shows a new divider as all defaults, its color too', () => {
      show({ color: '#9ca3af' })
      expect(labels()).toEqual(['Form', 'Weight', 'Dash', 'Color'])
      expect(section().querySelectorAll('[data-field-reset]')).toHaveLength(0)
      expect(field('color').textContent).toContain('#9ca3af')
   })

   it('offers what each form draws', () => {
      show({ color: '#9ca3af' })
      choose('form', 'Double')
      expect(labels()).toEqual(['Form', 'Weight', 'Color'])
      choose('form', 'Ornament')
      expect(labels()).toEqual(['Form', 'Ornament', 'Color'])
      choose('ornament', 'Diamond')
      expect(labels()).toEqual(['Form', 'Ornament', 'Weight', 'Color'])
      expect(stored()).toEqual({ form: 'ornament', color: '#9ca3af', ornament: 'diamond' })
   })

   it('takes a default choice off the model, one undo step each', () => {
      show({ color: '#9ca3af' })
      choose('dash', 'Dashed')
      choose('dash', 'Solid')
      expect(stored()).toEqual({ color: '#9ca3af' })
      expect(commits.map(commit => [commit.kind, commit.options?.coalesce])).toEqual([
         ['typst-prop:rule:divider:dash', false], ['typst-prop:rule:divider:dash', false],
      ])
   })

   it('stores a typed weight and resets it', () => {
      show()
      typeWeight('1.5')
      expect(stored()).toEqual({ weightPt: 1.5 })
      click(field('weightPt').querySelector('[data-field-reset]'))
      expect(stored()).toBeUndefined()
      expect(commits).toHaveLength(2)
   })

   it('resets the color to the new color, shown as Default', () => {
      show({ color: 'accent' })
      expect(field('color').querySelector('[data-field-reset]')?.getAttribute('aria-label')).toContain('#9ca3af, Default')
      click(field('color').querySelector('[data-field-reset]'))
      expect(stored()).toEqual({ color: '#9ca3af' })
      expect(field('color').querySelector('[data-field-reset]')).toBeNull()
      expect(field('color').textContent).toContain('Default')
      expect(commits).toHaveLength(1)
   })

   it('picks the accent', () => {
      show({ color: '#9ca3af' })
      click(field('color').querySelector('[data-style-accent-chip]'))
      expect(stored()).toEqual({ color: 'accent' })
   })

   it('centers a divider of its own look in Layout', () => {
      show({ color: '#9ca3af' })
      const centered = container.querySelector('[data-style-field="align"] [role="radio"][aria-checked="true"]')
      expect(centered?.textContent).toBe('Align center')
   })

   it('leaves a narrow divider with no look on the left when it gets one, a full-width one unset', () => {
      const node = (): BlockNode => findNode(scene.document, 'rule')?.node as BlockNode
      show(undefined, 'en', { blockWidth: 40 })
      choose('form', 'Double')
      expect([node().divider, node().align]).toEqual([{ form: 'double' }, 'left'])
      expect(commits).toHaveLength(1)
      show()
      choose('form', 'Double')
      expect(node().align).toBeUndefined()
      show({ color: '#9ca3af' }, 'en', { blockWidth: 40 })
      choose('form', 'Double')
      expect(node().align).toBeUndefined()
   })

   it('speaks French', () => {
      show({ form: 'ornament', ornament: 'diamond' }, 'fr')
      expect(section().querySelector('button')?.textContent).toContain('Séparateur')
      expect(labels()).toEqual(['Forme', 'Ornement', 'Épaisseur', 'Couleur'])
   })
})
