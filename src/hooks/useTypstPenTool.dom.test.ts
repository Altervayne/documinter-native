// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement, useEffect, useState } from 'react'
import type { PointerEvent as ReactPointerEvent, RefObject } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../contexts/LangContext'
import { ToastProvider } from '../contexts/ToastContext'
import { TypstEditingProvider, useTypstEditing, type TypstEditing } from '../contexts/TypstEditingContext'
import { useTypstEditingState } from './useTypstEditingState'
import { useTypstPenTool, type TypstPenTool } from './useTypstPenTool'
import { useTypstTemplateCanvas } from './useTypstTemplateCanvas'
import { leaf } from '../lib/typst/emitTestDocuments'
import { PT_PER_MM } from '../lib/typst/pageContentArea'
import { REGION_PADDING_PX } from '../lib/typst/svgMetrics'
import type { TypstHeldMarks } from './useTypstHeldMarks'
import type { CanvasZoom } from '../lib/typst/canvasZoom'
import type { TypstPageDescriptor } from '../lib/typst/compilePreview'
import type { OperationResult, PlacedNode, TypstDocument } from '../lib/typst/model/types'

// The pen on an A4 letterhead drawn at one pixel per point, over the real editing state and the real template mode
// (whose Escape leaves the template), with an edit seam that applies each commit and an app undo listening on the
// document as the app's shortcuts do.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root

const A4: TypstPageDescriptor = { hash: 'a', widthPt: 595.2756, heightPt: 841.8898 }
const PAGES: readonly TypstPageDescriptor[] = [A4]
const MARGIN = 20 * PT_PER_MM

function letterhead(flow: TypstDocument['flow'] = []): TypstDocument {
   return {
      styles:  { base: 'plain' },
      masters: [{ id: 'master', name: 'Letterhead', paper: 'a4', margins: { top: 20, right: 20, bottom: 20, left: 20 }, items: [] }],
      flow,
      assets:  {},
   }
}

interface Stage {
   document:  TypstDocument
   commits:   { undoKind: string; coalesce: boolean | undefined }[]
   holds:     string[]
   appUndos:  number
   pen:       TypstPenTool | null
   editing:   TypstEditing | null
}

const stage: Stage = { document: letterhead(), commits: [], holds: [], appUndos: 0, pen: null, editing: null }
const canvasRef: RefObject<HTMLDivElement | null> = { current: null }
const noHolds: Omit<TypstHeldMarks, 'hold'> = { shapesOn: () => [], noteShown: () => {}, holds: () => false }

function Probe() {
   const editing = useTypstEditing()
   const pageMasters = [editing.document.masters[0]]
   useTypstTemplateCanvas({ canvasRef, drawnDocument: editing.document, pages: PAGES, regions: [], pageMasters })
   const pen = useTypstPenTool({
      canvasRef,
      pages:        PAGES,
      pageMasters,
      snapping:     true,
      held:         { ...noHolds, hold: key => stage.holds.push(key) },
      guideBoxesOn: () => [],
   })
   useEffect(() => { Object.assign(stage, { pen, editing }) })
   return null
}

/** Runs a commit on the latest document and records it, as the app's edit choke point does. */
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

function countAppUndo(event: KeyboardEvent): void {
   if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') stage.appUndos += 1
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
   Object.assign(stage, { document: letterhead(), commits: [], holds: [], appUndos: 0, pen: null, editing: null })
   document.addEventListener('keydown', countAppUndo)
   const mount = document.createElement('div')
   container.appendChild(mount)
   root = createRoot(mount)
   show()
})

function show(): void {
   act(() => root.render(createElement(LangProvider, { lang: 'en', setLang: () => {}, children:
      createElement(ToastProvider, { children: createElement(Harness, { key: stage.document.flow.length }) }) })))
}

afterEach(() => {
   act(() => root.unmount())
   document.removeEventListener('keydown', countAppUndo)
   container.remove()
})

// ###########
// # HELPERS #
// ###########

function pen(): TypstPenTool {
   if (stage.pen === null) throw new Error('the probe has not rendered')
   return stage.pen
}

function editing(): TypstEditing {
   if (stage.editing === null) throw new Error('the probe has not rendered')
   return stage.editing
}

function pointer(x: number, y: number, shiftKey = false): ReactPointerEvent<HTMLElement> {
   return { button: 0, clientX: x, clientY: y, shiftKey, altKey: false, stopPropagation: () => {}, preventDefault: () => {} } as unknown as ReactPointerEvent<HTMLElement>
}

/** A click on the page with the pen: pressed and released where it was pressed. */
function click(x: number, y: number): void {
   act(() => pen().press(0, pointer(x, y)))
   act(() => { window.dispatchEvent(new MouseEvent('pointerup', { clientX: x, clientY: y })) })
}

