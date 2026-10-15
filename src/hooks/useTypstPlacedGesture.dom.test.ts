// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement, useEffect, useState } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent, RefObject } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../contexts/LangContext'
import { ToastProvider } from '../contexts/ToastContext'
import { TypstEditingProvider, type TypstEditing } from '../contexts/TypstEditingContext'
import { useTypstPlacedGesture, type TypstPlacedGesture } from './useTypstPlacedGesture'
import { findNode } from '../lib/typst/model/nodeIndex'
import type { TypstHeldMarks } from './useTypstHeldMarks'
import type { HeldMarkShape } from '../lib/typst/heldMarks'
import type { ClickRegion, TypstPageDescriptor } from '../lib/typst/compilePreview'
import type { CanvasMode } from '../lib/typst/editPermissions'
import type { BlockNode, NodeId, OperationResult, PlacedNode, TypstDocument } from '../lib/typst/model/types'
import type { LiftedPixels } from '../lib/typst/pageLift'
import type { PageRect } from '../lib/typst/pageContentArea'
import { guideSnapBoxes } from '../lib/typst/guideView'

// A placed stamp before a right-aligned total on an A4 page drawn at one pixel per point, over a stand-in editing
// seam that applies each commit. The native lift answers nothing unless a test gives it pixels, so a gesture falls
// back to its outline.

const lifting = vi.hoisted(() => ({ answer: null as LiftedPixels | null }))
vi.mock('../lib/typst/pageLift', () => ({ liftPlacedItem: () => Promise.resolve(lifting.answer) }))

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

interface Commit {
   undoKind: string
   coalesce: boolean | undefined
}

let container: HTMLDivElement
let root: Root
let commits: Commit[]
let holds: { key: string; shape: HeldMarkShape | null }[]

const A4: TypstPageDescriptor = { hash: 'a', widthPt: 595.2756, heightPt: 841.8898 }
// One array for every render, as a compile result holds it, so the lift is asked for once per page image.
const PAGES: readonly TypstPageDescriptor[] = [A4]
const REGIONS: ClickRegion[] = [
   { id: 'intro', page: 0, x: 57, y: 57, width: 481, height: 40 },
   { id: 'seal', page: 0, x: 440, y: 110, width: 80, height: 30 },
   { id: 'seal-text', page: 0, x: 440, y: 110, width: 80, height: 14 },
   { id: 'totals', page: 0, x: 338, y: 105, width: 200, height: 60 },
]

function paragraph(id: string, extra: Partial<BlockNode> = {}): BlockNode {
   return { kind: 'block', id, type: 'p', richText: [{ text: id }], ...extra }
}

function invoice(): TypstDocument {
   const seal: PlacedNode = { kind: 'placed', id: 'seal', dx: { unit: 'mm', value: -5 }, dy: { unit: 'mm', value: 2 }, body: [paragraph('seal-text')] }
   return {
      styles:  { base: 'plain' },
      masters: [{ id: 'master', name: 'M', paper: 'a4', margins: { top: 20, right: 20, bottom: 20, left: 20 }, items: [] }],
      flow:    [paragraph('intro'), seal, paragraph('totals', { align: 'right' })],
      assets:  {},
   }
}

// The document as the last commit left it, and the gesture API of the last render.
const scene: { document: TypstDocument; gesture: TypstPlacedGesture | null } = { document: invoice(), gesture: null }

// What the probe mounts with: the page's boxes, the canvas mode and the item selected first.
const setup: { regions: ClickRegion[]; mode: CanvasMode; selectedId: NodeId; guideBoxes: PageRect[] } = { regions: REGIONS, mode: 'content', selectedId: 'seal', guideBoxes: [] }

// The page column, built outside the probe: one page at one pixel per point.
const canvasRef: RefObject<HTMLDivElement | null> = { current: null }

function gesture(): TypstPlacedGesture {
   if (scene.gesture === null) throw new Error('the probe has not rendered')
   return scene.gesture
}

