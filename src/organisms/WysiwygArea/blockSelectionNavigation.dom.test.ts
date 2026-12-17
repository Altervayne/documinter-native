// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement, useEffect, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { WysiwygArea } from './index'
import { LangProvider } from '../../contexts/LangContext'
import { DocumentMutationsContext, type DocumentMutations } from '../../contexts/DocumentMutationsContext'
import type { Block, DocMeta, Section, Side } from '../../types'
import type { DocFormat } from '../../lib/format'
import type { Page } from '../../lib/pageModel'

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

// The arrow, Delete and Enter keys of a selected block: the arrows walk the document in reading order, Delete removes
// the block through the menu's removal and selects its neighbour, Enter puts the caret in the block's first editable.

const META: DocMeta = { title: 'Walk sample', fields: [] }

const para = (id: string): Block => ({ id, type: 'p', richText: [{ text: id }] })

function sectionsOf(): Section[] {
   return [
      { id: 's1', title: 'One', collapsed: false, blocks: [
         para('a'),
         { id: 'box', type: 'container', ratio: 0.5, left: [para('c1'), para('c2')], right: [para('r1')] },
         para('b'),
      ] },
      { id: 's2', title: 'Two', collapsed: false, blocks: [
         para('c'),
         { id: 'rule', type: 'hr' },
         { id: 'pic', type: 'image', src: 'data:image/png;base64,AAAA', alt: 'pic' } as Block,
      ] },
   ]
}

interface Stage {
   sections: Section[]
   removed:  string[]
   format?:  DocFormat
   pages?:   Page[]
   focusedParagraphId: string | null
   rerender: () => void
}

let host: HTMLDivElement
let root: Root
let stage: Stage
let scrolled: Array<[string | null, ScrollIntoViewOptions | undefined]>

function Harness() {
   const [, setTick] = useState(0)
   const [focusedId, setFocusedId] = useState<string | null>(null)
   useEffect(() => { stage.rerender = () => setTick(tick => tick + 1); stage.focusedParagraphId = focusedId })
   const inert = new Proxy({}, { get: () => () => {} })
   const mutations = new Proxy({} as DocumentMutations, {
      get: (_target, key) => {
         if (key === 'removeBlock') {
            return (sectionId: string, blockId: string) => {
               stage.removed.push(blockId)
               stage.sections = stage.sections.map(section => section.id === sectionId
                  ? { ...section, blocks: section.blocks.filter(block => block.id !== blockId) } : section)
               setTick(tick => tick + 1)
            }
         }
         if (key === 'containerMutations') {
            return {
               removeBlock: (sectionId: string, containerId: string, side: Side, blockId: string) => {
                  stage.removed.push(`${containerId}:${side}:${blockId}`)
                  stage.sections = stage.sections.map(section => section.id !== sectionId ? section : {
                     ...section,
                     blocks: section.blocks.map(block => block.id !== containerId ? block
                        : { ...block, [side]: (block[side] ?? []).filter(inner => inner.id !== blockId) }),
                  })
                  setTick(tick => tick + 1)
               },
            }
         }
         return inert
      },
   })
   return createElement(DocumentMutationsContext.Provider, { value: mutations },
      createElement(WysiwygArea, {
         meta: META, sections: stage.sections, docTheme: 'light', docAccent: '#2dcea8',
         activeTabKey: 'a', readOnly: false, format: stage.format, pages: stage.pages,
         focusedParagraphId: focusedId,
         onParagraphFocusChange: setFocusedId, onUpdateMeta: () => {}, onFormatChange: () => {},
      }))
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   scrolled = []
   Element.prototype.scrollIntoView = function scrollIntoView(this: Element, options?: boolean | ScrollIntoViewOptions) {
      scrolled.push([this.getAttribute('data-block-id'), typeof options === 'object' ? options : undefined])
   }
   host = document.createElement('div')
   document.body.appendChild(host)
   root = createRoot(host)
   stage = { sections: sectionsOf(), removed: [], focusedParagraphId: null, rerender: () => {} }
   const noop = () => {}
   act(() => root.render(createElement(LangProvider, { lang: 'en', setLang: noop, children: createElement(Harness) })))
})

