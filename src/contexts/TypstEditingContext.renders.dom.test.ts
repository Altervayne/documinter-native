// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Profiler, act, createElement, useEffect, useState, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { FieldChipProvider } from './FieldChipContext'
import { LangProvider } from './LangContext'
import { RuleBuilderProvider } from './RuleBuilderContext'
import { SampleWindowProvider } from './SampleWindowContext'
import { ToastProvider } from './ToastContext'
import { useFieldChips, type FieldChipSupport } from './FieldChipContext'
import {
   TypstEditingProvider, useTypstEditingActions, useTypstTabState, type TypstEditing, type TypstEditingActions, type TypstTabState,
} from './TypstEditingContext'
import { TypstShellProvider } from './TypstShellContext'
import { useTypstEditingState } from '../hooks/useTypstEditingState'
import { FIT_WIDTH } from '../lib/typst/canvasZoom'
import { buildPressFixture } from '../lib/typst/model/fixtures'
import { updateLeaf } from '../lib/typst/model/operations'
import { SampleDataWindow } from '../organisms/SampleDataWindow'
import { TypstBlockPanel } from '../organisms/TypstBlockPanel'
import { TypstBlocksPanel } from '../organisms/TypstBlocksPanel'
import { TypstCanvasEditor } from '../organisms/TypstCanvasEditor'
import { TypstDataPanel } from '../organisms/TypstDataPanel'
import { TypstFooterBar } from '../organisms/TypstFooterBar'
import { TypstLeafEditor } from '../organisms/TypstLeafEditor'
import { TypstNewGuideWindow } from '../organisms/TypstNewGuideWindow'
import { TypstOutlinePanel } from '../organisms/TypstOutlinePanel'
import { TypstShapeLibrary } from '../organisms/TypstShapeLibrary'
import { TypstStructurePanel } from '../organisms/TypstStructurePanel'
import { TypstStylesPanel } from '../organisms/TypstStylesPanel'
import { RuleWindow } from '../organisms/TypstRules/RuleWindow'
import { TypstConditionalsPanel } from '../organisms/TypstRules/TypstConditionalsPanel'
import { VisibilityPicker } from '../organisms/TypstRules/VisibilityPicker'
import type { CanvasZoom } from '../lib/typst/canvasZoom'
import type { OperationResult, TypstDocument } from '../lib/typst/model/types'

// How many times each surface of a Typst workspace renders on one text commit to a paragraph, counted by a Profiler
// around each. The workspace mounts its surfaces as App does, as children handed to the editing provider, so a surface
// renders again only when a context it reads changes. A surface that neither shows the paragraph nor reads the
// document stays put; one that shows the document renders once. The paragraph is selected, as it is while it is typed.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const PARAGRAPH_ID = 'bill-to'

interface Stage {
   current: TypstDocument
   editing: TypstEditing | null
   /** What a surface read on each of its renders. */
   seen:    { actions: TypstEditingActions; tabState: TypstTabState; chips: FieldChipSupport | null }[]
}
const stage: Stage = { current: buildPressFixture(), editing: null, seen: [] }

let container: HTMLDivElement
let root: Root
const renders = new Map<string, number>()

function countRender(id: string): void {
   renders.set(id, (renders.get(id) ?? 0) + 1)
}

function profiled(id: string, element: ReactNode): ReactNode {
   return createElement(Profiler, { id, key: id, onRender: countRender }, element)
}

/** A surface that only acts: it keeps what it read on each render. */
function ActingSurface() {
   stage.seen.push({ actions: useTypstEditingActions(), tabState: useTypstTabState(), chips: useFieldChips() })
   return null
}

const SURFACES: readonly (readonly [string, () => ReactNode])[] = [
   ['acting', () => createElement(ActingSurface)],
   ['canvas', () => createElement(TypstCanvasEditor, { documentKey: 'tab', meta: { title: 'Invoice' } as never })],
   ['footer', () => createElement(TypstFooterBar)],
   ['blocks', () => createElement(TypstBlocksPanel)],
   ['structure', () => createElement(TypstStructurePanel)],
   ['block', () => createElement(TypstBlockPanel)],
   ['outline', () => createElement(TypstOutlinePanel)],
   ['data', () => createElement(TypstDataPanel)],
   ['conditionals', () => createElement(TypstConditionalsPanel)],
   ['styles', () => createElement(TypstStylesPanel)],
   ['leafEditor', () => createElement(TypstLeafEditor)],
   ['newGuide', () => createElement(TypstNewGuideWindow)],
   ['shapeLibrary', () => createElement(TypstShapeLibrary)],
   ['sampleWindow', () => createElement(SampleDataWindow)],
   ['ruleWindow', () => createElement(RuleWindow)],
   ['visibilityPicker', () => createElement(VisibilityPicker)],
]

function commit(operation: (document: TypstDocument) => OperationResult, show: (document: TypstDocument) => void): readonly string[] {
   const result = operation(stage.current)
   if (result.touched.length === 0) return []
   stage.current = result.document
   show(result.document)
   return result.touched
}

