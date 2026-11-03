// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement, useEffect, useState } from 'react'
import type { PointerEvent as ReactPointerEvent, RefObject } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { TypstEditingProvider, type TypstEditing } from '../contexts/TypstEditingContext'
import { useTypstLineEndGesture, type TypstLineEndGesture } from './useTypstLineEndGesture'
import { findNode } from '../lib/typst/model/nodeIndex'
import { placedCanvasTarget } from '../lib/typst/placedCanvasTarget'
import { lengthToPt, PT_PER_MM } from '../lib/typst/pageContentArea'
import { lineEndsOf } from '../lib/typst/lineEnds'
import type { TypstHeldMarks } from './useTypstHeldMarks'
import type { ClickRegion, TypstPageDescriptor } from '../lib/typst/compilePreview'
import type { OperationResult, PlacedNode, TypstDocument } from '../lib/typst/model/types'
import type { PlacedCanvasTarget } from '../lib/typst/placedCanvasTarget'

// A letterhead's rule, a level line 100 mm long 20 mm from the left and 40 mm from the top, on an A4 page drawn at
// one pixel per point with its template open, over a stand-in editing seam that applies each commit.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root
let commits: string[]
let holds: string[]

const A4: TypstPageDescriptor = { hash: 'a', widthPt: 595.2756, heightPt: 841.8898 }
const PAGES: readonly TypstPageDescriptor[] = [A4]
const LEFT = 20 * PT_PER_MM
const TOP = 40 * PT_PER_MM
const LENGTH = 100 * PT_PER_MM
// The line's box as the compile measures it: its frame with the stroke's half on each side.
const REGIONS: ClickRegion[] = [{ id: 'rule', page: 0, x: LEFT - 0.5, y: TOP - 0.5, width: LENGTH + 1, height: 1 }]

function letterhead(): TypstDocument {
   const rule: PlacedNode = {
      kind: 'placed', id: 'rule', align: 'top-left', dx: { unit: 'mm', value: 20 }, dy: { unit: 'mm', value: 40 }, width: { unit: 'mm', value: 100 },
      layer: 'background', frame: { stroke: { widthPt: 1, color: '#7d8a9c' } }, shape: { kind: 'line' }, body: [],
   }
   return {
      styles:  { base: 'plain' },
      masters: [{ id: 'master', name: 'Letterhead', paper: 'a4', margins: { top: 20, right: 20, bottom: 20, left: 20 }, items: [rule] }],
      flow:    [],
      assets:  {},
   }
}

const scene: { document: TypstDocument; gesture: TypstLineEndGesture | null; target: PlacedCanvasTarget | null } = { document: letterhead(), gesture: null, target: null }
const canvasRef: RefObject<HTMLDivElement | null> = { current: null }
const noHolds: Omit<TypstHeldMarks, 'hold'> = { shapesOn: () => [], noteShown: () => {}, holds: () => false }

/** Runs a commit on the latest document and records it, as the app's edit choke point does. */
function applyCommit(undoKind: string, operation: (current: TypstDocument) => OperationResult, show: (document: TypstDocument) => void): readonly string[] {
   const result = operation(scene.document)
   if (result.touched.length === 0) return []
   commits.push(undoKind)
   scene.document = result.document
   show(result.document)
   return result.touched
}

function Harness({ drawn }: { drawn: TypstDocument }) {
   const [document, setDocument] = useState(drawn)
   const editing = {
      document,
      commit: (undoKind: string, operation: (current: TypstDocument) => OperationResult) => applyCommit(undoKind, operation, setDocument),
   } as unknown as TypstEditing
   return createElement(TypstEditingProvider, { value: editing, children: createElement(Probe, { document, drawn }) })
}

function Probe({ document, drawn }: { document: TypstDocument; drawn: TypstDocument }) {
   const gesture = useTypstLineEndGesture({
      document,
      drawnDocument: drawn,
      pages:         PAGES,
      regions:       REGIONS,
      canvasRef,
      snapping:      true,
      held:          { ...noHolds, hold: key => holds.push(key) },
      mode:          'template',
      guideBoxesOn:  () => [],
   })
   useEffect(() => {
      scene.gesture = gesture
      scene.target = placedCanvasTarget(document, drawn, 'rule', 0, REGIONS, 'template')
   })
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
   const mount = document.createElement('div')
   container.appendChild(mount)
   root = createRoot(mount)
   scene.document = letterhead()
   act(() => root.render(createElement(Harness, { drawn: scene.document })))
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
})

function pressEnd(x: number, y: number): void {
   const { gesture, target } = scene
   if (gesture === null || target === null) throw new Error('the probe has not rendered the line')
   const event = { button: 0, clientX: x, clientY: y, stopPropagation: () => {}, preventDefault: () => {} } as unknown as ReactPointerEvent<HTMLElement>
   act(() => gesture.beginEnd(target, 'end', event))
}

function windowPointer(type: string, clientX: number, clientY: number, altKey = false): void {
   act(() => { window.dispatchEvent(new MouseEvent(type, { clientX, clientY, altKey })) })
}

function rule(): PlacedNode {
   const node = findNode(scene.document, 'rule')?.node
   if (node === undefined || node.kind !== 'placed') throw new Error('the rule is gone')
   return node
}

describe('dragging a line\'s end', () => {
   it('draws the new ends while it runs and commits once on release, the other end kept', () => {
      pressEnd(LEFT + LENGTH, TOP)
      const endX = LEFT + 100
      const endY = TOP + 100
      windowPointer('pointermove', LEFT + 60, TOP + 50, true)
      windowPointer('pointermove', endX, endY, true)
      const ends = scene.gesture?.drag?.state.ends
      expect([ends?.start.x, ends?.start.y].map(value => value?.toFixed(6))).toEqual([LEFT.toFixed(6), TOP.toFixed(6)])
      expect(ends?.end).toEqual({ x: endX, y: endY })
      expect(commits).toEqual([])
      windowPointer('pointerup', endX, endY, true)
      expect(commits).toEqual(['typst-prop:rule:frame'])
      expect(holds).toEqual(['placed:rule'])
      expect(scene.gesture?.drag).toBeNull()
      expect(rule().rotation).toBe(45)
      expect(rule().width).toEqual({ unit: 'mm', value: 49.9 })
      expect(rule().height).toBeUndefined()
      // The start stays where it was, to the tenth of a millimetre the offsets are written to.
      const { dx, dy, width = dx } = rule()
      const widthPt = lengthToPt(width)
      const start = lineEndsOf({ centerX: lengthToPt(dx) + widthPt / 2, centerY: lengthToPt(dy), width: widthPt, height: 0, rotation: 45 }).start
      expect(Math.abs(start.x - LEFT)).toBeLessThan(0.3)
      expect(Math.abs(start.y - TOP)).toBeLessThan(0.3)
      expect(scene.gesture?.takeClick()).toBe(true)
   })

   it('cancels on Escape: nothing is written', () => {
      pressEnd(LEFT + LENGTH, TOP)
      windowPointer('pointermove', LEFT + 200, TOP + 30, true)
      act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })) })
      windowPointer('pointerup', LEFT + 200, TOP + 30, true)
      expect(commits).toEqual([])
      expect(scene.gesture?.drag).toBeNull()
      expect(rule().width).toEqual({ unit: 'mm', value: 100 })
   })
})
