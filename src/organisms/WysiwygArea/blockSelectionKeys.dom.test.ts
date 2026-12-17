// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement, useEffect, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { WysiwygArea } from './index'
import { LangProvider } from '../../contexts/LangContext'
import { ToastProvider, useToast, type ToastEntry } from '../../contexts/ToastContext'
import { DocumentMutationsContext, type DocumentMutations } from '../../contexts/DocumentMutationsContext'
import { useBlockClipboard } from '../../hooks/useBlockClipboard'
import { installFakeClipboard, removeFakeClipboard, type FakeClipboard } from '../../lib/clipboard/fakeClipboard'
import { translations, type T } from '../../lib/i18n'
import { generateExportHTML } from '../../lib/export'
import { serializeStandaloneMint } from '../../lib/filesystem/mintFile'
import type { Block, DocMeta, Section } from '../../types'

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

// The clipboard keys of a selected block: Ctrl+X, C and V act on it through the block clipboard, select the
// neighbour after a cut and the pasted block after a paste, and stand down for every field, every open overlay, a
// drag, a held key and a selected text range, so native copy keeps its own keys.

const META: DocMeta = {
   title: 'Keys sample',
   fields: [{ id: 'field', label: 'Author', value: 'Someone', position: 'above', showLabel: true }],
}

const BLOCKS: Block[] = [
   { id: 'para', type: 'p', richText: [{ text: 'First paragraph' }] },
   { id: 'list', type: 'list', items: [{ id: 'item', richText: [{ text: 'An item' }], children: [] }] },
   { id: 'table', type: 'table', richHeaders: [[{ text: 'Name' }]], richRows: [[[{ text: 'Width' }]]] },
   { id: 'code', type: 'code', code: 'let x = 1' },
   { id: 'math', type: 'math', latex: 'x^2' },
   { id: 'callout', type: 'callout', style: 'info', richText: [{ text: 'A note' }] },
   {
      id: 'graph', type: 'graph',
      graph: { type: 'bar', data: { labels: ['A', 'B'], series: [{ name: 'Series 1', values: [4, 7] }] }, options: { legend: true } },
   },
   {
      id: 'diagram', type: 'diagram',
      diagram: {
         nodes: [{ id: 'start', x: 40, y: 40, width: 120, height: 56, shape: 'rounded', label: 'Start' }],
         edges: [], options: {},
      },
   },
   {
      id: 'box', type: 'container', ratio: 0.5,
      left:  [{ id: 'boxP', type: 'p', richText: [{ text: 'In the column' }] }],
      right: [{ id: 'boxR', type: 'p', richText: [{ text: 'Right column' }] }],
   },
   { id: 'last', type: 'p', richText: [{ text: 'Last paragraph' }] },
]

function sectionsOfA(): Section[] {
   return [{ id: 'section', title: 'Section', collapsed: false, blocks: BLOCKS }]
}

function sectionsOfB(): Section[] {
   return [{ id: 'other', title: 'Other', collapsed: false, blocks: [{ id: 'q1', type: 'p', richText: [{ text: 'Other tab' }] }] }]
}

interface Stage {
   tabs:      Record<string, Section[]>
   active:    string
   preview:   boolean
   readOnly:  Set<string>
   /** One entry per committed write: the sections before it, the undo steps. */
   history:   Section[][]
   toasts:    ToastEntry[]
   rerender:  () => void
}

let host: HTMLDivElement
let root: Root
let clipboard: FakeClipboard
let stage: Stage

