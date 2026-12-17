// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement, useEffect, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { WysiwygArea } from './index'
import { LangProvider } from '../../contexts/LangContext'
import { DocumentMutationsContext, type DocumentMutations } from '../../contexts/DocumentMutationsContext'
import { generateExportHTML } from '../../lib/export'
import { serializeStandaloneMint } from '../../lib/filesystem/mintFile'
import type { Page } from '../../lib/pageModel'
import type { DocFormat } from '../../lib/format'
import type { Block, DocMeta, Section } from '../../types'

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

// The block selection of the Documint canvas: the grip and Escape doors, Escape climbing to the container then
// to none, every rule that clears it, the look on the wrapper and on every fragment of a split paragraph, and the
// document left untouched by a selection.

const META: DocMeta = { title: 'Selection sample', fields: [] }

const BLOCKS: Block[] = [
   { id: 'para', type: 'p', richText: [{ text: 'First paragraph' }] },
   {
      id: 'list', type: 'list',
      items: [{ id: 'item', richText: [{ text: 'An item' }], children: [] }],
   },
   {
      id: 'table', type: 'table',
      richHeaders: [[{ text: 'Name' }], [{ text: 'Value' }]],
      richRows:    [[[{ text: 'Width' }], [{ text: '12' }]]],
   },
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
let commits: Array<{ blockId: string; patch: Partial<Block> }> = []
let paragraphFocusChanges: Array<string | null> = []
let setHarness: (next: Partial<HarnessState>) => void = () => {}

interface HarnessState {
   sections:           Section[]
   activeTabKey:       string
   readOnly:           boolean
   format?:            DocFormat
   pages?:             Page[]
   focusedParagraphId: string | null
}

function patchBlock(sections: Section[], blockId: string, patch: Partial<Block>): Section[] {
   const patchOne = (block: Block): Block => block.id === blockId
      ? { ...block, ...patch }
      : { ...block, ...(block.left ? { left: block.left.map(patchOne) } : {}), ...(block.right ? { right: block.right.map(patchOne) } : {}) }
   return sections.map(section => ({ ...section, blocks: section.blocks.map(patchOne) }))
}

/** Every mutation is inert apart from updateBlock, which merges into the harness sections like commitActiveEdit. */
function mutationsFor(update: (blockId: string, patch: Partial<Block>) => void): DocumentMutations {
   const inert = new Proxy({}, { get: () => () => {} })
   return new Proxy({} as DocumentMutations, {
      get: (_target, key) => {
         if (key === 'updateBlock') return (_sectionId: string, blockId: string, patch: Partial<Block>) => update(blockId, patch)
         if (key === 'containerMutations') return inert
         return () => {}
      },
   })
}

function Harness({ first }: { first: HarnessState }) {
   const [state, setState] = useState<HarnessState>(first)
   useEffect(() => {
      setHarness = next => setState(current => ({ ...current, ...next }))
      latestSections = state.sections
   }, [state.sections])
   const mutations = mutationsFor((blockId, patch) => {
      commits.push({ blockId, patch })
      setState(current => ({ ...current, sections: patchBlock(current.sections, blockId, patch) }))
   })
   return createElement(DocumentMutationsContext.Provider, { value: mutations },
      createElement(WysiwygArea, {
         meta: META, sections: state.sections, docTheme: 'light', docAccent: '#2dcea8',
         activeTabKey: state.activeTabKey, readOnly: state.readOnly, format: state.format, pages: state.pages,
         focusedParagraphId: state.focusedParagraphId,
         onParagraphFocusChange: blockId => { paragraphFocusChanges.push(blockId); setState(current => ({ ...current, focusedParagraphId: blockId })) },
         onUpdateMeta: () => {}, onFormatChange: () => {},
      }))
}

function mount(overrides: Partial<HarnessState> = {}): void {
   const first: HarnessState = { sections: SECTIONS, activeTabKey: 'tab-a', readOnly: false, focusedParagraphId: null, ...overrides }
   const noop = () => {}
   act(() => root.render(createElement(LangProvider, { lang: 'en', setLang: noop, children: createElement(Harness, { first }) })))
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   host = document.createElement('div')
   document.body.appendChild(host)
   root = createRoot(host)
   commits = []
   paragraphFocusChanges = []
})

// dnd-kit swallows every click for 50 ms after a drag ends, so the next test waits it out.
afterEach(async () => {
   await act(async () => { await new Promise(resolve => setTimeout(resolve, 60)) })
   act(() => root.unmount())
   host.remove()
   document.querySelectorAll('[data-test-outside]').forEach(element => element.remove())
})

