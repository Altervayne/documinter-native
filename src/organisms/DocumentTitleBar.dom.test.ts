// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { DocumentTitleBar } from './DocumentTitleBar'
import { LangProvider } from '../contexts/LangContext'
import type { OpenDocument } from '../types'

// The tab strip fills row two of the band: its empty background drags the window, its controls never do.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let host: HTMLDivElement
let root: Root

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
   host = document.createElement('div')
   document.body.appendChild(host)
   root = createRoot(host)
})

afterEach(() => {
   act(() => root.unmount())
   host.remove()
   vi.unstubAllGlobals()
})

function tab(tabKey: string, title: string): OpenDocument {
   return {
      tabKey,
      kind:                  'documint',
      meta:                  { title, fields: [] },
      sections:              [],
      docTheme:              'light',
      docAccent:             '#2dcea8',
      documentId:            null,
      saveStatus:            'clean',
      pendingNewDocFolderId: null,
      syncedUpdatedAt:       null,
   } as unknown as OpenDocument
}

function renderStrip(openDocuments: OpenDocument[]): void {
   const noop = () => {}
   const strip = createElement(DocumentTitleBar, {
      openDocuments, activeTabKey: openDocuments[0]?.tabKey ?? null,
      onActivateTab: noop, onCloseTab: noop, onReorderTabs: noop, onDuplicateTab: noop, onMetaChange: noop, onNewDocument: noop,
   })
   act(() => root.render(createElement(LangProvider, { lang: 'en', setLang: noop, children: strip })))
}

describe('the tab strip', () => {
   it('marks its own background and the empty space after the tabs as a window drag region', () => {
      renderStrip([tab('one', 'First'), tab('two', 'Second')])
      const regions = [...host.querySelectorAll<HTMLElement>('[data-tauri-drag-region]')]
      expect(regions).toHaveLength(2)
      const [strip, scroller] = regions
      // Row two of the band (AppBand) paints the band and sets the 36 px height; the strip only fills it.
      expect(strip.classList.contains('bg-band')).toBe(false)
      expect(strip.classList.contains('flex-1')).toBe(true)
      expect(strip.contains(scroller)).toBe(true)
      // Bare ("true", never "deep"), so only a press on the element itself drags, never one on a tab inside it.
      for (const region of regions) expect(region.getAttribute('data-tauri-drag-region')).toBe('true')
   })

   it('never marks a tab, a close button or the New tab button', () => {
      renderStrip([tab('one', 'First')])
      for (const control of host.querySelectorAll<HTMLElement>('button, [role="button"], [tabindex]')) {
         expect(control.hasAttribute('data-tauri-drag-region'), control.outerHTML.slice(0, 80)).toBe(false)
      }
      expect(host.querySelector('button[aria-label="New document"]')?.closest('[data-tauri-drag-region]')).not.toBeNull()
   })
})
