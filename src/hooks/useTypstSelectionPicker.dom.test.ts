// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'
import { act, createElement, createRef, type RefObject } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../contexts/LangContext'
import { TypstSelectionPicker } from '../molecules/TypstSelectionPicker'
import { useTypstSelectionPicker } from './useTypstSelectionPicker'
import type { ClientCandidates } from '../lib/typst/candidatesAtClient'
import type { TypstDocument } from '../lib/typst/model/types'
import type { SelectionCandidate } from '../lib/typst/selectionCandidates'

// The Ctrl+click picker over a stand-in canvas column wired as TypstCanvasEditor wires it: a Ctrl or Cmd click whose
// release never travelled opens the popover over two or more candidates, selects the lone one, and leaves the click to
// the page over none; a travelled press, Alt, Shift and a plain click are not its business.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const shown = vi.hoisted(() => ({ document: { id: 'first' } as unknown as TypstDocument }))

vi.mock('../contexts/TypstEditingContext', () => ({ useTypstEditing: () => ({ document: shown.document }) }))

const first: SelectionCandidate = { kind: 'node', nodeId: 'stamp', copy: null, blockKind: 'placed', isPageItem: false, name: 'Stamp', group: 'front', chips: [], dot: null }
const second: SelectionCandidate = { kind: 'node', nodeId: 'para', copy: null, blockKind: 'paragraph', isPageItem: false, name: 'Hello', group: 'text', chips: [], dot: null }
const third: SelectionCandidate = { kind: 'guide', masterId: 'master', guideId: 'g1', axis: 'vertical', mm: 20, group: 'guides', chips: [], dot: null }

type CandidatesOf = (target: EventTarget | null, clientX: number, clientY: number) => ClientCandidates | null
type SelectCandidate = (candidate: SelectionCandidate, page: number) => void

interface Stage {
   found:         ClientCandidates | null
   isBusy:        boolean
   candidatesOf:    Mock<CandidatesOf>
   takeDragClick:   Mock<() => boolean>
   selectCandidate: Mock<SelectCandidate>
   previewRing:     Mock<(nodeId: string | null) => void>
   pageClick:       Mock<() => void>
}

let container: HTMLDivElement
let root: Root
let scrollRef: RefObject<HTMLDivElement | null>
let stage: Stage

function Harness() {
   const picker = useTypstSelectionPicker({
      scrollRef,
      candidatesOf:  stage.candidatesOf,
      takeDragClick: stage.takeDragClick,
      isBusy:        stage.isBusy,
      commands:      { selectCandidate: stage.selectCandidate, previewRing: stage.previewRing },
   })
   const column = createElement('div', { ref: scrollRef, tabIndex: -1, 'data-column': '', ...picker.handlers },
      createElement('button', { type: 'button', 'data-region': '', onClick: () => stage.pageClick() }))
   const popover = picker.request === null ? null : createElement(TypstSelectionPicker, { request: picker.request, onPick: picker.pick, onRing: picker.ring, onClose: picker.close })
   return createElement('div', null, column, popover)
}

function render(): void {
   act(() => root.render(createElement(LangProvider, { lang: 'en', setLang: () => {}, children: createElement(Harness) })))
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   shown.document = { id: 'first' } as unknown as TypstDocument
   scrollRef = createRef<HTMLDivElement>()
   stage = {
      found:           { page: 3, point: { x: 12, y: 34 }, candidates: [first, second, third] },
      isBusy:          false,
      candidatesOf:    vi.fn<CandidatesOf>(() => stage.found),
      takeDragClick:   vi.fn<() => boolean>(() => false),
      selectCandidate: vi.fn<SelectCandidate>(),
      previewRing:     vi.fn<(nodeId: string | null) => void>(),
      pageClick:       vi.fn<() => void>(),
   }
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
   render()
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   document.body.innerHTML = ''
})

function region(): HTMLElement {
   const found = container.querySelector<HTMLElement>('[data-region]')
   if (found === null) throw new Error('no region')
   return found
}

function popover(): HTMLElement | null {
   return document.body.querySelector<HTMLElement>('[data-selection-picker]')
}

/** A press and its release at the same or another point, with the modifiers held. */
function click(init: MouseEventInit = {}, release: { x: number; y: number } = { x: 100, y: 100 }): void {
   act(() => { region().dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, cancelable: true, clientX: 100, clientY: 100, ...init })) })
   act(() => { region().dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: release.x, clientY: release.y, ...init })) })
}

function press(init: KeyboardEventInit): void {
   act(() => { document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })) })
}