/** App's part: the document, the tab's editing state and the view settings, around surfaces made once outside it. */
function Workspace({ children }: { children: ReactNode }) {
   const [document, setDocument] = useState(stage.current)
   const [zoom, setZoom] = useState<CanvasZoom>(FIT_WIDTH)
   const [showRulers, setShowRulers] = useState(true)
   const [showGuides, setShowGuides] = useState(true)
   const state = useTypstEditingState('tab', document)
   const editing: TypstEditing = {
      document,
      commit: (_undoKind, operation) => commit(operation, setDocument),
      applyView: operation => { commit(operation, setDocument) },
      highlightDataFields: true,
      ...state,
      zoom, setZoom, showRulers, setShowRulers, showGuides, setShowGuides,
   }
   useEffect(() => { stage.editing = editing })
   return createElement(TypstEditingProvider, { value: editing, children })
}

function mount(): void {
   const surfaces = createElement(FieldChipProvider, { children: createElement(SampleWindowProvider, { children:
      createElement(RuleBuilderProvider, { children: SURFACES.map(([id, make]) => profiled(id, make())) }) }) })
   act(() => root.render(createElement(LangProvider, { lang: 'en', setLang: () => {}, children: createElement(ToastProvider, { children:
      createElement(TypstShellProvider, { revealPanel: () => {}, children: createElement(Workspace, { children: surfaces }) }) }) })))
}

function editing(): TypstEditing {
   if (stage.editing === null) throw new Error('no editing seam')
   return stage.editing
}

/** The renders of each surface while `run` runs. */
function rendersDuring(run: () => void): Record<string, number> {
   renders.clear()
   act(run)
   return Object.fromEntries(SURFACES.map(([id]) => [id, renders.get(id) ?? 0]))
}

class QuietResizeObserver {
   observe(): void {}
   unobserve(): void {}
   disconnect(): void {}
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   globalThis.ResizeObserver = QuietResizeObserver as unknown as typeof ResizeObserver
   // jsdom has no CSS.escape; the fixture's ids need no escaping.
   Object.assign(globalThis, { CSS: { escape: (value: string) => value } })
   stage.current = buildPressFixture()
   stage.editing = null
   stage.seen = []
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
})

function typeInParagraph(text: string): void {
   editing().commit('text', document => updateLeaf(document, PARAGRAPH_ID, { richText: [{ text }] }))
}

describe('renders on one text commit', () => {
   it('renders the surfaces that read the document, and none of the others', () => {
      mount()
      act(() => editing().select(PARAGRAPH_ID))
      expect(rendersDuring(() => typeInParagraph('Client : Claire'))).toEqual({
         acting: 0, canvas: 1, footer: 0, blocks: 0, structure: 1, block: 1, outline: 1, data: 1, conditionals: 1, styles: 0,
         leafEditor: 0, newGuide: 0, shapeLibrary: 0, sampleWindow: 0, ruleWindow: 0, visibilityPicker: 0,
      })
   })

   it('leaves the Styles panel alone with its accent read from the data and its card open', () => {
      const document = buildPressFixture()
      const fields = [...document.press!.fields, { key: 'tone', type: 'color' as const }]
      stage.current = { ...document, styles: { ...document.styles, from: { accent: 'tone' } }, press: { ...document.press!, fields } }
      mount()
      act(() => container.querySelector<HTMLElement>('[data-style-card="accent"] > button')?.click())
      expect(container.querySelector('[data-bindable="accent"]')).not.toBeNull()
      act(() => editing().select(PARAGRAPH_ID))
      expect(rendersDuring(() => typeInParagraph('Client : Claire')).styles).toBe(0)
   })

   it('keeps the commands, the tab state and the chip support across edits', () => {
      mount()
      act(() => typeInParagraph('Client : C'))
      act(() => editing().select(PARAGRAPH_ID))
      const before = stage.seen[stage.seen.length - 1]
      act(() => typeInParagraph('Client : Cl'))
      act(() => editing().select('title'))
      const after = stage.seen[stage.seen.length - 1]
      expect(after.actions).toBe(before.actions)
      expect(after.chips).toBe(before.chips)
      expect(after.tabState).not.toBe(before.tabState)
      expect(after.tabState.selectedId).toBe('title')
   })

   it('runs each command on the seam of the last render', () => {
      mount()
      const actions = stage.seen[0].actions
      act(() => typeInParagraph('Client : Claire'))
      expect(actions.readDocument()).toBe(stage.current)
      act(() => actions.select(PARAGRAPH_ID))
      expect(editing().selectedId).toBe(PARAGRAPH_ID)
      act(() => { actions.commit('text', document => updateLeaf(document, PARAGRAPH_ID, { richText: [{ text: 'Claire' }] })) })
      expect(actions.readDocument()).toBe(stage.current)
   })
})
