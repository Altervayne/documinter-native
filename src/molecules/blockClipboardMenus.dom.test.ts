// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../contexts/LangContext'
import { DocumentMutationsContext, type DocumentMutations } from '../contexts/DocumentMutationsContext'
import { installFakeClipboard, removeFakeClipboard, type FakeClipboard } from '../lib/clipboard/fakeClipboard'
import { setSnapshot } from '../lib/clipboard/snapshot'
import { buildBlocksPayload, serializeBlocksPayload } from '../lib/blockClipboard/payload'
import { fixtureSections } from '../lib/blockClipboard/fixtures'
import { translations, type Lang } from '../lib/i18n'
import { BlockContextMenu } from './BlockContextMenu'
import { SectionMenu } from './SectionMenu'
import { TreeBlockMenu } from './TreeBlockMenu'
import { StructurePanelBody } from '../organisms/StructurePanelBody'

// The clipboard rows of the Documint menus: the canvas block menu, the Structure tree block menu and the section
// menu, with every clipboard state a Paste row can meet and the read-only tabs.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const BLOCKS_FORMAT = 'web application/x-documinter-documint-blocks+json'
const TYPST_FORMAT = 'web application/x-documinter-typst-nodes+json'

let container: HTMLDivElement
let root: Root
let clipboard: FakeClipboard
let calls: string[]

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
   clipboard = installFakeClipboard()
   setSnapshot({ status: 'unknown' })
   putBlocks(validBlocksText())
   calls = []
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   document.body.innerHTML = ''
   removeFakeClipboard()
})

const position = { x: 20, y: 20 }
const noop = () => {}

function mutations(): DocumentMutations {
   const record = (name: string) => (...args: unknown[]) => { calls.push([name, ...args].join(':')) }
   return {
      cutBlock: record('cut'), copyBlock: record('copy'), pasteBlockAfter: record('pasteAfter'), pasteBlockInSection: record('pasteEnd'),
      duplicateBlock: record('duplicate'), removeBlock: record('remove'), insertSectionAt: record('insertSection'),
      moveSecUp: record('moveUp'), moveSecDown: record('moveDown'), toggleSec: record('toggle'), addBlock: record('addBlock'),
   } as unknown as DocumentMutations
}

async function render(menu: ReactElement, lang: Lang = 'en'): Promise<void> {
   await act(async () => {
      root.render(createElement(LangProvider, {
         lang, setLang: noop,
         children: createElement(DocumentMutationsContext.Provider, { value: mutations() }, menu),
      }))
   })
   await settle()
}

async function settle(): Promise<void> {
   for (let turn = 0; turn < 3; turn++) await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
}

/** The menu as a reader sees it, top to bottom: headers, rows (label then hint) and separators. */
function layout(): string[] {
   const first = document.body.querySelector('[data-menu-row]')
   const panel = first?.parentElement
   return Array.from(panel?.children ?? []).map(child => {
      if (child.hasAttribute('data-menu-row')) return child.textContent ?? ''
      return child.textContent === '' ? '---' : `# ${child.textContent}`
   })
}

function row(label: string): HTMLElement {
   const found = Array.from(document.body.querySelectorAll<HTMLElement>('[data-menu-row]')).find(candidate => candidate.firstElementChild?.nextElementSibling?.textContent === label || candidate.textContent?.startsWith(label))
   if (found === undefined) throw new Error(`no row ${label}`)
   return found
}

function isOff(label: string): boolean {
   return row(label).getAttribute('aria-disabled') === 'true'
}

function putBlocks(text: string): void {
   const Item = (globalThis as unknown as { ClipboardItem: new (entries: Record<string, Blob>) => unknown }).ClipboardItem
   clipboard.items = [new Item({ [BLOCKS_FORMAT]: new Blob([text]), 'text/plain': new Blob(['x']) }) as FakeClipboard['items'][number]]
}

function validBlocksText(): string {
   const payload = buildBlocksPayload(fixtureSections(), fixtureSections()[0].blocks[0].id)
   if (payload === null) throw new Error('no payload')
   return serializeBlocksPayload(payload)
}

const t = translations.en
const tf = translations.fr

