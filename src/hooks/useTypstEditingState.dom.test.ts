// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { useTypstEditingState, type TypstEditingState } from './useTypstEditingState'
import { buildTypstFixture } from '../lib/typst/model/fixtures'
import { removeMaster } from '../lib/typst/model/masters'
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
