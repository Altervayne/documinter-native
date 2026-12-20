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

// A click on a Documint catalog card, the canvas and the panel side by side: each anchor of the click order, the
// container and Two columns cases, the empty document, the new block selected and not focused, stacked clicks, the
// selection kept through the panel, and a read-only tab.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const META: DocMeta = { title: 'Catalog sample', fields: [] }

const BLOCKS: Block[] = [
   { id: 'para', type: 'p', richText: [{ text: 'First paragraph' }] },
   { id: 'list', type: 'list', items: [{ id: 'item', richText: [{ text: 'An item' }], children: [] }] },
   { id: 'table', type: 'table', richHeaders: [[{ text: 'Name' }], [{ text: 'Value' }]], richRows: [[[{ text: 'Width' }], [{ text: '12' }]]] },
   {
      id: 'box', type: 'container', ratio: 0.5,
      left:  [{ id: 'boxP', type: 'p', richText: [{ text: 'In the column' }] }],
      right: [{ id: 'boxR', type: 'p', richText: [{ text: 'Right column' }] }],
   },
   { id: 'last', type: 'p', richText: [{ text: 'Last paragraph' }] },
]

const SECTIONS: Section[] = [{ id: 'section', title: 'Section', collapsed: false, blocks: BLOCKS }]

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

function mount(first: Section[] = SECTIONS, readOnly = false): void {
   act(() => root.render(createElement(LangProvider, { lang: 'en', setLang: () => {}, children: createElement(Harness, { first, readOnly }) })))
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   localStorage.clear()
   Element.prototype.scrollIntoView = vi.fn()
   host = document.createElement('div')
   document.body.appendChild(host)
   root = createRoot(host)
   inserts = []
})

afterEach(() => {
   act(() => root.unmount())
   host.remove()
   localStorage.clear()
})

// ###########
// # HELPERS #
// ###########

const canvas   = () => host.querySelector<HTMLElement>('[data-scroll-memory="documint-page"]')!
const wrapper  = (blockId: string) => host.querySelector<HTMLElement>(`[data-block-id="${blockId}"]`)!
const gripOf   = (blockId: string) => wrapper(blockId).querySelector<HTMLElement>(':scope > [data-block-grip]')!
const fieldOf  = (blockId: string) => wrapper(blockId).querySelector<HTMLElement>('[contenteditable="true"]')!
const selected = () => Array.from(host.querySelectorAll('.doc-block-selected')).map(element => element.getAttribute('data-block-id'))
const topIds   = () => latestSections[0].blocks.map(block => block.id)

function card(name: string): HTMLButtonElement {
   const found = Array.from(host.querySelectorAll<HTMLButtonElement>('[data-catalog] .grid > button'))
      .find(button => button.querySelector('span.font-semibold')?.textContent === name)
   if (found === undefined) throw new Error(`no ${name} card`)
   return found
}

/** Presses and clicks a card as a mouse does: the press is prevented, so the focus stays where it was. */
async function clickCard(name: string): Promise<MouseEvent> {
   const target = card(name)
   const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 })
   act(() => { target.dispatchEvent(press) })
   act(() => { target.click() })
   await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
   return press
}

function selectWithGrip(blockId: string): void {
   act(() => { gripOf(blockId).click() })
}

function focusField(field: HTMLElement): void {
   act(() => { field.focus() })
}

const lastInsertedId = () => inserts[inserts.length - 1].id

// #########
// # TESTS #
// #########

