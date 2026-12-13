// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement, useEffect, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import previewText from '../../../src-tauri/tests/press-gate/cell-drops/preview.json?raw'

import { LangProvider } from '../../contexts/LangContext'
import { ToastProvider } from '../../contexts/ToastContext'
import { TypstEditingProvider, type TypstEditing } from '../../contexts/TypstEditingContext'
import { useTypstBlockMove, type TypstBlockMove } from '../../hooks/useTypstBlockMove'
import { useTypstNodeOperations } from '../../hooks/useTypstNodeOperations'
import { FramedCanvasPage } from '../../molecules/FramedCanvasPage'
import { TypstEmptyNodeMarks } from '../../molecules/TypstEmptyNodeMarks'
import { emptyNodeMarks } from '../../lib/typst/emptyNodeMarks'
import { TypstBlocksPanel } from './index'
import { blockKindLabel } from '../../lib/typst/blockKinds'
import { translations } from '../../lib/i18n'
import { resolveCatalogDrop } from '../../lib/typst/catalogDropTarget'
import { insertionGaps, nearestInsertionGap } from '../../lib/typst/insertionGap'
import { findNode } from '../../lib/typst/model/nodeIndex'
import { isStayingMove, moveDestination, resolveMoveDrop } from '../../lib/typst/moveDropTarget'
import { moveNodeInto } from '../../lib/typst/nodeMoves'
import { stackRegions } from '../../lib/typst/placedGeometry'
import { cellDropsDocument } from '../../lib/typst/pressGate/cellDropsDocument'
import { regionsInContainers } from '../../lib/typst/regionGeometry'
import { readDropBodies, readFlowBoxes, readPageAreas } from './canvasGeometry'
import { dropMarkLook } from './dropMarkLook'
import type { CatalogDropTarget } from '../../lib/typst/catalogDropTarget'
import type { ClickRegion, TypstPageDescriptor } from '../../lib/typst/compilePreview'
import type { CanvasMode } from '../../lib/typst/editPermissions'
import type { HeldMarkShape } from '../../lib/typst/heldMarks'
import type { MoveDropTarget } from '../../lib/typst/moveDropTarget'
import type { NodeId, OperationResult, ParentRef, TypstDocument } from '../../lib/typst/model/types'
import type { PageLoadScheduler } from '../../lib/typst/pageLoadScheduler'
import type { TypstHeldMarks } from '../../hooks/useTypstHeldMarks'

// The cell drops pass test, DOM half: the click map the native suite compiled from the cell drops document
// (typst_cell_drops_tests.rs holds it to preview.json) drawn as the canvas draws it, on one page 760 px wide, and
// every drop into a grid cell or a placed item's body resolved against the region buttons it put on the page: a
// catalog card's, dragged from the Blocks panel with real pointer events, and a block's moved by its toolbar grip.
// Two of the document's rows had what their cells hold removed with the Delete key's own operation: a row whose
// cells both hold nothing, and a row whose right cell holds nothing beside a cell holding text.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

interface Preview {
   pages:    { widthPt: number; heightPt: number }[]
   clickMap: ClickRegion[]
}

const preview = JSON.parse(previewText) as Preview

const PAGE_LEFT = 120
const PAGE_TOP = 32
const PAGE_WIDTH_PX = 760

// The distance a card's ghost hangs below the pointer, where a writer aims it.
const GHOST_BELOW_PX = 8

const drawn = cellDropsDocument()

// The cells the writer emptied with the Delete key, each holding nothing: its grid and its id.
const EMPTIED_CELLS: readonly (readonly [NodeId, NodeId])[] = [
   ['hollow', 'hollow-left'],
   ['hollow', 'hollow-right'],
   ['half', 'half-right'],
]
const EMPTIED_CELL_IDS = EMPTIED_CELLS.map(([, cellId]) => cellId)
const pages: TypstPageDescriptor[] = preview.pages.map((page, index) => ({ hash: `page-${index}`, ...page }))
const clickMap = regionsInContainers(preview.clickMap, pages, drawn)
const scale = PAGE_WIDTH_PX / pages[0].widthPt

let container: HTMLDivElement
let canvas: HTMLDivElement
let root: Root

const idleLoads: PageLoadScheduler = {
   attach:     () => {},
   detach:     () => {},
   watch:      () => () => {},
   loadNow:    () => {},
   loadAtIdle: () => () => {},
}