/** Runs a commit on the latest document and records it, as the app's edit choke point does. */
function applyCommit(
   undoKind:  string,
   operation: (current: TypstDocument) => OperationResult,
   options:   { coalesce?: boolean } | undefined,
   show:      (document: TypstDocument) => void,
): readonly NodeId[] {
   const result = operation(scene.document)
   if (result.touched.length === 0 || result.document === scene.document) return []
   commits.push({ undoKind, coalesce: options?.coalesce })
   scene.document = result.document
   show(result.document)
   return result.touched
}

const noHolds: Omit<TypstHeldMarks, 'hold'> = { shapesOn: () => [], noteShown: () => {}, holds: () => false }

function Harness({ drawn }: { drawn: TypstDocument }) {
   const [document, setDocument] = useState(drawn)
   const [selectedId, setSelectedId] = useState<NodeId | null>(setup.selectedId)
   const editing = {
      document,
      commit: (undoKind: string, operation: (current: TypstDocument) => OperationResult, options?: { coalesce?: boolean }) =>
         applyCommit(undoKind, operation, options, setDocument),
      selectedId,
      selectedPage:        null,
      select:              (nodeId: NodeId | null) => setSelectedId(nodeId),
      noteOverlappingItem: () => {},
   } as unknown as TypstEditing
   return createElement(TypstEditingProvider, { value: editing, children: createElement(Probe, { document, drawn }) })
}

function Probe({ document, drawn }: { document: TypstDocument; drawn: TypstDocument }) {
   const placed = useTypstPlacedGesture({
      document,
      drawnDocument: drawn,
      pages:         PAGES,
      regions:       setup.regions,
      canvasRef,
      snapping:      true,
      held:          { ...noHolds, hold: (key, _page, shape) => holds.push({ key, shape }) },
      mode:          setup.mode,
      onRefusedPress: () => {},
      guideBoxesOn:  () => setup.guideBoxes,
   })
   useEffect(() => { scene.gesture = placed })
   return null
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
   commits = []
   holds = []
   lifting.answer = null
   setup.regions = REGIONS
   setup.mode = 'content'
   setup.selectedId = 'seal'
   setup.guideBoxes = []
   mountProbe()
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
})

function mountProbe(start: TypstDocument = invoice()): void {
   const mount = document.createElement('div')
   container.appendChild(mount)
   root = createRoot(mount)
   scene.document = start
   const harness = createElement(ToastProvider, { children: createElement(Harness, { drawn: scene.document }) })
   act(() => root.render(createElement(LangProvider, { lang: 'en', setLang: () => {}, children: harness })))
}

function reactPointer(clientX: number, clientY: number): ReactPointerEvent<HTMLElement> {
   return { button: 0, clientX, clientY, stopPropagation: () => {}, preventDefault: () => {} } as unknown as ReactPointerEvent<HTMLElement>
}

function windowPointer(type: string, clientX: number, clientY: number, altKey = false): void {
   act(() => { window.dispatchEvent(new MouseEvent(type, { clientX, clientY, altKey })) })
}

function seal(): PlacedNode {
   const node = findNode(scene.document, 'seal')?.node
   if (node === undefined || node.kind !== 'placed') throw new Error('the seal is gone')
   return node
}