afterEach(() => {
   act(() => root.unmount())
   host.remove()
   window.getSelection()?.removeAllRanges()
})

// ###########
// # HELPERS #
// ###########

const canvas   = () => host.querySelector<HTMLElement>('[data-scroll-memory="documint-page"]')!
const wrapper  = (blockId: string) => host.querySelector<HTMLElement>(`[data-block-id="${blockId}"]`)!
const gripOf   = (blockId: string) => wrapper(blockId).querySelector<HTMLElement>(':scope > [data-block-grip]')!
const selected = () => Array.from(host.querySelectorAll('.doc-block-selected')).map(element => element.getAttribute('data-block-id'))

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

const key = (name: string, init: KeyboardEventInit = {}): KeyboardEvent => press(canvas(), name, init)

// #########
// # TESTS #
// #########

describe('arrows', () => {
   it('select the next and previous block across sections and scroll it into view', () => {
      clickGrip('b')
      const down = key('ArrowDown')
      expect(down.defaultPrevented).toBe(true)
      expect(selected()).toEqual(['c'])
      expect(scrolled.at(-1)).toEqual(['c', { block: 'nearest' }])
      key('ArrowUp')
      expect(selected()).toEqual(['b'])
   })

   it('walk a container as one block', () => {
      clickGrip('a')
      key('ArrowDown')
      expect(selected()).toEqual(['box'])
      key('ArrowDown')
      expect(selected()).toEqual(['b'])
   })

   it('stay in the column of a column block and stop at its ends', () => {
      clickGrip('c1')
      key('ArrowUp')
      expect(selected()).toEqual(['c1'])
      key('ArrowDown')
      expect(selected()).toEqual(['c2'])
      key('ArrowDown')
      expect(selected()).toEqual(['c2'])
   })

   it('do nothing at either end of the document', () => {
      clickGrip('a')
      key('ArrowUp')
      expect(selected()).toEqual(['a'])
      clickGrip('pic')
      key('ArrowDown')
      expect(selected()).toEqual(['pic'])
   })

   it('repeat when held and ignore modified arrows', () => {
      clickGrip('a')
      key('ArrowDown', { repeat: true })
      key('ArrowDown', { repeat: true })
      expect(selected()).toEqual(['b'])
      for (const init of [{ shiftKey: true }, { altKey: true }, { ctrlKey: true }]) {
         expect(key('ArrowDown', init).defaultPrevented).toBe(false)
      }
      expect(selected()).toEqual(['b'])
   })

   it('do nothing with no block selected', () => {
      expect(key('ArrowDown').defaultPrevented).toBe(false)
      expect(selected()).toEqual([])
   })

   it('are left to a field inside a block', () => {
      clickGrip('a')
      const field = wrapper('a').querySelector('[contenteditable="true"]')!
      expect(press(field, 'ArrowDown').defaultPrevented).toBe(false)
      expect(selected()).toEqual(['a'])
   })
})

describe('delete', () => {
   it('removes the block through the menu removal and selects the next block', () => {
      clickGrip('a')
      const event = key('Delete')
      expect(event.defaultPrevented).toBe(true)
      expect(stage.removed).toEqual(['a'])
      expect(selected()).toEqual(['box'])
   })

   it('selects the previous block when the last one goes, and clears when the only one goes', () => {
      clickGrip('pic')
      key('Delete')
      expect(selected()).toEqual(['rule'])
      stage.sections = [{ id: 's1', title: 'One', collapsed: false, blocks: [para('only')] }]
      act(() => stage.rerender())
      clickGrip('only')
      key('Delete')
      expect(selected()).toEqual([])
   })

   it('removes a column block through the container removal', () => {
      clickGrip('r1')
      key('Delete')
      expect(stage.removed).toEqual(['box:right:r1'])
      expect(selected()).toEqual([])
   })

   it('keeps the neighbour selected when Undo restores the block, and Backspace removes nothing', () => {
      clickGrip('b')
      expect(key('Backspace').defaultPrevented).toBe(false)
      expect(stage.removed).toEqual([])
      const before = stage.sections
      key('Delete')
      stage.sections = before
      act(() => stage.rerender())
      expect(selected()).toEqual(['c'])
   })

   it('clears a selection whose block another write removed', () => {
      clickGrip('b')
      stage.sections = stage.sections.map(section => ({ ...section, blocks: section.blocks.filter(block => block.id !== 'b') }))
      act(() => stage.rerender())
      expect(selected()).toEqual([])
   })
})

