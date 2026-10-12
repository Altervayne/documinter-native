// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement, useEffect, useState } from 'react'
import type { PointerEvent as ReactPointerEvent, RefObject } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../contexts/LangContext'
import { TypstEditingProvider, type TypstEditing } from '../contexts/TypstEditingContext'
import { useTypstTableLinesMode, type TypstTableLinesMode } from './useTypstTableLinesMode'
import { findNode } from '../lib/typst/model/nodeIndex'
import { edgePositionKey, setTableLines } from '../lib/typst/model/tableLines'
import { flowDocument, leaf } from '../lib/typst/emitTestDocuments'
import type { ClickRegion } from '../lib/typst/compilePreview'
import type { BlockNode, NodeId, OperationResult, TypstDocument } from '../lib/typst/model/types'

// The lines mode on a literal table (a header and two rows, #, Description, Amount) drawn at one pixel per point,
// over a stand-in editing seam that applies each commit: a range dragged across cells and Apply lines, a pen stroke
// along a line, the eraser, the hover chip, the lines held until their compile, and Escape's order.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const REGIONS: ClickRegion[] = [
   { id: 'items', page: 0, x: 49.5, y: 99.5, width: 301, height: 61, columnLines: [50, 70, 300, 350], rowLines: [100, 120, 140, 160] },
]

function start(): TypstDocument {
   const table = leaf('items', 'table', {
      richHeaders: [[{ text: '#' }], [{ text: 'Description' }], [{ text: 'Amount' }]],
      richRows:    [[[{ text: '1' }], [{ text: 'Design' }], [{ text: '10' }]], [[{ text: '2' }], [{ text: 'Print' }], [{ text: '20' }]]],
   })
   return setTableLines(flowDocument([table]), 'items', 'custom').result.document
}

let container: HTMLDivElement
let root: Root
let commits: string[]
let left: number
const scene: { document: TypstDocument; drawn: TypstDocument; mode: TypstTableLinesMode | null } = { document: start(), drawn: start(), mode: null }
const canvasRef: RefObject<HTMLDivElement | null> = { current: null }

function mode(): TypstTableLinesMode {
   if (scene.mode === null) throw new Error('the probe has not rendered')
   return scene.mode
}

function keys(): string[] {
   return ((findNode(scene.document, 'items')?.node as BlockNode).lineEdges ?? []).map(edge => `${edgePositionKey(edge)}:${edge.weight}`)
}

function Probe() {
   const hook = useTypstTableLinesMode({ canvasRef, drawnDocument: scene.drawn, regions: REGIONS, atomBoxes: [], itemCount: () => 0 })
   useEffect(() => { scene.mode = hook })
   return null
}

/** Runs a commit on the latest document and records it, as the app's edit choke point does. */
function applyCommit(undoKind: string, operation: (current: TypstDocument) => OperationResult, show: (document: TypstDocument) => void): readonly NodeId[] {
   const result = operation(scene.document)
   if (result.touched.length === 0) return []
   commits.push(undoKind)
   scene.document = result.document
   show(result.document)
   return result.touched
}

function recordLeave(close: () => void): void {
   left += 1
   close()
}

function Harness() {
   const [document, setDocument] = useState(scene.document)
   const [linesMode, setLinesMode] = useState<NodeId | null>('items')
   const editing = {
      document,
      linesMode,
      editor:     null,
      leaveLines: () => recordLeave(() => setLinesMode(null)),
      commit:     (undoKind: string, operation: (current: TypstDocument) => OperationResult) => applyCommit(undoKind, operation, setDocument),
   } as unknown as TypstEditing
   return createElement(TypstEditingProvider, { value: editing, children: createElement(Probe) })
}

function down(x: number, y: number, shiftKey = false): void {
   const event = { button: 0, clientX: x, clientY: y, shiftKey, preventDefault: () => {}, stopPropagation: () => {} } as unknown as ReactPointerEvent<HTMLElement>
   act(() => mode().onPointerDown(0, event))
}

function hover(x: number, y: number): void {
   const event = { buttons: 0, clientX: x, clientY: y, shiftKey: false } as unknown as ReactPointerEvent<HTMLElement>
   act(() => mode().onPointerMove(0, event))
}

function pointer(type: 'pointermove' | 'pointerup', x: number, y: number): void {
   act(() => { window.dispatchEvent(new MouseEvent(type, { clientX: x, clientY: y })) })
}

