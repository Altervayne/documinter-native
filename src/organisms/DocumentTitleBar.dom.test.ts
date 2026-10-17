// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { DocumentTitleBar } from './DocumentTitleBar'
import { LangProvider } from '../contexts/LangContext'
import type { DocumentKind, OpenDocument } from '../types'

// The tab strip fills row two of the band: its empty background drags the window, its controls never do. Each tab
// leads with a kind mark and ends with a state-or-close slot; overflow shows arrows over a fade on the hidden side.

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

interface TabOptions {
   kind?:       DocumentKind
   dataFields?: number
   saveStatus?: string
   /** Null is a scratch tab that was never saved (its title makes it non-empty). */
   documentId?: string | null
}

function tab(tabKey: string, title: string, options: TabOptions = {}): OpenDocument {
   const fields = Array.from({ length: options.dataFields ?? 0 }, (_, index) => ({ key: `field${index}`, type: 'string' }))
   return {
      tabKey,
      kind:                  options.kind ?? 'documint',
      meta:                  { title, fields: [] },
      sections:              [],
      typst:                 { press: fields.length > 0 ? { fields } : undefined },
      docTheme:              'light',
      docAccent:             '#2dcea8',
      documentId:            options.documentId === undefined ? `record-${tabKey}` : options.documentId,
      saveStatus:            options.saveStatus ?? 'clean',
      pendingNewDocFolderId: null,
      syncedUpdatedAt:       null,
   } as unknown as OpenDocument
}

function renderStrip(openDocuments: OpenDocument[], activeTabKey: string | null = openDocuments[0]?.tabKey ?? null): void {
   const noop = () => {}
   const strip = createElement(DocumentTitleBar, {
      openDocuments, activeTabKey,
      onActivateTab: noop, onCloseTab: noop, onReorderTabs: noop, onDuplicateTab: noop, onMetaChange: noop, onNewDocument: noop,
   })
   act(() => root.render(createElement(LangProvider, { lang: 'en', setLang: noop, children: strip })))
}

function tabElement(tabKey: string): HTMLElement {
   return host.querySelector<HTMLElement>(`[data-tab-key="${tabKey}"]`)!
}

function scroller(): HTMLElement {
   return host.querySelectorAll<HTMLElement>('[data-tauri-drag-region]')[1]
}

/** Pretend the strip holds more tabs than fit, scrolled to `scrollLeft`, and let it re-measure. */
function overflow(scrollLeft: number): void {
   const element = scroller()
   Object.defineProperty(element, 'scrollWidth', { configurable: true, value: 1200 })
   Object.defineProperty(element, 'clientWidth', { configurable: true, value: 600 })
   element.scrollLeft = scrollLeft
   act(() => { element.dispatchEvent(new Event('scroll')) })
}

describe('the tab strip drag regions', () => {
   it('marks its own background and the empty space after the tabs as a window drag region', () => {
      renderStrip([tab('one', 'First'), tab('two', 'Second')])
      const regions = [...host.querySelectorAll<HTMLElement>('[data-tauri-drag-region]')]
      expect(regions).toHaveLength(2)
      const [strip, scrollArea] = regions
      // Row two of the band (AppBand) paints the band and sets the 36 px height; the strip only fills it.
      expect(strip.classList.contains('bg-band')).toBe(false)
      expect(strip.classList.contains('flex-1')).toBe(true)
      // The arrows and fades are positioned against it.
      expect(strip.classList.contains('relative')).toBe(true)
      expect(strip.contains(scrollArea)).toBe(true)
      // Bare ("true", never "deep"), so only a press on the element itself drags, never one on a tab inside it.
      for (const region of regions) expect(region.getAttribute('data-tauri-drag-region')).toBe('true')
   })

   it('never marks a tab, a close button, an arrow or the New tab button', () => {
      renderStrip([tab('one', 'First')])
      overflow(100)
      for (const control of host.querySelectorAll<HTMLElement>('button, [role="button"], [tabindex]')) {
         expect(control.hasAttribute('data-tauri-drag-region'), control.outerHTML.slice(0, 80)).toBe(false)
      }
      expect(host.querySelector('button[aria-label="New document"]')?.closest('[data-tauri-drag-region]')).not.toBeNull()
   })
})

