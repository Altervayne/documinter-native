// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { PanelBoundary } from './PanelBoundary'
import { CRASH_AGAIN_WINDOW_MS } from './SurfaceBoundary'
import { LangProvider } from '../../contexts/LangContext'
import { SurfaceRecoveryContext, type SurfaceRecovery } from '../../contexts/SurfaceRecoveryContext'
import { clearErrorLog, getErrorSnapshot, rootErrorCaptureOptions } from '../../lib/errors'

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root
let consoleError: ReturnType<typeof vi.spyOn>
const fuse = { lit: true }

function Panel() {
   if (fuse.lit) throw new TypeError('Cannot read properties of undefined (reading \'children\')')
   return createElement('p', null, 'panel body')
}

function recovery(resetKey: string): SurfaceRecovery {
   return {
      resetKey,
      errorContext: { documentKind: 'typst', documentTitle: 'Invoice' },
      page: { saveStatus: 'clean', neverSaved: false, lastSavedAt: null, changeCount: 0, onSaveNow: () => {}, onUndo: null, onShowSource: null },
   }
}

function render(resetKey = 'tab-1'): void {
   const tree: ReactNode = createElement(LangProvider, {
      lang:     'en',
      setLang:  () => {},
      children: createElement(SurfaceRecoveryContext.Provider, { value: recovery(resetKey) },
         createElement(PanelBoundary, {
            operation: 'render.dock-panel',
            context:   { surface: 'dock-panel', panelId: 'data' },
            shown:     'The Data panel stopped working.',
            children:  createElement(Panel),
         })),
   })
   act(() => root.render(tree))
}

function clickButton(label: string): void {
   const found = [...container.querySelectorAll('button')].find(element => element.textContent?.includes(label))
   if (found === undefined) throw new Error(`no ${label} button`)
   act(() => { found.click() })
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
   clearErrorLog()
   fuse.lit = true
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container, rootErrorCaptureOptions())
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   consoleError.mockRestore()
   vi.useRealTimers()
})

describe('SurfaceBoundary', () => {
   it('reports a crash once, under its own operation, with the surface, the document and the component stack', () => {
      render()
      const { session } = getErrorSnapshot()
      expect(session).toHaveLength(1)
      expect(session[0]).toMatchObject({
         operation: 'render.dock-panel',
         source:    'render',
         shown:     'The Data panel stopped working.',
         context:   { surface: 'dock-panel', panelId: 'data', documentKind: 'typst', documentTitle: 'Invoice' },
      })
      expect(session[0].componentStack).toContain('Panel')
   })

   it('shows the panel card with the real message in place of the surface', () => {
      render()
      expect(container.textContent).toContain('This panel stopped working')
      expect(container.textContent).toContain('TypeError: Cannot read properties of undefined (reading \'children\')')
      expect(container.textContent).not.toContain('panel body')
   })

   it('remounts the surface on Reload panel', () => {
      render()
      fuse.lit = false
      clickButton('Reload panel')
      expect(container.textContent).toContain('panel body')
   })

   it('says so when the surface stops again right after a reload', () => {
      vi.useFakeTimers()
      render()
      expect(container.textContent).not.toContain('It stopped again right after reloading.')
      clickButton('Reload panel')
      expect(container.textContent).toContain('It stopped again right after reloading.')
      fuse.lit = false
      clickButton('Reload panel')
      expect(container.textContent).toContain('panel body')
      // A crash long after the reload is a new one, not the same failure coming straight back.
      act(() => { vi.advanceTimersByTime(CRASH_AGAIN_WINDOW_MS + 1) })
      fuse.lit = true
      render()
      expect(container.textContent).toContain('This panel stopped working')
      expect(container.textContent).not.toContain('It stopped again right after reloading.')
      expect(getErrorSnapshot().session[0].count).toBe(3)
   })

   it('starts fresh when the active document changes', () => {
      render('tab-1')
      fuse.lit = false
      render('tab-2')
      expect(container.textContent).toContain('panel body')
   })
})
