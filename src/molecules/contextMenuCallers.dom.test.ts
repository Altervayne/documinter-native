// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement, Fragment, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../contexts/LangContext'
import { DocumentMutationsContext, type DocumentMutations } from '../contexts/DocumentMutationsContext'
import { BinderContextMenu } from './BinderContextMenu'
import { BinderFolderMenu } from './BinderFolderMenu'
import { BlockContextMenu } from './BlockContextMenu'
import { TabContextMenu } from './TabContextMenu'
import { TreeBlockMenu } from './TreeBlockMenu'

// The thin menus over the shared ContextMenu, Documint's and the Binder's, each opened over an opener holding the
// DOM focus: the keys walk and run the menu, Esc closes it, and none of them reaches the opener or the document.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root
let openerKeys: string[]

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
   openerKeys = []
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   document.body.innerHTML = ''
})

function render(menu: ReactElement): void {
   const opener = createElement('div', { 'data-opener': '', tabIndex: 0, onKeyDown: (event: { key: string }) => { openerKeys.push(event.key) } }, 'opener')
   act(() => root.render(createElement(LangProvider, { lang: 'en', setLang: () => {}, children: createElement(Fragment, null, opener, menu) })))
   container.querySelector<HTMLElement>('[data-opener]')?.focus()
}

function key(name: string): void {
   act(() => { (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })) })
}

function rowNamed(label: string): HTMLElement | undefined {
   return Array.from(document.body.querySelectorAll<HTMLElement>('[data-menu-row]')).find(row => row.textContent === label)
}

interface Case {
   name:   string
   /** The menu, its first enabled item's handler, and its dismiss handler. */
   build:  (first: () => void, dismiss: () => void) => ReactElement
}

const position = { x: 20, y: 20 }
const noop = () => {}

const CASES: Case[] = [
   {
      name:  'the Binder card menu',
      build: (first, dismiss) => createElement(BinderContextMenu, {
         x: 20, y: 20, onClose: dismiss, onOpen: first, onDuplicate: noop, onDelete: noop, onExportHtml: noop, onExportMarkdown: noop, onSaveAsTemplate: noop,
      }),
   },
   {
      name:  'the Binder folder menu',
      build: (first, dismiss) => createElement(BinderFolderMenu, { x: 20, y: 20, onClose: dismiss, onRename: first, onNewSubfolder: noop, onExportTin: noop, onDelete: noop }),
   },
   {
      name:  'the tab menu',
      build: (first, dismiss) => createElement(TabContextMenu, { position, onDuplicate: first, onRename: noop, onClose: noop, onDismiss: dismiss }),
   },
   {
      name:  'the Documint block menu',
      build: (first, dismiss) => createElement(BlockContextMenu, {
         position, canMoveUp: false, canMoveDown: true, hasAnchor: false, isAnchorDupe: false,
         onInsertBefore: noop, onInsertAfter: noop, onMoveUp: noop, onMoveDown: noop, onDuplicate: noop, onAnchorEdit: noop, onDelete: noop,
         onCut: first, onCopy: noop, onPasteAfter: noop, onClose: dismiss,
      }),
   },
   {
      name:  'the Structure tree block menu',
      build: (first, dismiss) => createElement(
         DocumentMutationsContext.Provider,
         { value: { cutBlock: first, copyBlock: noop, pasteBlockAfter: noop, duplicateBlock: noop, removeBlock: noop } as unknown as DocumentMutations },
         createElement(TreeBlockMenu, { secId: 'section', blockId: 'block', position, readOnly: null, onClose: dismiss }),
      ),
   },
]

describe.each(CASES)('$name', ({ build }) => {
   it('runs its first item from the keys and keeps every key from the opener', () => {
      const first = vi.fn()
      const dismiss = vi.fn()
      render(build(first, dismiss))
      key('ArrowDown')
      key('Enter')
      expect(first).toHaveBeenCalledTimes(1)
      expect(dismiss).toHaveBeenCalledTimes(1)
      expect(openerKeys).toEqual([])
   })

   it('closes on Esc, the key never reaching the opener', () => {
      const dismiss = vi.fn()
      render(build(noop, dismiss))
      key('ArrowUp')
      key('ArrowLeft')
      key('Escape')
      expect(dismiss).toHaveBeenCalledTimes(1)
      expect(openerKeys).toEqual([])
   })
})

describe('the Documint block menu', () => {
   it('keeps a disabled Move up readable and skips it from the keys', () => {
      render(createElement(BlockContextMenu, {
         position, canMoveUp: false, canMoveDown: true, hasAnchor: false, isAnchorDupe: false,
         onInsertBefore: noop, onInsertAfter: noop, onMoveUp: noop, onMoveDown: noop, onDuplicate: noop, onAnchorEdit: noop, onDelete: noop,
         onCut: noop, onCopy: noop, onPasteAfter: noop, onClose: noop,
      }))
      const moveUp = rowNamed('Move up')
      expect(moveUp?.getAttribute('aria-disabled')).toBe('true')
      expect(moveUp?.className).toContain('text-faint')
      const focused: (string | null | undefined)[] = []
      for (let press = 0; press < 12 && !focused.includes('Move down'); press++) {
         key('ArrowDown')
         focused.push(document.body.querySelector('[data-focused]')?.textContent)
      }
      expect(focused).toContain('Move down')
      expect(focused).not.toContain('Move up')
   })
})
