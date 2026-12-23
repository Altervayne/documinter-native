// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement, useEffect, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { FieldChipProvider } from '../contexts/FieldChipContext'
import { LangProvider } from '../contexts/LangContext'
import { RuleBuilderProvider } from '../contexts/RuleBuilderContext'
import { SampleWindowProvider } from '../contexts/SampleWindowContext'
import { ToastProvider } from '../contexts/ToastContext'
import { TypstEditingProvider, type TypstEditing } from '../contexts/TypstEditingContext'
import { TypstShellProvider } from '../contexts/TypstShellContext'
import { createCompileProgressStore } from '../hooks/useTypstCompile'
import { useTypstEditingState } from '../hooks/useTypstEditingState'
import { createTextCaretStore, type TextCaretStore } from '../hooks/useTypstTextEditing'
import { FIT_WIDTH } from '../lib/typst/canvasZoom'
import { flowDocument, leaf } from '../lib/typst/emitTestDocuments'
import { findNode } from '../lib/typst/model/nodeIndex'
import { TypstCanvasEditor } from './TypstCanvasEditor'
import type { TypstPreviewResult } from '../lib/typst/compilePreview'
import type { BlockNode, OperationResult, TypstDocument } from '../lib/typst/model/types'

// The format bar's color popover over the real canvas editor, its compile replaced: a paragraph printed on one line of
// page 0. The popover keeps the selection and the page's keys to itself, and each choice is one undo step.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const compiled = vi.hoisted(() => ({ state: null as unknown }))

vi.mock('../hooks/useTypstCompile', async importOriginal => ({
   ...await importOriginal<typeof import('../hooks/useTypstCompile')>(),
   useTypstCompile: () => compiled.state,
}))

vi.mock('@tauri-apps/api/core', async importOriginal => ({
   ...await importOriginal<typeof import('@tauri-apps/api/core')>(),
   convertFileSrc: (path: string, scheme: string) => `http://${scheme}.localhost/${path}`,
}))

const TEXT = 'Bonjour monde'
const TARGET = { nodeId: 'paragraph', field: { kind: 'richText' }, copy: null } as const
const PAGE = { hash: 'page-0', widthPt: 600, heightPt: 800 }

const DOCUMENT = flowDocument([leaf('paragraph', 'p', { richText: [{ text: TEXT }] })])

const RESULT: TypstPreviewResult = {
   ok: true, errors: [], warnings: [], pages: [PAGE],
   clickMap: [{ id: 'paragraph', page: 0, x: 60, y: 60, width: 480, height: 12 }],
   textGeometry: [{
      page: 0, node: 'paragraph', field: 'body',
      lines: [{ top: 60, baseline: 70, height: 12, clusters: [...TEXT].map((_, index) => [index, index + 1, 60 + index * 10, 10]) }],
   }],
}

class WidthObserver {
   private readonly callback: ResizeObserverCallback
   constructor(callback: ResizeObserverCallback) {
      this.callback = callback
   }
   observe(): void {
      this.callback([{ contentRect: { width: PAGE.widthPt, height: PAGE.heightPt } } as ResizeObserverEntry], this as unknown as ResizeObserver)
   }
   unobserve(): void {}
   disconnect(): void {}
}

let container: HTMLDivElement
let root: Root
let store: TextCaretStore
const stage: { current: TypstDocument; editing: TypstEditing | null; steps: number } = { current: DOCUMENT, editing: null, steps: 0 }

/** One commit that changes the document is one undo step. */
function commit(operation: (document: TypstDocument) => OperationResult, show: (document: TypstDocument) => void): readonly string[] {
   const result = operation(stage.current)
   if (result.touched.length === 0 || result.document === stage.current) return []
   stage.steps += 1
   stage.current = result.document
   show(result.document)
   return result.touched
}

function Workspace() {
   const [document, setDocument] = useState(stage.current)
   const state = useTypstEditingState('tab', document)
   const editing: TypstEditing = {
      ...state,
      textCaret: store,
      document,
      commit: (_undoKind, operation: (document: TypstDocument) => OperationResult) => commit(operation, setDocument),
      applyView: () => {},
      highlightDataFields: true,
      zoom: FIT_WIDTH,
      setZoom: () => {},
      showRulers: false,
      setShowRulers: () => {},
      showGuides: false,
      setShowGuides: () => {},
   }
   useEffect(() => { stage.editing = editing })
   return createElement(TypstEditingProvider, { value: editing, children:
      createElement(FieldChipProvider, { children: createElement(SampleWindowProvider, { children:
         createElement(RuleBuilderProvider, { children: createElement(TypstCanvasEditor, { documentKey: 'tab', meta: { title: 'Letter' } as never }) }) }) }) })
}

/** Mounts the editor, types in the paragraph, selects "Bonjour" and opens the bar's color popover. */
function openPopover(): void {
   act(() => root.render(createElement(LangProvider, { lang: 'en', setLang: () => {}, children: createElement(ToastProvider, { children:
      createElement(TypstShellProvider, { revealPanel: () => {}, children: createElement(Workspace) }) }) })))
   act(() => { stage.editing?.startEditing(TARGET) })
   act(() => store.set({ target: TARGET, selection: { anchor: 0, caret: { offset: 7, prefersEnd: false, goalX: null } }, page: 0, serial: 1 }))
   act(() => pageInput().focus())
   click(one('[data-format-color]'))
}