describe('enter', () => {
   it('types into the caption of an image, not the alt field before it', () => {
      clickGrip('pic')
      key('Enter')
      const caption = wrapper('pic').querySelector('.image-caption')!
      expect(caption.getAttribute('contenteditable')).not.toBe('false')
      expect(document.activeElement).toBe(caption)
      expect(selected()).toEqual([])
   })

   it('opens the edit overlay of a paragraph split across pages and clears the selection', () => {
      const whole: Block = { id: 'split', type: 'p', richText: [{ text: 'Front half. Back half.' }] }
      const section: Section = { id: 's1', title: 'One', collapsed: false, blocks: [whole] }
      const front: Block = { ...whole, richText: [{ text: 'Front half. ' }], paragraphFragment: { charStart: 0, charEnd: 12, isTail: false } }
      const back: Block  = { ...whole, richText: [{ text: 'Back half.' }], paragraphFragment: { charStart: 12, charEnd: 22, isTail: true } }
      stage.sections = [section]
      stage.format = { kind: 'a4-portrait' }
      stage.pages = [
         { id: 'first', origin: 'first', slices: [{ section, blocks: [front], isSectionStart: true, isSectionEnd: false }] },
         { id: 'second', origin: 'continuation', slices: [{ section, blocks: [back], isSectionStart: false, isSectionEnd: true }] },
      ]
      act(() => stage.rerender())
      clickGrip('split')
      expect(host.querySelector('[data-para-overlay]')).toBeNull()
      const event = key('Enter')
      expect(event.defaultPrevented).toBe(true)
      expect(stage.focusedParagraphId).toBe('split')
      expect(host.querySelector('[data-para-overlay]')).not.toBeNull()
      expect(selected()).toEqual([])
   })

   it('puts the caret at the start of the first editable and clears the selection', () => {
      clickGrip('a')
      const event = key('Enter')
      const editable = wrapper('a').querySelector<HTMLElement>('[contenteditable="true"]')!
      expect(event.defaultPrevented).toBe(true)
      expect(document.activeElement).toBe(editable)
      const range = window.getSelection()!.getRangeAt(0)
      expect(range.collapsed).toBe(true)
      expect(editable.contains(range.startContainer)).toBe(true)
      expect(range.startOffset).toBe(0)
      expect(selected()).toEqual([])
   })

   it('enters the first editable of a container', () => {
      clickGrip('box')
      key('Enter')
      expect(document.activeElement).toBe(wrapper('c1').querySelector('[contenteditable="true"]'))
   })

   it('keeps the selection on a block with nothing to edit', () => {
      clickGrip('rule')
      key('Enter')
      expect(selected()).toEqual(['rule'])
   })

   it('stands down with an overlay open', () => {
      clickGrip('a')
      const overlay = document.createElement('div')
      overlay.className = 'z-[9999]'
      document.body.appendChild(overlay)
      expect(key('Enter').defaultPrevented).toBe(false)
      expect(key('Delete').defaultPrevented).toBe(false)
      expect(key('ArrowDown').defaultPrevented).toBe(false)
      overlay.remove()
      expect(selected()).toEqual(['a'])
      expect(stage.removed).toEqual([])
   })
})