// ###########
// # HELPERS #
// ###########

const canvas    = () => host.querySelector<HTMLElement>('[data-scroll-memory="documint-page"]')!
const wrappers  = (blockId: string) => Array.from(host.querySelectorAll<HTMLElement>(`[data-block-id="${blockId}"]`))
const wrapper   = (blockId: string) => wrappers(blockId)[0]
const gripOf    = (blockId: string) => wrapper(blockId).querySelector<HTMLElement>(':scope > [data-block-grip]')!
const fieldOf   = (blockId: string) => wrapper(blockId).querySelector<HTMLElement>('[contenteditable="true"]')!
const selected  = () => Array.from(host.querySelectorAll('.doc-block-selected')).map(element => element.getAttribute('data-block-id'))

function pointer(type: string, target: Element, init: MouseEventInit = {}): void {
   const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, ...init })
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

function focusField(field: HTMLElement): void {
   act(() => { field.focus() })
}

/** Drags a grip past the 5 px threshold and drops it where it started. */
function dragGrip(blockId: string, drop = true): void {
   const grip = gripOf(blockId)
   pointer('pointerdown', grip, { clientX: 10, clientY: 10 })
   pointer('pointermove', document.body, { clientX: 10, clientY: 40 })
   if (drop) pointer('pointerup', document.body, { clientX: 10, clientY: 40 })
}

function outsideElement(className = ''): HTMLButtonElement {
   const container = document.createElement('div')
   container.setAttribute('data-test-outside', '')
   container.className = className
   const button = document.createElement('button')
   container.appendChild(button)
   document.body.appendChild(container)
   return button
}

// #########
// # TESTS #
// #########

describe('the grip door', () => {
   it('selects its block on a click and moves focus to the canvas host', () => {
      mount()
      clickGrip('para')
      expect(selected()).toEqual(['para'])
      expect(document.activeElement).toBe(canvas())
   })

   it('keeps the grip visible on the selected block, which wears it on a chip', () => {
      mount()
      expect(gripOf('para').className).toContain('opacity-0')
      clickGrip('para')
      expect(gripOf('para').className).toContain('opacity-100')
      expect(gripOf('para').className).toContain('doc-block-grip')
   })

   it('names what a click and a drag do', () => {
      mount()
      expect(gripOf('para').getAttribute('title')).toBe('Click to select, drag to reorder')
      expect(gripOf('para').getAttribute('aria-label')).toBe('Click to select, drag to reorder')
   })

   it('moves the selection to another block on another grip click', () => {
      mount()
      clickGrip('para')
      clickGrip('table')
      expect(selected()).toEqual(['table'])
   })

   it('selects a column block by its own grip, and the container by its grip', () => {
      mount()
      clickGrip('boxP')
      expect(selected()).toEqual(['boxP'])
      clickGrip('box')
      expect(selected()).toEqual(['box'])
   })

   it('collapses the text selection', () => {
      mount()
      const range = document.createRange()
      range.selectNodeContents(fieldOf('last'))
      window.getSelection()!.addRange(range)
      expect(window.getSelection()!.isCollapsed).toBe(false)
      clickGrip('para')
      expect(window.getSelection()!.isCollapsed).toBe(true)
   })

   it('a drag past the threshold starts a drag and selects nothing', () => {
      mount()
      dragGrip('para', false)
      expect(wrapper('para').style.opacity).toBe('0')
      pointer('pointerup', document.body, { clientX: 10, clientY: 40 })
      act(() => { gripOf('para').click() })
      expect(selected()).toEqual([])
   })

   it('selects again on a click once the drop has settled', async () => {
      mount()
      dragGrip('para')
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 60)) })
      clickGrip('para')
      expect(selected()).toEqual(['para'])
   })

   it('keeps the selection through a drag and its drop', () => {
      mount()
      clickGrip('para')
      dragGrip('para')
      expect(selected()).toEqual(['para'])
   })

   it('never draws the drag ghost selected', () => {
      mount()
      clickGrip('para')
      dragGrip('para', false)
      // The source slot keeps the look and fades with it; the ghost, a second wrapper of the block, carries none.
      expect(wrappers('para')).toHaveLength(2)
      expect(selected()).toEqual(['para'])
      pointer('pointerup', document.body, { clientX: 10, clientY: 40 })
   })
})

