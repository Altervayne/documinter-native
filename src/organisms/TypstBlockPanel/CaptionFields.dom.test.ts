// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { FieldChipProvider } from '../../contexts/FieldChipContext'
import { LangProvider } from '../../contexts/LangContext'
import { ToastProvider } from '../../contexts/ToastContext'
import { TypstEditingProvider, type TypstCommitOptions, type TypstEditing } from '../../contexts/TypstEditingContext'
import { RuleBuilderContext, type RuleBuilder } from '../../contexts/ruleBuilder'
import { TypstShellContext, type TypstShell } from '../../contexts/typstShell'
import { TypstBlockPanel } from '.'
import { flowDocument, imageLeaf, leaf } from '../../lib/typst/emitTestDocuments'
import { findNode } from '../../lib/typst/model/nodeIndex'
import type { Lang } from '../../lib/i18n'
import type { BlockNode, FlowNode, OperationResult, TypstDocument, TypstStyles } from '../../lib/typst/model/types'

// The caption of an image and of a table in the Block panel over a stand-in editing seam: the field, the way to the
// caption style, and the space below it follows.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root
const scene: { document: TypstDocument; opened: string[] } = { document: flowDocument([]), opened: [] }

function Harness({ selectedId }: { selectedId: string }) {
   const [document, setDocument] = useState(scene.document)
   const commit = (_kind: string, operation: (document: TypstDocument) => OperationResult, _options?: TypstCommitOptions): readonly string[] => {
      const result = operation(scene.document)
      showResult(result, setDocument)
      return result.touched
   }
   const editing = {
      document, commit, selectedId, templateMode: null, positionNote: null, overlappingItem: null, deleteRefused: null, nameFocus: null,
      focusName: () => {}, selectedGuide: null, selectGuide: () => {}, guideFieldFocus: null, focusGuideField: () => {},
      openEditor: () => {}, select: () => {}, reveal: () => {}, requestPosition: () => {}, noteDeleteRefused: () => {},
   } as unknown as TypstEditing
   return createElement(RuleBuilderContext.Provider, { value: { request: null, visibilityPicker: null, focusedCell: null } as unknown as RuleBuilder, children:
      createElement(TypstEditingProvider, { value: editing, children: createElement(FieldChipProvider, { children: createElement(TypstBlockPanel) }) }) })
}

function showResult(result: OperationResult, show: (document: TypstDocument) => void): void {
   scene.document = result.document
   show(result.document)
}

function show(flow: FlowNode[], selectedId: string, lang: Lang = 'en', styles: TypstStyles = { base: 'plain' }): void {
   scene.document = flowDocument(flow, { styles })
   scene.opened = []
   const shell = { requestStyleCard: (styleId: string) => { scene.opened.push(styleId) } } as unknown as TypstShell
   act(() => root.render(createElement('div')))
   act(() => root.render(createElement(LangProvider, { lang, setLang: () => {}, children: createElement(ToastProvider, { children:
      createElement(TypstShellContext.Provider, { value: shell, children: createElement(Harness, { selectedId }) }) }) })))
}

const content = (): HTMLElement => container.querySelector<HTMLElement>('[data-panel-section="content"]') as HTMLElement
const labels = (): string[] => Array.from(content().querySelectorAll('[data-field-label]')).map(label => label.textContent ?? '')
const captionInput = (name = 'Caption'): HTMLInputElement => content().querySelector(`input[aria-label="${name}"]`) as HTMLInputElement
const captionOf = (id: string): string | undefined => (findNode(scene.document, id)?.node as BlockNode).caption

function type(input: HTMLInputElement, value: string): void {
   act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value)
      input.dispatchEvent(new Event('input', { bubbles: true }))
   })
}

const table = (fields: Partial<BlockNode> = {}): BlockNode => leaf('table', 'table', { richRows: [[[{ text: 'Cell' }]]], ...fields })
const LENGTH = (value: number) => ({ unit: 'mm' as const, value })

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   localStorage.clear()
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
})

describe('the caption fields', () => {
   it('are a table\'s whole Content section, and follow an image\'s picture', () => {
      show([table()], 'table')
      expect(labels()).toEqual(['Caption', 'Caption style'])
      show([imageLeaf('image', 'a.png')], 'image')
      expect(labels().slice(-2)).toEqual(['Caption', 'Caption style'])
      expect(labels().length).toBeGreaterThan(2)
   })

   it('store what is typed on the block, and nothing for an empty field', () => {
      show([table()], 'table')
      type(captionInput(), 'Rates #1')
      expect(captionOf('table')).toBe('Rates #1')
      type(captionInput(), '')
      expect(captionOf('table')).toBeUndefined()
   })

   it('write the image of a frame selected as a whole', () => {
      show([{ kind: 'placed', id: 'box', dx: LENGTH(0), dy: LENGTH(0), width: LENGTH(40), body: [imageLeaf('image', 'a.png')] }, leaf('host', 'p')], 'box')
      type(captionInput(), 'Framed')
      expect(captionOf('image')).toBe('Framed')
   })

   it('open the caption style in the Styles panel, named in French too', () => {
      show([table({ caption: 'Tarifs' })], 'table', 'fr')
      expect(labels()).toEqual(['Légende', 'Style des légendes'])
      const button = content().querySelector<HTMLElement>('[data-text-style-edit]')
      expect(button?.title).toBe('Ouvrir Légende dans Styles')
      act(() => button?.click())
      expect(scene.opened).toEqual(['caption'])
   })

   it('move the followed space below to the caption style\'s while the block has one', () => {
      const styles: TypstStyles = { base: 'plain', named: { caption: { spaceBelowPt: 21 } } }
      const below = (): string => container.querySelector<HTMLInputElement>('[data-style-field="spaceBelowPt"] input')?.value ?? ''
      show([table()], 'table', 'en', styles)
      expect(below()).toBe('13.2')
      type(captionInput(), 'Rates')
      expect(below()).toBe('21')
   })
})
