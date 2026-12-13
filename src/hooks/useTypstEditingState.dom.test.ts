// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { useTypstEditingState, type TypstEditingState } from './useTypstEditingState'
import { buildRepeatFixture, buildTypstFixture } from '../lib/typst/model/fixtures'
import { removeMaster } from '../lib/typst/model/masters'
import { setTableLines } from '../lib/typst/model/tableLines'
import { setGuideCategoryShown } from '../lib/typst/model/guideCategoryOperations'
import { addGuide, removeGuide } from '../lib/typst/model/guideOperations'
import type { TypstDocument } from '../lib/typst/model/types'

// Template mode as tab state: entered and left by the canvas, the menus and the panels, never in the document.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root
let state: TypstEditingState

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
})

function Probe({ tabKey, typst }: { tabKey: string; typst: TypstDocument }) {
   const current = useTypstEditingState(tabKey, typst)
   useEffect(() => { state = current })
   return null
}

function render(tabKey: string, typst: TypstDocument): void {
   act(() => root.render(createElement(Probe, { tabKey, typst })))
}

describe('template mode as tab state', () => {
   it('opens on a template with a node or nothing selected, and closes with nothing selected', () => {
      const typst = buildTypstFixture()
      render('tab', typst)
      act(() => state.select('paragraph'))
      act(() => state.enterTemplate('master-main'))
      expect([state.templateMode, state.selectedId]).toEqual(['master-main', null])
      act(() => state.enterTemplate('master-main', 'stamp', 0))
      expect([state.templateMode, state.selectedId, state.selectedPage]).toEqual(['master-main', 'stamp', 0])
      act(() => state.leaveTemplate())
      expect([state.templateMode, state.selectedId]).toEqual([null, null])
   })

   it('stays open for a template node selected, and closes when a node of the flow is', () => {
      const typst = buildTypstFixture()
      render('tab', typst)
      act(() => state.enterTemplate('master-main'))
      act(() => state.select('header-text'))
      expect(state.templateMode).toBe('master-main')
      act(() => state.reveal('paragraph'))
      expect([state.templateMode, state.selectedId]).toEqual([null, 'paragraph'])
   })

   it('reads as closed once its template is gone, and never follows another tab', () => {
      const typst = buildTypstFixture()
      render('tab', typst)
      act(() => state.enterTemplate('master-wide'))
      render('tab', removeMaster(typst, 'master-wide').document)
      expect(state.templateMode).toBeNull()
      render('tab', typst)
      act(() => state.enterTemplate('master-main'))
      render('other', typst)
      expect(state.templateMode).toBeNull()
   })

   it('shows no editor window over header or footer text outside template mode', () => {
      const typst = buildTypstFixture()
      const anchorRect = new DOMRect()
      render('tab', typst)
      act(() => state.openEditor({ nodeId: 'footer-text', anchorRect }))
      expect(state.editor).toBeNull()
      act(() => state.enterTemplate('master-main', 'footer-text'))
      act(() => state.openEditor({ nodeId: 'footer-text', anchorRect }))
      expect(state.editor?.nodeId).toBe('footer-text')
      act(() => state.select('paragraph'))
      expect([state.templateMode, state.editor]).toEqual([null, null])
      act(() => state.openEditor({ nodeId: 'paragraph', anchorRect }))
      expect(state.editor?.nodeId).toBe('paragraph')
   })

   it('opens the window of a node not yet in the document, an insert on its way', () => {
      render('tab', buildTypstFixture())
      act(() => state.openEditor({ nodeId: 'inserted', anchorRect: new DOMRect() }))
      expect(state.editor?.nodeId).toBe('inserted')
   })

   it('forgets a refused Delete and a Position note once the selection moves on', () => {
      const typst = buildTypstFixture()
      render('tab', typst)
      act(() => state.select('header-text'))
      act(() => state.noteDeleteRefused('header-text'))
      act(() => state.notePosition({ itemId: 'header-text', kind: 'page', page: 1 }))
      expect([state.deleteRefused, state.positionNote?.itemId]).toEqual(['header-text', 'header-text'])
      act(() => state.select('footer-text'))
      expect([state.deleteRefused, state.positionNote]).toEqual([null, null])
   })
})