describe('the Escape door', () => {
   it('selects the paragraph the caret is in', () => {
      mount()
      focusField(fieldOf('para'))
      const event = press(fieldOf('para'), 'Escape')
      expect(event.defaultPrevented).toBe(true)
      expect(selected()).toEqual(['para'])
      expect(document.activeElement).toBe(canvas())
   })

   it('commits the text typed before Escape exactly once', () => {
      mount()
      const field = fieldOf('para')
      focusField(field)
      act(() => { field.textContent = 'Typed before Escape' })
      press(field, 'Escape')
      expect(commits.filter(commit => commit.blockId === 'para')).toHaveLength(1)
      expect(latestSections[0].blocks[0].richText).toEqual([{ text: 'Typed before Escape' }])
      expect(selected()).toEqual(['para'])
   })

   it('selects the list from one of its items', () => {
      mount()
      focusField(fieldOf('list'))
      press(fieldOf('list'), 'Escape')
      expect(selected()).toEqual(['list'])
   })

   it('selects the table from one of its cells', () => {
      mount()
      focusField(fieldOf('table'))
      press(fieldOf('table'), 'Escape')
      expect(selected()).toEqual(['table'])
   })

   it('selects the column block, not its container', () => {
      mount()
      focusField(fieldOf('boxP'))
      press(fieldOf('boxP'), 'Escape')
      expect(selected()).toEqual(['boxP'])
   })

   it('does nothing when the Escape was already claimed', () => {
      mount()
      const field = fieldOf('para')
      field.addEventListener('keydown', event => event.preventDefault())
      focusField(field)
      press(field, 'Escape')
      expect(selected()).toEqual([])
      expect(document.activeElement).toBe(field)
   })

   it('does nothing with a modifier held', () => {
      mount()
      focusField(fieldOf('para'))
      press(fieldOf('para'), 'Escape', { shiftKey: true })
      expect(selected()).toEqual([])
   })

   it('does nothing from the title, which is no block', () => {
      mount()
      const title = host.querySelector<HTMLElement>('h1[contenteditable]')!
      focusField(title)
      const event = press(title, 'Escape')
      expect(event.defaultPrevented).toBe(false)
      expect(selected()).toEqual([])
   })
})

describe('Escape on the host', () => {
   it('climbs from a column block to its container, then to none', () => {
      mount()
      focusField(fieldOf('boxP'))
      press(fieldOf('boxP'), 'Escape')
      press(canvas(), 'Escape')
      expect(selected()).toEqual(['box'])
      press(canvas(), 'Escape')
      expect(selected()).toEqual([])
   })

   it('clears a top-level block at once', () => {
      mount()
      clickGrip('para')
      const event = press(canvas(), 'Escape')
      expect(event.defaultPrevented).toBe(true)
      expect(selected()).toEqual([])
   })

   it('leaves Escape alone with nothing selected', () => {
      mount()
      act(() => { canvas().focus() })
      expect(press(canvas(), 'Escape').defaultPrevented).toBe(false)
   })
})