describe('moving a placed item on the page', () => {
   it('follows the pointer past a few pixels and commits once on release, keeping its anchor', () => {
      act(() => gesture().beginPress('seal-text', 0, reactPointer(460, 120)))
      windowPointer('pointermove', 470, 122, true)
      expect(gesture().isActive).toBe(true)
      expect(gesture().activity).toBe('Moving on the page image, compiles on drop')
      windowPointer('pointermove', 480, 125, true)
      windowPointer('pointerup', 480, 125, true)
      expect(commits).toEqual([{ undoKind: 'typst-prop:seal:frame', coalesce: false }])
      expect(seal().dx).toEqual({ unit: 'mm', value: 2.1 })
      expect(seal().dy).toEqual({ unit: 'mm', value: 3.8 })
      expect(scene.document.flow.map(node => node.id)).toEqual(['intro', 'seal', 'totals'])
      expect(holds.map(hold => hold.shape?.kind)).toEqual(['outline'])
      expect(gesture().isActive).toBe(false)
      expect(gesture().takeClick()).toBe(true)
   })

   it('carries the frame\'s ring with the lifted pixels, and holds the frame with them on release', async () => {
      act(() => root.unmount())
      lifting.answer = { baseUrl: 'base', layerUrl: 'layer', layer: { x: 438, y: 108, width: 84, height: 34 } }
      mountProbe()
      await act(async () => {})
      act(() => gesture().beginPress('seal-text', 0, reactPointer(460, 120)))
      windowPointer('pointermove', 480, 125, true)
      const view = gesture().viewOn(0)
      expect(view?.lifted?.layer).toEqual({ x: 458, y: 113, width: 84, height: 34 })
      expect(view?.ring).toEqual({ centerX: 500, centerY: 130, width: 80, height: 30, rotation: 0 })
      windowPointer('pointerup', 480, 125, true)
      expect(holds.map(hold => [hold.key, hold.shape?.kind])).toEqual([['placed:seal', 'lifted'], ['placed:seal:frame', 'outline']])
   })

   it('re-anchors to the block under its top edge', () => {
      act(() => gesture().beginPress('seal', 0, reactPointer(460, 120)))
      windowPointer('pointermove', 460, 80, true)
      windowPointer('pointerup', 460, 70, true)
      expect(commits).toEqual([{ undoKind: 'typst-structure', coalesce: false }])
      expect(scene.document.flow.map(node => node.id)).toEqual(['seal', 'intro', 'totals'])
   })

   it('stays a click below the activation distance, and Escape cancels a move', () => {
      act(() => gesture().beginPress('seal', 0, reactPointer(460, 120)))
      windowPointer('pointermove', 461, 120)
      windowPointer('pointerup', 461, 120)
      expect(gesture().takeClick()).toBe(false)
      act(() => gesture().beginPress('seal', 0, reactPointer(460, 120)))
      windowPointer('pointermove', 490, 140, true)
      act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })) })
      windowPointer('pointerup', 490, 140, true)
      expect(commits).toEqual([])
      expect(gesture().isActive).toBe(false)
   })

   it('snaps to a guide shown on the page, as to any other line', () => {
      // A vertical guide at 430 pt: the stamp's left edge, moved to 428, is caught on it.
      setup.guideBoxes = guideSnapBoxes([{ id: 'column', axis: 'vertical', at: { unit: 'pt', value: 430 } }], A4, true)
      act(() => gesture().beginPress('seal', 0, reactPointer(460, 120)))
      windowPointer('pointermove', 448, 120)
      expect(gesture().viewOn(0)?.guides).toContainEqual({ orientation: 'vertical', position: 430 })
      windowPointer('pointerup', 448, 120)
      expect(seal().dx.value).toBeCloseTo(-5 + (430 - 440) / (72 / 25.4), 1)
   })

   it('leaves a flow block alone', () => {
      act(() => gesture().beginPress('totals', 0, reactPointer(400, 120)))
      windowPointer('pointermove', 450, 150)
      windowPointer('pointerup', 450, 150)
      expect(commits).toEqual([])
   })
})

// A letterhead in template mode: a centered footer line and a page number frame below it, a page template item
// whose offsets count from the page's top-left corner.
const FOOTER_REGIONS: ClickRegion[] = [
   { id: 'legal', page: 0, x: 57, y: 790, width: 481, height: 13, containerWidth: 481, drawnSpan: { x: 200, width: 195 }, baseline: 800 },
   { id: 'number', page: 0, x: 100, y: 815, width: 60, height: 13, baseline: 825 },
   { id: 'number-value', page: 0, x: 100, y: 815, width: 60, height: 13, baseline: 825 },
]

function letterhead(): TypstDocument {
   const number: PlacedNode = {
      kind: 'placed', id: 'number', align: 'top-left', dx: { unit: 'pt', value: 100 }, dy: { unit: 'pt', value: 815 },
      body: [{ kind: 'pageNumber', id: 'number-value', style: 'pageOf' }],
   }
   return {
      styles:  { base: 'plain' },
      masters: [{
         id: 'master', name: 'Letter', paper: 'a4', margins: { top: 20, right: 20, bottom: 20, left: 20 },
         footer: [paragraph('legal', { align: 'center' })], items: [number],
      }],
      flow:    [paragraph('intro')],
      assets:  {},
   }
}