describe('the table lines mode as tab state', () => {
   it('opens on a table with custom lines, selecting it, and ends for good when another node is selected', () => {
      const typst = setTableLines(buildTypstFixture(), 'table', 'custom').result.document
      render('tab', typst)
      act(() => state.enterLines('table'))
      expect([state.linesMode, state.selectedId]).toEqual(['table', 'table'])
      act(() => state.select('paragraph'))
      expect(state.linesMode).toBeNull()
      act(() => state.select('table'))
      expect(state.linesMode).toBeNull()
   })

   it('reads as closed once the table has no custom lines, even when they come back, and never follows another tab', () => {
      const custom = setTableLines(buildTypstFixture(), 'table', 'custom').result.document
      render('tab', custom)
      act(() => state.enterLines('table'))
      act(() => state.leaveLines())
      expect(state.linesMode).toBeNull()
      act(() => state.enterLines('table'))
      render('tab', buildTypstFixture())
      expect(state.linesMode).toBeNull()
      render('tab', custom)
      expect(state.linesMode).toBeNull()
      act(() => state.enterLines('table'))
      render('other', custom)
      expect(state.linesMode).toBeNull()
   })
})

describe('a selected guide as tab state', () => {
   const guided = addGuide(buildTypstFixture(), 'master-main', { id: 'totals', axis: 'vertical', at: { unit: 'mm', value: 115 } }).document
   const guide = { masterId: 'master-main', guideId: 'totals' }

   it('clears the selected node when a guide is selected, and is cleared when a node is', () => {
      render('tab', guided)
      act(() => state.select('paragraph', 2))
      act(() => state.selectGuide(guide))
      expect([state.selectedGuide, state.selectedId, state.selectedPage]).toEqual([guide, null, null])
      act(() => state.select('table'))
      expect([state.selectedGuide, state.selectedId]).toEqual([null, 'table'])
      act(() => state.selectGuide(guide))
      act(() => state.select(null))
      expect(state.selectedGuide).toBeNull()
   })

   it('keeps template mode, and ends with it', () => {
      render('tab', guided)
      act(() => state.enterTemplate('master-main'))
      act(() => state.selectGuide(guide))
      expect([state.templateMode, state.selectedGuide]).toEqual(['master-main', guide])
      act(() => state.leaveTemplate())
      expect(state.selectedGuide).toBeNull()
   })

   it('ends for good once its category is hidden, so showing the category again does not bring the selection back', () => {
      const categorized = addGuide(
         { ...guided, guideCategories: [{ id: 'columns', name: 'Columns', color: '#be185d' }] }, 'master-main',
         { id: 'right', axis: 'vertical', at: { unit: 'mm', value: 150 }, category: 'columns' },
      ).document
      const right = { masterId: 'master-main', guideId: 'right' }
      render('tab', categorized)
      act(() => state.selectGuide(right))
      expect(state.selectedGuide).toEqual(right)
      render('tab', setGuideCategoryShown(categorized, 'columns', false).document)
      expect(state.selectedGuide).toBeNull()
      render('tab', categorized)
      expect(state.selectedGuide).toBeNull()
   })

   it('ends for good once the guide is gone, and never follows another tab', () => {
      render('tab', guided)
      act(() => state.selectGuide(guide))
      render('tab', removeGuide(guided, 'master-main', 'totals').document)
      expect(state.selectedGuide).toBeNull()
      render('tab', guided)
      expect(state.selectedGuide).toBeNull()
      act(() => state.selectGuide(guide))
      act(() => state.focusGuideField('totals'))
      render('other', guided)
      expect([state.selectedGuide, state.guideFieldFocus]).toEqual([null, null])
   })
})

