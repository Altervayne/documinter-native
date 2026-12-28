// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement, useEffect, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../contexts/LangContext'
import { TypstEditingProvider, useTypstEditing, type TypstEditing } from '../contexts/TypstEditingContext'
import { useCopySelectionFollow, useLinkedRingPulse } from '../hooks/useTypstCopySelection'
import { useTypstEditingState } from '../hooks/useTypstEditingState'
import { useTypstTreeCell } from '../hooks/useTypstTreeCell'
import { FIT_WIDTH } from '../lib/typst/canvasZoom'
import { regionNodeId } from '../lib/typst/model/nodeIndex'
import { buildTreeInvoiceDocument, TREE_SAMPLES, TREE_TABLE_ID } from '../lib/typst/pressGate/invoiceTreeDocument'
import { groupTagText, repeatChromeByPage, repeatChromeOn, treePrintedLines } from '../lib/typst/press/repeatChrome'
import { treeChromeByPage, treeChromeOn, treeColumnAt } from '../lib/typst/press/treeChrome'
import { clickSelection } from '../lib/typst/templateMode'
import { translations } from '../lib/i18n'
import { FramedCanvasPage } from '../molecules/FramedCanvasPage'
import { TypstRepeatChrome } from '../molecules/TypstRepeatChrome'
import { TypstTreeChrome } from '../molecules/TypstTreeChrome'
import type { AtomBox } from '../lib/typst/atomBoxes'
import type { ClickRegion, TypstPageDescriptor } from '../lib/typst/compilePreview'
import type { CopyTrail } from '../lib/typst/copyRegions'
import type { PageLoadScheduler } from '../lib/typst/pageLoadScheduler'
import type { TypstDocument } from '../lib/typst/model/types'
import type { PagePoint } from '../molecules/TypstCanvasPage'

// The chrome of a table printing a tree on the Typst page, over a stand-in canvas wired as TypstCanvasEditor wires it
// (its compile needs the desktop): the bracket and its tag with the tree glyph, the ring on the cell clicked and the
// dashed linked ring on the same cell of every other line, the pills of the rows a rule hides, and the indent cap.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const PAGE: TypstPageDescriptor = { hash: 'page-0', widthPt: 600, heightPt: 800 }
const COLUMNS = [50, 100, 380, 450, 540]
const TABLE_TOP = 100
const ROW_HEIGHT = 20
const t = translations.en

function rowTop(index: number): number {
   return TABLE_TOP + ROW_HEIGHT * (index + 1)
}

function stageFor(document: TypstDocument, skipping: readonly string[] = []): { clickMap: ClickRegion[]; atomBoxes: AtomBox[] } {
   const lines = (treePrintedLines(document, TREE_TABLE_ID) ?? []).filter(line => !skipping.includes(line.trail.join('.')))
   const table: ClickRegion = {
      id: TREE_TABLE_ID, page: 0, x: COLUMNS[0], y: TABLE_TOP, width: COLUMNS[4] - COLUMNS[0], height: ROW_HEIGHT * (lines.length + 1),
      columnLines: COLUMNS, rowLines: Array.from({ length: lines.length + 2 }, (_unused, index) => TABLE_TOP + index * ROW_HEIGHT),
   }
   return {
      clickMap: [
         { id: 'title', page: 0, x: 50, y: 40, width: 490, height: 24 },
         table,
         ...lines.map((line, index): ClickRegion => ({ id: TREE_TABLE_ID, page: 0, x: COLUMNS[0] + 4, y: rowTop(index) + 5, width: 480, height: 10, copy: [...line.trail] })),
      ],
      atomBoxes: lines.map((line, index): AtomBox => ({
         nodeId: TREE_TABLE_ID, field: { kind: 'cell', row: 0, column: 1, header: false }, offset: 0, page: 0,
         x: COLUMNS[1] + 4 + Math.min(line.depth, 5) * 14, y: rowTop(index) + 5, width: 90, height: 10, copy: [...line.trail],
      })),
   }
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
   document:  TypstDocument
   ok:        boolean
   clickMap:  ClickRegion[]
   atomBoxes: AtomBox[]
}

interface Stage {
   current:      TypstDocument
   isWindowOpen: boolean
   editing:      TypstEditing | null
   land:         (drawn: Drawn) => void
}

const stage: Stage = { current: buildTreeInvoiceDocument({ sceneRules: true }), isWindowOpen: false, editing: null, land: () => {} }

let container: HTMLDivElement
let root: Root