function rect(left: number, top: number, width: number, height: number): DOMRect {
   return { left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) } as DOMRect
}

function pixels(value: string): number {
   return Number.parseFloat(value || '0')
}

/** The screen rect of an element as a browser lays out the canvas: the page at its offset, and anything positioned
 *  on the page by its inline box. */
function layoutRect(element: Element): DOMRect {
   if (element.hasAttribute('data-typst-canvas')) return rect(0, 0, 1000, 2000)
   if (element.hasAttribute('data-page-index')) return rect(PAGE_LEFT, PAGE_TOP, PAGE_WIDTH_PX, pages[0].heightPt * scale)
   if (element instanceof HTMLElement && element.parentElement?.hasAttribute('data-page-index')) {
      const { left, top, width, height } = element.style
      return rect(PAGE_LEFT + pixels(left), PAGE_TOP + pixels(top), pixels(width), pixels(height))
   }
   return rect(0, 0, 0, 0)
}

class WidthObserver {
   private readonly callback: ResizeObserverCallback
   constructor(callback: ResizeObserverCallback) {
      this.callback = callback
   }
   observe(): void {
      this.callback([{ contentRect: { width: PAGE_WIDTH_PX } } as ResizeObserverEntry], this as unknown as ResizeObserver)
   }
   unobserve(): void {}
   disconnect(): void {}
}

function renderPage(): ReturnType<typeof createElement> {
   return createElement(FramedCanvasPage, {
      pageIndex:        0,
      masterId:         drawn.masters[0].id,
      page:             pages[0],
      docTheme:         'light',
      pageLoads:        idleLoads,
      regions:          stackRegions(drawn, clickMap).filter(region => region.page === 0),
      breakMarkers:     [],
      selectedId:       null,
      onSelect:         () => {},
      onEdit:           () => {},
      toolbar:          null,
      selectedWidth:    null,
      onResizeWidth:    () => {},
      snapping:         true,
      toolbarClearance: 0,
      heldMarks:        [],
      onShown:          () => {},
      quarantine:       new Map(),
      onGoToError:      () => {},
   })
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   globalThis.ResizeObserver = WidthObserver as unknown as typeof ResizeObserver
   Element.prototype.getBoundingClientRect = function (this: Element) { return layoutRect(this) }
   // jsdom has no CSS.escape; the fixture's ids need no escaping.
   Object.assign(globalThis, { CSS: { escape: (value: string) => value } })
   // The page image names its file through the native bridge, absent here.
   Object.assign(window, { __TAURI_INTERNALS__: { convertFileSrc: (path: string) => path } })
   container = document.createElement('div')
   document.body.appendChild(container)
   canvas = document.createElement('div')
   canvas.setAttribute('data-typst-canvas', '')
   container.appendChild(canvas)
   root = createRoot(canvas)
   act(() => root.render(renderPage()))
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
})

function regionOf(id: string): ClickRegion {
   const region = clickMap.find(entry => entry.id === id)
   if (region === undefined) throw new Error(`${id} has no box`)
   return region
}

/** A screen point across a region, `across` of the way from its left edge, at `offsetY` pixels from the middle of
 *  its own box. */
function pointIn(id: string, offsetY = 0, across = 0.5): { x: number; y: number } {
   const region = regionOf(id)
   return { x: PAGE_LEFT + (region.x + region.width * across) * scale, y: PAGE_TOP + (region.y + region.height / 2) * scale + offsetY }
}

/** The points of a region's own box the page draws over: its padded ring, just inside its top and bottom, its middle,
 *  and just below it, where a writer holds a card's ghost. */
function pointsOver(id: string): { x: number; y: number }[] {
   const halfHeight = regionOf(id).height * scale / 2
   return [pointIn(id, -halfHeight - 3), pointIn(id), pointIn(id, halfHeight + 3), pointIn(id, halfHeight + GHOST_BELOW_PX)]
}

/** Where a Paragraph card released at a screen point lands, read off the page as the card drag reads it. */
function cardDropAt(point: { x: number; y: number }): CatalogDropTarget | null {
   const gaps = insertionGaps(readFlowBoxes(drawn, canvas), drawn.flow.length, readPageAreas(drawn, canvas))
   return resolveCatalogDrop('paragraph', point.x, point.y, nearestInsertionGap(gaps, point.y), readDropBodies(drawn, canvas))
}

