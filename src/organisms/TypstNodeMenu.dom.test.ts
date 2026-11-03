// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement, useEffect, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { FieldChipProvider } from '../contexts/FieldChipContext'
import { LangProvider } from '../contexts/LangContext'
import { ToastProvider } from '../contexts/ToastContext'
import { TypstEditingProvider, useTypstEditing, type TypstEditing } from '../contexts/TypstEditingContext'
import { TypstShellProvider } from '../contexts/TypstShellContext'
import { RuleBuilderContext, type RuleBuilder } from '../contexts/ruleBuilder'
import { useTypstEditingState } from '../hooks/useTypstEditingState'
import { useTypstNodeCommands } from '../hooks/useTypstNodeCommands'
import { flowDocument, imageLeaf, leaf, testMaster } from '../lib/typst/emitTestDocuments'
import { findNode } from '../lib/typst/model/nodeIndex'
import { buildColorsDocument, CALLOUT_ID } from '../lib/typst/pressGate/colorsDocument'
import { buildImagesDocument, LOGO_FRAME_ID, LOGO_ID, POSTER_ID } from '../lib/typst/pressGate/imagesDocument'
import { TypstBlockPanel } from './TypstBlockPanel'
import { TypstBlocksPanel } from './TypstBlocksPanel'
import { TypstStructurePanel } from './TypstStructurePanel'
import { installFakeClipboard, removeFakeClipboard } from '../lib/typst/clipboard/fakeClipboard'
import type { NodeMenuCommands } from '../lib/typst/nodeMenuEntries'
import type { CanvasZoom } from '../lib/typst/canvasZoom'
import type { FlowNode, OperationResult, PlacedNode, TypstDocument } from '../lib/typst/model/types'

// The node menu on the Block panel (More and the header's right-click) and on Structure rows, over a stand-in App
// that records every commit as one undo step and can undo: the same list on both panel openers plus the panel's
// tail, a Structure right-click selecting first (a template row entering template mode), each action one undo step
// selecting what its twin selects, the menu closing once an undo takes its node, Select previewing without a step,
// and the commands themselves.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root

interface Stage {
   current:  TypstDocument
   history:  TypstDocument[]
   commits:  string[]
   revealed: string[]
   show:     (document: TypstDocument) => void
   editing:  TypstEditing | null
   commands: NodeMenuCommands | null
}
const stage: Stage = { current: flowDocument([]), history: [], commits: [], revealed: [], show: () => {}, editing: null, commands: null }

const sticker: PlacedNode = {
   kind: 'placed', id: 'sticker', label: 'New in 2026', dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 0 }, width: { unit: 'mm', value: 40 },
   body: [leaf('stickerText', 'p', { richText: [{ text: 'Hall 3' }] })],
}
const logo: PlacedNode = {
   kind: 'placed', id: 'logo', align: 'top-left', dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 0 }, width: { unit: 'mm', value: 30 },
   body: [imageLeaf('logoImage', 'logo.png')],
}

function guide(): TypstDocument {
   const flow: FlowNode[] = [
      leaf('para', 'p', { richText: [{ text: 'Welcome' }] }),
      leaf('second', 'p', { richText: [{ text: 'Practical information' }] }),
      sticker,
      leaf('anchor', 'p', { richText: [{ text: 'Hall plan' }] }),
      {
         kind: 'grid', id: 'grid', columns: [{ kind: 'fr', value: 1 }, { kind: 'fr', value: 1 }],
         cells: [{ id: 'cellA', body: [leaf('cellText', 'p', { richText: [{ text: 'Verge Ivoire' }] })] }, { id: 'cellB', body: [leaf('cellOther', 'p', { richText: [{ text: 'Price' }] })] }],
      },
   ]
   return flowDocument(flow, { masters: [testMaster({ items: [logo] })] })
}

/** Runs a commit on the newest document, as App does, recording it as one undo step. */
function applyCommit(undoKind: string, operation: (document: TypstDocument) => OperationResult, show: (document: TypstDocument) => void): readonly string[] {
   const result = operation(stage.current)
   if (result.touched.length === 0) return []
   stage.history.push(stage.current)
   stage.commits.push(undoKind)
   stage.current = result.document
   show(result.document)
   return result.touched
}