function Harness() {
   const [, setTick] = useState(0)
   const { toasts } = useToast()
   useEffect(() => {
      stage.rerender = () => setTick(tick => tick + 1)
      stage.toasts = toasts
   })
   const clip = useBlockClipboard({
      readSections:   () => stage.tabs[stage.active] ?? null,
      activeTabKey:   () => stage.active,
      readOnlyReason: () => stage.preview ? 'preview' : stage.readOnly.has(stage.active) ? 'recoveryCopy' : null,
      commit: updater => {
         const before = stage.tabs[stage.active]
         stage.history.push(before)
         stage.tabs[stage.active] = typeof updater === 'function' ? updater(before) : updater
         setTick(tick => tick + 1)
      },
      offerUndo: (_label, edit, show) => { edit(); show(undefined) },
      t:         translations.en as T,
   })
   const inert = new Proxy({}, { get: () => () => {} })
   const mutations = new Proxy({} as DocumentMutations, {
      get: (_target, key) => {
         if (key === 'copyBlock') return clip.copy
         if (key === 'cutBlock') return clip.cut
         if (key === 'pasteBlockAfter') return clip.pasteAfter
         if (key === 'containerMutations') return inert
         return () => {}
      },
   })
   return createElement(DocumentMutationsContext.Provider, { value: mutations },
      createElement(WysiwygArea, {
         meta: META, sections: stage.tabs[stage.active], docTheme: 'light', docAccent: '#2dcea8',
         activeTabKey: stage.active, readOnly: stage.preview || stage.readOnly.has(stage.active),
         focusedParagraphId: null, onParagraphFocusChange: () => {}, onUpdateMeta: () => {}, onFormatChange: () => {},
      }))
}

function mount(): void {
   const noop = () => {}
   act(() => root.render(createElement(LangProvider, {
      lang: 'en', setLang: noop,
      children: createElement(ToastProvider, { children: createElement(Harness) }),
   })))
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   clipboard = installFakeClipboard()
   host = document.createElement('div')
   document.body.appendChild(host)
   root = createRoot(host)
   stage = {
      tabs: { a: sectionsOfA(), b: sectionsOfB() }, active: 'a', preview: false, readOnly: new Set(),
      history: [], toasts: [], rerender: () => {},
   }
})

afterEach(async () => {
   await act(async () => { await new Promise(resolve => setTimeout(resolve, 60)) })
   act(() => root.unmount())
   host.remove()
   removeFakeClipboard()
   document.querySelectorAll('[data-test-outside]').forEach(element => element.remove())
})

// ###########
// # HELPERS #
// ###########

const canvas   = () => host.querySelector<HTMLElement>('[data-scroll-memory="documint-page"]')!
const wrapper  = (blockId: string) => host.querySelector<HTMLElement>(`[data-block-id="${blockId}"]`)!
const gripOf   = (blockId: string) => wrapper(blockId).querySelector<HTMLElement>(':scope > [data-block-grip]')!
const selected = () => Array.from(host.querySelectorAll('.doc-block-selected')).map(element => element.getAttribute('data-block-id'))
const idsOf    = () => stage.tabs[stage.active][0].blocks.map(block => block.id)
const lastToast = () => stage.toasts[stage.toasts.length - 1]

function pointer(type: string, target: Element): void {
   const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0 })
   Object.defineProperty(event, 'isPrimary', { value: true })
   act(() => { target.dispatchEvent(event) })
}

function clickGrip(blockId: string): void {
   const grip = gripOf(blockId)
   pointer('pointerdown', grip)
   pointer('pointerup', grip)
   act(() => { grip.click() })
}

function press(target: Element, key: string, init: KeyboardEventInit = {}): KeyboardEvent {
   const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })
   act(() => { target.dispatchEvent(event) })
   return event
}

const ctrl = (key: string, init: KeyboardEventInit = {}): KeyboardEvent => press(canvas(), key, { ctrlKey: true, ...init })

async function settle(): Promise<void> {
   await act(async () => {
      for (let turn = 0; turn < 6; turn++) await new Promise(resolve => setTimeout(resolve, 2))
   })
}

function outsideElement(className: string): HTMLElement {
   const element = document.createElement('div')
   element.setAttribute('data-test-outside', '')
   element.className = className
   document.body.appendChild(element)
   return element
}