describe('a tab', () => {
   it('leads with a kind mark, Documint included', () => {
      renderStrip([tab('one', 'Notes'), tab('two', 'Letter', { kind: 'typst' })])
      expect(tabElement('one').querySelector('[data-kind-mark]')?.getAttribute('data-kind-mark')).toBe('documint')
      expect(tabElement('two').querySelector('[data-kind-mark]')?.getAttribute('data-kind-mark')).toBe('typst')
      // 14 px glyph in a 16 px slot.
      const glyph = tabElement('one').querySelector<HTMLElement>('[data-kind-mark]')!
      expect(glyph.style.width).toBe('14px')
      expect(glyph.parentElement?.classList.contains('size-4')).toBe(true)
   })

   it('colors the mark on the active tab only, and derives Press live from its data fields', () => {
      renderStrip([tab('one', 'Invoice', { kind: 'typst', dataFields: 2 }), tab('two', 'Other', { kind: 'typst', dataFields: 2 })], 'one')
      const active = tabElement('one').querySelector<HTMLElement>('[data-kind-mark]')!
      const idle   = tabElement('two').querySelector<HTMLElement>('[data-kind-mark]')!
      expect(active.dataset.kindMark).toBe('press')
      expect(active.style.color).toBe('var(--color-kind-press)')
      expect(idle.dataset.kindMark).toBe('press')
      expect(idle.style.color).toBe('var(--color-tab-idle-text)')
   })

   it('keeps the word Press out of the strip and names the data in the tooltip', () => {
      renderStrip([tab('one', 'Invoice', { kind: 'typst', dataFields: 2 })])
      expect(tabElement('one').textContent).toBe('Invoice')
      expect(tabElement('one').title).toBe('Invoice - Typst document filled from data (2 fields)')
   })

   it('sets the title in sans 13, not mono, and limits the width from 96 px idle (160 px active) to 320 px', () => {
      renderStrip([tab('one', 'Active'), tab('two', 'Idle')])
      const title = [...tabElement('one').querySelectorAll('span')].find(span => span.textContent === 'Active')!
      expect(title.classList.contains('text-[13px]')).toBe(true)
      expect(title.classList.contains('font-mono')).toBe(false)
      expect(tabElement('one').style.minWidth).toBe('160px')
      expect(tabElement('two').style.minWidth).toBe('96px')
      expect(tabElement('one').style.maxWidth).toBe('320px')
      expect(tabElement('two').style.maxWidth).toBe('320px')
   })

   it('is sortable: it carries the drag attributes, its close button does not start a drag', () => {
      renderStrip([tab('one', 'First'), tab('two', 'Second')])
      for (const key of ['one', 'two']) expect(tabElement(key).getAttribute('aria-roledescription')).toBe('sortable')
      expect(tabElement('one').querySelector('button')?.hasAttribute('aria-roledescription')).toBe(false)
   })
})

describe('the state slot', () => {
   function closeButton(tabKey: string): HTMLElement {
      return tabElement(tabKey).querySelector<HTMLElement>('button[aria-label="Close tab"]')!
   }

   it('shows a clean tab as a plain x', () => {
      renderStrip([tab('one', 'Clean')])
      expect(closeButton('one').querySelector('.bg-yellow, .bg-red')).toBeNull()
      expect(closeButton('one').querySelector('svg')).not.toBeNull()
   })

   it('shows an unsaved tab as a yellow dot that gives way to the x on hover', () => {
      renderStrip([tab('one', 'Dirty', { saveStatus: 'dirty' })])
      const dot = closeButton('one').querySelector<HTMLElement>('.bg-yellow')!
      expect(dot.classList.contains('group-hover/close:hidden')).toBe(true)
      expect(closeButton('one').querySelector('svg')?.classList.contains('group-hover/close:block')).toBe(true)
   })

   it('shows a never-saved tab as a red dot', () => {
      renderStrip([tab('one', 'Scratch', { documentId: null })])
      expect(closeButton('one').querySelector('.bg-red')).not.toBeNull()
   })

   it('no longer draws a dot beside the title', () => {
      renderStrip([tab('one', 'Dirty', { saveStatus: 'dirty' })])
      expect(tabElement('one').querySelectorAll('.bg-yellow')).toHaveLength(1)
      expect(closeButton('one').querySelectorAll('.bg-yellow')).toHaveLength(1)
   })
})