function remember(part: Partial<Stage>): void {
   Object.assign(stage, part)
}

/** The editing seam App gives a Typst tab, every commit one undo step. */
function Harness() {
   const [document, setDocument] = useState(stage.current)
   const state = useTypstEditingState('tab', document)
   const editing: TypstEditing = {
      ...state,
      document,
      commit: (undoKind: string, operation: (document: TypstDocument) => OperationResult) => applyCommit(undoKind, operation, setDocument),
      applyView: () => {},
      highlightDataFields: true,
      zoom: { kind: 'fitWidth' } as CanvasZoom,
      setZoom: () => {},
      showRulers: false,
      setShowRulers: () => {},
      showGuides: false,
      setShowGuides: () => {},
   }
   useEffect(() => remember({ show: setDocument }), [])
   const panels = createElement('div', null,
      createElement(CommandsProbe),
      createElement('div', { 'data-block': '' }, createElement(TypstBlockPanel)),
      createElement('div', { 'data-structure': '' }, createElement(TypstStructurePanel)),
      createElement('div', { 'data-blocks': '' }, createElement(TypstBlocksPanel)),
   )
   const ruleBuilder = { request: null, visibilityPicker: null, focusedCell: null, openRule: () => {}, openVisibilityPicker: () => {} } as unknown as RuleBuilder
   return createElement(RuleBuilderContext.Provider, { value: ruleBuilder, children:
      createElement(TypstEditingProvider, { value: editing, children: createElement(FieldChipProvider, { children: panels }) }) })
}

/** Hands the test the seam and the commands the panels see. */
function CommandsProbe() {
   const editing = useTypstEditing()
   const commands = useTypstNodeCommands()
   useEffect(() => remember({ editing, commands }))
   return null
}

function render(document: TypstDocument): void {
   stage.current = document
   stage.history = []
   stage.commits = []
   stage.revealed = []
   act(() => root.render(createElement(LangProvider, { lang: 'en', setLang: () => {}, children: createElement(ToastProvider, { children:
      createElement(TypstShellProvider, { revealPanel: panelId => { stage.revealed.push(panelId) }, children: createElement(Harness) }) }) })))
}

function editing(): TypstEditing {
   if (stage.editing === null) throw new Error('no editing seam')
   return stage.editing
}

function select(nodeId: string): void {
   act(() => editing().select(nodeId))
}

function undo(): void {
   const previous = stage.history.pop()
   if (previous === undefined) throw new Error('nothing to undo')
   stage.current = previous
   act(() => stage.show(previous))
}

function within(selector: string): HTMLElement {
   const element = container.querySelector<HTMLElement>(selector)
   if (element === null) throw new Error(`no ${selector}`)
   return element
}

function buttonLabelled(label: string, scope: Element): HTMLButtonElement {
   const found = Array.from(scope.querySelectorAll<HTMLButtonElement>('button')).find(button => button.getAttribute('aria-label') === label || button.textContent === label)
   if (found === undefined) throw new Error(`no ${label} button`)
   return found
}

function contextMenu(element: Element): void {
   act(() => { element.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 40, clientY: 40 })) })
}

function menuLevel(level = 0): HTMLElement | null {
   return document.body.querySelector<HTMLElement>(`[data-context-menu][data-menu-level="${level}"]`)
}

/** The rows of the open menu: a title, `# header`, `---`, or an item's label, hint and shortcut as drawn. */
function menuLines(level = 0): string[] {
   const box = menuLevel(level)
   if (box === null) return []
   return Array.from(box.children).map(child => {
      if (child.hasAttribute('data-menu-title')) return `title ${child.textContent}`
      if (child.hasAttribute('data-menu-row')) return child.textContent ?? ''
      if (child.classList.contains('h-px')) return '---'
      return `# ${child.textContent}`
   })
}

function row(id: string): HTMLElement {
   const found = document.body.querySelector<HTMLElement>(`[data-menu-row-id="${id}"]`)
   if (found === null) throw new Error(`no ${id} row`)
   return found
}