function Canvas({ drawn }: { drawn: Drawn }) {
   const editing = useTypstEditing()
   const { document } = editing
   useCopySelectionFollow(drawn, document)
   const treeCell = useTypstTreeCell(document, editing.selectedId, editing.selectedCopy)
   const pulse = useLinkedRingPulse(drawn.document, editing.selectedId)
   useEffect(() => { stage.editing = editing })
   const select = (regionId: string, copy?: CopyTrail | null, point?: PagePoint): void => {
      const nodeId = regionNodeId(document, regionId)
      const target = clickSelection(document, nodeId, 'content', editing.selectedId)
      if (target === null) return
      editing.select(target, 0, copy ?? null)
      if (copy !== undefined && copy !== null && point !== undefined) treeCell.remember(target, copy, treeColumnAt(drawn.clickMap, document, target, 0, point.x))
   }
   const repeatChrome = repeatChromeByPage(document, drawn.clickMap, editing.selectedId, editing.selectedCopy)
   const treeChrome = treeChromeByPage({
      document, clickMap: drawn.clickMap, atomBoxes: drawn.atomBoxes, selectedId: editing.selectedId, selectedCopy: editing.selectedCopy,
      column: treeCell.column, isWindowOpen: stage.isWindowOpen,
   })
   return createElement(FramedCanvasPage, {
      pageIndex:        0,
      masterId:         document.masters[0].id,
      page:             PAGE,
      docTheme:         'light',
      pageLoads:        idleLoads,
      regions:          drawn.clickMap,
      breakMarkers:     [],
      selectedId:       editing.selectedId,
      selectedCopy:     treeCell.pageCopy,
      isRingHidden:     treeCell.isLinePicked,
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
      overlay:          scale => [
         createElement(TypstRepeatChrome, {
            key:           'repeat',
            page:          0,
            scale,
            pageHeightPt:  PAGE.heightPt,
            contentArea:   { x: 50, y: 40, width: 490, height: 720 },
            clickMap:      drawn.clickMap,
            chrome:        repeatChromeOn(repeatChrome, 0),
            noCopy:        new Map(),
            tagOf:         holderId => groupTagText(document, holderId, t),
            pulse,
            onSelect:      holderId => editing.select(holderId, 0, null),
            onChooseArray: () => {},
         }),
         createElement(TypstTreeChrome, { key: 'tree', scale, pageWidthPt: 595.28, chrome: treeChromeOn(treeChrome, 0), pulse }),
      ],
   })
}

function Harness({ initial }: { initial: Drawn }) {
   const [drawn, setDrawn] = useState<Drawn>(initial)
   const state = useTypstEditingState('tab', drawn.document)
   const editing: TypstEditing = {
      ...state,
      document:            drawn.document,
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
   useEffect(() => { stage.land = setDrawn }, [])
   return createElement(TypstEditingProvider, { value: editing, children: createElement(Canvas, { drawn }) })
}

function render(document: TypstDocument = stage.current, skipping: readonly string[] = []): void {
   stage.current = document
   const drawn = stageFor(document, skipping)
   act(() => root.render(createElement(LangProvider, { lang: 'en', setLang: () => {}, children: createElement(Harness, { initial: { document, ok: true, ...drawn } }) })))
}

function editing(): TypstEditing {
   if (stage.editing === null) throw new Error('no editing seam')
   return stage.editing
}

function all(selector: string): HTMLElement[] {
   return Array.from(document.body.querySelectorAll<HTMLElement>(selector))
}

/** A click on a line of the table at page x (the page is drawn at scale 1 with its left edge at 0). */
function clickLineAt(trail: readonly number[], x: number): void {
   const element = document.body.querySelector<HTMLElement>(`[data-region-id="${TREE_TABLE_ID}"][data-region-copy="${trail.join('.')}"]`)
   if (element === null) throw new Error(`no line ${trail.join('.')}`)
   act(() => { element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: x, clientY: 0 })) })
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   globalThis.ResizeObserver = WidthObserver as unknown as typeof ResizeObserver
   Object.assign(globalThis, { CSS: { escape: (value: string) => value } })
   Object.assign(window, { __TAURI_INTERNALS__: { convertFileSrc: (path: string) => path } })
   stage.current = buildTreeInvoiceDocument({ sceneRules: true })
   stage.isWindowOpen = false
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