describe('snapping a page template item to the footer', () => {
   it('catches the footer line\'s left edge and vertical middle', () => {
      act(() => root.unmount())
      setup.regions = FOOTER_REGIONS
      setup.mode = 'template'
      setup.selectedId = 'number'
      mountProbe(letterhead())
      // The frame's left edge from 100 to 203, its top from 815 to 791: 3 pt right of the line's text, its middle
      // 1 pt below the line's.
      act(() => gesture().beginPress('number-value', 0, reactPointer(120, 820)))
      windowPointer('pointermove', 223, 796)
      const guides = gesture().viewOn(0)?.guides ?? []
      expect(guides).toContainEqual({ orientation: 'vertical', position: 200 })
      expect(guides).toContainEqual({ orientation: 'horizontal', position: 796.5 })
      windowPointer('pointerup', 223, 796)
      const number = findNode(scene.document, 'number')?.node
      if (number === undefined || number.kind !== 'placed') throw new Error('the number is gone')
      // 200 pt and 790 pt from the corner, in millimetres to the tenth.
      expect(number.dx).toEqual({ unit: 'mm', value: 70.6 })
      expect(number.dy).toEqual({ unit: 'mm', value: 278.7 })
   })
})

describe('turning, resizing and nudging', () => {
   it('turns toward the pointer about the frame\'s center, in 15 degree steps with Shift', () => {
      act(() => gesture().beginRotate(reactPointer(480, 90)))
      act(() => { window.dispatchEvent(new MouseEvent('pointermove', { clientX: 530, clientY: 115, shiftKey: true })) })
      expect(gesture().activity).toBe('Turning on the page image, compiles on release')
      windowPointer('pointerup', 530, 115)
      expect(commits).toEqual([{ undoKind: 'typst-prop:seal:frame', coalesce: false }])
      expect(seal().rotation).toBe(75)
   })

   it('resizes from the east handle, the west edge staying put', () => {
      act(() => gesture().beginResize('e', reactPointer(520, 125)))
      windowPointer('pointermove', 540, 125, true)
      windowPointer('pointerup', 540, 125, true)
      expect(seal().width).toEqual({ unit: 'mm', value: 35.3 })
      expect(seal().height).toBeUndefined()
      expect(seal().dx).toEqual({ unit: 'mm', value: 2.1 })
   })

   it('resizes a frame whose image has no file like a text frame: a free corner, no picture shape, its height written', () => {
      act(() => root.unmount())
      const empty = invoice()
      mountProbe({ ...empty, flow: empty.flow.map(node => (node.id === 'seal' ? { ...node, body: [{ kind: 'block', id: 'seal-text', type: 'image' }] } : node)) })
      act(() => gesture().beginResize('se', reactPointer(520, 140)))
      windowPointer('pointermove', 560, 150)
      const readout = gesture().viewOn(0)?.readout?.text ?? ''
      expect(readout).not.toContain('shape')
      expect(gesture().viewOn(0)?.handles?.titles ?? null).toBeNull()
      windowPointer('pointerup', 560, 150)
      // 80 x 30 pt dragged by 40 x 10 pt: 120 x 40 pt, not the 3 : 1 it started as, nor 16 : 10.
      expect(seal().width).toEqual({ unit: 'mm', value: 42.3 })
      expect(seal().height).toEqual({ unit: 'mm', value: 14.1 })
   })

   it('nudges by a millimetre with an arrow key, coalescing a burst', () => {
      const key = { key: 'ArrowRight', shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, target: document.body, preventDefault: () => {} }
      act(() => { gesture().handleKey(key as unknown as ReactKeyboardEvent<HTMLElement>) })
      act(() => { gesture().handleKey({ ...key, key: 'ArrowDown', shiftKey: true } as unknown as ReactKeyboardEvent<HTMLElement>) })
      expect(seal().dx).toEqual({ unit: 'mm', value: -4 })
      expect(seal().dy).toEqual({ unit: 'mm', value: 7 })
      expect(commits.map(commit => commit.coalesce)).toEqual([undefined, undefined])
   })
})

