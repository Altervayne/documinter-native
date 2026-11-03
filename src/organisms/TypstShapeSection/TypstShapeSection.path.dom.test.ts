// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { FieldChipProvider } from '../../contexts/FieldChipContext'
import { LangProvider } from '../../contexts/LangContext'
import { ToastProvider } from '../../contexts/ToastContext'
import { TypstEditingProvider, type TypstEditing } from '../../contexts/TypstEditingContext'
import { RuleBuilderContext, type RuleBuilder } from '../../contexts/ruleBuilder'
import { TypstBlockPanel } from '../TypstBlockPanel'
import { flowDocument, leaf, testMaster } from '../../lib/typst/emitTestDocuments'
import { pathFromStar } from '../../lib/typst/model/pathModel'
import { findNode } from '../../lib/typst/model/nodeIndex'
import type { Lang } from '../../lib/i18n'
import type { OperationResult, PlacedNode, PlacedShape, TypstDocument } from '../../lib/typst/model/types'

// The Shape section of a polygon or a star and the Path section of a path, over a stand-in editing seam that applies
// each commit: Convert to path after Opacity on the two parametric kinds only, one step that keeps the look, and the
// Path section it leads to: no Kind strip, Fill, Stroke and Opacity, the points line and Edit points.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root
let commits: string[]
let current: TypstDocument

const SIZE = { dx: { unit: 'mm', value: 10 }, dy: { unit: 'mm', value: 10 }, width: { unit: 'mm', value: 40 }, height: { unit: 'mm', value: 25 } } as const

function shape(kind: PlacedShape, extra: Partial<PlacedNode> = {}): PlacedNode {
   return { kind: 'placed', id: 'decor', align: 'top-left', ...SIZE, layer: 'background', frame: { fill: '#e5b84c', stroke: { widthPt: 1, color: '#8a6417' } }, shape: kind, body: [], ...extra }
}

function templateDocument(item: PlacedNode): TypstDocument {
   return flowDocument([leaf('flow', 'p')], { masters: [testMaster({ items: [item] })] })
}

function decor(): PlacedNode {
   return findNode(current, 'decor')?.node as PlacedNode
}

function applyCommit(undoKind: string, operation: (document: TypstDocument) => OperationResult, show: (document: TypstDocument) => void): readonly string[] {
   const result = operation(current)
   if (result.touched.length === 0) return []
   commits.push(undoKind)
   current = result.document
   show(result.document)
   return result.touched
}

function Harness({ lang }: { lang: Lang }) {
   const [document, setDocument] = useState(current)
   const editing = {
      document,
      commit: (undoKind: string, operation: (document: TypstDocument) => OperationResult) => applyCommit(undoKind, operation, setDocument),
      selectedId: 'decor',
      templateMode: 'master',
      positionNote: null,
      overlappingItem: null,
      deleteRefused: null,
      nameFocus: null,
      focusName: () => {},
      selectedGuide: null,
      selectGuide: () => {},
      guideFieldFocus: null,
      focusGuideField: () => {},
      openEditor: () => {},
      select: () => {},
      reveal: () => {},
      requestPosition: () => {},
      noteDeleteRefused: () => {},
   } as unknown as TypstEditing
   const panel = createElement(TypstBlockPanel)
   return createElement(LangProvider, { lang, setLang: () => {}, children: createElement(ToastProvider, { children:
      createElement(RuleBuilderContext.Provider, { value: { request: null, visibilityPicker: null, focusedCell: null } as unknown as RuleBuilder, children:
         createElement(TypstEditingProvider, { value: editing, children: createElement(FieldChipProvider, { children: panel }) }) }) }) })
}

function show(document: TypstDocument, lang: Lang = 'en'): void {
   current = document
   act(() => root.render(createElement('div')))
   act(() => root.render(createElement(Harness, { lang })))
}

function shapeSection(): HTMLElement {
   const element = container.querySelector<HTMLElement>('[data-panel-section="shape"]')
   if (element === null) throw new Error('no Shape section')
   return element
}

function sectionTitle(): string {
   return shapeSection().querySelector('button[aria-expanded]')?.textContent ?? ''
}

