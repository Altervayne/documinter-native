// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { TypstEditingProvider, type TypstEditing } from '../contexts/TypstEditingContext'
import { useTypstDeleteKey } from './useTypstDeleteKey'
import { TYPST_STRUCTURE_UNDO_KIND } from '../lib/typst/model/undoKinds'
import { createCanvasReadoutStore } from '../lib/typst/canvasReadout'
import type { FlowNode, NodeId, TypstDocument } from '../lib/typst/model/types'

// The Delete key on a surface wired like the page canvas and the Structure panel, over a stand-in editing seam
// that applies each commit to a local document.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root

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

function text(id: string): FlowNode {
   return { kind: 'block', id, type: 'p', richText: [{ text: id }] }
}

const DOCUMENT: TypstDocument = {
   styles:  { base: 'plain' },
   masters: [{ id: 'master', name: 'Page', paper: 'a4', margins: { top: 20, right: 20, bottom: 20, left: 20 }, items: [], header: [text('header')] }],
   flow:    [{ kind: 'title', id: 'title', richText: [{ text: 'Report' }] }, text('a'), { kind: 'break', id: 'break', break: 'page' }],
   assets:  {},
}

interface Outcome {
   flow:       NodeId[]
   header:     NodeId[]
   undoKinds:  string[]
   selections: (NodeId | null)[]
   refused:    (NodeId | null)[]
}

function Surface({ onSelect }: { onSelect: (nodeId: NodeId | null) => void }) {
   const handleDeleteKey = useTypstDeleteKey(onSelect)
   return createElement('div', { tabIndex: -1, onKeyDown: handleDeleteKey, 'data-surface': '' },
      createElement('button', { type: 'button' }, 'row'),
      createElement('input', { type: 'text' }))
}

/** Renders the surface with `selectedId` selected (in template mode on the page template when `templateMode`),
 *  presses `key` on `targetSelector` and reports what changed. */
function pressOn(selectedId: NodeId | null, targetSelector = 'button', key = 'Delete', templateMode: NodeId | null = null): Outcome {
   let current = DOCUMENT
   const outcome: Outcome = { flow: [], header: [], undoKinds: [], selections: [], refused: [] }
   const editing: TypstEditing = {
      document:            current,
      commit:              (undoKind, operation) => {
         const result = operation(current)
         current = result.document
         outcome.undoKinds.push(undoKind)
         return result.touched
      },
      applyView:           () => {},
      highlightDataFields: false,
      zoom:                { kind: 'fitWidth' },
      setZoom:             () => {},
      showRulers:          true,
      setShowRulers:       () => {},
      showGuides:          true,
      setShowGuides:       () => {},
      selectedId,
      selectedPage:        null,
      selectedCopy:        null,
      select:              () => {},
      reveal:              () => {},
      revealRequest:       null,
      goToErrorRequest:    null,
      editor:              null,
      overlappingItem:     null,
      noteOverlappingItem: () => {},
      openEditor:          () => {},
      closeEditor:         () => {},
      pendingInsert:       null,
      holdInsert:          () => {},
      endInsertHold:       () => {},
      templateMode,
      enterTemplate:       () => {},
      leaveTemplate:       () => {},
      linesMode:           null,
      enterLines:          () => {},
      leaveLines:          () => {},
      deleteRefused:       null,
      noteDeleteRefused:   nodeId => outcome.refused.push(nodeId),
      canvasFacts:         null,
      noteCanvasFacts:     () => {},
      positionRequest:     null,
      requestPosition:     () => {},
      positionNote:        null,
      notePosition:        () => {},
      nameFocus:           null,
      focusName:           () => {},
      contentFocus:        null,
      focusContent:        () => {},
      arrayMenuFor:        null,
      requestArrayMenu:    () => {},
      previewRingId:       null,
      previewRing:         () => {},
      selectedGuide:       null,
      selectGuide:         () => {},
      guideFieldFocus:     null,
      focusGuideField:     () => {},
      bindRequest:         null,
      requestBind:         () => {},
      sampleRequest:       null,
      requestSample:       () => {},
      readout:             createCanvasReadoutStore(),
      newGuideRequest:     null,
      openNewGuide:        () => {},
      closeNewGuide:       () => {},
      newGuidePreview:     null,
      previewNewGuide:     () => {},
      lastGuideCategory:   null,
      noteGuideCategory:   () => {},
      shapeLibrary:        null,
      openShapeLibrary:    () => {},
      closeShapeLibrary:   () => {},
      pen:                 'off',
      setPen:              () => {},
      armPen:              () => {},
      disarmPen:           () => {},
      selectedPoint:       null,
      selectPoint:         () => {},
      textEditing:         null,
      startEditing:        () => {},
      stopEditing:         () => {},
   }
   const surface = createElement(Surface, { onSelect: nodeId => outcome.selections.push(nodeId) })
   act(() => root.render(createElement(TypstEditingProvider, { value: editing, children: surface })))
   const target = container.querySelector(targetSelector)
   if (target === null) throw new Error(`no ${targetSelector}`)
   act(() => { target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })) })
   outcome.flow = current.flow.map(node => node.id)
   outcome.header = (current.masters[0].header ?? []).map(node => node.id)
   return outcome
}

describe('useTypstDeleteKey', () => {
   it('removes the selected flow node as one structural step and selects the next one', () => {
      expect(pressOn('title')).toMatchObject({ flow: ['a', 'break'], undoKinds: [TYPST_STRUCTURE_UNDO_KIND], selections: ['a'] })
   })

   it('removes a page break with Backspace and selects the previous node when it was the last', () => {
      expect(pressOn('break', 'button', 'Backspace')).toMatchObject({ flow: ['title', 'a'], undoKinds: [TYPST_STRUCTURE_UNDO_KIND], selections: ['a'] })
   })

   it('focuses the surface so the next press lands on it again', () => {
      pressOn('a')
      expect(document.activeElement?.hasAttribute('data-surface')).toBe(true)
   })

   it('leaves page template content alone outside template mode, and notes the refusal', () => {
      expect(pressOn('header')).toEqual({ flow: ['title', 'a', 'break'], header: ['header'], undoKinds: [], selections: [], refused: ['header'] })
   })

   it('deletes page template content in template mode', () => {
      expect(pressOn('header', 'button', 'Delete', 'master')).toMatchObject({
         flow: ['title', 'a', 'break'], header: [], undoKinds: [TYPST_STRUCTURE_UNDO_KIND], refused: [],
      })
   })

   it('does nothing with nothing selected or while typing in a field', () => {
      expect(pressOn(null).undoKinds).toEqual([])
      expect(pressOn('a', 'input', 'Backspace').undoKinds).toEqual([])
   })
})