describe('a Ctrl or Cmd click that never travelled', () => {
   it('opens the popover over two or more candidates, taking the click from the page', () => {
      click({ ctrlKey: true })
      expect(popover()).not.toBeNull()
      expect(popover()?.querySelectorAll('[data-candidate-index]')).toHaveLength(3)
      expect(stage.pageClick).not.toHaveBeenCalled()
      expect(stage.candidatesOf).toHaveBeenCalledWith(region(), 100, 100)
   })

   it('opens it with the Command key as well, at the pointer', () => {
      click({ metaKey: true })
      expect(popover()).not.toBeNull()
      expect(stage.pageClick).not.toHaveBeenCalled()
   })

   it('rests within a few pixels: a still hand is not a drag', () => {
      click({ ctrlKey: true }, { x: 103, y: 102 })
      expect(popover()).not.toBeNull()
   })

   it('selects the lone candidate as a plain click would, with no popover', () => {
      stage.found = { page: 3, point: { x: 1, y: 2 }, candidates: [second] }
      click({ ctrlKey: true })
      expect(popover()).toBeNull()
      expect(stage.selectCandidate).toHaveBeenCalledExactlyOnceWith(second, 3)
      expect(stage.pageClick).not.toHaveBeenCalled()
      expect(document.activeElement).toBe(scrollRef.current)
   })

   it('is a plain click with nothing under the pointer', () => {
      stage.found = { page: 3, point: { x: 1, y: 2 }, candidates: [] }
      click({ ctrlKey: true })
      expect(popover()).toBeNull()
      expect(stage.selectCandidate).not.toHaveBeenCalled()
      expect(stage.pageClick).toHaveBeenCalledOnce()
   })

   it('is a plain click off the pages', () => {
      stage.found = null
      click({ ctrlKey: true })
      expect(popover()).toBeNull()
      expect(stage.pageClick).toHaveBeenCalledOnce()
   })
})

describe('what is not the picker\'s', () => {
   it('leaves a Ctrl-drag to the gesture: a release that travelled reads nothing', () => {
      click({ ctrlKey: true }, { x: 130, y: 100 })
      expect(popover()).toBeNull()
      expect(stage.candidatesOf).not.toHaveBeenCalled()
      expect(stage.pageClick).toHaveBeenCalledOnce()
   })

   it('takes a nudge the gesture already moved with as the drag it was', () => {
      stage.takeDragClick.mockReturnValue(true)
      click({ ctrlKey: true }, { x: 104, y: 100 })
      expect(popover()).toBeNull()
      expect(stage.candidatesOf).not.toHaveBeenCalled()
      expect(stage.pageClick).not.toHaveBeenCalled()
   })

   it('leaves a plain click, Alt and Shift alone', () => {
      click({})
      click({ ctrlKey: true, altKey: true })
      click({ ctrlKey: true, shiftKey: true })
      click({ altKey: true })
      expect(popover()).toBeNull()
      expect(stage.candidatesOf).not.toHaveBeenCalled()
      expect(stage.pageClick).toHaveBeenCalledTimes(4)
   })

   it('leaves a click whose press was not the picker\'s: a Ctrl held only for the release', () => {
      act(() => { region().dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 100, clientY: 100 })) })
      act(() => { region().dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true, clientX: 100, clientY: 100 })) })
      expect(popover()).toBeNull()
      expect(stage.pageClick).toHaveBeenCalledOnce()
   })

   it('stays shut while a gesture holds the page', () => {
      stage.isBusy = true
      render()
      click({ ctrlKey: true })
      expect(popover()).toBeNull()
      expect(stage.pageClick).toHaveBeenCalledOnce()
   })
})

describe('the open popover', () => {
   it('picks the row a digit names, selecting it on its page and handing the keys back to the page', () => {
      click({ ctrlKey: true })
      press({ key: '2', code: 'Digit2' })
      expect(stage.selectCandidate).toHaveBeenCalledExactlyOnceWith(second, 3)
      expect(popover()).toBeNull()
      expect(document.activeElement).toBe(scrollRef.current)
   })

   it('picks the lit row on Enter, the first until the arrows move it', () => {
      click({ ctrlKey: true })
      press({ key: 'ArrowDown' })
      press({ key: 'ArrowDown' })
      press({ key: 'Enter' })
      expect(stage.selectCandidate).toHaveBeenCalledExactlyOnceWith(third, 3)
   })

   it('closes on Escape, selecting nothing and ringing nothing', () => {
      click({ ctrlKey: true })
      expect(stage.previewRing).toHaveBeenLastCalledWith('stamp')
      press({ key: 'Escape' })
      expect(popover()).toBeNull()
      expect(stage.selectCandidate).not.toHaveBeenCalled()
      expect(stage.previewRing).toHaveBeenLastCalledWith(null)
   })

   it('closes when the document changes under it', () => {
      click({ ctrlKey: true })
      shown.document = { id: 'second' } as unknown as TypstDocument
      render()
      expect(popover()).toBeNull()
   })
})