function choose(id: string): void {
   act(() => row(id).click())
}

function key(name: string): void {
   act(() => { (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })) })
}

function structureRow(nodeId: string): HTMLElement {
   return within(`[data-structure] [data-structure-row="${nodeId}"]`)
}

function openMore(): void {
   act(() => buttonLabelled('More actions', within('[data-block] [data-panel-header]')).click())
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   // jsdom has no CSS.escape; the fixture's ids need no escaping.
   Object.assign(globalThis, { CSS: { escape: (value: string) => value } })
   localStorage.clear()
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   document.body.innerHTML = ''
})

describe('the Block panel menu', () => {
   it('is the same list from More and from the header\'s right-click, the panel\'s tail last', () => {
      render(guide())
      select('para')
      openMore()
      const fromMore = menuLines()
      expect(fromMore[0]).toBe('title Paragraph')
      expect(fromMore.slice(-3)).toEqual(['---', 'Collapse all sections', 'Expand all sections'])
      expect(fromMore).toContain('DuplicateCtrl+D')
      expect(fromMore).toContain('DeleteDelete')
      key('Escape')
      expect(menuLevel()).toBeNull()
      contextMenu(within('[data-block] [data-panel-header]'))
      expect(menuLines()).toEqual(fromMore)
   })

   it('focuses a placed item\'s name from Rename', () => {
      render(guide())
      select('sticker')
      openMore()
      choose('rename')
      const field = document.activeElement
      expect(field?.getAttribute('aria-label')).toBe('Rename')
      expect((field as HTMLInputElement).value).toBe('New in 2026')
      expect(stage.revealed).toEqual(['block'])
      expect(stage.commits).toEqual([])
   })

   it('focuses the Blocks search from All blocks...', () => {
      render(guide())
      select('para')
      openMore()
      choose('insertBelow')
      choose('insert:all')
      expect(stage.revealed).toEqual(['blocks'])
      expect(document.activeElement?.getAttribute('aria-label')).toBe('Search blocks')
   })
})

describe('a Structure row\'s right-click', () => {
   it('marks the selected row with the selected tint, the accent icon and the bar', () => {
      render(guide())
      select('para')
      const on = structureRow('para')
      expect(on.classList.contains('bg-selected')).toBe(true)
      expect(on.classList.contains('bg-hover')).toBe(false)
      expect(on.classList.contains('before:bg-accent-fill')).toBe(true)
      expect(on.querySelector('svg')?.classList.contains('text-accent-fill')).toBe(true)
      const off = structureRow('second')
      expect(off.classList.contains('bg-selected')).toBe(false)
      expect(off.classList.contains('hover:bg-hover')).toBe(true)
      expect(off.className).not.toContain('before:')
   })


   it('selects the row, then opens its menu', () => {
      render(guide())
      select('para')
      contextMenu(structureRow('second'))
      expect(editing().selectedId).toBe('second')
      expect(menuLines()[0]).toBe('title Paragraph')
      expect(menuLines()).not.toContain('Collapse all sections')
   })

   it('opens a template row\'s template, the menu built in template mode', () => {
      render(guide())
      contextMenu(structureRow('logo'))
      expect(editing().templateMode).toBe('master')
      expect(editing().selectedId).toBe('logo')
      expect(menuLines()).toContain('DoneEsc')
      expect(menuLines()).toContain('# Lock')
   })
})