describe('a click on a Documint catalog card', () => {
   it('keeps the focus off the card and says a click inserts and a drag places', async () => {
      mount()
      expect(card('Callout').title).toBe('Callout: Note, info, warning. Click to insert or drag onto the page.')
      const press = await clickCard('Callout')
      expect(press.defaultPrevented).toBe(true)
   })

   it('inserts after the selected block and selects the new block without focusing into it', async () => {
      mount()
      selectWithGrip('table')
      await clickCard('Callout')
      const id = lastInsertedId()
      expect(topIds()).toEqual(['para', 'list', 'table', id, 'box', 'last'])
      expect(selected()).toEqual([id])
      expect(document.activeElement).toBe(canvas())
      expect(card('Callout').className).toContain('border-accent-fill/70')
   })

   it('lets Enter put the caret into the new block', async () => {
      mount()
      selectWithGrip('para')
      await clickCard('Paragraph')
      const id = lastInsertedId()
      act(() => { canvas().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })) })
      expect(document.activeElement).toBe(fieldOf(id))
   })

   it('stacks a second click after the first block', async () => {
      mount()
      selectWithGrip('para')
      await clickCard('Quote')
      const first = lastInsertedId()
      await clickCard('Divider')
      const second = lastInsertedId()
      expect(topIds()).toEqual(['para', first, second, 'list', 'table', 'box', 'last'])
      expect(selected()).toEqual([second])
   })

   it('inserts after the paragraph holding the caret', async () => {
      mount()
      focusField(fieldOf('para'))
      await clickCard('Quote')
      const id = lastInsertedId()
      expect(topIds()).toEqual(['para', id, 'list', 'table', 'box', 'last'])
      expect(selected()).toEqual([id])
      expect(document.activeElement).toBe(canvas())
   })

   it('inserts after the list whose item holds the caret', async () => {
      mount()
      focusField(fieldOf('list'))
      await clickCard('Paragraph')
      expect(topIds()).toEqual(['para', 'list', lastInsertedId(), 'table', 'box', 'last'])
   })

   it('inserts after the table whose cell holds the caret', async () => {
      mount()
      focusField(fieldOf('table'))
      await clickCard('Paragraph')
      expect(topIds()).toEqual(['para', 'list', 'table', lastInsertedId(), 'box', 'last'])
   })

   it('inserts in the column whose block holds the caret', async () => {
      mount()
      focusField(fieldOf('boxP'))
      await clickCard('Paragraph')
      const id = lastInsertedId()
      expect(latestSections[0].blocks[3].left?.map(block => block.id)).toEqual(['boxP', id])
      expect(selected()).toEqual([id])
   })

   it('puts a Two columns card after the container when a column block is selected', async () => {
      mount()
      selectWithGrip('boxR')
      await clickCard('Two columns')
      const id = lastInsertedId()
      expect(topIds()).toEqual(['para', 'list', 'table', 'box', id, 'last'])
      expect(latestSections[0].blocks[3].right?.map(block => block.id)).toEqual(['boxR'])
   })

   it('inserts after a selected container at section level', async () => {
      mount()
      selectWithGrip('box')
      await clickCard('Paragraph')
      expect(topIds()).toEqual(['para', 'list', 'table', 'box', lastInsertedId(), 'last'])
   })

   it('inserts after the last block in view with nothing selected and no caret', async () => {
      mount()
      await clickCard('Chart')
      expect(topIds()).toEqual(['para', 'list', 'table', 'box', 'last', lastInsertedId()])
   })

   it('inserts the first block of an empty section', async () => {
      mount([{ id: 'only', title: 'Overview', collapsed: false, blocks: [] }])
      await clickCard('Paragraph')
      const id = lastInsertedId()
      expect(topIds()).toEqual([id])
      expect(selected()).toEqual([id])
   })

   it('creates a first section holding the block in a document with none', async () => {
      mount([])
      await clickCard('Paragraph')
      expect(latestSections).toHaveLength(1)
      expect(topIds()).toEqual([lastInsertedId()])
      expect(inserts).toHaveLength(1)
   })

   it('keeps the selection when the search takes the focus', async () => {
      mount()
      selectWithGrip('list')
      const search = host.querySelector<HTMLInputElement>('[data-catalog] input')!
      act(() => { search.focus() })
      expect(selected()).toEqual(['list'])
      act(() => { card('Paragraph').click() })
      expect(topIds()).toEqual(['para', 'list', lastInsertedId(), 'table', 'box', 'last'])
   })

   it('does nothing on a read-only tab', async () => {
      mount(SECTIONS, true)
      await clickCard('Paragraph')
      expect(inserts).toHaveLength(0)
      expect(latestSections).toBe(SECTIONS)
   })
})
