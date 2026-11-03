// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement, useEffect, useState } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent, RefObject } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../contexts/LangContext'
import { ToastProvider } from '../contexts/ToastContext'
import { TypstEditingProvider, useTypstEditing, type TypstEditing } from '../contexts/TypstEditingContext'
import { useTypstEditingState } from './useTypstEditingState'
import { useTypstPathPointGesture, type TypstPathPointGesture } from './useTypstPathPointGesture'
import { useTypstTemplateCanvas } from './useTypstTemplateCanvas'
import { canvasModeOf } from '../lib/typst/templateMode'
import type { CanvasZoom } from '../lib/typst/canvasZoom'
import type { ClickRegion, TypstPageDescriptor } from '../lib/typst/compilePreview'
import type { OperationResult, PathPoint, PlacedNode, TypstDocument } from '../lib/typst/model/types'

// Point editing on a square path, a page item of the letterhead 200 by 100 pt with its top left at 100, 100 pt, on an
// A4 page drawn at one pixel per point, over the real editing state and the real template mode (whose Escape leaves
// the template). The page keeps showing the document it was first compiled from, as it does until a compile lands.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root

const A4: TypstPageDescriptor = { hash: 'a', widthPt: 595.2756, heightPt: 841.8898 }
const PAGES: readonly TypstPageDescriptor[] = [A4]
const REGIONS: readonly ClickRegion[] = [{ id: 'decor', page: 0, x: 100, y: 100, width: 200, height: 100 }, { id: 'note', page: 0, x: 100, y: 300, width: 200, height: 20 }]

function letterhead(): TypstDocument {
   const decor: PlacedNode = {
      kind: 'placed', id: 'decor', align: 'top-left', dx: { unit: 'pt', value: 100 }, dy: { unit: 'pt', value: 100 },
      width: { unit: 'pt', value: 200 }, height: { unit: 'pt', value: 100 }, layer: 'background', frame: { fill: '#e5b84c' },
      shape: { kind: 'path', closed: true, nodes: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }] }, body: [],
   }
   const note: PlacedNode = {
      kind: 'placed', id: 'note', align: 'top-left', dx: { unit: 'pt', value: 100 }, dy: { unit: 'pt', value: 300 },
      width: { unit: 'pt', value: 200 }, height: { unit: 'pt', value: 20 }, layer: 'background', shape: { kind: 'rectangle' }, frame: { fill: '#e5b84c' }, body: [],
   }
   return {
      styles:  { base: 'plain' },
      masters: [{ id: 'master', name: 'Letterhead', paper: 'a4', margins: { top: 20, right: 20, bottom: 20, left: 20 }, items: [decor, note] }],
      flow:    [],
      assets:  {},
   }
}

interface Stage {
   document: TypstDocument
   drawn:    TypstDocument
   commits:  { undoKind: string; coalesce: boolean | undefined }[]
   points:   TypstPathPointGesture | null
   editing:  TypstEditing | null
}

const stage: Stage = { document: letterhead(), drawn: letterhead(), commits: [], points: null, editing: null }
const canvasRef: RefObject<HTMLDivElement | null> = { current: null }

function Probe() {
   const editing = useTypstEditing()
   useTypstTemplateCanvas({ canvasRef, drawnDocument: stage.drawn, pages: PAGES, regions: REGIONS, pageMasters: [editing.document.masters[0]] })
   const points = useTypstPathPointGesture({
      document:      editing.document,
      drawnDocument: stage.drawn,
      regions:       REGIONS,
      canvasRef,
      mode:          canvasModeOf(editing.templateMode),
   })
   useEffect(() => { Object.assign(stage, { points, editing }) })
   return null
}

function applyCommit(undoKind: string, operation: (current: TypstDocument) => OperationResult, coalesce: boolean | undefined, show: (document: TypstDocument) => void): readonly string[] {
   const result = operation(stage.document)
   if (result.touched.length === 0) return []
   stage.commits.push({ undoKind, coalesce })
   stage.document = result.document
   show(result.document)
   return result.touched
}

