// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement, useEffect, useState, type ReactNode } from 'react'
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
import { FIT_WIDTH, type CanvasZoom } from '../lib/typst/canvasZoom'
import { flowDocument, leaf, testMaster } from '../lib/typst/emitTestDocuments'
import { deleteStyle, renameStyle } from '../lib/typst/model/styleOperations'
import { updateLeaf } from '../lib/typst/model/operations'
import { customCardId, type StyleCardId } from '../lib/typst/styles/resolve'
import { TypstCanvasEditor } from '../organisms/TypstCanvasEditor'
import { TypstStylesPanel } from '../organisms/TypstStylesPanel'
import type { Lang } from '../lib/i18n'
import type { ClickRegion, TypstPreviewResult } from '../lib/typst/compilePreview'
import type { OperationResult, TypstDocument } from '../lib/typst/model/types'

// The outlines of an open style over the real canvas and the real Styles panel, the compile replaced: a paragraph cut
// across two pages, one printed in two copies, one in the header of each page, a title and a paragraph in Body.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const compiled = vi.hoisted(() => ({ state: null as unknown }))
const pageRenders = vi.hoisted(() => ({ count: 0 }))

vi.mock('../hooks/useTypstCompile', async importOriginal => ({
   ...await importOriginal<typeof import('../hooks/useTypstCompile')>(),
   useTypstCompile: () => compiled.state,
}))

vi.mock('./TypstCanvasPage', async importOriginal => {
   const original = await importOriginal<typeof import('./TypstCanvasPage')>()
   return { ...original, TypstCanvasPage: (props: Parameters<typeof original.TypstCanvasPage>[0]) => {
      pageRenders.count += 1
      return original.TypstCanvasPage(props)
   } }
})

vi.mock('@tauri-apps/api/core', async importOriginal => ({
   ...await importOriginal<typeof import('@tauri-apps/api/core')>(),
   convertFileSrc: (path: string, scheme: string) => `http://${scheme}.localhost/${path}`,
}))

const PAGE = { widthPt: 600, heightPt: 800 }
const LEGAL = customCardId('legal')
const styled = { styleId: 'legal', richText: [{ text: 'Terms' }] }

const DOCUMENT = flowDocument([
   { kind: 'title', id: 'title', richText: [{ text: 'Contract' }] },
   leaf('cut', 'p', styled),
   { kind: 'repeat', id: 'repeat', array: 'jobs', body: [leaf('copied', 'p', styled)] },
   leaf('plain', 'p', { richText: [{ text: 'Body' }] }),
], {
   styles:  { base: 'plain', custom: [{ id: 'legal', name: 'Legal note', look: { sizePt: 8 } }, { id: 'lead', name: 'Lead', look: {} }] },
   masters: [testMaster({ header: [leaf('running', 'p', styled)] })],
})

function region(id: string, page: number, y: number, copy?: number[]): ClickRegion {
   return { id, page, x: 60, y, width: 400, height: 40, ...(copy === undefined ? {} : { copy }) }
}

const RESULT: TypstPreviewResult = {
   ok: true, errors: [], warnings: [], pages: [{ hash: 'a', ...PAGE }, { hash: 'b', ...PAGE }],
   clickMap: [
      region('running', 0, 20), region('title', 0, 80), region('cut', 0, 740),
      region('running', 1, 20), region('cut', 1, 80), region('copied', 1, 200, [0]), region('copied', 1, 300, [1]), region('plain', 1, 400),
   ],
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
const stage: { current: TypstDocument; editing: TypstEditing | null } = { current: DOCUMENT, editing: null }

function commit(operation: (document: TypstDocument) => OperationResult, show: (document: TypstDocument) => void): readonly string[] {
   const result = operation(stage.current)
   stage.current = result.document
   show(result.document)
   return result.touched
}

function Workspace({ children }: { children: ReactNode }) {
   const [document, setDocument] = useState(stage.current)
   const [zoom, setZoom] = useState<CanvasZoom>(FIT_WIDTH)
   const state = useTypstEditingState('tab', document)
   const editing: TypstEditing = {
      ...state, document, zoom, setZoom,
      commit: (_undoKind, operation) => commit(operation, setDocument),
      applyView: () => {},
      highlightDataFields: true,
      showRulers: false, setShowRulers: () => {}, showGuides: false, setShowGuides: () => {},
   }
   useEffect(() => { stage.editing = editing })
   return createElement(TypstEditingProvider, { value: editing, children })
}

const CANVAS = createElement(TypstCanvasEditor, { documentKey: 'tab', meta: { title: 'Contract' } as never })
const PANEL = createElement(TypstStylesPanel)

function show({ hasPanel = true, lang = 'en' }: { hasPanel?: boolean; lang?: Lang } = {}): void {
   const surfaces = createElement(FieldChipProvider, { children: createElement(SampleWindowProvider, { children:
      createElement(RuleBuilderProvider, { children: [createElement('div', { key: 'canvas' }, CANVAS), hasPanel && createElement('div', { key: 'panel' }, PANEL)] }) }) })
   act(() => root.render(createElement(LangProvider, { lang, setLang: () => {}, children: createElement(ToastProvider, { children:
      createElement(TypstShellProvider, { revealPanel: () => {}, children: createElement(Workspace, { children: surfaces }) }) }) })))
}

function toggleCard(cardId: StyleCardId | 'accent'): void {
   act(() => container.querySelector<HTMLElement>(`[data-style-card="${cardId}"] > button`)!.click())
}

function edit(operation: (document: TypstDocument) => OperationResult): void {
   act(() => { stage.editing!.commit('text', operation) })
}

/** What is outlined, as the node and its page. */
function outlined(): string[] {
   return Array.from(container.querySelectorAll<HTMLElement>('[data-style-outline]'), element => `${element.dataset.styleOutline}@${element.closest<HTMLElement>('[data-page-index]')?.dataset.pageIndex}`)
}

const tags = (): (string | null)[] => Array.from(container.querySelectorAll('.typst-style-tag'), element => element.textContent)

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   globalThis.ResizeObserver = WidthObserver as unknown as typeof ResizeObserver
   Object.assign(globalThis, { CSS: { escape: (value: string) => value } })
   compiled.state = {
      progress: createCompileProgressStore(),
      result: RESULT, resultDocument: DOCUMENT, resultTitle: 'Contract', lastGoodResult: RESULT, lastGoodDocument: DOCUMENT, recompile: () => {},
   }
   stage.current = DOCUMENT
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   document.body.innerHTML = ''
})

