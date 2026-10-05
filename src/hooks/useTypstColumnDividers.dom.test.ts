// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement, useEffect, useState } from 'react'
import type { PointerEvent as ReactPointerEvent, RefObject } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../contexts/LangContext'
import { TypstEditingProvider, type TypstEditing } from '../contexts/TypstEditingContext'
import { useTypstColumnDividers, type TypstColumnDividers } from './useTypstColumnDividers'
import { findNode } from '../lib/typst/model/nodeIndex'
import { flowDocument, leaf } from '../lib/typst/emitTestDocuments'
import type { ClickRegion } from '../lib/typst/compilePreview'
import type { GridNode, NodeId, OperationResult, TrackSize, TypstDocument } from '../lib/typst/model/types'

// The invoice's items table (#, Description, Qty; a stroked table, so its lines give every boundary) and a grid
// row of two shares, on a page drawn at one pixel per point, over a stand-in editing seam that applies each commit.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const MM = 72 / 25.4
const fr = (value: number): TrackSize => ({ kind: 'fr', value })
const auto: TrackSize = { kind: 'auto' }

const REGIONS: ClickRegion[] = [
   { id: 'items', page: 0, x: 50, y: 200, width: 480, height: 300, containerWidth: 480, columnLines: [50, 70, 470, 530] },
   { id: 'parties', page: 0, x: 50, y: 100, width: 480, height: 60, containerWidth: 480 },
   { id: 'plain', page: 0, x: 50, y: 600, width: 480, height: 60, containerWidth: 480 },
]

function invoice(): TypstDocument {
   const grid: GridNode = {
      kind: 'grid', id: 'parties', columns: [fr(1), fr(1)],
      cells: [{ id: 'left', body: [leaf('bill', 'p')] }, { id: 'right', body: [leaf('details', 'p')] }],
   }
   return flowDocument([
      grid,
      leaf('items', 'table', {
         richHeaders: [[{ text: '#' }], [{ text: 'Description' }], [{ text: 'Qty' }]],
         richRows: [[[{ text: '1' }], [{ text: 'Design' }], [{ text: '2' }]]],
         columnWidths: [auto, fr(1), auto],
      }),
      // A stroke-less stand-in: no lines on its region, so its auto boundaries stay unresolved.
      leaf('plain', 'table', { richHeaders: [[{ text: 'A' }], [{ text: 'B' }]], columnWidths: [auto, fr(1)] }),
   ])
}

let container: HTMLDivElement
let root: Root
let commits: { undoKind: string; coalesce: boolean | undefined }[]
let previews: (TypstDocument | null)[]
const scene: { document: TypstDocument; dividers: TypstColumnDividers | null; select: (nodeId: NodeId) => void } = {
   document: invoice(), dividers: null, select: () => {},
}
const canvasRef: RefObject<HTMLDivElement | null> = { current: null }

function dividers(): TypstColumnDividers {
   if (scene.dividers === null) throw new Error('the probe has not rendered')
   return scene.dividers
}

/** Runs a commit on the latest document and records it, as the app's edit choke point does. */
function applyCommit(
   undoKind:  string,
   operation: (current: TypstDocument) => OperationResult,
   options:   { coalesce?: boolean } | undefined,
   show:      (document: TypstDocument) => void,
): readonly NodeId[] {
   const result = operation(scene.document)
   if (result.touched.length === 0) return []
   commits.push({ undoKind, coalesce: options?.coalesce })
   scene.document = result.document
   show(result.document)
   return result.touched
}

function Harness() {
   const [document, setDocument] = useState(scene.document)
   const [selectedId, setSelectedId] = useState<NodeId>('items')
   useEffect(() => { scene.select = setSelectedId }, [])
   const editing = {
      document,
      commit: (undoKind: string, operation: (current: TypstDocument) => OperationResult, options?: { coalesce?: boolean }) =>
         applyCommit(undoKind, operation, options, setDocument),
      selectedId,
      selectedPage:    null,
      noteCanvasFacts: () => {},
   } as unknown as TypstEditing
   return createElement(TypstEditingProvider, { value: editing, children: createElement(Probe, { document, nodeId: selectedId }) })
}

function Probe({ document, nodeId }: { document: TypstDocument; nodeId: NodeId }) {
   const hook = useTypstColumnDividers({
      nodeId,
      document,
      drawnDocument: invoice(),
      regions:       REGIONS,
      canvasRef,
      snapping:      true,
      onPreview:     preview => previews.push(preview),
   })
   useEffect(() => { scene.dividers = hook })
   return null
}