/** Where a block held by its grip at a screen point lands, read off the page as the grip drag reads it. */
function moveDropAt(nodeId: NodeId, point: { x: number; y: number }, mode: CanvasMode = 'content'): MoveDropTarget | null {
   const gaps = insertionGaps(readFlowBoxes(drawn, canvas, true), drawn.flow.length, readPageAreas(drawn, canvas))
   const gap = nearestInsertionGap(gaps, point.y)
   return resolveMoveDrop(drawn, nodeId, mode, point.x, point.y, readDropBodies(drawn, canvas), gap === null ? null : { parent: { kind: 'flow' }, gap })
}

function listOf(document: TypstDocument, parent: ParentRef): NodeId[] {
   if (parent.kind === 'flow') return document.flow.map(node => node.id)
   if (parent.kind === 'cell') {
      const grid = findNode(document, parent.gridId)?.node
      return grid?.kind === 'grid' ? grid.cells.find(cell => cell.id === parent.cellId)?.body.map(node => node.id) ?? [] : []
   }
   const node = parent.kind === 'body' ? findNode(document, parent.nodeId)?.node : undefined
   return node?.kind === 'placed' || node?.kind === 'columns' ? node.body.map(child => child.id) : []
}

function cellOf(gridId: NodeId, cellId: NodeId): ParentRef {
   return { kind: 'cell', gridId, cellId }
}

// #########
// # CARDS #
// #########

describe('a catalog card over the cells and the placed item of the real page', () => {
   it('finds a region for every grid, cell block and placed item, and a body for every cell and the placed item', () => {
      const ids = ['row', 'row-left-text', 'row-right-text', 'pair', 'pair-right-text', 'hollow', 'half', 'stamp', 'stamp-text', ...EMPTIED_CELL_IDS]
      for (const id of ids) expect(canvas.querySelectorAll(`[data-region-id="${id}"]`), id).toHaveLength(1)
      const bodies = readDropBodies(drawn, canvas)
      expect(bodies.map(body => (body.parent.kind === 'cell' ? body.parent.cellId : body.parent.nodeId)).sort())
         .toEqual(['half-left', 'half-right', 'hollow-left', 'hollow-right', 'pair-left', 'pair-right', 'row-left', 'row-right', 'stamp'])
   })

   it('enters a cell holding nothing wherever the page draws it, in both cells of a row and beside a cell holding text', () => {
      for (const [gridId, cellId] of EMPTIED_CELLS) {
         for (const point of pointsOver(cellId)) {
            const target = cardDropAt(point)
            expect(target?.kind, `${cellId} at ${point.y}`).toBe('body')
            if (target?.kind !== 'body') continue
            expect(target).toMatchObject({ index: 0, replaces: null, body: { parent: cellOf(gridId, cellId), listLength: 0 } })
            expect(target.line).toMatchObject({ index: 0, left: target.body.box.left, right: target.body.box.right })
            expect(target.line?.y).toBe((target.body.box.top + target.body.box.bottom) / 2)
            expect(dropMarkLook(target).kind).toBe('cell')
         }
      }
   })

   it('draws the placeholder of every cell holding nothing over its box, never over the grid around it', () => {
      const marks = emptyNodeMarks(drawn, clickMap, 0)
      expect(marks.filter(mark => mark.kind === 'cell').map(mark => mark.nodeId)).toEqual(EMPTIED_CELL_IDS)
      expect(marks.map(mark => mark.nodeId)).not.toContain('hollow')
      const mount = document.createElement('div')
      container.appendChild(mount)
      const marksRoot = createRoot(mount)
      const shown = createElement(TypstEmptyNodeMarks, { marks, scale, pageWidthPt: pages[0].widthPt, pageHeightPt: pages[0].heightPt })
      act(() => marksRoot.render(createElement(LangProvider, { lang: 'en', setLang: () => {}, children: shown })))
      expect(mount.querySelector('[data-empty-node="hollow-left"]')?.textContent).toBe('Cell - empty')
      act(() => marksRoot.render(createElement(LangProvider, { lang: 'fr', setLang: () => {}, children: shown })))
      expect(mount.querySelector('[data-empty-node="half-right"]')?.textContent).toBe('Cellule - vide')
      act(() => marksRoot.unmount())
   })

   it('enters each cell of an empty Grid row wherever the page draws the row, the line across that cell only', () => {
      for (const [cellId, paragraphId] of [['row-left', 'row-left-text'], ['row-right', 'row-right-text']]) {
         for (const point of pointsOver(paragraphId)) {
            const target = cardDropAt(point)
            expect(target?.kind, `${cellId} at ${point.y}`).toBe('body')
            if (target?.kind !== 'body') continue
            expect(target.body.parent).toEqual(cellOf('row', cellId))
            expect(target.replaces).toBe(paragraphId)
            expect(target.line).toMatchObject({ left: target.body.box.left, right: target.body.box.right })
            expect(dropMarkLook(target).kind).toBe('cell')
         }
      }
   })

   it('lands between the two paragraphs of a cell holding text, the line across that cell only', () => {
      const between = (regionOf('pair-left-text').y + regionOf('pair-left-text').height + regionOf('pair-left-more').y) / 2
      const target = cardDropAt({ x: pointIn('pair-left-text').x, y: PAGE_TOP + between * scale })
      expect(target).toMatchObject({ kind: 'body', index: 1, replaces: null, body: { parent: cellOf('pair', 'pair-left') } })
   })

   it('fills the empty placed item wherever the page draws its frame', () => {
      for (const point of pointsOver('stamp-text')) {
         const target = cardDropAt(point)
         expect(target, `stamp at ${point.y}`).toMatchObject({ kind: 'body', line: null, replaces: 'stamp-text', body: { parent: { kind: 'body', nodeId: 'stamp' } } })
         if (target?.kind === 'body') expect(dropMarkLook(target).kind).toBe('fill')
      }
   })
})