function Harness() {
   const [document, setDocument] = useState(stage.document)
   const state = useTypstEditingState('tab', document)
   const editing: TypstEditing = {
      ...state,
      document,
      commit: (undoKind, operation, options) => applyCommit(undoKind, operation, options?.coalesce, setDocument),
      applyView: () => {},
      highlightDataFields: true,
      zoom: { kind: 'fitWidth' } as CanvasZoom,
      setZoom: () => {},
      showRulers: false,
      setShowRulers: () => {},
      showGuides: false,
      setShowGuides: () => {},
   }
   return createElement(TypstEditingProvider, { value: editing, children: createElement(Probe) })
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   Element.prototype.getBoundingClientRect = function (this: Element) {
      const isPage = this.hasAttribute('data-page-index')
      const width = isPage ? A4.widthPt : 0
      const height = isPage ? A4.heightPt : 0
      return { left: 0, top: 0, right: width, bottom: height, width, height, x: 0, y: 0, toJSON: () => ({}) } as DOMRect
   }
   container = document.createElement('div')
   document.body.appendChild(container)
   const canvas = document.createElement('div')
   const page = document.createElement('div')
   page.setAttribute('data-page-index', '0')
   page.setAttribute('data-page-width-pt', String(A4.widthPt))
   canvas.appendChild(page)
   container.appendChild(canvas)
   canvasRef.current = canvas
   Object.assign(stage, { document: letterhead(), drawn: letterhead(), commits: [], points: null, editing: null })
   const mount = document.createElement('div')
   container.appendChild(mount)
   root = createRoot(mount)
   act(() => root.render(createElement(LangProvider, { lang: 'en', setLang: () => {}, children:
      createElement(ToastProvider, { children: createElement(Harness) }) })))
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
})

// ###########
// # HELPERS #
// ###########

function points(): TypstPathPointGesture {
   if (stage.points === null) throw new Error('the probe has not rendered')
   return stage.points
}

function editing(): TypstEditing {
   if (stage.editing === null) throw new Error('the probe has not rendered')
   return stage.editing
}

function pointer(x: number, y: number): ReactPointerEvent<Element> {
   return { button: 0, clientX: x, clientY: y, stopPropagation: () => {}, preventDefault: () => {} } as unknown as ReactPointerEvent<Element>
}

function move(x: number, y: number): void {
   act(() => { window.dispatchEvent(new MouseEvent('pointermove', { clientX: x, clientY: y })) })
}

function release(x: number, y: number): void {
   act(() => { window.dispatchEvent(new MouseEvent('pointerup', { clientX: x, clientY: y })) })
}

function key(name: string): KeyboardEvent {
   const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })
   act(() => { document.body.dispatchEvent(event) })
   return event
}

/** The template open with the path selected, then point editing entered by a double-click on it. */
function editPoints(): void {
   act(() => editing().enterTemplate('master', 'decor', 0))
   let taken = false
   act(() => { taken = points().takeDoubleClick('decor', 0) })
   expect(taken).toBe(true)
}

function shownNodes(): PathPoint[] {
   return points().viewOn(0)?.nodes.map(node => ({ x: node.x, y: node.y })) ?? []
}

/** Within 0.01 pt of a page point: the stored grid rounds a point by a share of its frame's size. */
function expectNear(point: PathPoint | undefined, x: number, y: number): void {
   expect(Math.hypot((point?.x ?? Number.NaN) - x, (point?.y ?? Number.NaN) - y)).toBeLessThan(0.01)
}

function decorNodeCount(): number {
   const decor = stage.document.masters[0].items[0]
   return decor.shape?.kind === 'path' ? decor.shape.nodes.length : 0
}

// #########
// # TESTS #
// #########

