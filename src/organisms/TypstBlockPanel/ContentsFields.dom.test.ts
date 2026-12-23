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
import { flowDocument } from '../../lib/typst/emitTestDocuments'
import type { Lang } from '../../lib/i18n'
import type { ContentsNode, OperationResult, TypstDocument } from '../../lib/typst/model/types'

// The panel of a table of contents over a stand-in editing seam: its title and its levels, what each stores and resets
// to, and a Layout section with three alignments and no keeps.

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
      selectedId: 'toc', templateMode: null, positionNote: null, overlappingItem: null, deleteRefused: null, nameFocus: null,
      focusName: () => {}, selectedGuide: null, selectGuide: () => {}, guideFieldFocus: null, focusGuideField: () => {},
      openEditor: () => {}, select: () => {}, reveal: () => {}, requestPosition: () => {}, noteDeleteRefused: () => {},
   } as unknown as TypstEditing
   return createElement(RuleBuilderContext.Provider, { value: { request: null, visibilityPicker: null, focusedCell: null } as unknown as RuleBuilder, children:
      createElement(TypstEditingProvider, { value: editing, children: createElement(FieldChipProvider, { children: createElement(TypstBlockPanel) }) }) })
}

function show(fields: Partial<ContentsNode> = {}, lang: Lang = 'en', documentLanguage?: string): void {
   scene.document = flowDocument([{ kind: 'contents', id: 'toc', ...fields }], {
      styles: { base: 'plain', text: { justify: true, ...(documentLanguage === undefined ? {} : { lang: documentLanguage }) } },
   })
   act(() => root.render(createElement('div')))
   act(() => root.render(createElement(LangProvider, { lang, setLang: () => {}, children: createElement(ToastProvider, { children: createElement(Harness) }) })))
}

function stored(): ContentsNode {
   return findNode(scene.document, 'toc')?.node as ContentsNode
}

function field(name: string): HTMLElement {
   return container.querySelector<HTMLElement>(`[data-style-field="${name}"]`) as HTMLElement
}

function options(name: string): HTMLElement[] {
   return Array.from(field(name).querySelectorAll<HTMLElement>('[role="radio"]'))
}

function click(element: Element | null | undefined): void {
   if (element === null || element === undefined) throw new Error('nothing to click')
   act(() => (element as HTMLElement).click())
}

function reset(name: string): HTMLElement | null {
   return field(name).querySelector<HTMLElement>('[data-field-reset]')
}

function titleInput(): HTMLInputElement {
   return field('title').querySelector('input') as HTMLInputElement
}

function typeTitle(value: string): void {
   act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(titleInput(), value)
      titleInput().dispatchEvent(new Event('input', { bubbles: true }))
   })
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   localStorage.clear()
   commits = []
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
})

describe('the Contents section', () => {
   it('is named after the block and shows the title of the document language as the default', () => {
      show()
      const section = container.querySelector('[data-panel-section="content"]') as HTMLElement
      expect(section.textContent).toContain('Contents')
      expect(section.textContent).toContain('Entries come from the headings. Their look follows Body.')
      expect(titleInput().value).toBe('Contents')
      expect(reset('title')).toBeNull()
      expect(field('title').querySelector('[data-style-source]')?.textContent).toBe('Default')
      show({}, 'en', 'fr')
      expect(titleInput().value).toBe('Table des mati\u00e8res')
      show({}, 'fr')
      expect(titleInput().value).toBe('Contents')
      expect(options('levels').map(option => option.textContent)).toEqual(['1', '1 \u00e0 2', '1 \u00e0 3'])
   })

   it('stores a typed title, an empty one too, and resets to the default', () => {
      show()
      typeTitle('Plan')
      expect(stored().title).toBe('Plan')
      typeTitle('')
      expect(stored().title).toBe('')
      expect(titleInput().value).toBe('')
      expect(reset('title')?.title).toBe('Reset to Contents, Default')
      click(reset('title'))
      expect(stored()).toEqual({ kind: 'contents', id: 'toc' })
      expect(commits.map(commit => [commit.kind, commit.options?.coalesce])).toEqual([['typst-prop:toc:title', true], ['typst-prop:toc:title', true], ['typst-prop:toc:title', false]])
   })

   it('stores one or two levels, three being the default', () => {
      show()
      expect(options('levels').map(option => option.getAttribute('aria-checked'))).toEqual(['false', 'false', 'true'])
      click(options('levels')[0])
      expect(stored().levels).toBe(1)
      click(options('levels')[1])
      expect(stored().levels).toBe(2)
      click(options('levels')[2])
      expect(stored().levels).toBeUndefined()
      expect(commits).toHaveLength(3)
   })
})

describe('the Layout section of a table of contents', () => {
   it('has three alignments, left by default under a justified Body, and no keeps', () => {
      show()
      expect(options('align')).toHaveLength(3)
      expect(options('align').map(option => option.getAttribute('aria-checked'))).toEqual(['true', 'false', 'false'])
      const layout = container.querySelector('[data-panel-section="layout"]') as HTMLElement
      expect(layout.querySelector('[role="checkbox"], input[type="checkbox"]')).toBeNull()
      expect(container.querySelector('[data-panel-section="data"]')).toBeNull()
      click(options('align')[1])
      expect(stored().align).toBe('center')
      click(reset('align'))
      expect(stored().align).toBeUndefined()
   })

   it('names Default as the source of its space', () => {
      show()
      expect(field('spaceAbovePt').querySelector('[data-style-source]')?.textContent).toBe('Default')
      show({ spaceAbovePt: 4 })
      expect(reset('spaceAbovePt')).not.toBeNull()
      expect(reset('spaceBelowPt')).toBeNull()
   })
})