// ##########
// # MOVES  #
// ##########

describe('a block moved by its grip over the real page', () => {
   function moved(nodeId: NodeId, target: MoveDropTarget | null): TypstDocument {
      if (target === null) throw new Error('the block lands nowhere')
      const { parent, index, replaces } = moveDestination(drawn, nodeId, target)
      return moveNodeInto(drawn, nodeId, parent, index, replaces).document
   }

   it('moves a paragraph of the flow into an empty cell, in place of its empty paragraph', () => {
      const target = moveDropAt('intro', pointIn('row-left-text'))
      expect(target).toMatchObject({ kind: 'body', replaces: 'row-left-text', body: { parent: cellOf('row', 'row-left') } })
      const document = moved('intro', target)
      expect(listOf(document, cellOf('row', 'row-left'))).toEqual(['intro'])
      expect(listOf(document, { kind: 'flow' })).toEqual(['row', 'pair', 'hollow', 'half', 'stamp', 'closing'])
   })

   it('moves a paragraph out of a cell into the flow, and from one cell to another', () => {
      const closingBottom = PAGE_TOP + (regionOf('closing').y + regionOf('closing').height + 4) * scale
      const out = moveDropAt('pair-left-more', { x: pointIn('closing').x, y: closingBottom })
      expect(out).toMatchObject({ kind: 'list', parent: { kind: 'flow' } })
      const outside = moved('pair-left-more', out)
      expect(listOf(outside, cellOf('pair', 'pair-left'))).toEqual(['pair-left-text'])
      expect(listOf(outside, { kind: 'flow' }).at(-1)).toBe('pair-left-more')

      const across = moved('pair-left-more', moveDropAt('pair-left-more', pointIn('pair-right-text')))
      expect(listOf(across, cellOf('pair', 'pair-right'))).toEqual(['pair-left-more'])
   })

   it('leaves a cell its last block leaves holding nothing', () => {
      const document = moved('pair-left-text', moveDropAt('pair-left-text', pointIn('row-right-text')))
      expect(listOf(document, cellOf('row', 'row-right'))).toEqual(['pair-left-text'])
      expect(listOf(document, cellOf('pair', 'pair-left'))).toEqual(['pair-left-more'])
      const emptied = moved('half-left-text', moveDropAt('half-left-text', pointIn('closing')))
      expect(listOf(emptied, cellOf('half', 'half-left'))).toEqual([])
   })

   it('moves a paragraph into a cell holding nothing, as its content', () => {
      for (const [gridId, cellId] of EMPTIED_CELLS) {
         const target = moveDropAt('intro', pointIn(cellId, GHOST_BELOW_PX))
         expect(target, cellId).toMatchObject({ kind: 'body', index: 0, replaces: null, body: { parent: cellOf(gridId, cellId) } })
         expect(listOf(moved('intro', target), cellOf(gridId, cellId)), cellId).toEqual(['intro'])
      }
   })

   it('leaves a block where it is over the two gaps touching it, and nowhere else', () => {
      const over = moveDropAt('intro', pointIn('intro'))
      expect(over?.kind).toBe('list')
      expect(over !== null && isStayingMove(drawn, 'intro', over)).toBe(true)
      const below = moveDropAt('closing', pointIn('closing', regionOf('closing').height * scale / 2 + 4))
      expect(below !== null && isStayingMove(drawn, 'closing', below)).toBe(true)
      const away = moveDropAt('intro', pointIn('closing', regionOf('closing').height * scale / 2 + 4))
      expect(away !== null && isStayingMove(drawn, 'intro', away)).toBe(false)
      const into = moveDropAt('intro', pointIn('row-left-text'))
      expect(into !== null && isStayingMove(drawn, 'intro', into)).toBe(false)
   })

   it('never moves a grid into its own cell, and keeps the flow out of reach in template mode', () => {
      expect(moveDropAt('pair', pointIn('pair-right-text'))?.kind).toBe('list')
      expect(moveDropAt('intro', pointIn('row-left-text'), 'template')).toBeNull()
   })
})