function key(name: string, options: KeyboardEventInit = {}): KeyboardEvent {
   const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...options })
   act(() => { document.body.dispatchEvent(event) })
   return event
}

function openTemplateWithPen(): void {
   act(() => editing().enterTemplate('master'))
   act(() => editing().armPen())
}

/** Opens the letterhead with two paragraphs in its flow, drawn at 100 and 300 pt down the page. */
function openWithParagraphs(): void {
   stage.document = letterhead([leaf('intro', 'p', { richText: [{ text: 'One' }] }), leaf('body', 'p', { richText: [{ text: 'Two' }] })])
   for (const [id, top] of [['intro', 100], ['body', 300]] as const) {
      const region = document.createElement('button')
      region.setAttribute('data-region-id', id)
      region.getBoundingClientRect = () => ({
         left: MARGIN - REGION_PADDING_PX, top: top - REGION_PADDING_PX, right: 500 + REGION_PADDING_PX, bottom: top + 40 + REGION_PADDING_PX,
      } as DOMRect)
      canvasRef.current?.querySelector('[data-page-index="0"]')?.append(region)
   }
   show()
}

function items(): PlacedNode[] {
   return stage.document.masters[0].items
}

// #########
// # TESTS #
// #########

describe('drawing with the pen', () => {
   it('places corners on clicks and closes on the first point: one commit, behind the text on the open template', () => {
      openTemplateWithPen()
      click(100, 100)
      expect(editing().pen).toBe('drawing')
      click(200, 100)
      click(150, 180)
      expect(pen().viewOn(0)?.nodes).toHaveLength(3)
      act(() => pen().hover(0, pointer(104, 97)))
      expect(pen().viewOn(0)?.closes).toBe(true)
      expect(stage.commits).toEqual([])
      click(104, 97)
      expect(stage.commits).toEqual([{ undoKind: 'typst-structure', coalesce: false }])
      const [path] = items()
      expect(path.shape).toEqual({ kind: 'path', closed: true, nodes: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0.5, y: 1 }] })
      expect(path.layer).toBe('background')
      expect(path.lock).toBe('position')
      expect(path.frame).toEqual({ fill: '#e8eef6' })
      expect(path.width?.value).toBeCloseTo(100 / PT_PER_MM, 4)
      expect(path.height?.value).toBeCloseTo(80 / PT_PER_MM, 4)
      expect(path.dx.value).toBeCloseTo(100 / PT_PER_MM, 1)
      expect(editing().pen).toBe('off')
      expect(editing().selectedId).toBe(path.id)
      expect(editing().templateMode).toBe('master')
      expect(stage.holds).toEqual([`placed:${path.id}`])
   })

   it('makes a smooth point when the press travels, its handles mirrored', () => {
      openTemplateWithPen()
      act(() => pen().press(0, pointer(100, 100)))
      act(() => { window.dispatchEvent(new MouseEvent('pointermove', { clientX: 130, clientY: 90 })) })
      act(() => { window.dispatchEvent(new MouseEvent('pointerup', { clientX: 130, clientY: 90 })) })
      expect(pen().viewOn(0)?.nodes).toEqual([{ x: 100, y: 100, in: { x: 70, y: 110 }, out: { x: 130, y: 90 }, smooth: true }])
      expect(stage.commits).toEqual([])
   })

   it('snaps a point to the margins', () => {
      openTemplateWithPen()
      click(MARGIN + 3, 300)
      expect(pen().viewOn(0)?.nodes).toEqual([{ x: MARGIN, y: 300 }])
   })

   it('takes the last point back on Ctrl+Z, never the app\'s undo, and ends an open path on Enter', () => {
      openTemplateWithPen()
      click(100, 100)
      click(200, 100)
      click(200, 200)
      const undo = key('z', { ctrlKey: true })
      expect(undo.defaultPrevented).toBe(true)
      expect(stage.appUndos).toBe(0)
      expect(pen().viewOn(0)?.nodes).toHaveLength(2)
      expect(editing().pen).toBe('drawing')
      key('Enter')
      expect(stage.commits).toHaveLength(1)
      const [path] = items()
      expect(path.shape).toEqual({ kind: 'path', closed: false, nodes: [{ x: 0, y: 0 }, { x: 1, y: 0 }] })
      expect(path.height).toEqual({ unit: 'mm', value: 0 })
      expect(path.frame).toEqual({ stroke: { widthPt: 1, color: '#7d8a9c' } })
      expect(editing().pen).toBe('off')
   })

   it('ends an open path on a double-click, its second press adding no point', () => {
      openTemplateWithPen()
      click(100, 100)
      click(200, 150)
      click(201, 151)
      expect(pen().viewOn(0)?.nodes).toHaveLength(2)
      act(() => pen().end())
      expect(stage.commits).toHaveLength(1)
      expect(items()[0].shape).toMatchObject({ kind: 'path', closed: false })
   })

   it('commits nothing for a path of one point, and the pen stays armed', () => {
      openTemplateWithPen()
      click(100, 100)
      key('Enter')
      expect(stage.commits).toEqual([])
      expect(editing().pen).toBe('armed')
      act(() => editing().armPen())
      click(100, 100)
      key('z', { ctrlKey: true })
      expect(pen().viewOn(0)).toBeNull()
      expect(editing().pen).toBe('armed')
      expect(stage.commits).toEqual([])
   })

   it('anchors an open path to the block under its top edge on a document page, where it was drawn, in one commit', () => {
      openWithParagraphs()
      act(() => editing().armPen())
      click(100, 310)
      click(300, 400)
      key('Enter')
      expect(stage.commits).toEqual([{ undoKind: 'typst-structure', coalesce: false }])
      expect(stage.document.flow.map(node => node.kind)).toEqual(['block', 'placed', 'block'])
      const path = stage.document.flow[1] as PlacedNode
      expect(path).toMatchObject({ layer: 'background', body: [], shape: { kind: 'path', closed: false }, frame: { stroke: { widthPt: 1 } } })
      expect(path).not.toHaveProperty('align')
      expect(path).not.toHaveProperty('lock')
      expect(path.dx.value * PT_PER_MM).toBeCloseTo(100 - MARGIN, 0)
      expect(stage.document.masters[0].first).toBeUndefined()
      expect(editing().selectedId).toBe(path.id)
      expect(stage.holds).toEqual([`placed:${path.id}`])
   })

   it('anchors a closed path the same way', () => {
      openWithParagraphs()
      act(() => editing().armPen())
      click(100, 110)
      click(200, 110)
      click(150, 180)
      click(100, 110)
      expect(stage.commits).toHaveLength(1)
      expect(stage.document.flow.map(node => node.kind)).toEqual(['placed', 'block', 'block'])
      expect(stage.document.flow[0]).toMatchObject({ shape: { kind: 'path', closed: true }, frame: { fill: '#e8eef6' } })
   })

   it('stays an item of the open template over a document that has text', () => {
      openWithParagraphs()
      openTemplateWithPen()
      click(100, 310)
      click(300, 400)
      key('Enter')
      expect(items()).toHaveLength(1)
      expect(items()[0].lock).toBe('position')
      expect(stage.document.flow).toHaveLength(2)
   })

   it('lands on the page\'s own template list from a document page with nothing to anchor to, free', () => {
      act(() => editing().armPen())
      click(100, 100)
      click(300, 100)
      key('Enter')
      expect(stage.commits).toHaveLength(1)
      const placed = stage.document.masters[0].first?.items ?? []
      expect(placed).toHaveLength(1)
      expect(placed[0].lock).toBeUndefined()
      expect(placed[0].layer).toBe('background')
      expect(items()).toEqual([])
   })
})