function selectTextOf(element: Element): void {
   const range = document.createRange()
   range.selectNodeContents(element)
   const selection = window.getSelection()!
   selection.removeAllRanges()
   selection.addRange(range)
}

// #########
// # TESTS #
// #########

describe('copy', () => {
   it('copies the selected block, prevents the default and leaves the document alone', async () => {
      mount()
      clickGrip('para')
      const event = ctrl('c')
      await settle()
      expect(event.defaultPrevented).toBe(true)
      expect(lastToast().message).toBe('Block copied')
      expect(clipboard.items).toHaveLength(1)
      expect(stage.history).toHaveLength(0)
      expect(selected()).toEqual(['para'])
   })

   it('reads the key by its place on a layout without Latin letters', async () => {
      mount()
      clickGrip('para')
      const event = ctrl('с', { code: 'KeyC' })
      await settle()
      expect(event.defaultPrevented).toBe(true)
      expect(clipboard.items).toHaveLength(1)
   })

   it('does nothing with no block selected', async () => {
      mount()
      const event = ctrl('c')
      await settle()
      expect(event.defaultPrevented).toBe(false)
      expect(clipboard.items).toHaveLength(0)
   })

   it('does not repeat on a held key, nor take Shift or Alt variants', async () => {
      mount()
      clickGrip('para')
      for (const init of [{ repeat: true }, { shiftKey: true }, { altKey: true }]) {
         const event = ctrl('c', init)
         expect(event.defaultPrevented).toBe(false)
      }
      await settle()
      expect(clipboard.items).toHaveLength(0)
   })

   it('stands down while a text range is selected, so the user gets the text', async () => {
      mount()
      clickGrip('para')
      selectTextOf(wrapper('last'))
      const event = ctrl('c')
      await settle()
      expect(event.defaultPrevented).toBe(false)
      expect(clipboard.items).toHaveLength(0)
   })

   it('still copies a block whose selection holds only a caret', async () => {
      mount()
      clickGrip('para')
      const range = document.createRange()
      range.setStart(wrapper('last'), 0)
      range.collapse(true)
      window.getSelection()!.addRange(range)
      const event = ctrl('c')
      await settle()
      expect(event.defaultPrevented).toBe(true)
   })

   it('copies a column block and a container', async () => {
      mount()
      clickGrip('boxP')
      ctrl('c')
      await settle()
      expect(clipboard.items).toHaveLength(1)
      clickGrip('box')
      ctrl('c')
      await settle()
      expect(lastToast().message).toBe('Block copied')
   })
})

describe('cut', () => {
   it('removes the block as one undo step and selects the block that followed it', async () => {
      mount()
      clickGrip('para')
      const event = ctrl('x')
      await settle()
      expect(event.defaultPrevented).toBe(true)
      expect(idsOf()).not.toContain('para')
      expect(stage.history).toHaveLength(1)
      expect(lastToast().message).toBe('Block cut')
      expect(selected()).toEqual(['list'])
   })

   it('selects the previous block when the last one is cut', async () => {
      mount()
      clickGrip('last')
      ctrl('x')
      await settle()
      expect(selected()).toEqual(['box'])
   })

   it('clears the selection when the only block is cut', async () => {
      stage.tabs.a = [{ id: 'section', title: 'Section', collapsed: false, blocks: [BLOCKS[0]] }]
      mount()
      clickGrip('para')
      ctrl('x')
      await settle()
      expect(selected()).toEqual([])
   })

   it('selects the next block of the column when a column block is cut', async () => {
      stage.tabs.a = [{
         id: 'section', title: 'Section', collapsed: false,
         blocks: [{
            id: 'box', type: 'container', ratio: 0.5,
            left: [{ id: 'one', type: 'p', richText: [{ text: 'One' }] }, { id: 'two', type: 'p', richText: [{ text: 'Two' }] }],
            right: [],
         }],
      }]
      mount()
      clickGrip('one')
      ctrl('x')
      await settle()
      expect(selected()).toEqual(['two'])
   })

   it('cut, then paste, is two undo steps', async () => {
      mount()
      clickGrip('para')
      ctrl('x')
      await settle()
      ctrl('v')
      await settle()
      expect(stage.history).toHaveLength(2)
      const ids = idsOf()
      expect([ids[0], ids[2]]).toEqual(['list', 'table'])
      expect(ids[1]).not.toBe('para')
   })

   it('is refused in a recovery copy without selecting anything', async () => {
      stage.readOnly.add('a')
      mount()
      expect(selected()).toEqual([])
      const event = ctrl('x')
      await settle()
      expect(event.defaultPrevented).toBe(false)
      expect(stage.history).toHaveLength(0)
   })

   it('leaves the block where it is when the write is refused', async () => {
      clipboard.failWrite = true
      mount()
      clickGrip('para')
      ctrl('x')
      await settle()
      expect(idsOf()).toContain('para')
      expect(lastToast().type).toBe('error')
      expect(selected()).toEqual(['para'])
   })
})

