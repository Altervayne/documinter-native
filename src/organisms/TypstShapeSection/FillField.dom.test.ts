// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { FieldChipProvider } from '../../contexts/FieldChipContext'
import { LangProvider } from '../../contexts/LangContext'
import { ToastProvider } from '../../contexts/ToastContext'
import { TypstEditingProvider, type TypstCommitOptions, type TypstEditing } from '../../contexts/TypstEditingContext'
import { RuleBuilderContext, type RuleBuilder } from '../../contexts/ruleBuilder'
import { TypstBlockPanel } from '../TypstBlockPanel'
import { flowDocument, leaf, testMaster } from '../../lib/typst/emitTestDocuments'
import { findNode } from '../../lib/typst/model/nodeIndex'
import type { Lang } from '../../lib/i18n'
import type { OperationResult, PlacedGradient, PlacedNode, PlacedPaint, TypstDocument } from '../../lib/typst/model/types'

// The Fill editor of the Shape section over a stand-in editing seam that applies each commit and keeps its undo kind
// and options: the four modes and the paint each one starts from, a gradient's type, a stop added, moved and removed,
// the two stops that always stay, one commit per drag, and a pattern's preset, color and spacing.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

interface Commit {
   undoKind: string
   options:  TypstCommitOptions | undefined
}

let container: HTMLDivElement
let root: Root
let commits: Commit[]
let current: TypstDocument

const SIZE = { dx: { unit: 'mm', value: 10 }, dy: { unit: 'mm', value: 10 }, width: { unit: 'mm', value: 40 }, height: { unit: 'mm', value: 25 } } as const

const TWO_STOPS: PlacedGradient = {
   kind: 'gradient', type: 'linear',
   stops: [{ color: '#1b365d', at: 0 }, { color: '#3f8fb5', at: 1 }],
}

function shape(fill: PlacedPaint | undefined): PlacedNode {
   return { kind: 'placed', id: 'box', align: 'top-left', ...SIZE, layer: 'background', frame: fill === undefined ? undefined : { fill }, shape: { kind: 'rectangle' }, body: [] }
}

function templateDocument(node: PlacedNode): TypstDocument {
   return flowDocument([leaf('flow', 'p')], { masters: [testMaster({ items: [node] })] })
}

function fillOf(): PlacedPaint | undefined {
   return (findNode(current, 'box')?.node as PlacedNode).frame?.fill
}

function gradientOf(): PlacedGradient {
   const fill = fillOf()
   if (typeof fill !== 'object' || fill.kind !== 'gradient') throw new Error('the fill is not a gradient')
   return fill
}

function applyCommit(
   undoKind: string,
   operation: (document: TypstDocument) => OperationResult,
   options: TypstCommitOptions | undefined,
   show: (document: TypstDocument) => void,
): readonly string[] {
   const result = operation(current)
   if (result.touched.length === 0) return []
   commits.push({ undoKind, options })
   current = result.document
   show(result.document)
   return result.touched
}

function Harness({ lang }: { lang: Lang }) {
   const [document, setDocument] = useState(current)
   const editing = {
      document,
      commit: (undoKind: string, operation: (document: TypstDocument) => OperationResult, options?: TypstCommitOptions) => applyCommit(undoKind, operation, options, setDocument),
      selectedId: 'box',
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
   return createElement(LangProvider, { lang, setLang: () => {}, children: createElement(ToastProvider, { children:
      createElement(RuleBuilderContext.Provider, { value: { request: null, visibilityPicker: null, focusedCell: null } as unknown as RuleBuilder, children:
         createElement(TypstEditingProvider, { value: editing, children: createElement(FieldChipProvider, { children: createElement(TypstBlockPanel) }) }) }) }) })
}

function show(fill: PlacedPaint | undefined, lang: Lang = 'en'): void {
   current = templateDocument(shape(fill))
   act(() => root.render(createElement('div')))
   act(() => root.render(createElement(Harness, { lang })))
}

function section(): HTMLElement {
   const element = container.querySelector<HTMLElement>('[data-panel-section="shape"]')
   if (element === null) throw new Error('no shape section')
   return element
}

function labels(): string[] {
   return Array.from(section().querySelectorAll('[data-field-label]')).map(label => label.textContent ?? '')
}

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

function input(label: string): HTMLInputElement {
   const found = section().querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)
   if (found === null) throw new Error(`no ${label} field`)
   return found
}

