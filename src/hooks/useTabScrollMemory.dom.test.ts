// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { RESTORE_WINDOW_MS, useTabScrollMemory } from './useTabScrollMemory'

// Each open tab's pane scroll comes back after a tab switch and after the Main menu (which unmounts the workspace),
// is held while the content arrives, gives way to the user, and goes with a closed tab.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root

interface ProbeProps {
   activeTabKey:   string | null
   openTabKeys:    string[]
   workspaceShown: boolean
}

function Probe({ activeTabKey, openTabKeys, workspaceShown }: ProbeProps) {
   useTabScrollMemory(activeTabKey, openTabKeys, workspaceShown)
   return workspaceShown ? createElement('div', { 'data-scroll-memory': 'documint-page' }, createElement('p', null, 'page')) : null
}

function render(props: ProbeProps): void {
   act(() => root.render(createElement(Probe, props)))
}

const pane = () => container.querySelector<HTMLElement>('[data-scroll-memory]')

/** The user scrolls the pane: the offset changes, then the browser reports it. */
function scrollPane(top: number, left = 0): void {
   const element = pane()
   if (element === null) throw new Error('no pane')
   element.scrollTop = top
   element.scrollLeft = left
   act(() => { element.dispatchEvent(new Event('scroll')) })
}

const BOTH = ['tab-a', 'tab-b']

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   vi.useRealTimers()
})

describe('restoring', () => {
   it('puts each tab back where it was left on a tab switch', () => {
      render({ activeTabKey: 'tab-a', openTabKeys: BOTH, workspaceShown: true })
      scrollPane(300, 12)
      render({ activeTabKey: 'tab-b', openTabKeys: BOTH, workspaceShown: true })
      scrollPane(50)
      render({ activeTabKey: 'tab-a', openTabKeys: BOTH, workspaceShown: true })
      expect([pane()?.scrollTop, pane()?.scrollLeft]).toEqual([300, 12])
      render({ activeTabKey: 'tab-b', openTabKeys: BOTH, workspaceShown: true })
      expect(pane()?.scrollTop).toBe(50)
   })

   it('puts the tab back when the workspace returns from the Main menu', () => {
      render({ activeTabKey: 'tab-a', openTabKeys: BOTH, workspaceShown: true })
      scrollPane(420)
      render({ activeTabKey: 'tab-a', openTabKeys: BOTH, workspaceShown: false })
      expect(pane()).toBeNull()
      render({ activeTabKey: 'tab-a', openTabKeys: BOTH, workspaceShown: true })
      expect(pane()?.scrollTop).toBe(420)
   })

   it('leaves a tab it never saw alone', () => {
      render({ activeTabKey: 'tab-a', openTabKeys: BOTH, workspaceShown: true })
      scrollPane(80)
      render({ activeTabKey: 'tab-b', openTabKeys: BOTH, workspaceShown: true })
      expect(pane()?.scrollTop).toBe(80)
   })
})

describe('while the content arrives', () => {
   it('re-applies the offset as the content changes, and does not record its own scroll', async () => {
      render({ activeTabKey: 'tab-a', openTabKeys: BOTH, workspaceShown: true })
      scrollPane(500)
      render({ activeTabKey: 'tab-a', openTabKeys: BOTH, workspaceShown: false })
      render({ activeTabKey: 'tab-a', openTabKeys: BOTH, workspaceShown: true })
      // A short page clamps the offset before the rest of the content lands; the browser reports that scroll.
      scrollPane(120)
      await act(async () => { pane()?.appendChild(document.createElement('p')) })
      expect(pane()?.scrollTop).toBe(500)
      // The clamped scroll was not recorded: the next return still lands at 500.
      render({ activeTabKey: 'tab-b', openTabKeys: BOTH, workspaceShown: true })
      render({ activeTabKey: 'tab-a', openTabKeys: BOTH, workspaceShown: true })
      expect(pane()?.scrollTop).toBe(500)
   })

   it('gives way as soon as the user scrolls the pane', async () => {
      render({ activeTabKey: 'tab-a', openTabKeys: BOTH, workspaceShown: true })
      scrollPane(500)
      render({ activeTabKey: 'tab-a', openTabKeys: BOTH, workspaceShown: false })
      render({ activeTabKey: 'tab-a', openTabKeys: BOTH, workspaceShown: true })
      act(() => { pane()?.dispatchEvent(new Event('wheel')) })
      scrollPane(40)
      await act(async () => { pane()?.appendChild(document.createElement('p')) })
      expect(pane()?.scrollTop).toBe(40)
   })

   it('stops holding the offset once its window ends', async () => {
      vi.useFakeTimers()
      render({ activeTabKey: 'tab-a', openTabKeys: BOTH, workspaceShown: true })
      scrollPane(500)
      render({ activeTabKey: 'tab-a', openTabKeys: BOTH, workspaceShown: false })
      render({ activeTabKey: 'tab-a', openTabKeys: BOTH, workspaceShown: true })
      act(() => { vi.advanceTimersByTime(RESTORE_WINDOW_MS) })
      scrollPane(60)
      await act(async () => { pane()?.appendChild(document.createElement('p')) })
      expect(pane()?.scrollTop).toBe(60)
   })
})

describe('closing a tab', () => {
   it('drops its scroll', () => {
      render({ activeTabKey: 'tab-a', openTabKeys: BOTH, workspaceShown: true })
      scrollPane(300)
      render({ activeTabKey: 'tab-b', openTabKeys: ['tab-b'], workspaceShown: false })
      render({ activeTabKey: 'tab-a', openTabKeys: BOTH, workspaceShown: true })
      expect(pane()?.scrollTop).toBe(0)
   })
})