// A badge placed in a Repeat's template, drawn in each of three cards side by side on the page: one item, its offsets
// shared by every copy.
const CARD_LEFTS = [57, 227, 397]
const CARD_REGIONS: ClickRegion[] = [
   { id: 'intro', page: 0, x: 57, y: 57, width: 481, height: 40 },
   { id: 'cards', page: 0, x: 57, y: 200, width: 500, height: 60 },
   ...CARD_LEFTS.flatMap((x, copy): ClickRegion[] => [
      { id: 'cards', page: 0, x, y: 200, width: 160, height: 60, copy: [copy] },
      { id: 'badge', page: 0, x: x + 100, y: 200, width: 50, height: 20, copy: [copy] },
      { id: 'badge-text', page: 0, x: x + 100, y: 200, width: 50, height: 14, copy: [copy] },
      { id: 'stand', page: 0, x, y: 200, width: 160, height: 14, copy: [copy] },
   ]),
]

function cards(): TypstDocument {
   const badge: PlacedNode = { kind: 'placed', id: 'badge', dx: { unit: 'mm', value: 35.3 }, dy: { unit: 'mm', value: 0 }, body: [paragraph('badge-text')] }
   return { ...invoice(), flow: [paragraph('intro'), { kind: 'repeat', id: 'cards', array: 'items', body: [badge, paragraph('stand')] }] }
}

function badge(): PlacedNode {
   const node = findNode(scene.document, 'badge')?.node
   if (node === undefined || node.kind !== 'placed') throw new Error('the badge is gone')
   return node
}

describe('moving a placed item of a repeat\'s template', () => {
   beforeEach(() => {
      act(() => root.unmount())
      setup.regions = CARD_REGIONS
      setup.selectedId = 'badge'
      mountProbe(cards())
   })

   it('carries the grabbed copy and echoes on the other copies of its page, then commits one offset change', () => {
      act(() => gesture().beginPress('badge-text', 0, reactPointer(500, 205), [2]))
      windowPointer('pointermove', 510, 210, true)
      windowPointer('pointermove', 520, 215, true)
      const view = gesture().viewOn(0)
      expect(view?.ring).toMatchObject({ centerX: 497 + 25 + 20, centerY: 210 + 10 })
      const echoes = view?.echoes ?? []
      expect(echoes.map(echo => [echo.ring.centerX, echo.ring.centerY])).toEqual([[157 + 25 + 20, 220], [327 + 25 + 20, 220]])
      expect(new Set(echoes.map(echo => echo.readout.text)).size).toBe(1)
      expect(echoes[0].readout.text).toContain('X')

      windowPointer('pointerup', 520, 215, true)
      expect(commits).toEqual([{ undoKind: 'typst-prop:badge:frame', coalesce: false }])
      expect(badge().dx).toEqual({ unit: 'mm', value: 42.4 })
      expect(badge().dy).toEqual({ unit: 'mm', value: 3.5 })
      const repeat = scene.document.flow[1]
      expect(repeat.kind === 'repeat' ? repeat.body.map(node => node.id) : []).toEqual(['badge', 'stand'])
      expect(gesture().viewOn(0)?.echoes ?? []).toEqual([])
   })

   it('keeps its anchor dropped over a block outside the Repeat: the move writes its offsets only', () => {
      act(() => gesture().beginPress('badge', 0, reactPointer(330, 205), [1]))
      windowPointer('pointermove', 330, 120, true)
      windowPointer('pointerup', 330, 70, true)
      expect(commits).toEqual([{ undoKind: 'typst-prop:badge:frame', coalesce: false }])
      expect(scene.document.flow.map(node => node.id)).toEqual(['intro', 'cards'])
      expect(badge().dy.value).toBeLessThan(0)
   })
})