// ########
// # GRIP #
// ########

describe('the grip drag on the real page', () => {
   interface Scene {
      document: TypstDocument
      move:     TypstBlockMove | null
      commits:  number
      holds:    { key: string; page: number; shape: HeldMarkShape | null }[]
   }
   const scene: Scene = { document: drawn, move: null, commits: 0, holds: [] }

   const held: TypstHeldMarks = {
      shapesOn:  () => [],
      noteShown: () => {},
      holds:     key => scene.holds.some(hold => hold.key === key),
      hold:      (key, page, shape) => scene.holds.push({ key, page, shape }),
   }

   /** Runs a commit on the latest document and records it, as the app's edit choke point does. */
   function applyCommit(operation: (current: TypstDocument) => OperationResult, show: (document: TypstDocument) => void): readonly NodeId[] {
      const result = operation(scene.document)
      if (result.touched.length === 0) return []
      scene.commits += 1
      scene.document = result.document
      show(result.document)
      return result.touched
   }

   function Probe({ selectedId }: { selectedId: NodeId }) {
      const operations = useTypstNodeOperations(selectedId)
      const move = useTypstBlockMove({ operations, canvasRef: { current: canvas }, mode: 'content', held })
      useEffect(() => { scene.move = move })
      return null
   }

   function Harness() {
      const [document, setDocument] = useState(drawn)
      const editing = {
         document,
         selectedId: 'intro',
         commit:     (_undoKind: string, operation: (current: TypstDocument) => OperationResult) => applyCommit(operation, setDocument),
      } as unknown as TypstEditing
      return createElement(TypstEditingProvider, { value: editing, children: createElement(Probe, { selectedId: 'intro' }) })
   }

   function grip(clientX: number, clientY: number): ReactPointerEvent {
      const target = { setPointerCapture: () => {}, releasePointerCapture: () => {} }
      return { button: 0, clientX, clientY, pointerId: 1, currentTarget: target, stopPropagation: () => {}, preventDefault: () => {} } as unknown as ReactPointerEvent
   }

   function move(): TypstBlockMove {
      if (scene.move === null) throw new Error('the probe has not rendered')
      return scene.move
   }

   let probeRoot: Root

   beforeEach(() => {
      scene.document = drawn
      scene.move = null
      scene.commits = 0
      scene.holds = []
      const mount = document.createElement('div')
      container.appendChild(mount)
      probeRoot = createRoot(mount)
      const harness = createElement(ToastProvider, { children: createElement(Harness) })
      act(() => probeRoot.render(createElement(LangProvider, { lang: 'en', setLang: () => {}, children: harness })))
   })

   afterEach(() => {
      act(() => probeRoot.unmount())
   })

   it('shows the cell outline and its line while held over a cell, and moves the block there once on release', () => {
      const start = pointIn('intro')
      const over = pointIn('row-left-text', 6)
      act(() => move().onPointerDown(grip(start.x, start.y)))
      expect(move().drop).toBeNull()
      act(() => move().onPointerMove(grip(over.x, over.y)))
      const drop = move().drop
      expect(drop === null ? null : dropMarkLook(drop).kind).toBe('cell')
      act(() => move().onPointerUp(grip(over.x, over.y)))
      expect(move().drop).toBeNull()
      expect(scene.commits).toBe(1)
      expect(listOf(scene.document, cellOf('row', 'row-left'))).toEqual(['intro'])
      expect(scene.holds.map(hold => [hold.key, hold.page, hold.shape?.kind])).toEqual([['reorder', 0, 'cell']])
      // The moved block's selection waits for the page carrying the move.
      expect(move().isLanding).toBe(true)
   })

   it('lifts nothing and moves nothing until the pointer has travelled 5 px', () => {
      const start = pointIn('intro')
      act(() => move().onPointerDown(grip(start.x, start.y)))
      act(() => move().onPointerMove(grip(start.x + 3, start.y + 4)))
      expect(move().lift).toBeNull()
      expect(move().drop).toBeNull()
      expect(document.body.classList.contains('block-moving')).toBe(false)
      act(() => move().onPointerUp(grip(start.x + 3, start.y + 4)))
      expect(scene.commits).toBe(0)
      act(() => move().onPointerDown(grip(start.x, start.y)))
      act(() => move().onPointerMove(grip(start.x, start.y + 5)))
      expect(move().lift).toEqual({ nodeId: 'intro', x: start.x, y: start.y + 5 })
      expect(document.body.classList.contains('block-moving')).toBe(true)
      act(() => move().onPointerUp(grip(start.x, start.y + 5)))
      expect(document.body.classList.contains('block-moving')).toBe(false)
   })

   it('draws nothing over the gaps touching the block and makes no undo step released there', () => {
      const start = pointIn('intro')
      const inside = pointIn('intro', 8)
      act(() => move().onPointerDown(grip(start.x, start.y)))
      act(() => move().onPointerMove(grip(inside.x, inside.y)))
      expect(move().lift).not.toBeNull()
      expect(move().drop).toBeNull()
      act(() => move().onPointerUp(grip(inside.x, inside.y)))
      expect(scene.commits).toBe(0)
      expect(scene.holds).toEqual([])
   })

   it('puts the block down unmoved on Escape, the release that follows included', () => {
      const start = pointIn('intro')
      const over = pointIn('row-left-text', 6)
      act(() => move().onPointerDown(grip(start.x, start.y)))
      act(() => move().onPointerMove(grip(over.x, over.y)))
      expect(move().drop).not.toBeNull()
      act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })) })
      expect(move().lift).toBeNull()
      expect(move().drop).toBeNull()
      expect(document.body.classList.contains('block-moving')).toBe(false)
      act(() => move().onPointerMove(grip(over.x, over.y + 2)))
      act(() => move().onPointerUp(grip(over.x, over.y)))
      expect(scene.commits).toBe(0)
      expect(scene.holds).toEqual([])
   })
})

