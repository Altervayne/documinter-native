// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { useDockState, type DockStateResult } from './useDockState'
import type { PanelContext } from '../lib/panelRegistry'

// The dock state over real localStorage: every change is saved at once and loads back in a new session, a
// document switch never rewrites the saved dock, revealing a panel that does not apply does nothing, and a dock
// saved by an older build (panels taken out and remembered as auto) arrives with those panels back in place.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const STORAGE_KEY = 'documinter-dock-panels'
const TYPST: PanelContext = { documentKind: 'typst', formatKind: 'a4-portrait', readOnly: false }
const DOCUMINT: PanelContext = { documentKind: 'documint', formatKind: 'a4-portrait', readOnly: false }
const DOCUMINT_INFINITE: PanelContext = { documentKind: 'documint', formatKind: 'infinite', readOnly: false }

let container: HTMLDivElement
let root: Root
let dock: DockStateResult

function Harness({ context, onDock }: { context: PanelContext; onDock: (result: DockStateResult) => void }) {
   const result = useDockState(context)
   useEffect(() => onDock(result))
   return null
}

function render(context: PanelContext): void {
   act(() => root.render(createElement(Harness, { context, onDock: result => { dock = result } })))
}

function remount(context: PanelContext): void {
   act(() => root.unmount())
   root = createRoot(container)
   render(context)
}

function saved(): string {
   return localStorage.getItem(STORAGE_KEY) ?? ''
}

function shownLeft(): string[][] {
   return dock.view.left?.groups.map(groupView => groupView.panels) ?? []
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   localStorage.clear()
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   localStorage.clear()
})

describe('useDockState', () => {
   it('never rewrites the saved dock when switching documents once every default panel has its place', () => {
      render(TYPST)
      render(DOCUMINT)
      const before = saved()
      for (const context of [TYPST, DOCUMINT_INFINITE, DOCUMINT, { ...TYPST, readOnly: true }, TYPST, DOCUMINT]) render(context)
      expect(saved()).toBe(before)
      expect(shownLeft()).toEqual([['blocks'], ['structure'], ['anchors']])
   })

   it('saves each adjustment at once and loads it back in a new session', () => {
      render(TYPST)
      const catalog = dock.view.left!.groups[0].group
      const structure = dock.view.left!.groups[1].group
      act(() => dock.setActiveTab(catalog.id, 'data'))
      act(() => dock.setGroupFlex(catalog.id, 0.25))
      act(() => dock.toggleGroupCollapsed(structure.id))
      act(() => dock.setColumnWidth('left', 333))
      act(() => dock.floatPanel('block'))
      act(() => dock.setFloatingPlacement('block', { top: 50, left: 60, width: 300, height: 320 }))
      const before = saved()
      remount(TYPST)
      expect(saved()).toBe(before)
      expect(dock.layout.left?.width).toBe(333)
      expect(dock.layout.left?.groups[0]).toMatchObject({ id: catalog.id, activePanel: 'data', flex: 0.25 })
      expect(dock.layout.left?.groups[1]).toMatchObject({ id: structure.id, collapsed: true })
      expect(dock.floatingPanels.block).toEqual({ top: 50, left: 60, width: 300, height: 320 })
   })

   it('starts from the dock 2.0 saved, and never writes to it', () => {
      render(TYPST)
      act(() => dock.setColumnWidth('left', 333))
      const fromVersion2 = saved()
      localStorage.clear()
      localStorage.setItem('documinter-dock-layout', fromVersion2)
      remount(TYPST)
      expect(dock.layout.left?.width).toBe(333)
      act(() => dock.setColumnWidth('left', 280))
      expect(localStorage.getItem('documinter-dock-layout')).toBe(fromVersion2)
      remount(TYPST)
      expect(dock.layout.left?.width).toBe(280)
   })

   it('hides a floating window that does not apply and shows it again at its geometry', () => {
      render(TYPST)
      act(() => dock.floatPanel('block'))
      const placement = dock.floatingPanels.block
      render(DOCUMINT)
      expect(dock.shownFloatingPanels.block).toBeUndefined()
      expect(dock.floatingPanels.block).toEqual(placement)
      render(TYPST)
      expect(dock.shownFloatingPanels.block).toEqual(placement)
   })

   it('does nothing when revealing or toggling a panel that does not apply', () => {
      render(DOCUMINT)
      act(() => dock.togglePanelVisibility('pagesetup'))
      act(() => dock.togglePanelVisibility('pagesetup'))
      const before = saved()
      act(() => dock.revealPanel('block'))
      act(() => dock.togglePanelVisibility('outline'))
      render(DOCUMINT_INFINITE)
      act(() => dock.revealPanel('pages'))
      expect(saved()).toBe(before)
   })

   it('brings back, in place, the panels an older build took out of a stored dock', () => {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
         activeLayout: {
            left:  { width: 300, groups: [{ id: 'group-structure', panels: ['structure', 'anchors'], activePanel: 'structure', flex: 1 }] },
            right: null,
         },
         floatingPanels: {},
         closedPanels: {
            blocks:  { side: 'left', auto: true, groupId: 'group-catalog', tabIndex: 0, groupIndex: 0 },
            outline: { side: 'left', auto: true, groupId: 'group-structure', tabIndex: 1, groupIndex: 1, background: true },
            retired: { side: 'left', auto: true },
         },
      }))
      render(TYPST)
      expect(shownLeft()).toEqual([['blocks', 'data'], ['structure', 'outline', 'conditionals']])
      expect(JSON.parse(saved()).closedPanels).toEqual({})
   })

   it('falls back to a fresh dock when the stored one is unreadable', () => {
      localStorage.setItem(STORAGE_KEY, '{broken')
      render(DOCUMINT)
      expect(shownLeft()).toEqual([['structure'], ['anchors']])
   })
})
