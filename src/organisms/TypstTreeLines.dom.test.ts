// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement, useEffect, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { TypstEditingProvider, useTypstEditing, type TypstEditing } from '../contexts/TypstEditingContext'
import { useCopySelectionFollow } from '../hooks/useTypstCopySelection'
import { useTypstEditingState } from '../hooks/useTypstEditingState'
import { FIT_WIDTH } from '../lib/typst/canvasZoom'
import { regionNodeId } from '../lib/typst/model/nodeIndex'
import { withoutTree } from '../lib/typst/model/treeBinding'
import { buildTreeInvoiceDocument, TREE_TABLE_ID } from '../lib/typst/pressGate/invoiceTreeDocument'
import { treeLineOf } from '../lib/typst/press/repeatChrome'
import { clickSelection } from '../lib/typst/templateMode'
import { FramedCanvasPage } from '../molecules/FramedCanvasPage'
import type { ClickRegion, TypstPageDescriptor } from '../lib/typst/compilePreview'
import type { CopyTrail } from '../lib/typst/copyRegions'
import type { PageLoadScheduler } from '../lib/typst/pageLoadScheduler'
import type { TypstDocument } from '../lib/typst/model/types'

// The lines of a table printing a tree on the Typst page, over a stand-in canvas (its compile needs the desktop): the
// walk boxes the table once on its page and each printed line as a copy of it, the union of the line's cells. A click
// in a line selects the table, the template of every line, picked in that line; a compile of the document as it is
// that no longer prints the line gives the selection to the table, never to another line, and a stale compile never
// moves it.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const PAGE: TypstPageDescriptor = { hash: 'page-0', widthPt: 600, heightPt: 800 }

// The march invoice's printed lines, in the order the walk boxes them.
const MARCH_TRAILS = [[0], [0, 0], [0, 1], [0, 1, 0], [0, 1, 1], [0, 2], [1], [1, 0], [1, 1], [1, 1, 1], [1, 2], [3], [3, 0], [3, 1]]

function treeClickMap(trails: readonly (readonly number[])[]): ClickRegion[] {
   return [
      { id: 'title', page: 0, x: 50, y: 40, width: 490, height: 24 },
      { id: TREE_TABLE_ID, page: 0, x: 50, y: 110, width: 490, height: 300 },
      ...trails.map((trail, index): ClickRegion => ({ id: TREE_TABLE_ID, page: 0, x: 55, y: 135 + index * 17, width: 480, height: 7, copy: [...trail] })),
   ]
}

const idleLoads: PageLoadScheduler = { attach: () => {}, detach: () => {}, watch: () => () => {}, loadNow: () => {}, loadAtIdle: () => () => {} }

class WidthObserver {
   private readonly callback: ResizeObserverCallback
   constructor(callback: ResizeObserverCallback) {
      this.callback = callback
   }
   observe(): void {
      this.callback([{ contentRect: { width: PAGE.widthPt } } as ResizeObserverEntry], this as unknown as ResizeObserver)
   }
   unobserve(): void {}
   disconnect(): void {}
}

// #############
// # THE STAGE #
// #############

interface Drawn {
   document: TypstDocument
   ok:       boolean
   clickMap: ClickRegion[]
}

interface Stage {
   current: TypstDocument
   editing: TypstEditing | null
   show:    (document: TypstDocument) => void
   land:    (drawn: Drawn) => void
}

const stage: Stage = { current: buildTreeInvoiceDocument({ sceneRules: true }), editing: null, show: () => {}, land: () => {} }

let container: HTMLDivElement
let root: Root