/** The stop bar, 100 px wide from 0 so that a clientX is a percent. */
function bar(): HTMLElement {
   const element = container.querySelector<HTMLElement>('[data-gradient-bar]')
   if (element === null) throw new Error('no stop bar')
   element.getBoundingClientRect = () => ({ left: 0, right: 100, width: 100, top: 0, bottom: 36, height: 36, x: 0, y: 0, toJSON: () => ({}) })
   return element
}

function handles(): HTMLElement[] {
   return Array.from(container.querySelectorAll<HTMLElement>('[data-gradient-stop]'))
}

function pointer(target: Element, type: 'pointerdown' | 'pointermove' | 'pointerup', clientX: number): void {
   act(() => { target.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX, button: 0 })) })
}

function drag(handle: Element, from: number, to: number): void {
   pointer(handle, 'pointerdown', from)
   pointer(handle, 'pointermove', to)
   pointer(handle, 'pointerup', to)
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

describe('the Fill modes', () => {
   it('offers None, Solid, Gradient and Pattern, and shows only the controls of the chosen one', () => {
      show('#e8eef6')
      expect(Array.from(container.querySelectorAll('[role="radiogroup"][aria-label="Fill"] button')).map(button => button.textContent)).toEqual(['None', 'Solid', 'Gradient', 'Pattern'])
      expect(labels()).toContain('Color')
      expect(container.querySelector('[data-gradient-bar]')).toBeNull()
      show(TWO_STOPS)
      expect(labels().slice(2, 7)).toEqual(['Fill', 'Type', 'Stops', 'Stop color', 'Position'])
      expect(container.querySelector('[data-tiling-tiles]')).toBeNull()
      show({ kind: 'tiling', preset: 'dots', color: '#8fa9c7', spacing: { unit: 'mm', value: 2.5 } })
      expect(container.querySelectorAll('[data-tiling-tiles] button')).toHaveLength(5)
      expect(container.querySelector('[data-gradient-bar]')).toBeNull()
   })

   it('starts each mode from the color the fill has, as one undo step of its own', () => {
      show('#2f6b4f')
      click(radio('Fill', 'Gradient'))
      expect(fillOf()).toEqual({ kind: 'gradient', type: 'linear', stops: [{ color: '#2f6b4f', at: 0 }, { color: '#2f6b4f00', at: 1 }] })
      click(radio('Fill', 'Pattern'))
      expect(fillOf()).toEqual({ kind: 'tiling', preset: 'stripes', color: '#2f6b4f', spacing: { unit: 'mm', value: 2.5 } })
      click(radio('Fill', 'Solid'))
      expect(fillOf()).toBe('#2f6b4f')
      click(radio('Fill', 'None'))
      expect(fillOf()).toBeUndefined()
      expect(commits).toHaveLength(4)
      expect(commits.every(commit => commit.undoKind === 'typst-prop:box:frame-fill' && commit.options?.coalesce === false)).toBe(true)
   })

   it('carries a gradient\'s first stop to Solid and to Pattern, and starts from the starting color out of None', () => {
      show(TWO_STOPS)
      click(radio('Fill', 'Solid'))
      expect(fillOf()).toBe('#1b365d')
      show(TWO_STOPS)
      click(radio('Fill', 'Pattern'))
      expect(fillOf()).toMatchObject({ kind: 'tiling', color: '#1b365d' })
      show(undefined)
      click(radio('Fill', 'Gradient'))
      expect(gradientOf().stops[0].color).toBe('#e8eef6')
   })

   it('keeps the angle across Linear and Conic, drops it for Radial, and says what a radial gradient reaches', () => {
      show({ ...TWO_STOPS, angle: 90 })
      expect(labels()).toContain('Angle')
      click(radio('Type', 'Conic'))
      expect(gradientOf()).toMatchObject({ type: 'conic', angle: 90 })
      click(radio('Type', 'Radial'))
      expect(gradientOf().type).toBe('radial')
      expect(gradientOf().angle).toBeUndefined()
      expect(labels()).not.toContain('Angle')
      expect(container.querySelector('[data-gradient-help]')?.textContent).toBe('A radial gradient runs from the center out to every edge of the frame.')
      expect(commits.map(commit => commit.options?.coalesce)).toEqual([false, false])
   })

   it('writes a typed angle and leaves a zero angle out', () => {
      show(TWO_STOPS)
      typeInto(input('Angle'), '45')
      expect(gradientOf().angle).toBe(45)
      typeInto(input('Angle'), '0')
      expect(gradientOf().angle).toBeUndefined()
   })
})

describe('the gradient stops', () => {
   it('adds a stop where the bar is clicked, colored as the gradient is there, and selects it', () => {
      show(TWO_STOPS)
      pointer(bar(), 'pointerdown', 50)
      const { stops } = gradientOf()
      expect(stops.map(stop => stop.at)).toEqual([0, 0.5, 1])
      expect(stops[1].color).toMatch(/^#[0-9a-f]{6}$/)
      expect(input('Position').value).toBe('50')
      expect(handles()[1].className).toContain('z-10')
      expect(handles()[0].className).not.toContain('z-10')
      expect(commits).toHaveLength(1)
      expect(commits[0].options?.coalesce).toBe(false)
   })

   it('moves a stop in one commit, on release, and holds it between its neighbours', () => {
      show({ ...TWO_STOPS, stops: [{ color: '#1b365d', at: 0 }, { color: '#25527f', at: 0.5 }, { color: '#3f8fb5', at: 1 }] })
      bar()
      const middle = handles()[1]
      pointer(middle, 'pointerdown', 50)
      pointer(middle, 'pointermove', 62)
      pointer(middle, 'pointermove', 70)
      expect(commits).toEqual([])
      expect(gradientOf().stops[1].at).toBe(0.5)
      pointer(middle, 'pointerup', 70)
      expect(commits).toHaveLength(1)
      expect(gradientOf().stops.map(stop => stop.at)).toEqual([0, 0.7, 1])
      drag(handles()[1], 70, 150)
      expect(gradientOf().stops.map(stop => stop.at)).toEqual([0, 1, 1])
      drag(handles()[1], 100, -40)
      expect(gradientOf().stops.map(stop => stop.at)).toEqual([0, 0, 1])
   })

   it('records one undo step per drag, and none for a click on a stop', () => {
      show(TWO_STOPS)
      pointer(bar(), 'pointerdown', 30)
      expect(commits).toHaveLength(1)
      drag(handles()[1], 30, 40)
      drag(handles()[1], 40, 55)
      expect(commits).toHaveLength(3)
      expect(commits.map(commit => commit.undoKind)).toEqual(Array(3).fill('typst-prop:box:frame-fill'))
      expect(commits.map(commit => commit.options?.coalesce)).toEqual([false, false, false])
      pointer(handles()[0], 'pointerdown', 0)
      pointer(handles()[0], 'pointerup', 0)
      expect(commits).toHaveLength(3)
      expect(input('Position').value).toBe('0')
   })

   it('moves the selected stop to a typed position and refuses to pass its neighbour', () => {
      show({ ...TWO_STOPS, stops: [{ color: '#1b365d', at: 0 }, { color: '#25527f', at: 0.5 }, { color: '#3f8fb5', at: 1 }] })
      pointer(handles()[1], 'pointerdown', 50)
      pointer(handles()[1], 'pointerup', 50)
      typeInto(input('Position'), '30')
      expect(gradientOf().stops.map(stop => stop.at)).toEqual([0, 0.3, 1])
      typeInto(input('Position'), '100')
      expect(gradientOf().stops.map(stop => stop.at)).toEqual([0, 1, 1])
   })

   it('recolors the selected stop with its alpha', () => {
      show(TWO_STOPS)
      pointer(handles()[1], 'pointerdown', 100)
      pointer(handles()[1], 'pointerup', 100)
      click(section().querySelector('button[aria-label="Stop color"]')!)
      typeInto(document.body.querySelector<HTMLInputElement>('.pqc-hex-input')!, '2f6b4f80')
      expect(gradientOf().stops).toEqual([{ color: '#1b365d', at: 0 }, { color: '#2f6b4f80', at: 1 }])
   })

   it('removes the selected stop, and refuses once only two are left', () => {
      show({ ...TWO_STOPS, stops: [{ color: '#1b365d', at: 0 }, { color: '#25527f', at: 0.5 }, { color: '#3f8fb5', at: 1 }] })
      const remove = section().querySelector<HTMLButtonElement>('button[aria-label="Remove stop"]')!
      pointer(handles()[1], 'pointerdown', 50)
      pointer(handles()[1], 'pointerup', 50)
      expect(remove.disabled).toBe(false)
      click(remove)
      expect(gradientOf().stops.map(stop => stop.color)).toEqual(['#1b365d', '#3f8fb5'])
      expect(commits).toHaveLength(1)
      expect(remove.disabled).toBe(true)
      click(remove)
      act(() => { handles()[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true })) })
      expect(gradientOf().stops).toHaveLength(2)
      expect(commits).toHaveLength(1)
   })

   it('moves a focused stop by the arrow keys and removes it with Delete', () => {
      show({ ...TWO_STOPS, stops: [{ color: '#1b365d', at: 0 }, { color: '#25527f', at: 0.5 }, { color: '#3f8fb5', at: 1 }] })
      const key = (name: string, shiftKey = false) => act(() => { handles()[1].dispatchEvent(new KeyboardEvent('keydown', { key: name, shiftKey, bubbles: true })) })
      key('ArrowRight')
      expect(gradientOf().stops[1].at).toBe(0.51)
      key('ArrowLeft', true)
      expect(gradientOf().stops[1].at).toBe(0.41)
      key('Delete')
      expect(gradientOf().stops).toHaveLength(2)
   })
})