describe('what clears the selection', () => {
   it('a press into text', () => {
      mount()
      clickGrip('para')
      pointer('pointerdown', fieldOf('last'))
      expect(selected()).toEqual([])
   })

   it('not a press on a grip, nor a right press', () => {
      mount()
      clickGrip('para')
      pointer('pointerdown', gripOf('table'))
      pointer('pointerdown', fieldOf('last'), { button: 2 })
      expect(selected()).toEqual(['para'])
   })

   it('a right click moves it to the block under the pointer and keeps it on the selected block', () => {
      mount()
      clickGrip('para')
      act(() => { fieldOf('para').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })) })
      expect(selected()).toEqual(['para'])
      act(() => { fieldOf('table').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })) })
      expect(selected()).toEqual(['table'])
   })

   it('a field taking focus', () => {
      mount()
      clickGrip('para')
      focusField(fieldOf('last'))
      expect(selected()).toEqual([])
   })

   it('focus leaving the canvas, but not into a block editor window', () => {
      mount()
      clickGrip('para')
      act(() => { outsideElement('paw-window').focus() })
      expect(selected()).toEqual(['para'])
      clickGrip('para')
      act(() => { outsideElement().focus() })
      expect(selected()).toEqual([])
   })

   it('a tab switch, and the selection does not come back with the tab', () => {
      mount()
      clickGrip('para')
      act(() => setHarness({ activeTabKey: 'tab-b' }))
      expect(selected()).toEqual([])
      act(() => setHarness({ activeTabKey: 'tab-a' }))
      expect(selected()).toEqual([])
   })

   it('the block leaving the document, as an undo does', () => {
      mount()
      clickGrip('para')
      act(() => setHarness({ sections: [{ ...SECTIONS[0], blocks: BLOCKS.slice(1) }] }))
      expect(selected()).toEqual([])
      act(() => setHarness({ sections: SECTIONS }))
      expect(selected()).toEqual([])
   })

   it('a column block leaving its container', () => {
      mount()
      clickGrip('boxP')
      const box = BLOCKS[3]
      act(() => setHarness({ sections: [{ ...SECTIONS[0], blocks: [...BLOCKS.slice(0, 3), { ...box, left: [] }, BLOCKS[4]] }] }))
      expect(selected()).toEqual([])
   })

   it('the canvas turning read-only, which draws no grip and no look', () => {
      mount()
      clickGrip('para')
      act(() => setHarness({ readOnly: true }))
      expect(selected()).toEqual([])
      expect(host.querySelector('[data-block-grip]')).toBeNull()
      act(() => setHarness({ readOnly: false }))
      expect(selected()).toEqual([])
   })

   it('not another block changing', () => {
      mount()
      clickGrip('para')
      act(() => setHarness({ sections: patchBlock(SECTIONS, 'last', { richText: [{ text: 'Edited' }] }) }))
      expect(selected()).toEqual(['para'])
   })
})

describe('a split paragraph', () => {
   const SPLIT: Block = { id: 'split', type: 'p', richText: [{ text: 'Front half. Back half.' }] }
   const SPLIT_SECTION: Section = { id: 'section', title: 'Section', collapsed: false, blocks: [SPLIT] }
   const front: Block = { ...SPLIT, richText: [{ text: 'Front half. ' }], paragraphFragment: { charStart: 0, charEnd: 12, isTail: false } }
   const back: Block  = { ...SPLIT, richText: [{ text: 'Back half.' }], paragraphFragment: { charStart: 12, charEnd: 22, isTail: true } }
   const PAGES: Page[] = [
      { id: 'first', origin: 'first', slices: [{ section: SPLIT_SECTION, blocks: [front], isSectionStart: true, isSectionEnd: false }] },
      { id: 'second', origin: 'continuation', slices: [{ section: SPLIT_SECTION, blocks: [back], isSectionStart: false, isSectionEnd: true }] },
   ]
   const PAGED: DocFormat = { kind: 'a4-portrait' }

   it('wears the look on every fragment', () => {
      mount({ sections: [SPLIT_SECTION], format: PAGED, pages: PAGES })
      expect(wrappers('split')).toHaveLength(2)
      clickGrip('split')
      expect(selected()).toEqual(['split', 'split'])
   })

   it('is selected by Escape from the edit overlay, which then lets the paragraph re-split', () => {
      mount({ sections: [SPLIT_SECTION], format: PAGED, pages: PAGES, focusedParagraphId: 'split' })
      const overlayField = host.querySelector<HTMLElement>('[data-para-overlay] [data-rich]')!
      expect(overlayField).not.toBeNull()
      focusField(overlayField)
      act(() => { overlayField.textContent = 'Front half. Back half, edited.' })
      press(overlayField, 'Escape')
      expect(paragraphFocusChanges.at(-1)).toBeNull()
      expect(host.querySelector('[data-para-overlay]')).toBeNull()
      expect(commits.filter(commit => commit.blockId === 'split')).toHaveLength(1)
      expect(selected()).toEqual(['split', 'split'])
      expect(document.activeElement).toBe(canvas())
   })
})

describe('the document', () => {
   it('exports and serializes byte for byte the same with a block selected', () => {
      mount()
      const htmlBefore = generateExportHTML(META, latestSections, { theme: 'light', accent: '#2dcea8' })
      const mintOf = () => serializeStandaloneMint({ kind: 'documint', sections: latestSections, meta: META, docTheme: 'light', docAccent: '#2dcea8' })
      const mintBefore = mintOf()
      clickGrip('boxP')
      press(canvas(), 'Escape')
      expect(selected()).toEqual(['box'])
      expect(latestSections).toBe(SECTIONS)
      expect(generateExportHTML(META, latestSections, { theme: 'light', accent: '#2dcea8' })).toBe(htmlBefore)
      expect(mintOf()).toBe(mintBefore)
      expect(commits).toEqual([])
   })
})