function escape(): void {
   act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true })) })
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   Element.prototype.getBoundingClientRect = function (this: Element) {
      const size = this.hasAttribute('data-page-index') ? 600 : 0
      return { left: 0, top: 0, right: size, bottom: size, width: size, height: size, x: 0, y: 0, toJSON: () => ({}) } as DOMRect
   }
   container = document.createElement('div')
   document.body.appendChild(container)
   const canvas = document.createElement('div')
   const page = document.createElement('div')
   page.setAttribute('data-page-index', '0')
   page.setAttribute('data-page-width-pt', '600')
   canvas.appendChild(page)
   container.appendChild(canvas)
   canvasRef.current = canvas
   const mount = document.createElement('div')
   container.appendChild(mount)
   root = createRoot(mount)
   commits = []
   left = 0
   scene.document = start()
   scene.drawn = start()
   act(() => root.render(createElement(LangProvider, { lang: 'en', setLang: () => {}, children: createElement(Harness) })))
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
})

describe('the table lines mode', () => {
   it('selects a range by dragging across cells and applies lines to it, one undo step, the range kept', () => {
      down(200, 130)
      pointer('pointermove', 320, 150)
      pointer('pointerup', 320, 150)
      expect(mode().canApply).toBe(true)
      expect(mode().rangeText).toBe('Description to Amount, rows 1 to 2')
      expect(mode().viewOn(0)?.ranges.map(range => [range.x, range.y, range.width, range.height])).toEqual([[70, 120, 280, 40]])
      act(() => mode().setWeight('thick'))
      act(() => mode().apply('outside'))
      expect(commits).toEqual(['typst-prop:items:lines'])
      expect(keys()).toEqual(expect.arrayContaining(['h:head:1:thick', 'h:2:2:thick', 'v:1:0:thick', 'v:3:1:thick']))
      expect(keys()).toContain('h:1:1:thin')
      expect(mode().canApply).toBe(true)
      expect(mode().viewOn(0)?.held.length).toBeGreaterThan(0)
   })

   it('draws every edge a pen stroke passes along one line, one undo step, and erases with Shift', () => {
      act(() => mode().setTool('pen'))
      act(() => mode().setWeight('medium'))
      down(100, 141)
      pointer('pointermove', 250, 140)
      pointer('pointermove', 320, 139)
      pointer('pointermove', 60, 150)
      expect(mode().viewOn(0)?.ghosts.length).toBe(2)
      pointer('pointerup', 320, 139)
      expect(commits).toEqual(['typst-prop:items:lines'])
      expect(keys()).toEqual(expect.arrayContaining(['h:1:1:medium', 'h:1:2:medium', 'h:1:0:thin']))
      down(100, 141, true)
      pointer('pointerup', 100, 141)
      expect(keys()).not.toContain('h:1:1:medium')
      expect(commits).toHaveLength(2)
   })

   it('shows every printed copy of the edge under the pen with a chip saying what a click sets', () => {
      act(() => mode().setTool('pen'))
      hover(100, 140)
      const view = mode().viewOn(0)
      expect(view?.ghosts).toHaveLength(1)
      expect(view?.chip?.text).toBe('Under row 1')
      hover(71, 150)
      expect(mode().viewOn(0)?.chip?.text).toBe('Row 2')
   })

   it('closes the menu, then clears the range, then leaves on Escape', () => {
      down(200, 130)
      pointer('pointerup', 200, 130)
      act(() => mode().openApplyMenu(10, 10))
      escape()
      expect([mode().applyMenu, mode().canApply, left]).toEqual([null, true, 0])
      escape()
      expect([mode().canApply, left]).toEqual([false, 0])
      escape()
      expect(left).toBe(1)
   })

   it('opens the color popover for a custom color and keeps the pick for the next lines', () => {
      act(() => mode().pickColor('custom', new DOMRect(0, 0, 10, 10)))
      expect(mode().swatchAnchor).not.toBeNull()
      act(() => mode().setCustomHex('#123456'))
      escape()
      expect(mode().swatchAnchor).toBeNull()
      act(() => mode().setTool('pen'))
      down(100, 141)
      pointer('pointerup', 100, 141)
      const drawn = (findNode(scene.document, 'items')?.node as BlockNode).lineEdges?.find(edge => edgePositionKey(edge) === 'h:1:1')
      expect(drawn).toMatchObject({ color: 'custom', hex: '#123456' })
   })
})