describe('the Pattern fields', () => {
   const tiling = { kind: 'tiling', preset: 'stripes', color: '#8fa9c7', spacing: { unit: 'mm', value: 2.5 } } as const

   it('picks a preset from the tiles, one undo step each, keeping the color and the spacing', () => {
      show(tiling)
      const tiles = () => Array.from(container.querySelectorAll<HTMLButtonElement>('[data-tiling-tiles] button'))
      expect(tiles().map(tile => tile.title)).toEqual(['Stripes', 'Dots', 'Grid', 'Hatch', 'Checks'])
      expect(tiles()[0].getAttribute('aria-checked')).toBe('true')
      click(tiles()[3])
      expect(fillOf()).toEqual({ ...tiling, preset: 'hatch' })
      expect(tiles()[3].getAttribute('aria-checked')).toBe('true')
      expect(commits).toHaveLength(1)
      expect(commits[0].options?.coalesce).toBe(false)
      click(tiles()[3])
      expect(commits).toHaveLength(1)
   })

   it('writes the spacing and the color, with its alpha', () => {
      show(tiling)
      expect(labels().slice(2, 5)).toEqual(['Fill', 'Color', 'Spacing'])
      typeInto(input('Spacing'), '4')
      expect(fillOf()).toEqual({ ...tiling, spacing: { unit: 'mm', value: 4 } })
      click(section().querySelector('button[aria-label="Pattern color"]')!)
      typeInto(document.body.querySelector<HTMLInputElement>('.pqc-hex-input')!, '1b365dcc')
      expect(fillOf()).toMatchObject({ kind: 'tiling', color: '#1b365dcc' })
   })
})

describe('the Fill editor in French', () => {
   it('reads with its accents, radial help line included', () => {
      show({ ...TWO_STOPS, type: 'radial' }, 'fr')
      expect(Array.from(container.querySelectorAll('[role="radiogroup"][aria-label="Remplissage"] button')).map(button => button.textContent)).toEqual(['Aucun', 'Uni', 'D\u00e9grad\u00e9', 'Motif'])
      expect(labels().slice(2, 7)).toEqual(['Remplissage', 'Type', '\u00c9tapes', 'Couleur de l\'\u00e9tape', 'Position'])
      expect(container.querySelector('[data-gradient-help]')?.textContent).toBe('Un d\u00e9grad\u00e9 radial va du centre jusqu\'\u00e0 chaque bord du cadre.')
   })
})
