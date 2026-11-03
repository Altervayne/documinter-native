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
import { findNode, masterList } from '../../lib/typst/model/nodeIndex'
import type { Lang } from '../../lib/i18n'
import type { OperationResult, PlacedNode, TypstDocument } from '../../lib/typst/model/types'

// The Shape section of the Block panel over a stand-in editing seam that applies each commit: where it sits among the
// sections, the fields of each kind, a kind switch that keeps the paint, the stroke parts that only show with a
// stroke, an opacity that commits once on release, a color that carries its alpha, and the Order buttons.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root
let commits: string[]
let current: TypstDocument

const SIZE = { dx: { unit: 'mm', value: 10 }, dy: { unit: 'mm', value: 10 }, width: { unit: 'mm', value: 40 }, height: { unit: 'mm', value: 25 } } as const

function shape(id: string, extra: Partial<PlacedNode> = {}): PlacedNode {
   return { kind: 'placed', id, align: 'top-left', ...SIZE, layer: 'background', frame: { fill: '#e8eef6' }, shape: { kind: 'rectangle' }, body: [], ...extra }
}

function line(extra: Partial<PlacedNode> = {}): PlacedNode {
   const { height: _height, ...size } = SIZE
   return { kind: 'placed', id: 'rule', align: 'top-left', ...size, layer: 'background', frame: { stroke: { widthPt: 1, color: '#7d8a9c' } }, shape: { kind: 'line' }, body: [], ...extra }
}

function templateDocument(items: PlacedNode[]): TypstDocument {
   return flowDocument([leaf('flow', 'p')], { masters: [testMaster({ items })] })
}

function nodeOf(id: string): PlacedNode {
   return findNode(current, id)?.node as PlacedNode
}

function applyCommit(undoKind: string, operation: (document: TypstDocument) => OperationResult, show: (document: TypstDocument) => void): readonly string[] {
   const result = operation(current)
   if (result.touched.length === 0) return []
   commits.push(undoKind)
   current = result.document
   show(result.document)
   return result.touched
}

function Harness({ selectedId, lang }: { selectedId: string; lang: Lang }) {
   const [document, setDocument] = useState(current)
   const editing = {
      document,
      commit: (undoKind: string, operation: (document: TypstDocument) => OperationResult) => applyCommit(undoKind, operation, setDocument),
      selectedId,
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

function show(document: TypstDocument, selectedId: string, lang: Lang = 'en'): void {
   current = document
   act(() => root.render(createElement('div')))
   act(() => root.render(createElement(Harness, { selectedId, lang })))
}

function section(id: string): HTMLElement {
   const element = container.querySelector<HTMLElement>(`[data-panel-section="${id}"]`)
   if (element === null) throw new Error(`no ${id} section`)
   return element
}

function labels(within: Element = container): string[] {
   return Array.from(within.querySelectorAll('[data-field-label]')).map(label => label.textContent ?? '')
}

function sections(): string[] {
   return Array.from(container.querySelectorAll('[data-panel-section]')).map(element => element.getAttribute('data-panel-section') ?? '')
}

/** An option of the radio group named `group`: the Fill and the Dash toggles both have a Solid. */
function radio(group: string, label: string): HTMLButtonElement {
   const toggle = container.querySelector<HTMLElement>(`[role="radiogroup"][aria-label="${group}"]`)
   const found = Array.from(toggle?.querySelectorAll<HTMLButtonElement>('button[role="radio"]') ?? []).find(element => element.title === label || element.textContent === label)
   if (found === undefined) throw new Error(`no ${label} option in ${group}`)
   return found
}

function click(element: Element): void {
   act(() => (element as HTMLElement).click())
}

function typeInto(field: HTMLInputElement, value: string): void {
   act(() => {
      field.focus()
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
      setter?.call(field, value)
      field.dispatchEvent(new Event('input', { bubbles: true }))
      field.blur()
   })
}

function input(label: string, within: Element = container): HTMLInputElement {
   const found = within.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)
   if (found === null) throw new Error(`no ${label} field`)
   return found
}

function slider(label: string): HTMLElement {
   const found = container.querySelector<HTMLElement>(`[role="slider"][aria-label="${label}"]`)
   if (found === null) throw new Error(`no ${label} slider`)
   return found
}

function pointer(target: Element, type: 'pointerdown' | 'pointermove' | 'pointerup', clientX: number): void {
   act(() => { target.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX, button: 0 })) })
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