describe('the copy of a repeat the selection was picked in', () => {
   it('is set by a pick on the page, kept while its node stays selected from elsewhere, and cleared with another node', () => {
      const typst = buildRepeatFixture()
      render('tab', typst)
      act(() => state.select('card-name', 0, [2]))
      expect([state.selectedId, state.selectedPage, state.selectedCopy]).toEqual(['card-name', 0, [2]])
      act(() => state.select('card-name'))
      expect(state.selectedCopy).toEqual([2])
      act(() => state.select('card-name', 1, [4]))
      expect(state.selectedCopy).toEqual([4])
      act(() => state.select('card-deep'))
      expect([state.selectedId, state.selectedCopy]).toEqual(['card-deep', null])
      act(() => state.select('card-deep', 0, [1]))
      act(() => state.select(null))
      expect([state.selectedId, state.selectedCopy]).toEqual([null, null])
   })

   it('goes with a reveal of another node, a guide, template mode and another tab', () => {
      const typst = buildRepeatFixture()
      render('tab', typst)
      act(() => state.select('card-name', 0, [1]))
      act(() => state.reveal('card-deep'))
      expect(state.selectedCopy).toBeNull()
      act(() => state.select('card-name', 0, [1]))
      act(() => state.enterTemplate('master-main'))
      expect(state.selectedCopy).toBeNull()
      act(() => state.leaveTemplate())
      act(() => state.select('card-name', 0, [1]))
      render('other', typst)
      expect(state.selectedCopy).toBeNull()
   })

   it('is never kept for a Repeat itself, selected whole; a repeated grid row keeps its row', () => {
      const typst = buildRepeatFixture()
      render('tab', typst)
      act(() => state.select('cards', 0, [1]))
      expect([state.selectedId, state.selectedCopy]).toEqual(['cards', null])
      act(() => state.select('papers', 0, [1]))
      expect([state.selectedId, state.selectedCopy]).toEqual(['papers', [1]])
   })

   it('asks a Block panel text field for the focus and an array menu for a Repeat, both cleared with another tab', () => {
      const typst = buildRepeatFixture()
      render('tab', typst)
      act(() => state.focusContent('card-name'))
      act(() => state.requestArrayMenu('cards'))
      expect([state.contentFocus, state.arrayMenuFor]).toEqual(['card-name', 'cards'])
      render('other', typst)
      expect([state.contentFocus, state.arrayMenuFor]).toEqual([null, null])
   })

   it('is view state alone: picking a copy leaves the document as it was', () => {
      const typst = buildRepeatFixture()
      const before = JSON.stringify(typst)
      render('tab', typst)
      act(() => state.select('card-name', 0, [2]))
      expect(JSON.stringify(typst)).toBe(before)
   })
})

describe('the New guide window as tab state', () => {
   it('opens on each ask told apart from the last, and closes with its preview', () => {
      render('tab', buildTypstFixture())
      act(() => state.openNewGuide({ axis: 'vertical', at: { unit: 'percent', value: 50 }, masterId: null }))
      const first = state.newGuideRequest?.serial ?? 0
      act(() => state.openNewGuide({ axis: 'horizontal', at: { unit: 'mm', value: 138 }, masterId: 'master-main' }))
      expect(state.newGuideRequest).toEqual({ axis: 'horizontal', at: { unit: 'mm', value: 138 }, masterId: 'master-main', serial: first + 1 })
      act(() => state.previewNewGuide({ masterId: 'master-main', axis: 'horizontal', mm: 138, color: '#1d4ed8' }))
      act(() => state.closeNewGuide())
      expect([state.newGuideRequest, state.newGuidePreview]).toEqual([null, null])
   })

   it('keeps the last category used for the session of the tab only', () => {
      const typst = buildTypstFixture()
      render('tab', typst)
      expect(state.lastGuideCategory).toBeNull()
      act(() => state.noteGuideCategory('columns'))
      act(() => state.openNewGuide({ axis: 'vertical', at: { unit: 'percent', value: 50 }, masterId: null }))
      expect(state.lastGuideCategory).toBe('columns')
      render('other', typst)
      expect([state.lastGuideCategory, state.newGuideRequest, state.newGuidePreview]).toEqual([null, null, null])
   })
})