const blockMenuProps = {
   position, canMoveUp: true, canMoveDown: true, hasAnchor: false, isAnchorDupe: false,
   onInsertBefore: noop, onInsertAfter: noop, onMoveUp: noop, onMoveDown: noop, onDuplicate: noop, onAnchorEdit: noop, onDelete: noop,
   onCut: noop, onCopy: noop, onPasteAfter: noop, onClose: noop,
}

describe('the canvas block menu', () => {
   it('opens with a Clipboard group above the Block group, in order', async () => {
      await render(createElement(BlockContextMenu, blockMenuProps))
      expect(layout().slice(0, 9)).toEqual([
         '# Clipboard', 'Cut', 'Copy', 'Paste after', '---', '# Block', 'Insert before', 'Insert after', '---',
      ])
      expect(layout()).toContain('Duplicate block')
      expect(layout().at(-1)).toBe('Delete block')
   })

   it('runs the three rows through its handlers', async () => {
      const onCut = vi.fn(), onCopy = vi.fn(), onPasteAfter = vi.fn()
      await render(createElement(BlockContextMenu, { ...blockMenuProps, onCut, onCopy, onPasteAfter }))
      act(() => row('Cut').click())
      await render(createElement(BlockContextMenu, { ...blockMenuProps, onCut, onCopy, onPasteAfter }))
      act(() => row('Copy').click())
      await render(createElement(BlockContextMenu, { ...blockMenuProps, onCut, onCopy, onPasteAfter }))
      act(() => row('Paste after').click())
      expect([onCut.mock.calls.length, onCopy.mock.calls.length, onPasteAfter.mock.calls.length]).toEqual([1, 1, 1])
   })

   it('keeps Paste enabled when the clipboard holds a block, or has not been looked at', async () => {
      await render(createElement(BlockContextMenu, blockMenuProps))
      expect(isOff('Paste after')).toBe(false)
      act(() => root.render(null))
      setSnapshot({ status: 'unknown' })
      clipboard.failRead = true
      await render(createElement(BlockContextMenu, blockMenuProps))
      expect(isOff('Paste after')).toBe(false)
   })

   it('turns Paste off with its hint and sentence for each clipboard it cannot take', async () => {
      const cases: { name: string; prepare: () => void; hint: string; title: string }[] = [
         { name: 'empty', prepare: () => { clipboard.items = [] }, hint: 'Nothing to paste', title: t.typstClipboardNothing },
         { name: 'text', prepare: () => clipboard.copyElsewhere('hello'), hint: 'Nothing to paste', title: t.typstClipboardNothing },
         {
            name: 'typst', hint: 'Typst blocks', title: t.blockClipboardForeignNodes,
            prepare: () => {
               const Item = (globalThis as unknown as { ClipboardItem: new (entries: Record<string, Blob>) => unknown }).ClipboardItem
               clipboard.items = [new Item({ [TYPST_FORMAT]: new Blob(['{}']), 'text/plain': new Blob(['x']) }) as FakeClipboard['items'][number]]
            },
         },
         {
            name: 'newer', hint: 'Newer Documinter', title: t.typstClipboardNewer,
            prepare: () => putBlocks(JSON.stringify({ format: 'documinter.documint-blocks', version: 99, source: { kind: 'documint' }, blocks: [] })),
         },
         { name: 'unreadable', prepare: () => putBlocks('{not json'), hint: 'Cannot be read', title: t.typstClipboardMalformed },
      ]
      for (const { prepare, hint, title } of cases) {
         setSnapshot({ status: 'unknown' })
         prepare()
         await render(createElement(BlockContextMenu, blockMenuProps))
         const paste = row('Paste after')
         expect(paste.getAttribute('aria-disabled')).toBe('true')
         expect(paste.textContent).toBe(`Paste after${hint}`)
         expect(paste.title).toBe(title)
         expect(isOff('Cut')).toBe(false)
         expect(isOff('Copy')).toBe(false)
         act(() => root.render(null))
      }
   })

   it('says on a list item, a table cell and a container that the rows act on the whole block', async () => {
      const listItem = { canMoveUp: false, canMoveDown: false, canIndent: false, canUnindent: false, onMoveUp: noop, onMoveDown: noop, onIndent: noop, onUnindent: noop, onDelete: noop }
      await render(createElement(BlockContextMenu, { ...blockMenuProps, listItem }))
      expect(row('Cut').title).toBe(t.blockMenuWholeItem)
      expect(row('Copy').title).toBe(t.blockMenuWholeItem)
      expect(layout()).toContain('# List item')

      const tableCell = { rowIndex: 0, colIndex: 0, rowCount: 2, colCount: 2, onInsertRowAbove: noop, onInsertRowBelow: noop, onInsertColLeft: noop, onInsertColRight: noop, onDeleteRow: noop, onDeleteCol: noop }
      await render(createElement(BlockContextMenu, { ...blockMenuProps, tableCell }))
      expect(row('Copy').title).toBe(t.blockMenuWholeCell)
      expect(layout()).toContain('# Table cell')

      await render(createElement(BlockContextMenu, { ...blockMenuProps, isContainer: true }))
      expect(row('Cut').title).toBe(t.blockMenuWholeContainer)
      expect(row('Paste after').title).toBe(t.blockMenuWholeContainer)
   })

   it('keeps a disabled Paste reason over the whole-block tooltip', async () => {
      clipboard.items = []
      await render(createElement(BlockContextMenu, { ...blockMenuProps, isContainer: true }))
      expect(row('Paste after').title).toBe(t.typstClipboardNothing)
   })

   it('draws the French rows with their accents', async () => {
      clipboard.items = []
      await render(createElement(BlockContextMenu, blockMenuProps), 'fr')
      expect(layout().slice(0, 4)).toEqual(['# Presse-papiers', 'Couper', 'Copier', `Coller après${tf.typstMenuNothingToPaste}`])
      expect(tf.blockMenuPasteEndOfSection).toBe('Coller à la fin de la section')
   })

   it('uses no native widget', async () => {
      await render(createElement(BlockContextMenu, blockMenuProps))
      expect(document.body.querySelector('select, input, dialog, [type=checkbox]')).toBeNull()
   })
})