describe('the Escape stack', () => {
   it('cancels the path, then leaves the pen, and only then the template; nothing is committed', () => {
      openTemplateWithPen()
      click(100, 100)
      click(200, 100)
      expect(key('Escape').defaultPrevented).toBe(true)
      expect(editing().pen).toBe('armed')
      expect(pen().viewOn(0)).toBeNull()
      expect(editing().templateMode).toBe('master')
      key('Escape')
      expect(editing().pen).toBe('off')
      expect(editing().templateMode).toBe('master')
      key('Escape')
      expect(editing().templateMode).toBeNull()
      expect(stage.commits).toEqual([])
      expect(items()).toEqual([])
   })

   it('leaves the armed pen first: the template stays open', () => {
      openTemplateWithPen()
      key('Escape')
      expect(editing().pen).toBe('off')
      expect(editing().templateMode).toBe('master')
   })

   it('lets a field keep its Escape', () => {
      openTemplateWithPen()
      const input = document.createElement('input')
      container.appendChild(input)
      const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
      act(() => { input.dispatchEvent(event) })
      expect(editing().pen).toBe('armed')
   })

   it('puts the pen away with the template: Done drops a path being drawn', () => {
      openTemplateWithPen()
      click(100, 100)
      click(200, 100)
      act(() => editing().leaveTemplate())
      expect(editing().pen).toBe('off')
      expect(pen().viewOn(0)).toBeNull()
      expect(stage.commits).toEqual([])
   })
})