describe('the outlines of an open style', () => {
   it('mark each part, copy and header paragraph printing in it, with its name', () => {
      show()
      expect(outlined()).toEqual([])
      toggleCard(LEGAL)
      expect(outlined()).toEqual(['running@0', 'cut@0', 'running@1', 'cut@1', 'copied@1', 'copied@1'])
      expect(tags()).toEqual(Array(6).fill('Legal note'))
   })

   it('follow the built-in styles too, and mark nothing for Body and the accent', () => {
      show({ lang: 'fr' })
      toggleCard('title')
      expect(outlined()).toEqual(['title@0'])
      expect(tags()).toEqual(['Titre du document'])
      toggleCard('body')
      expect(outlined()).toEqual([])
      toggleCard('accent')
      expect(outlined()).toEqual([])
   })

   it('sit around the text at the page scale, the tag at the right edge on the middle line', () => {
      show()
      toggleCard('title')
      const place = (selector: string): Partial<CSSStyleDeclaration> => container.querySelector<HTMLElement>(selector)!.style
      expect(place('.typst-style-outline')).toMatchObject({ left: '55px', top: '77px', width: '410px', height: '46px' })
      expect(place('.typst-style-tag')).toMatchObject({ left: '469px', top: '100px' })
      act(() => stage.editing!.setZoom({ kind: 'percent', percent: 200 }))
      const scale = Number.parseFloat(container.querySelector<HTMLElement>('[data-page-index="0"]')!.style.width) / PAGE.widthPt
      expect(scale).toBeGreaterThan(1)
      expect(Number.parseFloat(place('.typst-style-outline').left!)).toBeCloseTo(60 * scale - 5, 3)
      expect(Number.parseFloat(place('.typst-style-tag').top!)).toBeCloseTo(100 * scale, 3)
   })

   it('go when the card closes, the panel leaves or the style is deleted', () => {
      show()
      toggleCard(LEGAL)
      toggleCard(LEGAL)
      expect(outlined()).toEqual([])
      toggleCard(LEGAL)
      show({ hasPanel: false })
      expect(outlined()).toEqual([])
      show()
      toggleCard(LEGAL)
      expect(outlined()).toHaveLength(6)
      edit(document => deleteStyle(document, 'legal'))
      expect(outlined()).toEqual([])
   })

   it('follow a rename and a paragraph taking the style before the next compile', () => {
      show()
      toggleCard(customCardId('lead'))
      expect(outlined()).toEqual([])
      edit(document => updateLeaf(document, 'plain', { styleId: 'lead' }))
      expect(outlined()).toEqual(['plain@1'])
      edit(document => renameStyle(document, 'lead', 'Opening'))
      expect(tags()).toEqual(['Opening'])
   })

   it('leave the veiled main text alone while a page template is open', () => {
      show()
      toggleCard(LEGAL)
      act(() => stage.editing!.enterTemplate('master'))
      expect(outlined()).toEqual(['running@0', 'running@1'])
   })

   it('open and close with no page rendered', () => {
      show()
      expect(pageRenders.count).toBeGreaterThan(0)
      pageRenders.count = 0
      toggleCard(LEGAL)
      expect(outlined()).toHaveLength(6)
      toggleCard(LEGAL)
      expect(pageRenders.count).toBe(0)
   })
})