function one<Found extends HTMLElement>(selector: string): Found {
   const found = document.querySelector<Found>(selector)
   if (found === null) throw new Error(`Nothing matches ${selector}`)
   return found
}

const pageInput = (): HTMLElement => one('[data-typst-format-bar]') && one('textarea')
const hexField = (): HTMLInputElement => one('.pqc-hex-input')
const popover = (): HTMLElement | null => document.querySelector('.pqc-hex-input')

/** A click as a browser delivers it: a press that moves the focus unless it is refused, then the click. */
function click(element: HTMLElement): void {
   act(() => {
      element.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, cancelable: true }))
      const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
      element.dispatchEvent(press)
      if (!press.defaultPrevented) {
         const focused = element.closest<HTMLElement>('input, button, textarea, [tabindex]')
         if (focused !== null) focused.focus()
         else (document.activeElement as HTMLElement | null)?.blur()
      }
      element.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true }))
      element.click()
   })
}

function enterHex(value: string): void {
   const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
   act(() => {
      setter?.call(hexField(), value)
      hexField().dispatchEvent(new Event('input', { bubbles: true }))
   })
}

function keyDown(element: Element, key: string, init: KeyboardEventInit = {}): boolean {
   const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })
   act(() => { element.dispatchEvent(event) })
   return event.defaultPrevented
}

function runs(): BlockNode['richText'] {
   return (findNode(stage.current, 'paragraph')?.node as BlockNode).richText
}

const selection = (): unknown => store.get()?.selection
const SELECTED = { anchor: 0, caret: { offset: 7, prefersEnd: false, goalX: null } }

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   globalThis.ResizeObserver = WidthObserver as unknown as typeof ResizeObserver
   Object.assign(globalThis, { CSS: { escape: (value: string) => value } })
   // jsdom captures no pointer, which the picker's sliders ask for.
   Object.assign(Element.prototype, { setPointerCapture: () => {} })
   compiled.state = {
      progress: createCompileProgressStore(),
      result: RESULT, resultDocument: DOCUMENT, resultTitle: 'Letter', lastGoodResult: RESULT, lastGoodDocument: DOCUMENT, recompile: () => {},
   }
   stage.current = DOCUMENT
   stage.editing = null
   stage.steps = 0
   store = createTextCaretStore()
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   document.body.innerHTML = ''
})

describe('the color popover of the format bar', () => {
   it('keeps the focus and the selection in the hex field while a color is typed, and commits it once', () => {
      openPopover()
      click(hexField())
      expect(document.activeElement).toBe(hexField())
      expect(selection()).toEqual(SELECTED)
      for (const typed of ['a', 'a1', 'a1b', 'a1b2', 'a1b2c', 'a1b2c3']) {
         enterHex(typed)
         expect(document.activeElement).toBe(hexField())
         expect(stage.steps).toBe(0)
      }
      keyDown(hexField(), 'Enter')
      expect(runs()).toEqual([{ text: 'Bonjour', color: '#a1b2c3' }, { text: ' monde' }])
      expect(stage.steps).toBe(1)
      expect(selection()).toEqual(SELECTED)
      expect(document.activeElement).toBe(pageInput())
   })

   it('keeps the keys of the hex field from the page and the canvas', () => {
      openPopover()
      click(hexField())
      const flow = stage.current
      for (const key of ['Backspace', 'Delete', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']) {
         expect(keyDown(hexField(), key), key).toBe(false)
      }
      expect(keyDown(hexField(), 'b', { code: 'KeyB', ctrlKey: true })).toBe(false)
      expect(keyDown(hexField(), 'Enter')).toBe(false)
      expect(stage.current).toBe(flow)
      expect(stage.steps).toBe(0)
      expect(selection()).toEqual(SELECTED)
      expect(stage.editing?.textEditing).toEqual(TARGET)
      expect(popover()).not.toBeNull()
   })

   it('closes on Escape from the hex field and keeps the selection', () => {
      openPopover()
      click(hexField())
      keyDown(hexField(), 'Escape')
      expect(popover()).toBeNull()
      expect(selection()).toEqual(SELECTED)
      expect(stage.editing?.textEditing).toEqual(TARGET)
   })

   it('closes on Escape with the focus back on the page, typing on', () => {
      openPopover()
      click(hexField())
      enterHex('a1b2c3')
      keyDown(hexField(), 'Enter')
      expect(document.activeElement).toBe(pageInput())
      keyDown(pageInput(), 'Escape')
      expect(popover()).toBeNull()
      expect(selection()).toEqual(SELECTED)
      expect(stage.editing?.textEditing).toEqual(TARGET)
   })

   it('keeps the selection and the focus through the picker area, a swatch and the accent', () => {
      openPopover()
      click(one('.pqc-root [role="application"], .pqc-root [role="slider"]'))
      expect(document.activeElement).toBe(pageInput())
      expect(selection()).toEqual(SELECTED)
      click(one('.pqc-swatch'))
      expect(document.activeElement).toBe(pageInput())
      expect(selection()).toEqual(SELECTED)
      expect(stage.steps).toBe(1)
      click(one('[data-style-accent-choice]'))
      expect(runs()?.[0]).toEqual({ text: 'Bonjour', color: 'accent' })
      expect(document.activeElement).toBe(pageInput())
      expect(selection()).toEqual(SELECTED)
      expect(stage.steps).toBe(2)
   })
})