describe('the Shape section', () => {
   it('sits above Placement and holds a rectangle\'s Kind, Corner radius, Fill, Stroke and Opacity', () => {
      show(templateDocument([shape('box')]), 'box')
      expect(sections()).toEqual(['shape', 'placement', 'frame', 'template'])
      expect(labels(section('shape'))).toEqual(['Kind', 'Corner radius', 'Fill', 'Color', 'Stroke', 'Width', 'Opacity'])
      expect(container.querySelector('[data-panel-kind]')?.textContent).toBe('Rectangle')
      expect(labels(section('frame'))).toEqual(['Width', 'Height', 'Rotation'])
   })

   it('shows each kind\'s own fields: Sides for a polygon, Points and Inner ratio for a star, none for an ellipse', () => {
      show(templateDocument([shape('box', { shape: { kind: 'polygon', sides: 6 } })]), 'box')
      expect(labels(section('shape')).slice(0, 2)).toEqual(['Kind', 'Sides'])
      show(templateDocument([shape('box', { shape: { kind: 'star', points: 5, innerRatio: 0.45 } })]), 'box')
      expect(labels(section('shape')).slice(0, 3)).toEqual(['Kind', 'Points', 'Inner ratio'])
      show(templateDocument([shape('box', { shape: { kind: 'ellipse' } })]), 'box')
      expect(labels(section('shape')).slice(0, 2)).toEqual(['Kind', 'Fill'])
   })

   it('keeps the fill, the stroke and the opacity when the kind switches, in one undo step of its own', () => {
      const stroke = { widthPt: 2, color: '#1b365d', dash: 'dashed' as const }
      show(templateDocument([shape('box', { opacity: 0.4, frame: { fill: '#e5b84c', stroke } })]), 'box')
      click(radio('Kind', 'Star'))
      expect(nodeOf('box').shape).toEqual({ kind: 'star', points: 5, innerRatio: 0.45 })
      expect(nodeOf('box').frame).toEqual({ fill: '#e5b84c', stroke })
      expect(nodeOf('box').opacity).toBe(0.4)
      click(radio('Kind', 'Polygon'))
      expect(nodeOf('box').shape).toEqual({ kind: 'polygon', sides: 6 })
      expect(commits).toEqual(['typst-prop:box:shape', 'typst-prop:box:shape'])
   })

   it('writes the sides, the points and the corner radius the fields are given', () => {
      show(templateDocument([shape('box', { shape: { kind: 'polygon', sides: 6 } })]), 'box')
      typeInto(input('Sides'), '8')
      expect(nodeOf('box').shape).toEqual({ kind: 'polygon', sides: 8 })
      show(templateDocument([shape('box')]), 'box')
      typeInto(input('Corner radius'), '5')
      expect(nodeOf('box').frame?.radius).toEqual({ unit: 'mm', value: 5 })
   })

   it('hides Dash, Cap and Join until there is a stroke, and stores the defaults as nothing', () => {
      show(templateDocument([shape('box')]), 'box')
      expect(labels(section('shape'))).not.toContain('Dash')
      expect(labels(section('shape'))).not.toContain('Cap')
      expect(labels(section('shape'))).not.toContain('Join')
      expect(input('Stroke width').disabled).toBe(true)
      show(templateDocument([shape('box', { frame: { fill: '#e8eef6', stroke: { widthPt: 1, color: '#7d8a9c' } } })]), 'box')
      expect(labels(section('shape'))).toEqual(['Kind', 'Corner radius', 'Fill', 'Color', 'Stroke', 'Width', 'Dash', 'Cap', 'Join', 'Opacity'])
      click(radio('Dash', 'Dashed'))
      click(radio('Cap', 'Round cap'))
      click(radio('Join', 'Bevel join'))
      expect(nodeOf('box').frame?.stroke).toEqual({ widthPt: 1, color: '#7d8a9c', dash: 'dashed', cap: 'round', join: 'bevel' })
      click(radio('Dash', 'Solid'))
      click(radio('Cap', 'Flat cap'))
      click(radio('Join', 'Miter join'))
      expect(nodeOf('box').frame?.stroke).toEqual({ widthPt: 1, color: '#7d8a9c' })
   })

   it('switches the fill between None and Solid', () => {
      show(templateDocument([shape('box')]), 'box')
      click(radio('Fill', 'None'))
      expect(nodeOf('box').frame).toBeUndefined()
      expect(labels(section('shape'))).not.toContain('Color')
      click(radio('Fill', 'Solid'))
      expect(nodeOf('box').frame?.fill).toBe('#e8eef6')
   })

   it('commits the opacity once, on release, and never stores full opacity', () => {
      show(templateDocument([shape('box')]), 'box')
      const opacity = slider('Opacity')
      const track = opacity.closest('.app-slider') as HTMLElement
      track.getBoundingClientRect = () => ({ left: 0, right: 100, width: 100, top: 0, bottom: 10, height: 10, x: 0, y: 0, toJSON: () => ({}) })
      track.setPointerCapture = () => {}
      track.releasePointerCapture = () => {}
      pointer(track, 'pointerdown', 99)
      pointer(track, 'pointermove', 40)
      expect(commits).toEqual([])
      expect(nodeOf('box').opacity).toBeUndefined()
      pointer(track, 'pointerup', 40)
      expect(commits).toEqual(['typst-prop:box:opacity'])
      expect(nodeOf('box').opacity).toBeCloseTo(0.4, 1)
      typeInto(input('Opacity'), '100')
      expect(nodeOf('box').opacity).toBeUndefined()
   })

   it('offers the picker an opacity slider and stores the hex with its alpha', () => {
      show(templateDocument([shape('box')]), 'box')
      click(section('shape').querySelector('button[aria-label="Fill color"]')!)
      expect(document.body.querySelector('.pqc-alpha')).not.toBeNull()
      const hex = document.body.querySelector<HTMLInputElement>('.pqc-hex-input')!
      typeInto(hex, '2f6b4f80')
      expect(nodeOf('box').frame?.fill).toBe('#2f6b4f80')
      act(() => { document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })) })
      click(section('shape').querySelector('button[aria-label="Stroke color"]')!)
      typeInto(document.body.querySelector<HTMLInputElement>('.pqc-hex-input')!, '1b365dcc')
      expect(nodeOf('box').frame?.stroke).toEqual({ widthPt: 1, color: '#1b365dcc' })
   })

   it('gives a line its Stroke, Length, Angle and Opacity, and no Frame section', () => {
      show(templateDocument([line()]), 'rule')
      expect(sections()).toEqual(['shape', 'placement', 'template'])
      expect(container.querySelector('[data-panel-kind]')?.textContent).toBe('Line')
      expect(labels(section('shape'))).toEqual(['Stroke', 'Width', 'Dash', 'Cap', 'Join', 'Length', 'Angle', 'Opacity'])
      typeInto(input('Angle'), '45')
      expect(nodeOf('rule').rotation).toBe(45)
      typeInto(input('Length'), '80')
      expect(nodeOf('rule').width).toEqual({ unit: 'mm', value: 80 })
      expect(nodeOf('rule').height).toBeUndefined()
   })

   it('reads in French with its accents', () => {
      show(templateDocument([shape('box', { shape: { kind: 'star', points: 5, innerRatio: 0.45 }, frame: { fill: '#e5b84c', stroke: { widthPt: 1, color: '#7d8a9c' } } })]), 'box', 'fr')
      expect(labels(section('shape'))).toEqual(['Type', 'Branches', 'Rapport int\u00e9rieur', 'Remplissage', 'Couleur', 'Contour', '\u00c9paisseur', 'Tirets', 'Bout', 'Jonction', 'Opacit\u00e9'])
      expect(container.querySelector('[data-panel-kind]')?.textContent).toBe('\u00c9toile')
   })
})