describe('an action from the menu', () => {
   it('duplicates in one step and selects the copy', () => {
      render(guide())
      select('para')
      openMore()
      choose('duplicate')
      expect(stage.commits).toHaveLength(1)
      expect(stage.current.flow[1].id).not.toBe('second')
      expect(editing().selectedId).toBe(stage.current.flow[1].id)
      expect(menuLevel()).toBeNull()
   })

   it('moves down in one step and keeps the selection', () => {
      render(guide())
      select('para')
      openMore()
      choose('moveDown')
      expect(stage.commits).toHaveLength(1)
      expect(stage.current.flow.map(node => node.id).slice(0, 2)).toEqual(['second', 'para'])
      expect(editing().selectedId).toBe('para')
   })

   it('inserts below in one step, beside the node, and selects the new block', () => {
      render(guide())
      select('cellText')
      openMore()
      expect(row('insertBelow').getAttribute('aria-haspopup')).toBe('menu')
      choose('insertBelow')
      expect(row('insert:page-break').getAttribute('aria-disabled')).toBe('true')
      choose('insert:paragraph')
      expect(stage.commits).toHaveLength(1)
      const cell = findNode(stage.current, 'cellText')
      const newId = editing().selectedId
      expect(newId).not.toBe('cellText')
      expect(findNode(stage.current, newId ?? '')?.parent).toEqual(cell?.parent)
      expect(findNode(stage.current, newId ?? '')?.index).toBe(1)
   })

   it('sets a placed item\'s layer in one step, the menu staying open', () => {
      render(guide())
      select('sticker')
      openMore()
      const menu = menuLevel()
      if (menu === null) throw new Error('no menu')
      act(() => buttonLabelled('Behind text', menu).click())
      expect(stage.commits).toHaveLength(1)
      expect((findNode(stage.current, 'sticker')?.node as PlacedNode).layer).toBe('background')
      expect(menuLevel()).not.toBeNull()
   })

   it('sets a page item\'s lock in one step, the menu staying open on the new state', () => {
      render(guide())
      contextMenu(structureRow('logo'))
      choose('lock:locked')
      expect(stage.commits).toHaveLength(1)
      expect((findNode(stage.current, 'logo')?.node as PlacedNode).lock).toBe('locked')
      expect(row('lock:locked').getAttribute('aria-checked')).toBe('true')
      expect(row('lock:free').getAttribute('aria-checked')).toBe('false')
   })

   it('deletes in one step and selects the next block', () => {
      render(guide())
      select('para')
      openMore()
      choose('delete')
      expect(stage.commits).toHaveLength(1)
      expect(findNode(stage.current, 'para')).toBeNull()
      expect(editing().selectedId).toBe('second')
   })
})

describe('the open menu', () => {
   it('closes once an undo takes its node, and stays closed when the node comes back', () => {
      render(guide())
      select('para')
      openMore()
      choose('duplicate')
      const copyId = editing().selectedId ?? ''
      contextMenu(structureRow(copyId))
      expect(menuLevel()).not.toBeNull()
      const withCopy = stage.current
      undo()
      expect(menuLevel()).toBeNull()
      act(() => stage.show(withCopy))
      expect(menuLevel()).toBeNull()
   })

   it('puts Select right under the title, listing what holds the node when no point opened it, and omits it with nothing to list', () => {
      render(guide())
      contextMenu(structureRow('cellText'))
      expect(menuLines().slice(0, 3)).toEqual(['title Paragraph', 'Select', '---'])
      key('Escape')
      contextMenu(structureRow('para'))
      expect(menuLines()).not.toContain('Select')
   })

   it('previews a holder from Select without an undo step, and selects it', () => {
      render(guide())
      contextMenu(structureRow('cellText'))
      key('s')
      expect(row('select').hasAttribute('data-focused')).toBe(true)
      key('ArrowRight')
      expect(editing().previewRingId).toBe('grid')
      expect(stage.commits).toEqual([])
      key('Enter')
      expect(editing().selectedId).toBe('grid')
      expect(editing().previewRingId).toBeNull()
      expect(stage.commits).toEqual([])
   })
})

