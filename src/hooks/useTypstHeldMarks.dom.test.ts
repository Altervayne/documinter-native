// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement, Profiler, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { useTypstHeldMarks, type TypstHeldMarks } from './useTypstHeldMarks'
import { buildTypstFixture } from '../lib/typst/model/fixtures'
import type { TypstEditing, TypstEditorRequest, TypstPendingInsert } from '../contexts/TypstEditingContext'
import type { ServedCompile } from '../lib/typst/heldMarks'
import type { TypstDocument } from '../lib/typst/model/types'

// The page's held marks over a stand-in editing seam: a document that changes with each edit, a compile result
// the test serves, and the page images it reports on screen.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root
let held: TypstHeldMarks
let opened: TypstEditorRequest[]
let ended: TypstPendingInsert[]
let renders = 0

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
   opened = []
   ended = []
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
})

const BEFORE = buildTypstFixture()
const AFTER: TypstDocument = { ...BEFORE }
const OUTLINE = { kind: 'outline', box: { x: 10, y: 20, width: 100, height: 14 } } as const
const REGION_RECT = new DOMRect(40, 60, 200, 20)
const CARD_RECT = new DOMRect(900, 100, 120, 80)

interface Scene {
   document:      TypstDocument
   served:        ServedCompile | null
   pendingInsert: TypstPendingInsert | null
   selectedId:    string | null
   hasRegion:     boolean
}

function Probe({ scene, onMarks }: { scene: Scene; onMarks: (marks: TypstHeldMarks) => void }) {
   const editing = {
      document:      scene.document,
      selectedId:    scene.selectedId,
      pendingInsert: scene.pendingInsert,
      openEditor:    (request: TypstEditorRequest) => opened.push(request),
      endInsertHold: (pending: TypstPendingInsert) => ended.push(pending),
   } as unknown as TypstEditing
   const marks = useTypstHeldMarks('tab', scene.document, scene.served, editing, () => (scene.hasRegion ? REGION_RECT : null))
   useEffect(() => onMarks(marks))
   return null
}

function show(scene: Scene): void {
   const probe = createElement(Probe, { scene, onMarks: marks => { held = marks } })
   act(() => root.render(createElement(Profiler, { id: 'canvas', onRender: () => { renders += 1 } }, probe)))
}

const QUIET: Scene = { document: BEFORE, served: null, pendingInsert: null, selectedId: null, hasRegion: true }

describe('a mark held after an edit on the page', () => {
   it('stays until a compile carrying the edit has its page image on screen', () => {
      show(QUIET)
      act(() => held.hold('width:p', 1, OUTLINE, BEFORE))
      show({ ...QUIET, document: AFTER })
      expect(held.shapesOn(1)).toEqual([OUTLINE])

      show({ ...QUIET, document: AFTER, served: { document: BEFORE, ok: true, pageHashes: ['a', 'b'] } })
      expect(held.shapesOn(1)).toEqual([OUTLINE])

      show({ ...QUIET, document: AFTER, served: { document: AFTER, ok: true, pageHashes: ['a', 'new'] } })
      expect(held.shapesOn(1)).toEqual([OUTLINE])
      act(() => held.noteShown(1, 'new'))
      expect(held.shapesOn(1)).toEqual([])
   })

   it('goes when the compile carrying the edit keeps the hash the page already shows', () => {
      show(QUIET)
      act(() => held.noteShown(1, 'same'))
      act(() => held.hold('width:p', 1, OUTLINE, BEFORE))
      show({ ...QUIET, document: AFTER })
      expect(held.shapesOn(1)).toEqual([OUTLINE])
      show({ ...QUIET, document: AFTER, served: { document: AFTER, ok: true, pageHashes: ['a', 'same'] } })
      expect(held.shapesOn(1)).toEqual([])
   })

   it('goes on a failed compile of the edit', () => {
      show(QUIET)
      act(() => held.hold('width:p', 0, OUTLINE, BEFORE))
      show({ ...QUIET, document: AFTER })
      show({ ...QUIET, document: AFTER, served: { document: AFTER, ok: false, pageHashes: [] } })
      expect(held.shapesOn(0)).toEqual([])
   })
})

describe('a page image swap', () => {
   it('renders nothing while no mark is held', () => {
      show({ ...QUIET, served: { document: BEFORE, ok: true, pageHashes: ['a', 'b'] } })
      const before = renders
      act(() => {
         held.noteShown(0, 'a')
         held.noteShown(1, 'b')
      })
      act(() => held.noteShown(1, 'c'))
      expect(renders).toBe(before)
   })

   it('renders once to release the mark waiting on that page', () => {
      show(QUIET)
      act(() => held.hold('width:p', 1, OUTLINE, BEFORE))
      show({ ...QUIET, document: AFTER, served: { document: AFTER, ok: true, pageHashes: ['a', 'new'] } })
      const before = renders
      act(() => held.noteShown(1, 'new'))
      expect(held.shapesOn(1)).toEqual([])
      expect(renders).toBeGreaterThan(before)
   })
})

describe('an insert from the catalog', () => {
   const pending: TypstPendingInsert = {
      nodeId: 'new', page: 0, shape: { kind: 'line', line: { x: 0, y: 100, width: 300 } }, opensEditor: true,
      fallbackRect: CARD_RECT, before: BEFORE, startedAtMs: performance.now(),
   }

   it('holds its line, then opens its window beside the new block once the page shows it', () => {
      show({ ...QUIET, document: AFTER, pendingInsert: pending, selectedId: 'new' })
      expect(held.shapesOn(0)).toEqual([pending.shape])
      expect(opened).toEqual([])

      show({ ...QUIET, document: AFTER, pendingInsert: pending, selectedId: 'new', served: { document: AFTER, ok: true, pageHashes: ['a'] } })
      act(() => held.noteShown(0, 'a'))
      expect(held.shapesOn(0)).toEqual([])
      expect(opened).toEqual([{ nodeId: 'new', anchorRect: REGION_RECT }])
      expect(ended).toEqual([pending])
   })

   it('opens beside the card when the block never shows, and not at all once something else is selected', () => {
      show({ ...QUIET, document: AFTER, pendingInsert: pending, selectedId: 'new', hasRegion: false })
      show({ ...QUIET, document: AFTER, pendingInsert: pending, selectedId: 'new', hasRegion: false, served: { document: AFTER, ok: false, pageHashes: [] } })
      expect(opened).toEqual([{ nodeId: 'new', anchorRect: CARD_RECT }])

      const second = { ...pending, startedAtMs: performance.now() }
      show({ ...QUIET, document: AFTER, pendingInsert: second, selectedId: 'other' })
      show({ ...QUIET, document: AFTER, pendingInsert: second, selectedId: 'other', served: { document: AFTER, ok: false, pageHashes: [] } })
      expect(opened).toHaveLength(1)
      expect(ended).toEqual([pending, second])
   })
})