describe('the Structure tree block menu', () => {
   it('lists Cut, Copy, Paste after, one separator, Duplicate and Delete, and runs them by block id', async () => {
      await render(createElement(TreeBlockMenu, { secId: 'sec', blockId: 'blk', position, readOnly: null, onClose: noop }))
      expect(layout()).toEqual(['Cut', 'Copy', 'Paste after', '---', 'Duplicate block', 'Delete block'])
      for (const label of ['Cut', 'Copy', 'Paste after', 'Duplicate block', 'Delete block']) {
         act(() => row(label).click())
         await render(createElement(TreeBlockMenu, { secId: 'sec', blockId: 'blk', position, readOnly: null, onClose: noop }))
      }
      expect(calls).toEqual(['cut:blk', 'copy:blk', 'pasteAfter:blk', 'duplicate:sec:blk', 'remove:sec:blk'])
   })

   it('turns every writing row off with Read only in a read-only document, Copy staying on', async () => {
      await render(createElement(TreeBlockMenu, { secId: 'sec', blockId: 'blk', position, readOnly: 'recoveryCopy', onClose: noop }))
      expect(layout()).toEqual(['Cut' + t.blockMenuReadOnly, 'Copy', 'Paste after' + t.blockMenuReadOnly, '---', 'Duplicate block' + t.blockMenuReadOnly, 'Delete block' + t.blockMenuReadOnly])
      expect(row('Cut').title).toBe(t.blockClipboardReadOnlyCut)
      expect(row('Paste after').title).toBe(t.blockClipboardReadOnlyPaste)
      act(() => row('Cut').click())
      act(() => row('Delete block').click())
      expect(calls).toEqual([])
      act(() => row('Copy').click())
      expect(calls).toEqual(['copy:blk'])
   })
})