// ###############
// # PANEL DRAGS #
// ###############

describe('a catalog card dragged from the Blocks panel onto the real page', () => {
   const scene = { document: drawn, commits: 0 }

   /** Runs a commit on the latest document and records it, as the app's edit choke point does. */
   function commitToScene(operation: (current: TypstDocument) => OperationResult, show: (document: TypstDocument) => void): readonly NodeId[] {
      const result = operation(scene.document)
      if (result.touched.length === 0) return []
      scene.commits += 1
      scene.document = result.document
      show(result.document)
      return result.touched
   }

   function Panel() {
      const [document, setDocument] = useState(drawn)
      const editing = {
         document,
         selectedId:   null,
         templateMode: null,
         commit:       (_undoKind: string, operation: (current: TypstDocument) => OperationResult) => commitToScene(operation, setDocument),
         reveal:       () => {},
         holdInsert:   () => {},
         openEditor:   () => {},
      } as unknown as TypstEditing
      return createElement(TypstEditingProvider, { value: editing, children: createElement(TypstBlocksPanel) })
   }

   let panelMount: HTMLDivElement
   let panelRoot: Root

   beforeEach(() => {
      scene.document = drawn
      scene.commits = 0
      panelMount = document.createElement('div')
      container.appendChild(panelMount)
      panelRoot = createRoot(panelMount)
      act(() => panelRoot.render(createElement(LangProvider, { lang: 'en', setLang: () => {}, children: createElement(ToastProvider, { children: createElement(Panel) }) })))
   })

   afterEach(() => {
      act(() => panelRoot.unmount())
   })

   /** Presses the Paragraph card, carries it to `point` and releases it there, as a writer's mouse does. */
   function dragParagraphCardTo(point: { x: number; y: number }): void {
      const name = blockKindLabel('paragraph', translations.en)
      const card = Array.from(panelMount.querySelectorAll('button')).find(button => button.textContent?.startsWith(name))
      if (card === undefined) throw new Error('the catalog shows no Paragraph card')
      act(() => { card.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 4, clientY: 4 })) })
      act(() => { window.dispatchEvent(new PointerEvent('pointermove', { clientX: point.x, clientY: point.y })) })
      act(() => { window.dispatchEvent(new PointerEvent('pointerup', { clientX: point.x, clientY: point.y })) })
   }

   it('makes the new paragraph the content of a cell holding nothing, in both cells of a row and beside text', () => {
      for (const [gridId, cellId] of EMPTIED_CELLS) {
         scene.document = drawn
         dragParagraphCardTo(pointIn(cellId, GHOST_BELOW_PX))
         const cell = listOf(scene.document, cellOf(gridId, cellId))
         expect(cell, cellId).toHaveLength(1)
         expect(findNode(scene.document, cell[0])?.node, cellId).toMatchObject({ kind: 'block', type: 'p' })
         expect(scene.document.flow.map(node => node.id), cellId).toEqual(drawn.flow.map(node => node.id))
      }
   })

   it('puts the new paragraph inside a cell of a new Grid row', () => {
      dragParagraphCardTo(pointIn('row-right-text', GHOST_BELOW_PX))
      const cell = listOf(scene.document, cellOf('row', 'row-right'))
      expect(cell).toHaveLength(1)
      expect(cell[0]).not.toBe('row-right-text')
      expect(scene.commits).toBe(1)
   })
})