describe('entering point editing', () => {
   it('enters on a double-click on a path, never on another item, and shows its points where the page draws them', () => {
      act(() => editing().enterTemplate('master', 'note', 0))
      let taken = true
      act(() => { taken = points().takeDoubleClick('note', 0) })
      expect(taken).toBe(false)
      expect(editing().pen).toBe('off')
      act(() => { taken = points().takeDoubleClick('decor', 0) })
      expect(taken).toBe(true)
      expect(editing().pen).toBe('editing')
      expect(editing().selectedId).toBe('decor')
      expect(points().isActive).toBe(true)
      expect(shownNodes()).toEqual([{ x: 100, y: 100 }, { x: 300, y: 100 }, { x: 300, y: 200 }, { x: 100, y: 200 }])
   })

   it('enters on Enter with the path selected, and leaves on Enter', () => {
      act(() => editing().enterTemplate('master', 'decor', 0))
      const canvas = canvasRef.current as HTMLDivElement
      let taken = false
      const enter = { key: 'Enter', target: canvas, currentTarget: canvas, preventDefault: () => {} } as unknown as ReactKeyboardEvent<HTMLElement>
      act(() => { taken = points().handleKey(enter) })
      expect(taken).toBe(true)
      expect(editing().pen).toBe('editing')
      expect(key('Enter').defaultPrevented).toBe(true)
      expect(editing().pen).toBe('off')
      expect(editing().templateMode).toBe('master')
   })

   it('ends with another selection, the point picked going with it', () => {
      editPoints()
      act(() => editing().selectPoint(2))
      expect(editing().selectedPoint).toBe(2)
      act(() => editing().select('note', 0))
      expect(editing().pen).toBe('off')
      expect(editing().selectedPoint).toBeNull()
   })
})

describe('the Escape stack', () => {
   it('leaves point editing first, and only then the template', () => {
      editPoints()
      expect(key('Escape').defaultPrevented).toBe(true)
      expect(editing().pen).toBe('off')
      expect(editing().templateMode).toBe('master')
      key('Escape')
      expect(editing().templateMode).toBeNull()
      expect(stage.commits).toEqual([])
   })

   it('drops a drag on the first Escape and stays in point editing', () => {
      editPoints()
      act(() => points().pressPoint(1, pointer(300, 100)))
      move(340, 60)
      key('Escape')
      expect(editing().pen).toBe('editing')
      release(340, 60)
      expect(stage.commits).toEqual([])
      expectNear(shownNodes()[1], 300, 100)
   })
})

describe('dragging and adding points', () => {
   it('commits a point dragged once, as one undo step, nothing compiling on the way; the others stay where they are', () => {
      editPoints()
      act(() => points().pressPoint(1, pointer(300, 100)))
      expect(editing().selectedPoint).toBe(1)
      move(320, 80)
      move(340, 60)
      expect(stage.commits).toEqual([])
      expect(points().isDragging).toBe(true)
      expectNear(shownNodes()[1], 340, 60)
      release(340, 60)
      expect(stage.commits).toEqual([{ undoKind: 'typst-prop:decor:shape', coalesce: false }])
      const shown = shownNodes()
      expectNear(shown[0], 100, 100)
      expectNear(shown[1], 340, 60)
      expectNear(shown[2], 300, 200)
      expectNear(shown[3], 100, 200)
   })

   it('takes a press with no travel as picking the point, with no commit', () => {
      editPoints()
      act(() => points().pressPoint(2, pointer(300, 200)))
      release(300, 200)
      expect(editing().selectedPoint).toBe(2)
      expect(stage.commits).toEqual([])
   })

   it('adds a point where a segment is clicked, picks it, and Delete takes it out again, never below two points', () => {
      editPoints()
      act(() => points().hoverSegment(0, pointer(150, 103)))
      expectNear(points().viewOn(0)?.hover?.point, 150, 100)
      act(() => points().pressSegment(0, pointer(150, 103)))
      expect(stage.commits).toHaveLength(1)
      expect(decorNodeCount()).toBe(5)
      expect(editing().selectedPoint).toBe(1)
      expectNear(shownNodes()[1], 150, 100)
      expect(key('Delete').defaultPrevented).toBe(true)
      expect(stage.commits).toHaveLength(2)
      expect(decorNodeCount()).toBe(4)
      expect(stage.document.masters[0].items).toHaveLength(2)
      for (const index of [0, 0]) {
         act(() => editing().selectPoint(index))
         key('Delete')
      }
      expect(decorNodeCount()).toBe(2)
      act(() => editing().selectPoint(0))
      key('Delete')
      expect(decorNodeCount()).toBe(2)
      expect(editing().pen).toBe('editing')
   })
})