describe('the Order buttons', () => {
   const document3 = () => templateDocument([shape('back'), shape('middle'), shape('front')])
   const order = () => container.querySelector<HTMLElement>('[data-arrange]')!
   const disabledSteps = () => Array.from(order().querySelectorAll<HTMLButtonElement>('button')).map(button => button.getAttribute('aria-disabled') === 'true')
   const itemIds = () => masterList(current.masters[0], 'items', null)?.map(node => node.id)

   it('steps the item through the stacking order, one undo step each, and disables the end it is at', () => {
      show(document3(), 'middle')
      expect(labels(section('placement'))).toContain('Order')
      expect(disabledSteps()).toEqual([false, false, false, false])
      click(order().querySelector<HTMLButtonElement>('button[title^="Bring forward"]')!)
      expect(itemIds()).toEqual(['back', 'front', 'middle'])
      expect(commits).toEqual(['typst-prop:middle:restack'])
      show(current, 'middle')
      expect(disabledSteps()).toEqual([true, false, true, false])
      click(order().querySelector<HTMLButtonElement>('button[title^="To back"]')!)
      expect(itemIds()).toEqual(['middle', 'back', 'front'])
   })

   it('names the shortcut in each button\'s tooltip and in the help line', () => {
      show(document3(), 'middle')
      const titles = Array.from(order().querySelectorAll('button')).map(button => button.title)
      expect(titles).toEqual(['Bring forward (Ctrl+\u2191)', 'Send back (Ctrl+\u2193)', 'To front (Ctrl+Shift+\u2191)', 'To back (Ctrl+Shift+\u2193)'])
      expect(section('placement').textContent).toContain('Ctrl+\u2191 and Ctrl+\u2193 step one')
   })

   it('is left out for a flow item', () => {
      const flowItem: PlacedNode = { kind: 'placed', id: 'floating', dx: SIZE.dx, dy: SIZE.dy, width: SIZE.width, body: [leaf('inside', 'p')] }
      show(flowDocument([leaf('flow', 'p'), flowItem], { masters: [testMaster({ items: [shape('back')] })] }), 'floating')
      expect(container.querySelector('[data-arrange]')).toBeNull()
    })
})