// ##########
// # DELETE #
// ##########

describe('the Delete key on the only block of a cell', () => {
   const scene = { document: drawn }

   function Remover({ nodeId, onReady }: { nodeId: NodeId; onReady: (remove: () => void) => void }) {
      const operations = useTypstNodeOperations(nodeId)
      useEffect(() => { if (operations !== null) onReady(operations.remove) })
      return null
   }

   /** Removes a node the way the Delete key does, through the selected node's own operations. */
   function removeWithDelete(nodeId: NodeId): void {
      const found: { remove: (() => void) | null } = { remove: null }
      const editing = {
         document:   scene.document,
         selectedId: nodeId,
         commit:     (_undoKind: string, operation: (current: TypstDocument) => OperationResult) => {
            const result = operation(scene.document)
            scene.document = result.document
            return result.touched
         },
      } as unknown as TypstEditing
      const mount = document.createElement('div')
      container.appendChild(mount)
      const removerRoot = createRoot(mount)
      const remover = createElement(Remover, { nodeId, onReady: remove => { found.remove = remove } })
      const tree = createElement(ToastProvider, { children: createElement(TypstEditingProvider, { value: editing, children: remover }) })
      act(() => removerRoot.render(createElement(LangProvider, { lang: 'en', setLang: () => {}, children: tree })))
      act(() => found.remove?.())
      act(() => removerRoot.unmount())
   }

   it('leaves the cell holding nothing, no paragraph put back in it', () => {
      scene.document = drawn
      removeWithDelete('half-left-text')
      expect(listOf(scene.document, cellOf('half', 'half-left'))).toEqual([])
      removeWithDelete('pair-right-text')
      expect(listOf(scene.document, cellOf('pair', 'pair-right'))).toEqual([])
   })

   it('removes one of two blocks of a cell and nothing more', () => {
      scene.document = drawn
      removeWithDelete('pair-left-more')
      expect(listOf(scene.document, cellOf('pair', 'pair-left'))).toEqual(['pair-left-text'])
   })
})