describe('the section menu', () => {
   const section = { id: 'sec', title: 'S', collapsed: false, blocks: [] }
   const props = { section, index: 1, isLastSection: false, position, readOnly: null as 'preview' | 'recoveryCopy' | null, onToggle: noop, onDuplicate: noop, onRemove: noop, onClose: noop }

   it('puts Paste at end of section directly under Duplicate section, with no extra separator', async () => {
      await render(createElement(SectionMenu, props))
      expect(layout()).toEqual([
         'Insert section above', 'Insert section below', '---', 'Move up', 'Move down', 'Duplicate section', 'Paste at end of section',
         '---', 'Collapse', 'Rename', '---', 'Delete section',
      ])
      act(() => row('Paste at end of section').click())
      expect(calls).toEqual(['pasteEnd:sec'])
   })

   it('turns Paste off with the same hint and sentence as the block menu', async () => {
      clipboard.items = []
      await render(createElement(SectionMenu, props))
      expect(row('Paste at end of section').textContent).toBe('Paste at end of section' + t.typstMenuNothingToPaste)
      expect(row('Paste at end of section').title).toBe(t.typstClipboardNothing)
   })

   it('turns every row that writes off with Read only in a read-only document', async () => {
      await render(createElement(SectionMenu, { ...props, readOnly: 'recoveryCopy' }))
      for (const label of ['Insert section above', 'Insert section below', 'Move up', 'Move down', 'Duplicate section', 'Paste at end of section', 'Collapse', 'Rename', 'Delete section']) {
         expect(isOff(label)).toBe(true)
         expect(row(label).textContent).toBe(label + t.blockMenuReadOnly)
         act(() => row(label).click())
      }
      expect(calls).toEqual([])
   })
})

describe('the Structure panel body in a read-only document', () => {
   const panelProps = (readOnly: 'preview' | 'recoveryCopy' | null) => ({
      sections: fixtureSections(), readOnly, onAddSection: noop, onToggleSec: noop, onDuplicateSec: noop, onRemoveSec: noop, onReorderSections: noop, onReorderBlocks: noop,
   })

   function openTreeBlockMenu(): void {
      const blockRow = document.body.querySelector('.group.flex.items-center')
      expect(blockRow).not.toBeNull()
      act(() => { blockRow?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 10, clientY: 10 })) })
   }

   it('hands readOnly to the block menu of a tree row', async () => {
      await render(createElement(StructurePanelBody, panelProps('recoveryCopy')))
      openTreeBlockMenu()
      await settle()
      expect(isOff('Cut')).toBe(true)
      expect(isOff('Delete block')).toBe(true)
      expect(isOff('Copy')).toBe(false)
      expect(row('Delete block').title).toBe(t.blockMenuReadOnlyRecovery)
   })

   it('names preview as the reason in the tree menu, Cut and Paste included', async () => {
      await render(createElement(StructurePanelBody, panelProps('preview')))
      openTreeBlockMenu()
      await settle()
      for (const label of ['Cut', 'Paste after', 'Duplicate block', 'Delete block']) expect(row(label).title).toBe(t.blockMenuReadOnlyPreview)
      expect(row('Cut').textContent).toBe('Cut' + t.blockMenuReadOnly)
   })

   it('turns the section header buttons, the add buttons and the grips off with the reason', async () => {
      for (const [reason, sentence] of [['recoveryCopy', t.blockMenuReadOnlyRecovery], ['preview', t.blockMenuReadOnlyPreview]] as const) {
         await render(createElement(StructurePanelBody, panelProps(reason)))
         const buttons = Array.from(document.body.querySelectorAll<HTMLButtonElement>('button')).filter(button => button.title === sentence)
         // Per section: Add block, Duplicate, Delete; plus the sticky Add section.
         expect(buttons.length).toBe(fixtureSections().length * 3 + 1)
         for (const button of buttons) expect(button.disabled).toBe(true)
         const grips = Array.from(document.body.querySelectorAll('[aria-roledescription="sortable"]'))
         expect(grips.length).toBeGreaterThan(0)
         for (const grip of grips) expect(grip.getAttribute('aria-disabled')).toBe('true')
      }
   })

   it('leaves the buttons and grips on in an editable document', async () => {
      await render(createElement(StructurePanelBody, panelProps(null)))
      expect(Array.from(document.body.querySelectorAll('button')).every(button => !button.disabled)).toBe(true)
      const grips = Array.from(document.body.querySelectorAll('[aria-roledescription="sortable"]'))
      for (const grip of grips) expect(grip.getAttribute('aria-disabled')).toBe('false')
   })
})