describe('Image from data and Color from data', () => {
   it('are first in Data on an image, an image frame and a callout, and on nothing else', () => {
      render(buildImagesDocument())
      for (const [nodeId, row] of [[POSTER_ID, 'imageFromData'], [LOGO_FRAME_ID, 'imageFromData']]) {
         select(nodeId)
         openMore()
         const lines = menuLines()
         expect(lines[lines.indexOf('# Data') + 1]).toBe('Image from data...')
         expect(document.body.querySelector(`[data-menu-row-id="${row}"]`)).not.toBeNull()
         key('Escape')
      }
      select('title')
      openMore()
      expect(menuLines()).not.toContain('Image from data...')
      expect(menuLines()).not.toContain('Color from data...')
      key('Escape')
      act(() => root.render(createElement('div')))
      render(buildColorsDocument())
      select(CALLOUT_ID)
      openMore()
      const lines = menuLines()
      expect(lines[lines.indexOf('# Data') + 1]).toBe('Color from data...')
      key('Escape')
      // A frame's fill and border, a cell's fill and a table's line color stay in the panel.
      select('card-swatch')
      openMore()
      expect(menuLines()).not.toContain('Color from data...')
   })

   it('select the node, show the Block panel and ask for the property\'s picker, changing nothing', () => {
      render(buildImagesDocument())
      select('title')
      contextMenu(structureRow(LOGO_FRAME_ID))
      choose('imageFromData')
      expect(editing().selectedId).toBe(LOGO_FRAME_ID)
      expect(editing().bindRequest).toEqual({ nodeId: LOGO_ID, property: 'image' })
      expect(stage.revealed).toContain('block')
      expect(stage.commits).toEqual([])
      act(() => root.render(createElement('div')))
      render(buildColorsDocument())
      select('card-name')
      contextMenu(structureRow(CALLOUT_ID))
      choose('colorFromData')
      expect(editing().selectedId).toBe(CALLOUT_ID)
      expect(editing().bindRequest).toEqual({ nodeId: CALLOUT_ID, property: 'calloutColor' })
      expect(stage.commits).toEqual([])
   })

   it('are left out of a document with no data', () => {
      render(guide())
      select('para')
      openMore()
      expect(menuLines()).not.toContain('Image from data...')
      key('Escape')
      select('logo')
      openMore()
      expect(menuLines()).not.toContain('Image from data...')
   })
})

describe('the commands', () => {
   function commands(): NodeMenuCommands {
      if (stage.commands === null) throw new Error('no commands')
      return stage.commands
   }

   it('refuse deleting page template content outside template mode, noting it for the panel', () => {
      render(guide())
      let outcome = ''
      act(() => { outcome = commands().remove('logo') })
      expect(outcome).toBe('refused')
      expect(editing().deleteRefused).toBe('logo')
      expect(stage.commits).toEqual([])
   })

   it('make a slot in one step and ask the panel for its label, refused inside a Repeat', () => {
      render(flowDocument([leaf('para', 'p', { richText: [] }), { kind: 'repeat', id: 'cards', array: 'items', body: [leaf('card', 'p', { richText: [] })] }]))
      select('para')
      act(() => commands().setSlot('para', true))
      expect(stage.commits).toHaveLength(1)
      expect(editing().nameFocus).toBe(null)
      expect(document.activeElement?.getAttribute('aria-label')).toBe('Rename')
      act(() => commands().setSlot('card', true))
      expect(stage.commits).toHaveLength(1)
   })

   it('open the one block a placed item holds', () => {
      render(guide())
      act(() => commands().openEditor('sticker', new DOMRect()))
      expect(editing().editor?.nodeId).toBe('stickerText')
   })
})

// ############
// # KEYBOARD #
// ############

describe('the Block panel menu from the keyboard', () => {
   function keyDown(target: Element, init: KeyboardEventInit): KeyboardEvent {
      const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })
      act(() => { target.dispatchEvent(event) })
      return event
   }

   it('opens More\'s menu with Shift+F10 anywhere in the panel, first row focused, and takes the webview\'s own event', () => {
      render(guide())
      select('para')
      const section = within('[data-block]').querySelector('button:not([aria-label])') ?? within('[data-block] [data-panel-header]')
      expect(keyDown(section, { key: 'F10', code: 'F10', shiftKey: true }).defaultPrevented).toBe(true)
      expect(menuLines()[0]).toBe('title Paragraph')
      expect(menuLines().slice(-2)).toEqual(['Collapse all sections', 'Expand all sections'])
      expect(document.body.querySelector('[data-context-menu] [data-focused]')?.getAttribute('data-menu-row-id')).toBe('cut')
      const more = buttonLabelled('More actions', within('[data-block] [data-panel-header]'))
      expect(more.getAttribute('aria-expanded')).toBe('true')
      // The webview's own event, at the focused element: taken, so the header's right-click opens no second menu.
      const raised = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 0, clientY: 0 })
      act(() => { within('[data-block] [data-panel-header]').dispatchEvent(raised) })
      expect(raised.defaultPrevented).toBe(true)
      expect(document.body.querySelectorAll('[data-context-menu][data-menu-level="0"]')).toHaveLength(1)
      expect(more.getAttribute('aria-expanded')).toBe('true')
      key('Escape')
      expect(menuLevel()).toBeNull()
   })

   it('leaves the menu key to a text field in the panel', () => {
      render(guide())
      select('para')
      const field = within('[data-block]').querySelector('[contenteditable="true"], input, textarea')
      if (field === null) throw new Error('no text field in the panel')
      expect(keyDown(field, { key: 'ContextMenu', code: 'ContextMenu' }).defaultPrevented).toBe(false)
      expect(menuLevel()).toBeNull()
   })
})

