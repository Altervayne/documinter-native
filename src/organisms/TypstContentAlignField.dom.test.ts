// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../contexts/LangContext'
import { TypstEditingProvider, type TypstEditing } from '../contexts/TypstEditingContext'
import { TypstContentAlignField } from './TypstContentAlignField'
import { findNode } from '../lib/typst/model/nodeIndex'
import { flowDocument, leaf } from '../lib/typst/emitTestDocuments'
import type { Lang } from '../lib/i18n'
import type { FlowNode, OperationResult, PlacedNode, TypstDocument } from '../lib/typst/model/types'

// The Block panel's Align content field over a stand-in editing seam that applies each commit: a horizontal and a
// vertical icon toggle, a click one undo step, the vertical toggle disabled with its reason in a frame with no
// height, and no field on an image frame.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root
let commits: string[]
const scene: { document: TypstDocument } = { document: flowDocument([]) }

const at = { dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 0 } } as const
const height = { height: { unit: 'mm', value: 20 } } as const

function frameDocument(extra: Partial<PlacedNode> = {}, body: FlowNode[] = [leaf('text', 'p', { richText: [{ text: 'Page 9' }] })]): TypstDocument {
   return flowDocument([{ kind: 'placed', id: 'box', ...at, width: { unit: 'mm', value: 60 }, body, ...extra }, leaf('anchor', 'p')])
}

function frame(): PlacedNode {
   return findNode(scene.document, 'box')?.node as PlacedNode
}

function applyCommit(undoKind: string, operation: (current: TypstDocument) => OperationResult, show: (document: TypstDocument) => void): readonly string[] {
   const result = operation(scene.document)
   if (result.touched.length === 0) return []
   commits.push(undoKind)
   scene.document = result.document
   show(result.document)
   return result.touched
}

function Harness() {
   const [document, setDocument] = useState(scene.document)
   const editing = {
      document,
      commit: (undoKind: string, operation: (current: TypstDocument) => OperationResult) => applyCommit(undoKind, operation, setDocument),
   } as unknown as TypstEditing
   return createElement(TypstEditingProvider, { value: editing, children: createElement(TypstContentAlignField, { node: findNode(document, 'box')?.node as PlacedNode }) })
}

function render(lang: Lang = 'en'): void {
   act(() => root.render(createElement('div')))
   act(() => root.render(createElement(LangProvider, { lang, setLang: () => {}, children: createElement(Harness) })))
}

function option(label: string): HTMLButtonElement {
   const button = Array.from(container.querySelectorAll<HTMLButtonElement>('[role="radio"]')).find(element => element.textContent === label || element.getAttribute('title') === label)
   if (button === undefined) throw new Error(`no ${label} option`)
   return button
}

function checked(): string[] {
   return Array.from(container.querySelectorAll('[role="radio"][aria-checked="true"]')).map(element => element.textContent ?? '')
}

function disabled(): string[] {
   return Array.from(container.querySelectorAll('[role="radio"][aria-disabled="true"]')).map(element => element.textContent ?? '')
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
   commits = []
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
})

describe('the Align content field', () => {
   it('shows the horizontal and vertical choices as icons, top left by default', () => {
      scene.document = frameDocument(height)
      render()
      const options = Array.from(container.querySelectorAll('[role="radio"]'))
      expect(options.map(element => element.getAttribute('title'))).toEqual([
         'Align content left', 'Center content horizontally', 'Align content right',
         'Align content to the top', 'Center content vertically', 'Align content to the bottom',
      ])
      expect(container.querySelectorAll('svg')).toHaveLength(6)
      expect(checked()).toEqual(['Left', 'Top'])
      expect(disabled()).toEqual([])
   })

   it('aligns a frame with a height by a click on either toggle, one undo step each, and clears back at the top left', () => {
      scene.document = frameDocument(height)
      render()
      act(() => option('Align content right').click())
      expect(frame().contentAlign).toEqual({ horizontal: 'right', vertical: 'top' })
      act(() => option('Align content to the bottom').click())
      expect(frame().contentAlign).toEqual({ horizontal: 'right', vertical: 'bottom' })
      expect(checked()).toEqual(['Right', 'Bottom'])
      act(() => option('Align content left').click())
      act(() => option('Align content to the top').click())
      expect(frame()).not.toHaveProperty('contentAlign')
      expect(commits).toEqual(Array(4).fill('typst-prop:box:content-align'))
   })

   it('disables the vertical toggle in a frame with no height, keeping its value and saying why', () => {
      scene.document = frameDocument({ contentAlign: { horizontal: 'center', vertical: 'bottom' } })
      render()
      expect(disabled()).toEqual(['Top', 'Middle', 'Bottom'])
      expect(checked()).toEqual(['Center', 'Bottom'])
      expect(option('Top').getAttribute('title')).toBe('Give the frame a height to align its content vertically.')
      expect(container.textContent).toContain('Give the frame a height to align its content vertically.')
      act(() => option('Top').click())
      expect(commits).toEqual([])
      act(() => option('Align content right').click())
      expect(frame().contentAlign).toEqual({ horizontal: 'right', vertical: 'bottom' })
   })

   it('shows no field on an image frame, whose fit places its picture', () => {
      scene.document = frameDocument(height, [leaf('picture', 'image', { fit: 'contain' })])
      render()
      expect(container.querySelector('[role="radiogroup"]')).toBeNull()
      expect(container.textContent).toBe('')
   })

   it('speaks French', () => {
      scene.document = frameDocument(height)
      render('fr')
      expect(container.textContent).toContain('Alignement du contenu')
      expect(option('Aligner le contenu à gauche').getAttribute('aria-checked')).toBe('true')
      expect(checked()).toEqual(['Gauche', 'Haut'])
      expect(option('Aligner le contenu en bas').getAttribute('title')).toBe('Aligner le contenu en bas')
   })
})