function Canvas({ drawn }: { drawn: Drawn }) {
   const editing = useTypstEditing()
   useCopySelectionFollow(drawn, editing.document)
   useEffect(() => { stage.editing = editing })
   const select = (regionId: string, copy?: CopyTrail | null): void => {
      const target = clickSelection(editing.document, regionNodeId(editing.document, regionId), 'content', editing.selectedId)
      if (target !== null) editing.select(target, 0, copy ?? null)
   }
   return createElement(FramedCanvasPage, {
      pageIndex:        0,
      masterId:         editing.document.masters[0].id,
      page:             PAGE,
      docTheme:         'light',
      pageLoads:        idleLoads,
      regions:          drawn.clickMap,
      breakMarkers:     [],
      selectedId:       editing.selectedId,
      selectedCopy:     editing.selectedCopy,
      onSelect:         select,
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

function Harness({ clickMap }: { clickMap: ClickRegion[] }) {
   const [document, setDocument] = useState(stage.current)
   const [drawn, setDrawn] = useState<Drawn>({ document: stage.current, ok: true, clickMap })
   const state = useTypstEditingState('tab', document)
   const editing: TypstEditing = {
      ...state,
      document,
      commit:              () => [],
      applyView:           () => {},
      highlightDataFields: true,
      zoom:                FIT_WIDTH,
      setZoom:             () => {},
      showRulers:          false,
      setShowRulers:       () => {},
      showGuides:          false,
      setShowGuides:       () => {},
   }
   useEffect(() => {
      stage.show = setDocument
      stage.land = setDrawn
   }, [])
   return createElement(TypstEditingProvider, { value: editing, children: createElement(Canvas, { drawn }) })
}

function render(clickMap: ClickRegion[]): void {
   act(() => root.render(createElement(Harness, { clickMap })))
}

function editing(): TypstEditing {
   if (stage.editing === null) throw new Error('no editing seam')
   return stage.editing
}

/** The document changes (an edit, a sample switch), the page still drawing the compile before it. */
function show(document: TypstDocument): void {
   stage.current = document
   act(() => stage.show(document))
}

/** A compile lands on the page: of `document` (the one shown when left out), drawing `clickMap`. */
function land(clickMap: ClickRegion[], document: TypstDocument = stage.current): void {
   act(() => stage.land({ document, ok: true, clickMap }))
}

function clickLine(trail: readonly number[]): void {
   const element = document.body.querySelector<HTMLElement>(`[data-region-id="${TREE_TABLE_ID}"][data-region-copy="${trail.join('.')}"]`)
   if (element === null) throw new Error(`no line ${trail.join('.')}`)
   act(() => { element.click() })
}

/** The document with its tree range made flat again (Stop nesting). */
function stoppedNesting(document: TypstDocument): TypstDocument {
   return {
      ...document,
      flow: document.flow.map(node => (node.id === TREE_TABLE_ID && node.kind === 'block' ? { ...node, rowBindings: node.rowBindings?.map(withoutTree) } : node)),
   }
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   globalThis.ResizeObserver = WidthObserver as unknown as typeof ResizeObserver
   Object.assign(globalThis, { CSS: { escape: (value: string) => value } })
   Object.assign(window, { __TAURI_INTERNALS__: { convertFileSrc: (path: string) => path } })
   stage.current = buildTreeInvoiceDocument({ sceneRules: true })
   stage.editing = null
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   document.body.innerHTML = ''
   vi.restoreAllMocks()
})

// #########
// # TESTS #
// #########

describe('a line of a tree table on the page', () => {
   it('draws a region per printed line over the table\'s own', () => {
      render(treeClickMap(MARCH_TRAILS))
      const lines = Array.from(document.body.querySelectorAll(`[data-region-id="${TREE_TABLE_ID}"]`)).map(element => element.getAttribute('data-region-copy') ?? 'whole')
      expect(lines).toEqual(['whole', ...MARCH_TRAILS.map(trail => trail.join('.'))])
   })

   it('selects the table picked in the line clicked, at depth 2 as at the top', () => {
      render(treeClickMap(MARCH_TRAILS))
      clickLine([0, 1, 0])
      expect([editing().selectedId, editing().selectedCopy]).toEqual([TREE_TABLE_ID, [0, 1, 0]])
      expect(treeLineOf(editing().document, TREE_TABLE_ID, editing().selectedCopy)).toEqual({ label: 'Folding and gathering', outline: '1.2.1', level: 3 })
      clickLine([3])
      expect([editing().selectedId, editing().selectedCopy]).toEqual([TREE_TABLE_ID, [3]])
   })

   it('goes to the table once a compile of the document as it is no longer prints the line, never to another line', () => {
      render(treeClickMap(MARCH_TRAILS))
      clickLine([0, 1, 0])
      const withoutLine = treeClickMap(MARCH_TRAILS.filter(trail => trail.join('.') !== '0.1.0'))
      // A compile of an older document never moves the selection.
      const older = stage.current
      show({ ...older })
      land(withoutLine, older)
      expect([editing().selectedId, editing().selectedCopy]).toEqual([TREE_TABLE_ID, [0, 1, 0]])
      land(withoutLine)
      expect([editing().selectedId, editing().selectedCopy]).toEqual([TREE_TABLE_ID, null])
   })

   it('goes to the table on Stop nesting, once the page prints the table flat', () => {
      render(treeClickMap(MARCH_TRAILS))
      clickLine([1, 1, 1])
      show(stoppedNesting(stage.current))
      expect(editing().selectedCopy).toEqual([1, 1, 1])
      land(treeClickMap([]))
      expect([editing().selectedId, editing().selectedCopy]).toEqual([TREE_TABLE_ID, null])
   })

   it('stays on its line while the compile still prints it', () => {
      render(treeClickMap(MARCH_TRAILS))
      clickLine([3, 1])
      show({ ...stage.current })
      land(treeClickMap(MARCH_TRAILS))
      expect([editing().selectedId, editing().selectedCopy]).toEqual([TREE_TABLE_ID, [3, 1]])
   })
})