describe('Cut, Copy and Paste in the menu', () => {
   async function settle(): Promise<void> {
      await act(async () => {
         for (let turn = 0; turn < 6; turn++) await new Promise(resolve => setTimeout(resolve, 2))
      })
   }

   function withPageNumber(): TypstDocument {
      const base = guide()
      return { ...base, masters: [testMaster({ items: [logo], footer: [{ kind: 'pageNumber', id: 'number', style: 'pageOf' }] })] }
   }

   beforeEach(() => { installFakeClipboard() })
   afterEach(() => { removeFakeClipboard() })

   it('disables Paste with "Nothing to paste" once the empty clipboard has been looked at, and the menu opens at once', async () => {
      render(guide())
      select('para')
      openMore()
      expect(menuLines().slice(0, 5)).toEqual(['title Paragraph', 'CutCtrl+X', 'CopyCtrl+C', 'PasteCtrl+V', '---'])
      await settle()
      expect(row('paste').getAttribute('aria-disabled')).toBe('true')
      expect(row('paste').textContent).toContain('Nothing to paste')
      expect(row('copy').getAttribute('aria-disabled')).toBeNull()
   })

   it('copies from one open of the menu, pastes after the node from the next, as one undo step', async () => {
      render(guide())
      select('para')
      openMore()
      choose('copy')
      await settle()
      expect(stage.commits).toEqual([])
      select('second')
      openMore()
      await settle()
      expect(row('paste').getAttribute('aria-disabled')).toBeNull()
      choose('paste')
      await settle()
      expect(stage.commits).toHaveLength(1)
      const order = stage.current.flow.map(node => node.id)
      expect(order.slice(0, 2)).toEqual(['para', 'second'])
      expect(order[2]).not.toBe('sticker')
      expect(stage.current.flow).toHaveLength(6)
   })

   it('cuts from the menu as one undo step, and the Paste after it lands the block back', async () => {
      render(guide())
      select('second')
      openMore()
      choose('cut')
      await settle()
      expect(stage.commits).toHaveLength(1)
      expect(findNode(stage.current, 'second')).toBeNull()
      select('para')
      openMore()
      await settle()
      choose('paste')
      await settle()
      expect(stage.current.flow).toHaveLength(5)
   })

   it('names the reason a spot refuses the blocks on the Paste row, resolved right after the menu opens', async () => {
      render(withPageNumber())
      select('number')
      openMore()
      choose('copy')
      await settle()
      select('para')
      openMore()
      expect(row('paste').getAttribute('aria-disabled')).toBeNull()
      await settle()
      expect(row('paste').getAttribute('aria-disabled')).toBe('true')
      expect(row('paste').textContent).toContain('Page templates only')
      expect(row('paste').getAttribute('title')).toBe('Cannot paste here: this goes in a page template only.')
   })

   it('disables Cut where Delete is, in the page template, with its reason', async () => {
      render(guide())
      select('logo')
      openMore()
      await settle()
      expect(row('cut').getAttribute('aria-disabled')).toBe('true')
      expect(row('cut').textContent).toContain('In the page template')
      expect(row('copy').getAttribute('aria-disabled')).toBeNull()
   })
})
