// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement, useEffect, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { DocumintBlocksPanel } from './index'
import { WysiwygArea } from '../WysiwygArea'
import { LangProvider } from '../../contexts/LangContext'
import { DocumintCanvasBridgeProvider } from '../../contexts/DocumintCanvasBridge'
import { DocumentMutationsContext, type DocumentMutations } from '../../contexts/DocumentMutationsContext'
import { mkBlock } from '../../lib/document'
import { withNewBlock, type NewBlockPlace } from '../../lib/documintCatalog/clickPlace'
import { translations } from '../../lib/i18n'
import type { Block, BlockType, DocMeta, Section } from '../../types'

// A Documint catalog card dragged onto the canvas, the canvas laid out by hand: the line between blocks and the drop
// there, a column, the end of a section and of a column, the refused Two columns card, Escape, a release off the
// sheets, the click a release fires, and a read-only tab.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const META: DocMeta = { title: 'Drag sample', fields: [] }

const BLOCKS: Block[] = [
   { id: 'para', type: 'p', richText: [{ text: 'First paragraph' }] },
   { id: 'list', type: 'list', items: [{ id: 'item', richText: [{ text: 'An item' }], children: [] }] },
   {
      id: 'box', type: 'container', ratio: 0.5,
      left:  [{ id: 'boxP', type: 'p', richText: [{ text: 'In the column' }] }],
      right: [{ id: 'boxR', type: 'p', richText: [{ text: 'Right column' }] }],
   },
   { id: 'last', type: 'p', richText: [{ text: 'Last paragraph' }] },
]

const SECTIONS: Section[] = [{ id: 'section', title: 'Section', collapsed: false, blocks: BLOCKS }]

// The canvas as drawn: [left, top, right, bottom] per marker. The section spans 100-700 across and 60-600 down.
const BOXES: Record<string, [number, number, number, number]> = {
   'host':           [0, 0, 800, 1000],
   'section':        [100, 60, 700, 600],
   'para':           [100, 100, 700, 140],
   'list':           [100, 160, 700, 200],
   'box':            [100, 220, 700, 420],
   'column:left':    [100, 220, 390, 420],
   'column:right':   [410, 220, 700, 420],
   'boxP':           [100, 250, 390, 290],
   'boxR':           [410, 250, 700, 290],
   'end:box:left':   [100, 380, 390, 400],
   'end:box:right':  [410, 380, 700, 400],
   'last':           [100, 440, 700, 480],
   'end:section':    [100, 520, 700, 560],
}

function boxKey(element: Element): string | null {
   if (element.getAttribute('data-scroll-memory') === 'documint-page') return 'host'
   const dropEnd = element.getAttribute('data-drop-end')
   if (dropEnd !== null) return dropEnd
   const side = element.getAttribute('data-column-side')
   if (side !== null) return `column:${side}`
   return element.getAttribute('data-block-id') ?? element.getAttribute('data-section-id')
}

const realRect = Element.prototype.getBoundingClientRect

let host: HTMLDivElement
let root: Root
let latestSections: Section[] = SECTIONS
let inserts: Array<{ place: NewBlockPlace; type: BlockType; id: string }> = []

function Harness({ first, readOnly }: { first: Section[]; readOnly: boolean }) {
   const [sections, setSections] = useState(first)
   useEffect(() => { latestSections = sections }, [sections])
   const insertNewBlock = (place: NewBlockPlace, type: BlockType): string => {
      const block = mkBlock(type, translations.en)
      inserts.push({ place, type, id: block.id })
      setSections(current => withNewBlock(current, place, block, 'Section'))
      return block.id
   }
   const mutations = new Proxy({} as DocumentMutations, {
      get: (_target, key) => {
         if (key === 'insertNewBlock') return insertNewBlock
         if (key === 'containerMutations') return new Proxy({}, { get: () => () => {} })
         return () => {}
      },
   })
   return createElement(DocumintCanvasBridgeProvider, null,
      createElement(DocumentMutationsContext.Provider, { value: mutations },
         createElement(WysiwygArea, {
            meta: META, sections, docTheme: 'light', docAccent: '#2dcea8', activeTabKey: 'tab-a', readOnly,
            onUpdateMeta: () => {}, onFormatChange: () => {},
         }),
         createElement(DocumintBlocksPanel, { readOnly: readOnly ? 'preview' : null })))
}

function mount(readOnly = false): void {
   act(() => root.render(createElement(LangProvider, { lang: 'en', setLang: () => {}, children: createElement(Harness, { first: SECTIONS, readOnly }) })))
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   localStorage.clear()
   Element.prototype.scrollIntoView = vi.fn()
   Element.prototype.getBoundingClientRect = function (this: Element) {
      const key = boxKey(this)
      const box = key === null ? undefined : BOXES[key]
      if (box === undefined) return realRect.call(this)
      const [left, top, right, bottom] = box
      return { left, top, right, bottom, width: right - left, height: bottom - top, x: left, y: top, toJSON: () => ({}) } as DOMRect
   }
   host = document.createElement('div')
   document.body.appendChild(host)
   root = createRoot(host)
   inserts = []
})

afterEach(() => {
   act(() => root.unmount())
   host.remove()
   Element.prototype.getBoundingClientRect = realRect
   localStorage.clear()
})

// ###########
// # HELPERS #
// ###########

const endRow   = (lineKey: string) => host.querySelector<HTMLElement>(`[data-drop-end="${lineKey}"]`)!
const selected = () => Array.from(host.querySelectorAll('.doc-block-selected')).map(element => element.getAttribute('data-block-id'))
const puck     = () => document.body.querySelector<HTMLElement>('[data-drag-puck]')
const topIds   = () => latestSections[0].blocks.map(block => block.id)
const leftIds  = () => (latestSections[0].blocks.find(block => block.id === 'box')?.left ?? []).map(block => block.id)