describe('narrow tabs', () => {
   function stubTabWidth(width: number): void {
      vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(width)
   }

   afterEach(() => { vi.restoreAllMocks() })

   it('hides the x of an idle tab under 124 px until hover, and never the active tab\'s', () => {
      stubTabWidth(100)
      renderStrip([tab('one', 'Active'), tab('two', 'Idle')])
      const idleClose   = tabElement('two').querySelector<HTMLElement>('button')!
      const activeClose = tabElement('one').querySelector<HTMLElement>('button')!
      expect(idleClose.classList.contains('invisible')).toBe(true)
      expect(idleClose.classList.contains('group-hover/tab:visible')).toBe(true)
      expect(activeClose.classList.contains('invisible')).toBe(false)
   })

   it('keeps the state dot of a narrow idle tab visible', () => {
      stubTabWidth(100)
      renderStrip([tab('one', 'Active'), tab('two', 'Idle', { saveStatus: 'dirty' })])
      expect(tabElement('two').querySelector<HTMLElement>('button')!.classList.contains('invisible')).toBe(false)
   })

   it('shows only the mark of an idle tab under 56 px, while the active tab keeps its title and close', () => {
      stubTabWidth(40)
      renderStrip([tab('one', 'Active'), tab('two', 'Idle')])
      expect(tabElement('two').textContent).toBe('')
      expect(tabElement('two').querySelector('[data-kind-mark]')).not.toBeNull()
      expect(tabElement('one').textContent).toBe('Active')
      expect(tabElement('one').querySelector('button')).not.toBeNull()
   })

   it('hides nothing before layout reports a width', () => {
      renderStrip([tab('one', 'Active'), tab('two', 'Idle')])
      expect(tabElement('two').textContent).toBe('Idle')
      expect(tabElement('two').querySelector<HTMLElement>('button')!.classList.contains('invisible')).toBe(false)
   })
})

describe('overflow', () => {
   function fade(side: 'left' | 'right'): HTMLElement {
      return host.querySelector<HTMLElement>(`.tab-strip-fade[data-side="${side}"]`)!
   }

   it('draws no arrow and no fade while every tab fits', () => {
      renderStrip([tab('one', 'First'), tab('two', 'Second')])
      expect(host.querySelector('button[aria-label="Scroll tabs left"]')).toBeNull()
      expect(host.querySelector('button[aria-label="Scroll tabs right"]')).toBeNull()
      expect(fade('left').hasAttribute('data-shown')).toBe(false)
      expect(fade('right').hasAttribute('data-shown')).toBe(false)
   })

   it('draws only the right arrow and fade at the start of an overflowing strip', () => {
      renderStrip([tab('one', 'First')])
      overflow(0)
      expect(host.querySelector('button[aria-label="Scroll tabs left"]')).toBeNull()
      expect(host.querySelector('button[aria-label="Scroll tabs right"]')).not.toBeNull()
      expect(fade('left').hasAttribute('data-shown')).toBe(false)
      expect(fade('right').hasAttribute('data-shown')).toBe(true)
   })

   it('draws both once scrolled into the middle, and only the left at the end', () => {
      renderStrip([tab('one', 'First')])
      overflow(200)
      expect(fade('left').hasAttribute('data-shown')).toBe(true)
      expect(fade('right').hasAttribute('data-shown')).toBe(true)
      overflow(600)
      expect(fade('left').hasAttribute('data-shown')).toBe(true)
      expect(fade('right').hasAttribute('data-shown')).toBe(false)
      expect(host.querySelector('button[aria-label="Scroll tabs right"]')).toBeNull()
   })

   it('sizes the arrows 24 px, centered in the 36 px row with a 4 px inset', () => {
      renderStrip([tab('one', 'First')])
      overflow(200)
      const left = host.querySelector<HTMLElement>('button[aria-label="Scroll tabs left"]')!
      const right = host.querySelector<HTMLElement>('button[aria-label="Scroll tabs right"]')!
      for (const arrow of [left, right]) {
         expect(arrow.classList.contains('size-6')).toBe(true)
         expect(arrow.classList.contains('top-1.5')).toBe(true)
      }
      expect(left.classList.contains('left-1')).toBe(true)
      expect(right.classList.contains('right-1')).toBe(true)
   })

   it('keeps the arrows and fades out of the scroller, so no drag can start from them', () => {
      renderStrip([tab('one', 'First')])
      overflow(200)
      const scrollArea = scroller()
      for (const element of [...host.querySelectorAll('.tab-strip-fade'), host.querySelector('button[aria-label="Scroll tabs left"]')!]) {
         expect(scrollArea.contains(element)).toBe(false)
         expect(element.hasAttribute('aria-roledescription')).toBe(false)
      }
   })
})
