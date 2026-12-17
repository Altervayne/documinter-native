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
import { readOnlyTitle } from '../../lib/blockClipboard/menuState'
import type { Block, DocMeta, Section } from '../../types'

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

// Selection in a read-only canvas (preview, recovery copy): a plain click selects a block, Copy works, Cut and Paste
// say why they refuse, the arrows and Escape move the selection, Delete and Enter do nothing.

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
   Element.prototype.scrollIntoView = () => {}
   clipboard = installFakeClipboard()
   host = document.createElement('div')
   document.body.appendChild(host)
   root = createRoot(host)
   stage = {
      tabs: { a: sectionsOfA(), b: sectionsOfB() }, active: 'a', preview: true, readOnly: new Set(),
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
const selected = () => Array.from(host.querySelectorAll('.doc-block-selected')).map(element => element.getAttribute('data-block-id'))
const lastToast = () => stage.toasts[stage.toasts.length - 1]

function pointer(type: string, target: Element): void {
   const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0 })
   Object.defineProperty(event, 'isPrimary', { value: true })
   act(() => { target.dispatchEvent(event) })
}

function clickBlock(target: Element): void {
   pointer('pointerdown', target)
   pointer('pointerup', target)
   act(() => { (target as HTMLElement).click() })
}

const textOf = (blockId: string) => wrapper(blockId).querySelector('p, [data-rich-editable], .doc-p') ?? wrapper(blockId)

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

const documentJson = () => JSON.stringify(stage.tabs[stage.active])

describe('selecting by a click in a read-only canvas', () => {
   it('selects the clicked block, with the same look and no grip', () => {
      mount()
      clickBlock(wrapper('para'))
      expect(selected()).toEqual(['para'])
      expect(host.querySelector('[data-block-grip]')).toBeNull()
   })

   it('selects the innermost block of a column', () => {
      mount()
      clickBlock(wrapper('boxP'))
      expect(selected()).toEqual(['boxP'])
   })

   it('selects in a recovery copy too', () => {
      stage.preview = false
      stage.readOnly.add('a')
      mount()
      clickBlock(wrapper('list'))
      expect(selected()).toEqual(['list'])
   })

   it('moves the selection to another block, and clears it on the empty canvas', () => {
      mount()
      clickBlock(wrapper('para'))
      clickBlock(wrapper('last'))
      expect(selected()).toEqual(['last'])
      clickBlock(canvas())
      expect(selected()).toEqual([])
   })

   it('ignores a click that ends a text drag', () => {
      mount()
      selectTextOf(wrapper('para'))
      clickBlock(wrapper('para'))
      expect(selected()).toEqual([])
   })

   it('leaves a link or a control to its own behaviour', () => {
      mount()
      const link = document.createElement('a')
      link.href = '#anchor'
      link.textContent = 'link'
      wrapper('para').appendChild(link)
      clickBlock(link)
      expect(selected()).toEqual([])
   })

   it('drops the selection when the tab switches', () => {
      mount()
      clickBlock(wrapper('para'))
      stage.active = 'b'
      act(() => stage.rerender())
      expect(selected()).toEqual([])
   })
})

describe('the keys in a read-only canvas', () => {
   it('Ctrl+C copies the block and leaves the document unchanged', async () => {
      mount()
      const before = documentJson()
      clickBlock(wrapper('para'))
      const event = ctrl('c')
      await settle()
      expect(event.defaultPrevented).toBe(true)
      expect(lastToast().message).toBe('Block copied')
      expect(clipboard.items).toHaveLength(1)
      expect(documentJson()).toBe(before)
      expect(stage.history).toHaveLength(0)
      expect(selected()).toEqual(['para'])
   })

   it('Ctrl+C with a text range selected leaves the copy to the text', async () => {
      mount()
      clickBlock(wrapper('para'))
      selectTextOf(textOf('para'))
      const event = ctrl('c')
      await settle()
      expect(event.defaultPrevented).toBe(false)
      expect(clipboard.items).toHaveLength(0)
   })

   it('Ctrl+X and Ctrl+V say why they refuse and change nothing', async () => {
      mount()
      const before = documentJson()
      clickBlock(wrapper('para'))
      ctrl('x')
      await settle()
      expect(lastToast().message).toBe(readOnlyTitle('preview', translations.en as T, 'cut'))
      ctrl('v')
      await settle()
      expect(lastToast().message).toBe(readOnlyTitle('preview', translations.en as T, 'paste'))
      expect(documentJson()).toBe(before)
      expect(stage.history).toHaveLength(0)
      expect(selected()).toEqual(['para'])
   })

   it('names a recovery copy in the refusal', async () => {
      stage.preview = false
      stage.readOnly.add('a')
      mount()
      clickBlock(wrapper('para'))
      ctrl('x')
      await settle()
      expect(lastToast().message).toBe(readOnlyTitle('recoveryCopy', translations.en as T, 'cut'))
   })

   it('the arrows move the selection', () => {
      mount()
      clickBlock(wrapper('list'))
      press(canvas(), 'ArrowDown')
      expect(selected()).toEqual(['table'])
      press(canvas(), 'ArrowUp')
      press(canvas(), 'ArrowUp')
      expect(selected()).toEqual(['para'])
   })

   it('Delete and Enter do nothing', () => {
      mount()
      const before = documentJson()
      clickBlock(wrapper('para'))
      const remove = press(canvas(), 'Delete')
      const edit   = press(canvas(), 'Enter')
      expect(remove.defaultPrevented).toBe(false)
      expect(edit.defaultPrevented).toBe(false)
      expect(documentJson()).toBe(before)
      expect(selected()).toEqual(['para'])
   })

   it('Escape clears the selection', () => {
      mount()
      clickBlock(wrapper('para'))
      press(canvas(), 'Escape')
      expect(selected()).toEqual([])
   })

   it('stands down with a menu open', async () => {
      mount()
      clickBlock(wrapper('para'))
      outsideElement('z-[9999]')
      const event = ctrl('c')
      await settle()
      expect(event.defaultPrevented).toBe(false)
      expect(clipboard.items).toHaveLength(0)
   })
})