function press(index: number): void {
   const event = { button: 0, preventDefault: () => {}, stopPropagation: () => {} } as unknown as ReactPointerEvent<HTMLElement>
   act(() => dividers().beginDrag(index, 0, event))
}

function pointer(type: 'pointermove' | 'pointerup', clientX: number, init: MouseEventInit = {}): void {
   act(() => { window.dispatchEvent(new MouseEvent(type, { clientX, clientY: 300, ...init })) })
}

function tracksOf(id: NodeId): TrackSize[] | undefined {
   const node = findNode(scene.document, id)?.node
   return node?.kind === 'grid' ? node.columns : node?.kind === 'block' ? node.columnWidths : undefined
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   vi.useFakeTimers()
   Element.prototype.getBoundingClientRect = function (this: Element) {
      const isPage = this.hasAttribute('data-page-index')
      const size = isPage ? 600 : 0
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
   previews = []
   scene.document = invoice()
   act(() => root.render(createElement(LangProvider, { lang: 'en', setLang: () => {}, children: createElement(Harness) })))
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   vi.useRealTimers()
})

describe('useTypstColumnDividers', () => {
   it('drags a table boundary: the auto column becomes fixed, the share absorbs, one undo step on release', () => {
      press(0)
      pointer('pointermove', 70 + 10 * MM)
      // Drawn where the column it writes, stored to the tenth of a millimetre, puts it.
      expect(dividers().viewOn(0)?.dividers[0]?.isDragging).toBe(true)
      expect(dividers().viewOn(0)?.dividers[0]?.x).toBeCloseTo(50 + 17.1 * MM, 6)
      expect(dividers().activity).toBe('Column widths changed, compiling page 1')
      pointer('pointerup', 70 + 10 * MM)
      expect(commits).toEqual([{ undoKind: 'typst-prop:items:columns', coalesce: false }])
      expect(tracksOf('items')).toEqual([{ kind: 'length', length: { unit: 'mm', value: 17.1 } }, fr(1), auto])
      expect(previews.at(-1)).toBeNull()
   })

   it('compiles the dragged widths as a preview once the pointer rests, not as an edit', () => {
      press(0)
      pointer('pointermove', 80)
      expect(previews).toEqual([])
      act(() => { vi.advanceTimersByTime(40) })
      const preview = previews[0]
      expect(preview === null ? null : findNode(preview, 'items')?.node).toMatchObject({ columnWidths: [{ kind: 'length' }, fr(1), auto] })
      expect(commits).toEqual([])
      pointer('pointerup', 80)
      expect(commits).toHaveLength(1)
   })

   it('cancels on Escape: nothing written, the page back to the document', () => {
      press(0)
      pointer('pointermove', 90)
      act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })) })
      pointer('pointerup', 90)
      expect(commits).toEqual([])
      expect(previews.at(-1)).toBeNull()
      expect(dividers().isActive).toBe(false)
   })

   it('never takes a column under 8 mm', () => {
      press(1)
      pointer('pointermove', 600)
      pointer('pointerup', 600)
      expect(tracksOf('items')).toEqual([auto, fr(1), { kind: 'length', length: { unit: 'mm', value: 8 } }])
   })

   it('snaps a grid divider to the half of its pair, and Alt frees it', () => {
      act(() => scene.select('parties'))
      press(0)
      pointer('pointermove', 50 + 240 + 3)
      pointer('pointerup', 50 + 240 + 3)
      expect(commits).toEqual([])
      press(0)
      pointer('pointermove', 50 + 240 + 3, { altKey: true })
      pointer('pointerup', 50 + 240 + 3, { altKey: true })
      expect(tracksOf('parties')).toEqual([fr(1.01), fr(0.99)])
   })

   it('resets a grid to equal widths and fits a table column to its content on a double-click', () => {
      act(() => dividers().resetDivider(1))
      expect(tracksOf('items')).toEqual([auto, auto, auto])
      act(() => scene.select('parties'))
      scene.document = { ...scene.document, flow: scene.document.flow.map(node => (node.id === 'parties' ? { ...node, columns: [fr(2), fr(1)] } as GridNode : node)) }
      act(() => dividers().resetDivider(0))
      expect(tracksOf('parties')).toEqual([fr(1), fr(1)])
   })

   it('draws no divider on a table boundary the page cannot resolve, and nothing drags there', () => {
      act(() => scene.select('plain'))
      expect(dividers().viewOn(0)?.dividers).toEqual([])
      press(0)
      pointer('pointermove', 200)
      pointer('pointerup', 200)
      expect(commits).toEqual([])
   })
})