describe('the pen as tab state', () => {
   it('arms and disarms, and goes off with template mode and another tab', () => {
      const typst = buildTypstFixture()
      render('tab', typst)
      expect(state.pen).toBe('off')
      act(() => state.armPen())
      expect(state.pen).toBe('armed')
      act(() => state.setPen('drawing'))
      expect(state.pen).toBe('drawing')
      act(() => state.disarmPen())
      expect(state.pen).toBe('off')
      act(() => state.armPen())
      act(() => state.enterTemplate('master-main'))
      expect(state.pen).toBe('off')
      act(() => state.armPen())
      act(() => state.leaveTemplate())
      expect(state.pen).toBe('off')
      act(() => state.armPen())
      render('other', typst)
      expect(state.pen).toBe('off')
   })
})

describe('typing on the page as tab state', () => {
   const RICH_TEXT = { kind: 'richText' } as const

   it('starts on a typable field, selecting its node, and stops with the node still selected', () => {
      const typst = buildTypstFixture()
      render('tab', typst)
      act(() => state.startEditing({ nodeId: 'paragraph', field: RICH_TEXT, copy: null }))
      expect([state.selectedId, state.textEditing?.nodeId]).toEqual(['paragraph', 'paragraph'])
      act(() => state.stopEditing())
      expect([state.selectedId, state.textEditing]).toEqual(['paragraph', null])
   })

   it('never starts where the field is not typed on the page', () => {
      const typst = buildTypstFixture()
      render('tab', typst)
      act(() => state.startEditing({ nodeId: 'header-text', field: RICH_TEXT, copy: null }))
      act(() => state.startEditing({ nodeId: 'paragraph', field: { kind: 'attribution' }, copy: null }))
      expect([state.selectedId, state.textEditing]).toEqual([null, null])
   })

   it('keeps on a selection of its own node, and ends with another selection, template mode, the pen and another tab', () => {
      const typst = buildTypstFixture()
      const start = (): void => act(() => state.startEditing({ nodeId: 'paragraph', field: RICH_TEXT, copy: null }))
      render('tab', typst)
      start()
      act(() => state.select('paragraph', 0))
      expect(state.textEditing?.nodeId).toBe('paragraph')
      act(() => state.select('heading'))
      expect(state.textEditing).toBeNull()
      start()
      act(() => state.select(null))
      expect(state.textEditing).toBeNull()
      start()
      act(() => state.enterTemplate('master-main'))
      expect(state.textEditing).toBeNull()
      act(() => state.leaveTemplate())
      start()
      act(() => state.armPen())
      expect(state.textEditing).toBeNull()
      act(() => state.disarmPen())
      start()
      render('other', typst)
      expect(state.textEditing).toBeNull()
   })

   it('ends for good once its field is gone, so the field coming back does not bring it back', () => {
      const typst = buildTypstFixture()
      render('tab', typst)
      act(() => state.startEditing({ nodeId: 'columns-list', field: { kind: 'listItem', itemId: 'list-a-1' }, copy: null }))
      const withoutItem: TypstDocument = {
         ...typst,
         flow: typst.flow.map(node => (node.id === 'columns' && node.kind === 'columns'
            ? { ...node, body: [{ kind: 'block', id: 'columns-list', type: 'list', items: [{ id: 'list-a', children: [] }] }] }
            : node)),
      }
      render('tab', withoutItem)
      expect([state.selectedId, state.textEditing]).toEqual(['columns-list', null])
      render('tab', typst)
      expect(state.textEditing).toBeNull()
   })
})