describe('paste', () => {
   it('lands after the selected block and selects the first pasted block', async () => {
      mount()
      clickGrip('para')
      ctrl('c')
      await settle()
      clickGrip('list')
      const event = ctrl('v')
      await settle()
      expect(event.defaultPrevented).toBe(true)
      const ids = idsOf()
      expect(ids.slice(0, 2)).toEqual(['para', 'list'])
      expect(ids).toHaveLength(BLOCKS.length + 1)
      const pastedId = ids[2]
      expect(pastedId).not.toBe('table')
      expect(selected()).toEqual([pastedId])
      expect(lastToast().message).toBe('Block pasted')
   })

   it('a second paste lands after the first pasted block', async () => {
      mount()
      clickGrip('para')
      ctrl('c')
      await settle()
      ctrl('v')
      await settle()
      const first = idsOf()[1]
      ctrl('v')
      await settle()
      const ids = idsOf()
      expect(ids).toHaveLength(BLOCKS.length + 2)
      expect(ids[1]).toBe(first)
      expect(selected()).toEqual([ids[2]])
   })

   it('says so when the clipboard holds nothing of the app', async () => {
      mount()
      clickGrip('para')
      clipboard.copyElsewhere('plain words')
      ctrl('v')
      await settle()
      expect(stage.history).toHaveLength(0)
      expect(selected()).toEqual(['para'])
   })

   it('is refused in preview, where nothing is selected', async () => {
      stage.preview = true
      mount()
      const event = ctrl('v')
      await settle()
      expect(event.defaultPrevented).toBe(false)
      expect(stage.history).toHaveLength(0)
   })

   it('does nothing when the tab switches during the read', async () => {
      mount()
      clickGrip('para')
      ctrl('c')
      await settle()
      clickGrip('list')
      ctrl('v')
      stage.active = 'b'
      stage.rerender()
      await settle()
      expect(stage.tabs.a[0].blocks).toHaveLength(BLOCKS.length)
      expect(stage.tabs.b[0].blocks).toHaveLength(1)
      expect(stage.history).toHaveLength(0)
      expect(selected()).toEqual([])
   })
})