function labels(): string[] {
   return Array.from(shapeSection().querySelectorAll('[data-field-label]')).map(label => label.textContent ?? '')
}

function convertButton(): HTMLButtonElement | null {
   return shapeSection().querySelector<HTMLButtonElement>('[data-convert-to-path] button')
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
   document.body.innerHTML = ''
})

describe('Convert to path', () => {
   it('closes the section of a polygon and a star, after Opacity, with its one-way note', () => {
      for (const kind of [{ kind: 'polygon', sides: 6 }, { kind: 'star', points: 5, innerRatio: 0.45 }] as PlacedShape[]) {
         show(templateDocument(shape(kind)))
         const convert = shapeSection().querySelector('[data-convert-to-path]')
         expect(convert?.textContent).toBe('Convert to pathOne way: the shape keeps its look and becomes points you can edit.')
         expect(convert?.previousElementSibling?.querySelector('[data-field-label]')?.textContent).toBe('Opacity')
      }
   })

   it('is not offered on a rectangle, an ellipse or a line', () => {
      for (const kind of [{ kind: 'rectangle' }, { kind: 'ellipse' }] as PlacedShape[]) {
         show(templateDocument(shape(kind)))
         expect(convertButton()).toBeNull()
      }
      const { height: _height, ...line } = shape({ kind: 'line' })
      show(templateDocument(line as PlacedNode))
      expect(convertButton()).toBeNull()
   })

   it('turns a star into a path in one undo step, its frame, paint and opacity kept', () => {
      show(templateDocument(shape({ kind: 'star', points: 5, innerRatio: 0.45 }, { opacity: 0.4 })))
      act(() => convertButton()?.click())
      expect(commits).toEqual(['typst-prop:decor:shape'])
      expect(decor()).toMatchObject({ shape: pathFromStar(5, 0.45), opacity: 0.4, frame: { fill: '#e5b84c', stroke: { widthPt: 1, color: '#8a6417' } }, ...SIZE })
   })
})

describe('the Path section', () => {
   it('holds Fill, Stroke and Opacity with no Kind strip, then its points and Edit points, waiting for point editing', () => {
      show(templateDocument(shape(pathFromStar(5, 0.45))))
      expect(sectionTitle()).toBe('Path')
      expect(container.querySelector('[data-panel-kind]')?.textContent).toBe('Path')
      const shown = labels()
      expect(shown).not.toContain('Kind')
      expect(shown.indexOf('Fill')).toBe(0)
      expect(shown.indexOf('Stroke')).toBeGreaterThan(0)
      expect(shown.at(-1)).toBe('Opacity')
      expect(shapeSection().querySelector('[role="radiogroup"][aria-label="Kind"]')).toBeNull()
      expect(convertButton()).toBeNull()
      const info = shapeSection().querySelector('[data-path-info]')
      expect(info?.querySelector('span')?.textContent).toBe('10 points, closed. The frame is the curve\'s bounds: 40 x 25 mm.')
      const editPoints = info?.querySelector('button')
      expect(editPoints?.textContent).toBe('Edit points')
      expect(editPoints?.disabled).toBe(true)
   })

   it('says when a path is open', () => {
      show(templateDocument(shape({ kind: 'path', closed: false, nodes: [{ x: 0, y: 1 }, { x: 0.5, y: 0 }, { x: 1, y: 1 }] })))
      expect(shapeSection().querySelector('[data-path-info] span')?.textContent).toBe('3 points, open. The frame is the curve\'s bounds: 40 x 25 mm.')
   })

   it('reads in French with its accents', () => {
      show(templateDocument(shape(pathFromStar(5, 0.45))), 'fr')
      expect(sectionTitle()).toBe('Trac\u00e9')
      expect(shapeSection().querySelector('[data-path-info] span')?.textContent).toBe('10 points, ferm\u00e9. Le cadre \u00e9pouse la courbe : 40 x 25 mm.')
      expect(shapeSection().querySelector('[data-path-info] button')?.textContent).toBe('Modifier les points')
      show(templateDocument(shape({ kind: 'polygon', sides: 6 })), 'fr')
      expect(convertButton()?.textContent).toBe('Convertir en trac\u00e9')
   })
})