/** The blocks and list ends whose insertion line shows. */
function litLines(): string[] {
   return Array.from(host.querySelectorAll('div[class~="h-0.5"][class~="opacity-70"]')).map(line => {
      const owner = line.parentElement!
      return owner.getAttribute('data-block-id') ?? owner.getAttribute('data-drop-end') ?? '?'
   })
}

function card(name: string): HTMLButtonElement {
   const found = Array.from(host.querySelectorAll<HTMLButtonElement>('[data-catalog] .grid > button'))
      .find(button => button.querySelector('span.font-semibold')?.textContent === name)
   if (found === undefined) throw new Error(`no ${name} card`)
   return found
}

function press(name: string): void {
   act(() => { card(name).dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 900, clientY: 50 })) })
}

function move(clientX: number, clientY: number): void {
   act(() => { window.dispatchEvent(new MouseEvent('pointermove', { clientX, clientY })) })
}

async function release(clientX: number, clientY: number): Promise<void> {
   act(() => { window.dispatchEvent(new MouseEvent('pointerup', { clientX, clientY })) })
   await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
}

/** Presses a card and carries it to the point, past the activation distance. */
function dragTo(name: string, clientX: number, clientY: number): void {
   press(name)
   move(860, 50)
   move(clientX, clientY)
}

// #########
// # TESTS #
// #########

describe('a Documint catalog card dragged onto the canvas', () => {
   it('lights the line on the block under the pointer and inserts there, selected', async () => {
      mount()
      dragTo('Chart', 300, 165)
      expect(litLines()).toEqual(['list'])
      expect(card('Chart').className).toContain('border-dashed')
      expect(puck()?.textContent).toBe('Chart')
      await release(300, 165)

      expect(inserts).toHaveLength(1)
      expect(inserts[0].place).toEqual({ kind: 'list', loc: { kind: 'section', sectionId: 'section' }, beforeBlockId: 'list' })
      expect(topIds()).toEqual(['para', inserts[0].id, 'list', 'box', 'last'])
      expect(selected()).toEqual([inserts[0].id])
      expect(litLines()).toEqual([])
      expect(puck()).toBeNull()
   })

   it('moves the line as the pointer moves, one block at a time', () => {
      mount()
      dragTo('Chart', 300, 105)
      expect(litLines()).toEqual(['para'])
      move(300, 445)
      expect(litLines()).toEqual(['last'])
   })

   it('lands in a container column', async () => {
      mount()
      dragTo('Divider', 200, 255)
      expect(litLines()).toEqual(['boxP'])
      await release(200, 255)
      expect(leftIds()).toEqual([inserts[0].id, 'boxP'])
      expect(topIds()).toEqual(['para', 'list', 'box', 'last'])
   })

   it('lands at the end of a section and of a column, the line on their Add block row', async () => {
      mount()
      dragTo('Paragraph', 300, 530)
      expect(litLines()).toEqual(['end:section'])
      expect(endRow('end:section').querySelector('div[class~="h-0.5"]')).not.toBeNull()
      await release(300, 530)
      expect(topIds()).toEqual(['para', 'list', 'box', 'last', inserts[0].id])

      dragTo('Paragraph', 200, 385)
      expect(litLines()).toEqual(['end:box:left'])
      await release(200, 385)
      expect(leftIds()).toEqual(['boxP', inserts[1].id])
   })

   it('refuses a Two columns card over a column and inserts nothing there', async () => {
      mount()
      dragTo('Two columns', 200, 255)
      expect(litLines()).toEqual([])
      expect(puck()?.getAttribute('data-tone')).toBe('refused')
      expect(puck()?.textContent).toBe('Two columnsContainers do not nest')
      await release(200, 255)
      expect(inserts).toEqual([])
      expect(latestSections).toEqual(SECTIONS)
   })

   it('takes a Two columns card in the section around the columns', async () => {
      mount()
      dragTo('Two columns', 300, 445)
      expect(puck()?.getAttribute('data-tone')).toBe('accent')
      await release(300, 445)
      expect(topIds()).toEqual(['para', 'list', 'box', inserts[0].id, 'last'])
   })

   it('cancels on Escape: the line goes, and the release inserts nothing', async () => {
      mount()
      dragTo('Chart', 300, 165)
      act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })) })
      expect(litLines()).toEqual([])
      expect(puck()).toBeNull()
      await release(300, 165)
      expect(inserts).toEqual([])
   })

   it('inserts nothing when released off the sheets', async () => {
      mount()
      dragTo('Chart', 40, 165)
      expect(litLines()).toEqual([])
      await release(40, 165)
      expect(inserts).toEqual([])
      expect(latestSections).toEqual(SECTIONS)
   })

   it('does not insert again on the click its release fires on the card', async () => {
      mount()
      dragTo('Chart', 300, 165)
      act(() => { window.dispatchEvent(new MouseEvent('pointerup', { clientX: 300, clientY: 165 })) })
      act(() => { card('Chart').click() })
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
      expect(inserts.map(insert => insert.type)).toEqual(['graph'])
      // The next click is a click again.
      act(() => { card('Chart').click() })
      expect(inserts.map(insert => insert.type)).toEqual(['graph', 'graph'])
   })

   it('stays a click under the activation distance', async () => {
      mount()
      press('Chart')
      move(898, 52)
      expect(puck()).toBeNull()
      await release(898, 52)
      expect(inserts).toEqual([])
   })

   it('has no drag on a read-only tab', async () => {
      mount(true)
      dragTo('Chart', 300, 165)
      expect(puck()).toBeNull()
      expect(litLines()).toEqual([])
      await release(300, 165)
      expect(inserts).toEqual([])
   })
})