describe('standing down', () => {
   it('never takes a key aimed at a field or a control inside a block', () => {
      mount()
      clickGrip('para')
      const targets: Array<[string, Element | null]> = [
         ['paragraph', wrapper('para').querySelector('[contenteditable="true"]')],
         ['list item', wrapper('list').querySelector('[contenteditable="true"]')],
         ['table cell', wrapper('table').querySelector('[contenteditable="true"], td, th')],
         ['code', wrapper('code').querySelector('textarea, [contenteditable], pre, code') ?? wrapper('code')],
         ['math', wrapper('math').firstElementChild],
         ['callout', wrapper('callout').querySelector('[contenteditable="true"]')],
         ['graph grid', wrapper('graph').querySelector('svg, table, button') ?? wrapper('graph')],
         ['diagram label', wrapper('diagram').querySelector('svg, text, button') ?? wrapper('diagram')],
         ['column block', wrapper('boxP').querySelector('[contenteditable="true"]')],
      ]
      for (const [name, element] of targets) {
         expect(element, name).not.toBeNull()
         for (const key of ['c', 'x', 'v']) {
            const event = press(element!, key, { ctrlKey: true })
            expect(event.defaultPrevented, `${name} ${key}`).toBe(false)
         }
      }
      expect(clipboard.items).toHaveLength(0)
      expect(stage.history).toHaveLength(0)
   })

   it('never takes a key aimed at the title or a meta field', () => {
      mount()
      clickGrip('para')
      const fields = Array.from(host.querySelectorAll('[contenteditable="true"]')).filter(element => !element.closest('[data-block-id]'))
      expect(fields.length).toBeGreaterThan(1)
      for (const field of fields) {
         for (const key of ['c', 'x', 'v']) expect(press(field, key, { ctrlKey: true }).defaultPrevented).toBe(false)
      }
      expect(clipboard.items).toHaveLength(0)
   })

   it('never takes a key from a block editor window rendered through the canvas tree', () => {
      mount()
      clickGrip('para')
      const outside = outsideElement('paw-window')
      for (const key of ['c', 'x', 'v']) expect(press(outside, key, { ctrlKey: true }).defaultPrevented).toBe(false)
   })

   it.each(['z-[9999]', 'z-[10000]', 'z-[10001]'])('stands down with an overlay on layer %s open', async layer => {
      mount()
      clickGrip('para')
      outsideElement(layer)
      for (const key of ['c', 'x', 'v']) expect(ctrl(key).defaultPrevented).toBe(false)
      await settle()
      expect(clipboard.items).toHaveLength(0)
      expect(stage.history).toHaveLength(0)
   })

   it('stands down with a modal open, and a toast layer does not count', async () => {
      mount()
      clickGrip('para')
      const modal = outsideElement('')
      modal.setAttribute('aria-modal', 'true')
      expect(ctrl('c').defaultPrevented).toBe(false)
      modal.remove()
      outsideElement('z-[9999] pointer-events-none')
      expect(ctrl('c').defaultPrevented).toBe(true)
      await settle()
      expect(clipboard.items).toHaveLength(1)
   })

   it('stands down during a block drag', async () => {
      mount()
      clickGrip('para')
      const grip = gripOf('list')
      const start = new MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, clientX: 10, clientY: 10 })
      Object.defineProperty(start, 'isPrimary', { value: true })
      act(() => { grip.dispatchEvent(start) })
      const move = new MouseEvent('pointermove', { bubbles: true, cancelable: true, clientX: 10, clientY: 40 })
      Object.defineProperty(move, 'isPrimary', { value: true })
      act(() => { document.body.dispatchEvent(move) })
      expect(ctrl('c').defaultPrevented).toBe(false)
      await settle()
      expect(clipboard.items).toHaveLength(0)
   })
})

describe('the document', () => {
   it('serializes and exports identically after a selection and a Ctrl+C', async () => {
      mount()
      const mintOf = () => serializeStandaloneMint({ kind: 'documint', sections: stage.tabs.a, meta: META, docTheme: 'light', docAccent: '#2dcea8' })
      const htmlOf = () => generateExportHTML(META, stage.tabs.a, { theme: 'light', accent: '#2dcea8' })
      const mintBefore = mintOf()
      const htmlBefore = htmlOf()
      const before = stage.tabs.a
      clickGrip('table')
      ctrl('c')
      await settle()
      expect(stage.tabs.a).toBe(before)
      expect(mintOf()).toBe(mintBefore)
      expect(htmlOf()).toBe(htmlBefore)
   })
})