describe('the chrome of a table printing a tree', () => {
   it('shows a light bracket alone at rest, down the table\'s left edge', () => {
      render()
      const bracket = all('[data-repeat-bracket]')
      expect(bracket).toHaveLength(1)
      expect(bracket[0].className).toContain('is-rest')
      expect(bracket[0].style.left).toBe(`${COLUMNS[0] - 9}px`)
      expect(all('[data-repeat-tag]')).toHaveLength(0)
      expect(all('[data-tree-cell-ring], [data-tree-linked], [data-tree-hidden], [data-tree-cap]')).toHaveLength(0)
   })

   it('selected, leads its tag with the tree glyph and reads the printed lines of all the lines', () => {
      render()
      act(() => editing().select(TREE_TABLE_ID, 0, null))
      const tag = all('[data-repeat-tag]')
      expect(tag).toHaveLength(1)
      expect(tag[0].textContent).toBe('For each: lines (14/18)')
      expect(tag[0].querySelector('.lucide-list-tree')).not.toBeNull()
      expect(tag[0].querySelector('.lucide-repeat')).toBeNull()
      expect(all('[data-copy-outline]')).toHaveLength(14)
   })

   it('rings the cell clicked and links the same cell of every other printed line, at every level', () => {
      render()
      clickLineAt([0, 1], 400)
      expect([editing().selectedId, editing().selectedCopy]).toEqual([TREE_TABLE_ID, [0, 1]])
      const ring = all('[data-tree-cell-ring]')
      expect(ring).toHaveLength(1)
      expect([ring[0].style.left, ring[0].style.top, ring[0].style.width, ring[0].style.height]).toEqual([`${COLUMNS[2]}px`, `${rowTop(2)}px`, `${COLUMNS[3] - COLUMNS[2]}px`, `${ROW_HEIGHT}px`])
      const linked = all('[data-tree-linked]')
      expect(linked).toHaveLength(13)
      expect(new Set(linked.map(cell => cell.style.left))).toEqual(new Set([`${COLUMNS[2]}px`]))
      // The line's own box carries no ring beside the cell's, and no outline of whole lines.
      const lineButton = document.body.querySelector<HTMLElement>(`[data-region-id="${TREE_TABLE_ID}"][data-region-copy="0.1"]`)
      expect(lineButton?.className).not.toContain('bg-(--paper-accent)/10')
      expect(all('[data-copy-outline]')).toHaveLength(0)
   })

   it('flashes the linked rings once when the page shows an edit of the table', () => {
      render()
      clickLineAt([0, 1], 400)
      expect(all('.repeat-linked-ring.is-pulse')).toHaveLength(0)
      const edited: TypstDocument = { ...stage.current, flow: stage.current.flow.map(node => (node.id === TREE_TABLE_ID ? { ...node } : node)) }
      act(() => stage.land({ document: edited, ok: true, ...stageFor(edited) }))
      expect(all('.repeat-linked-ring.is-pulse')).toHaveLength(13)
   })

   it('moves the ring to another column on a click there, in the same line', () => {
      render()
      clickLineAt([3, 1], 120)
      expect(all('[data-tree-cell-ring]')[0].style.left).toBe(`${COLUMNS[1]}px`)
      clickLineAt([3, 1], 500)
      expect(all('[data-tree-cell-ring]')[0].style.left).toBe(`${COLUMNS[3]}px`)
      expect(all('[data-tree-linked]')).toHaveLength(13)
   })

   it('counts as many linked rings as printed lines on the pages shown, less the one picked', () => {
      const document = buildTreeInvoiceDocument({ sceneRules: true })
      render(document)
      clickLineAt([1, 1, 1], 200)
      expect(all('[data-tree-linked]')).toHaveLength((treePrintedLines(document, TREE_TABLE_ID)?.length ?? 0) - 1)
   })

   it('drops the ring with the selection once the line stops printing, the table kept selected whole', () => {
      render()
      clickLineAt([0, 1, 0], 200)
      expect(all('[data-tree-cell-ring]')).toHaveLength(1)
      const without = stageFor(stage.current, ['0.1.0'])
      act(() => stage.land({ document: stage.current, ok: true, ...without }))
      expect([editing().selectedId, editing().selectedCopy]).toEqual([TREE_TABLE_ID, null])
      expect(all('[data-tree-cell-ring], [data-tree-linked]')).toHaveLength(0)
   })

   it('marks where a hidden row would have printed with a hairline and a pill naming it, while the table is selected', () => {
      render()
      act(() => editing().select(TREE_TABLE_ID, 0, null))
      const marks = all('[data-tree-hidden]')
      expect(marks).toHaveLength(2)
      expect(all('[data-tree-hidden-name]').map(pill => pill.textContent)).toEqual(['Die engraving', 'Proofs and samples'])
      expect(all('[data-tree-hidden-name]').map(pill => pill.title)).toEqual(['Hidden by a rule: Die engraving', 'Hidden by a rule: Proofs and samples, with 2 sub-rows'])
      // The margin right of the table holds no pill: it ends on the table's right edge, inside the page.
      const pills = marks[1].querySelector<HTMLElement>('.tree-hidden-pills')
      expect(pills?.classList.contains('is-inside')).toBe(true)
      expect(Number.parseFloat(pills?.style.left ?? '0')).toBeLessThan(COLUMNS[4])
   })

   it('shows the hidden rows for a table not selected while the Sample data window is open, and nothing else', () => {
      stage.isWindowOpen = true
      render()
      expect(all('[data-tree-hidden]')).toHaveLength(2)
      expect(all('[data-tree-cap], [data-tree-cell-ring]')).toHaveLength(0)
   })

   it('draws the amber cap line on the selected table of a tree past level 6, and names the level', () => {
      const deep = buildTreeInvoiceDocument({ sceneRules: true, activeSample: TREE_SAMPLES.deep })
      render(deep)
      expect(all('[data-tree-cap]')).toHaveLength(0)
      act(() => editing().select(TREE_TABLE_ID, 0, null))
      expect(all('[data-tree-cap]')).toHaveLength(1)
      expect(document.body.querySelector('.tree-cap-tag')?.textContent).toBe('Indent stops here (level 6)')
   })

   it('has no cap line for a tree that never reaches level 6', () => {
      render()
      act(() => editing().select(TREE_TABLE_ID, 0, null))
      expect(all('[data-tree-cap]')).toHaveLength(0)
   })
})
