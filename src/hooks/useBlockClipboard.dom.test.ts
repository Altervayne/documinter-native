// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement, useEffect, useRef } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { ToastProvider, useToast, type ToastEntry } from '../contexts/ToastContext'
import { installFakeClipboard, removeFakeClipboard, textOfBlob, type FakeClipboard } from '../lib/clipboard/fakeClipboard'
import { createInAppTransport, clipboardTransport } from '../lib/clipboard/clipboardTransport'
import { translations, type Lang, type T } from '../lib/i18n'
import { COALESCE_MS, HISTORY_DEPTH_CAP, applyUndo, emptyHistory, recordEdit, type DocSnapshot, type UndoHistory } from '../lib/undoHistory'
import { useUndoOffers, type UndoOffers } from './useUndoOffers'
import { useBlockClipboard, type BlockClipboard } from './useBlockClipboard'
import type { ClipboardTransport } from '../lib/clipboard/clipboardTransport'
import type { Section } from '../types'

// The block clipboard hook over a stand-in app: two tabs of sections, a per-tab history recorded the way the app's
// choke point does, the real Undo offers on toasts, and a stand-in clipboard.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const BLOCKS_FORMAT = 'web application/x-documinter-documint-blocks+json'

let container: HTMLDivElement
let root: Root
let clipboard: FakeClipboard

interface Stage {
   tabs:       Record<string, Section[]>
   active:     string
   readOnly:   Set<string>
   preview:    boolean
   histories:  Record<string, UndoHistory>
   commits:    number
   toasts:     ToastEntry[]
   clip:       BlockClipboard | null
   offers:     UndoOffers | null
   lang:       Lang
   transport:  ClipboardTransport
}

let stage: Stage

function paragraph(id: string, text: string = id): Section['blocks'][number] {
   return { id, type: 'p', richText: [{ text }] }
}

function sectionsOfA(): Section[] {
   return [
      {
         id: 'sec-a', title: 'A', collapsed: false,
         blocks: [
            paragraph('p1'), paragraph('p2'),
            { id: 'box', type: 'container', ratio: 0.5, left: [paragraph('left-1')], right: [paragraph('right-1')] },
            { id: 'table', type: 'table', handle: 'numbers', richHeaders: [[{ text: 'H' }]], richRows: [[[{ text: '1' }]]] },
         ],
      },
      { id: 'sec-a2', title: 'A2', collapsed: false, blocks: [paragraph('p3')] },
   ]
}

function sectionsOfB(): Section[] {
   return [{ id: 'sec-b', title: 'B', collapsed: false, blocks: [paragraph('q1')] }]
}

function snapshotOf(sections: Section[]): DocSnapshot {
   return { kind: 'documint', sections, meta: {}, docTheme: 'light', docAccent: '' } as unknown as DocSnapshot
}

function commit(updater: Section[] | ((sections: Section[]) => Section[])): void {
   const key = stage.active
   if (stage.readOnly.has(key)) return
   const before = stage.tabs[key]
   stage.histories[key] = recordEdit(stage.histories[key] ?? emptyHistory(), snapshotOf(before), 'sections-structural', Date.now(), COALESCE_MS, HISTORY_DEPTH_CAP, { coalesce: false })
   stage.offers?.historyChanged()
   stage.commits++
   stage.tabs[key] = typeof updater === 'function' ? updater(before) : updater
}

function undo(): void {
   const key = stage.active
   const step = applyUndo(stage.histories[key] ?? emptyHistory(), snapshotOf(stage.tabs[key]))
   if (step === null) return
   stage.histories[key] = step.history
   stage.tabs[key] = (step.snapshot as unknown as { sections: Section[] }).sections
   stage.offers?.historyChanged()
}

function Probe() {
   const { toasts } = useToast()
   const activeRef = useRef(stage.active)
   useEffect(() => { activeRef.current = stage.active })
   const offers = useUndoOffers(activeRef)
   const clip = useBlockClipboard({
      readSections: () => stage.tabs[stage.active] ?? null,
      activeTabKey: () => stage.active,
      readOnlyReason: () => stage.preview ? 'preview' : stage.readOnly.has(stage.active) ? 'recoveryCopy' : null,
      commit,
      offerUndo:    (label, edit, show) => offers.offer(label, edit, show, undo),
      t:            translations[stage.lang] as T,
   }, stage.transport)
   useEffect(() => {
      stage.toasts = toasts
      stage.clip = clip
      stage.offers = offers
   })
   return null
}

function render(): void {
   act(() => root.render(createElement(ToastProvider, { children: createElement(Probe) })))
}

async function settle(): Promise<void> {
   await act(async () => {
      for (let turn = 0; turn < 6; turn++) await new Promise(resolve => setTimeout(resolve, 2))
   })
}

async function run(action: (clip: BlockClipboard) => void): Promise<void> {
   render()
   act(() => { action(stage.clip!) })
   await settle()
}

function lastToast(): ToastEntry {
   return stage.toasts[stage.toasts.length - 1]
}

function idsOf(sections: Section[], sectionId: string): string[] {
   return sections.find(section => section.id === sectionId)!.blocks.map(block => block.id)
}

function words(): T {
   return translations[stage.lang] as T
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   clipboard = installFakeClipboard()
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
   stage = {
      tabs: { a: sectionsOfA(), b: sectionsOfB() }, active: 'a', readOnly: new Set(), preview: false, histories: {}, commits: 0,
      toasts: [], clip: null, offers: null, lang: 'en', transport: clipboardTransport,
   }
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   removeFakeClipboard()
})

describe('copy', () => {
   it('writes the block in its own format and as plain text, and leaves the document alone', async () => {
      const before = stage.tabs.a
      await run(clip => clip.copy('p1'))
      expect(clipboard.items[0].types).toEqual(expect.arrayContaining([BLOCKS_FORMAT, 'text/plain']))
      const envelope = JSON.parse(await textOfBlob(await clipboard.items[0].getType(BLOCKS_FORMAT))) as { format: string; blocks: { id: string }[] }
      expect(envelope.format).toBe('documinter.documint-blocks')
      expect(envelope.blocks.map(block => block.id)).toEqual(['p1'])
      expect(stage.tabs.a).toBe(before)
      expect(stage.commits).toBe(0)
      expect(lastToast().message).toBe('Block copied')
      expect(lastToast().type).toBe('success')
      expect(lastToast().action).toBeUndefined()
   })

   it('copies a container with both columns, and a block inside a column alone', async () => {
      await run(clip => clip.copy('box'))
      const container = JSON.parse(await textOfBlob(await clipboard.items[0].getType(BLOCKS_FORMAT))) as { blocks: { left: unknown[]; right: unknown[] }[] }
      expect(container.blocks[0].left).toHaveLength(1)
      expect(container.blocks[0].right).toHaveLength(1)
      await run(clip => clip.copy('left-1'))
      const inner = JSON.parse(await textOfBlob(await clipboard.items[0].getType(BLOCKS_FORMAT))) as { blocks: { id: string }[] }
      expect(inner.blocks.map(block => block.id)).toEqual(['left-1'])
   })

   it('says so when the clipboard refuses the write', async () => {
      clipboard.failWrite = true
      await run(clip => clip.copy('p1'))
      expect(lastToast().message).toBe('The clipboard could not be written (NotAllowedError).')
      expect(lastToast().type).toBe('error')
   })

   it('is allowed in a recovery copy', async () => {
      stage.readOnly.add('a')
      await run(clip => clip.copy('p1'))
      expect(lastToast().message).toBe('Block copied')
   })

   it('does nothing for a block that is not there', async () => {
      await run(clip => clip.copy('nope'))
      expect(stage.toasts).toHaveLength(0)
      expect(clipboard.items).toHaveLength(0)
   })
})

describe('cut', () => {
   it('removes the block once the write has resolved, with an Undo on its toast', async () => {
      await run(clip => clip.cut('p1'))
      expect(clipboard.items[0].types).toContain(BLOCKS_FORMAT)
      expect(idsOf(stage.tabs.a, 'sec-a')).toEqual(['p2', 'box', 'table'])
      expect(lastToast().message).toBe('Block cut')
      expect(lastToast().action?.label).toBe('Undo')
   })

   it('removes nothing when the write fails', async () => {
      const before = stage.tabs.a
      clipboard.failWrite = true
      await run(clip => clip.cut('p1'))
      expect(stage.tabs.a).toBe(before)
      expect(stage.commits).toBe(0)
      expect(lastToast().message).toBe('The clipboard could not be written (NotAllowedError). Nothing was cut.')
   })

   it('takes a block out of a column', async () => {
      await run(clip => clip.cut('left-1'))
      const box = stage.tabs.a[0].blocks.find(block => block.id === 'box')!
      expect(box.left).toEqual([])
      expect(box.right).toHaveLength(1)
   })

   it('is one undo step, and the Undo action restores the document exactly', async () => {
      const before = stage.tabs.a
      await run(clip => clip.cut('p1'))
      act(() => { lastToast().action!.onClick() })
      expect(stage.tabs.a).toBe(before)
   })

   it('says why in a recovery copy and removes nothing', async () => {
      const before = stage.tabs.a
      stage.readOnly.add('a')
      await run(clip => clip.cut('p1'))
      expect(stage.tabs.a).toBe(before)
      expect(lastToast().message).toBe('This recovery copy is read only, so nothing can be cut here.')
      expect(clipboard.items).toHaveLength(0)
   })

   it('says why in preview and removes nothing', async () => {
      const before = stage.tabs.a
      stage.preview = true
      await run(clip => clip.cut('p1'))
      expect(stage.tabs.a).toBe(before)
      expect(lastToast().message).toBe('Preview is read only. Turn Preview off to change the document.')
      await run(clip => clip.pasteAfter('p1'))
      expect(lastToast().message).toBe('Preview is read only. Turn Preview off to change the document.')
   })

   it('keeps the copy and removes nothing when the tab changed during the write', async () => {
      const before = stage.tabs.a
      render()
      act(() => { stage.clip!.cut('p1') })
      stage.active = 'b'
      await settle()
      expect(stage.tabs.a).toBe(before)
      expect(stage.tabs.b).toEqual(sectionsOfB())
      expect(stage.commits).toBe(0)
      expect(lastToast().message).toBe('Block copied')
   })

   it('removes nothing when the block was deleted during the write', async () => {
      render()
      act(() => { stage.clip!.cut('p1') })
      stage.tabs.a = stage.tabs.a.map(section => ({ ...section, blocks: section.blocks.filter(block => block.id !== 'p1') }))
      await settle()
      expect(stage.commits).toBe(0)
      expect(lastToast().message).toBe('Block copied')
   })
})

describe('paste', () => {
   it('lands after the block with fresh ids and leaves the clipboard readable again', async () => {
      await run(clip => clip.copy('p1'))
      await run(clip => clip.pasteAfter('p2'))
      const ids = idsOf(stage.tabs.a, 'sec-a')
      expect(ids.slice(0, 2)).toEqual(['p1', 'p2'])
      expect(ids[2]).not.toBe('p1')
      expect(ids).toHaveLength(5)
      expect(lastToast().message).toBe('Block pasted')
      expect(lastToast().type).toBe('success')
      await run(clip => clip.pasteAfter('p2'))
      expect(new Set(idsOf(stage.tabs.a, 'sec-a')).size).toBe(6)
   })

   it('lands in the column of an inner block', async () => {
      await run(clip => clip.copy('p1'))
      await run(clip => clip.pasteAfter('left-1'))
      const box = stage.tabs.a[0].blocks.find(block => block.id === 'box')!
      expect(box.left).toHaveLength(2)
      expect(box.right).toHaveLength(1)
      expect(box.left![1].id).not.toBe('p1')
   })

   it('refuses a container inside a column and says so', async () => {
      const before = stage.tabs.a
      await run(clip => clip.copy('box'))
      await run(clip => clip.pasteAfter('left-1'))
      expect(stage.tabs.a).toBe(before)
      expect(lastToast().message).toBe('Cannot paste here: a container cannot go inside a column.')
      expect(lastToast().type).toBe('error')
   })

   it('lands at the end of a section', async () => {
      await run(clip => clip.copy('p1'))
      await run(clip => clip.pasteInSection('sec-a2'))
      expect(idsOf(stage.tabs.a, 'sec-a2')).toHaveLength(2)
      expect(idsOf(stage.tabs.a, 'sec-a2')[0]).toBe('p3')
   })

   it('pastes into another tab and only there', async () => {
      await run(clip => clip.copy('p1'))
      stage.active = 'b'
      const untouched = stage.tabs.a
      await run(clip => clip.pasteAfter('q1'))
      expect(idsOf(stage.tabs.b, 'sec-b')).toHaveLength(2)
      expect(stage.tabs.a).toBe(untouched)
   })

   it('is one undo step that restores the document exactly', async () => {
      const before = stage.tabs.a
      await run(clip => clip.copy('p1'))
      await run(clip => clip.pasteAfter('p2'))
      expect(stage.tabs.a).not.toBe(before)
      undo()
      expect(stage.tabs.a).toBe(before)
   })

   it('keeps a cut and a paste inside one coalescing window as two undo steps', async () => {
      const original = stage.tabs.a
      await run(clip => clip.cut('p1'))
      const afterCut = stage.tabs.a
      await run(clip => clip.pasteAfter('p2'))
      expect(stage.commits).toBe(2)
      undo()
      expect(stage.tabs.a).toBe(afterCut)
      undo()
      expect(stage.tabs.a).toBe(original)
   })

   it('says why in a recovery copy and changes nothing', async () => {
      await run(clip => clip.copy('p1'))
      const before = stage.tabs.b
      stage.active = 'b'
      stage.readOnly.add('b')
      await run(clip => clip.pasteAfter('q1'))
      expect(stage.tabs.b).toBe(before)
      expect(lastToast().message).toBe('This recovery copy is read only, so nothing can be pasted here.')
   })

   it('does nothing when the block it names was deleted during the read', async () => {
      await run(clip => clip.copy('p1'))
      const toastsBefore = stage.toasts.length
      render()
      act(() => { stage.clip!.pasteAfter('p2') })
      stage.tabs.a = stage.tabs.a.map(section => ({ ...section, blocks: section.blocks.filter(block => block.id !== 'p2') }))
      const before = stage.tabs.a
      await settle()
      expect(stage.tabs.a).toBe(before)
      expect(stage.commits).toBe(0)
      expect(stage.toasts).toHaveLength(toastsBefore)
   })

   it('commits nothing to the wrong tab when the tab changed during the read', async () => {
      await run(clip => clip.copy('p1'))
      render()
      act(() => { stage.clip!.pasteAfter('p2') })
      stage.active = 'b'
      await settle()
      expect(stage.commits).toBe(0)
      expect(stage.tabs.b).toEqual(sectionsOfB())
   })

   it('names a duplicate anchor on a warning toast', async () => {
      await run(clip => clip.copy('table'))
      await run(clip => clip.pasteAfter('table'))
      expect(lastToast().type).toBe('warning')
      expect(lastToast().message).toBe('Block pasted. Its anchor "numbers" was already used in this document, so it is flagged as a duplicate anchor.')
   })

   it('says so for an empty clipboard, Typst nodes, a kept text and a refused read', async () => {
      await run(clip => clip.pasteAfter('p1'))
      expect(lastToast().message).toBe('Nothing to paste: the clipboard holds no blocks.')
      await clipboardTransport.write('typst-nodes', '{}', 'text')
      await run(clip => clip.pasteAfter('p1'))
      expect(lastToast().message).toBe('Typst blocks cannot be pasted into a Documint document.')
      clipboard.textOnly = true
      await run(clip => clip.copy('p1'))
      clipboard.textOnly = false
      await run(clip => clip.pasteAfter('p1'))
      expect(lastToast().message).toBe('The clipboard could not be read: it kept the text of the copy but not the blocks.')
      clipboard.failRead = true
      await run(clip => clip.pasteAfter('p1'))
      expect(lastToast().message).toBe('The clipboard could not be read (NotAllowedError).')
      expect(stage.commits).toBe(0)
   })

   it('says a payload it cannot read, and changes nothing', async () => {
      await clipboardTransport.write('documint-blocks', '{"format":"documinter.documint-blocks","version":1,"blocks":[{"type":"nope"}]}', 'x')
      await run(clip => clip.pasteAfter('p1'))
      expect(lastToast().message).toBe('The clipboard holds blocks that Documinter cannot read.')
      await clipboardTransport.write('documint-blocks', '{"format":"documinter.documint-blocks","version":9,"blocks":[]}', 'x')
      await run(clip => clip.pasteAfter('p1'))
      expect(lastToast().message).toBe('These blocks were copied by a newer Documinter and cannot be pasted here.')
      expect(stage.commits).toBe(0)
   })
})

describe('words and transports', () => {
   it('speaks French with its accents', async () => {
      stage.lang = 'fr'
      await run(clip => clip.copy('p1'))
      expect(lastToast().message).toBe('Bloc copié')
      await run(clip => clip.cut('p1'))
      expect(lastToast().action?.label).toBe('Annuler')
   })

   it('copies and pastes over the in-app transport too', async () => {
      stage.transport = createInAppTransport()
      await run(clip => clip.copy('p1'))
      await run(clip => clip.pasteAfter('p2'))
      expect(idsOf(stage.tabs.a, 'sec-a')).toHaveLength(5)
      expect(words().blockClipboardPasted).toBe('Block pasted')
   })
})

describe('outcome callbacks', () => {
   it('cut reports the block that follows the removed one, once', async () => {
      const onRemoved = vi.fn()
      await run(clip => clip.cut('p1', onRemoved))
      expect(onRemoved).toHaveBeenCalledOnce()
      expect(onRemoved).toHaveBeenCalledWith('p2')
   })

   it('cut reports the previous block at the end of the document, and null when none is left', async () => {
      const atEnd = vi.fn()
      await run(clip => clip.cut('p3', atEnd))
      expect(atEnd).toHaveBeenCalledWith('table')
      stage.tabs.a = [{ id: 'sec-a', title: 'A', collapsed: false, blocks: [paragraph('only')] }]
      const alone = vi.fn()
      await run(clip => clip.cut('only', alone))
      expect(alone).toHaveBeenCalledWith(null)
   })

   it('cut of a column block reports a block of the same column', async () => {
      stage.tabs.a = [{
         id: 'sec-a', title: 'A', collapsed: false,
         blocks: [{ id: 'box', type: 'container', ratio: 0.5, left: [paragraph('l1'), paragraph('l2')], right: [paragraph('r1')] }],
      }]
      const onRemoved = vi.fn()
      await run(clip => clip.cut('l1', onRemoved))
      expect(onRemoved).toHaveBeenCalledWith('l2')
   })

   it('cut does not report a refused or failed cut', async () => {
      const onRemoved = vi.fn()
      stage.readOnly.add('a')
      await run(clip => clip.cut('p1', onRemoved))
      stage.readOnly.clear()
      stage.preview = true
      await run(clip => clip.cut('p1', onRemoved))
      stage.preview = false
      clipboard.failWrite = true
      await run(clip => clip.cut('p1', onRemoved))
      clipboard.failWrite = false
      await run(clip => clip.cut('missing', onRemoved))
      expect(onRemoved).not.toHaveBeenCalled()
   })

   it('cut does not report when the tab changed or the block was deleted during the write', async () => {
      const onRemoved = vi.fn()
      render()
      act(() => { stage.clip!.cut('p1', onRemoved) })
      stage.active = 'b'
      await settle()
      stage.active = 'a'
      render()
      act(() => { stage.clip!.cut('p2', onRemoved) })
      stage.tabs.a = stage.tabs.a.map(section => ({ ...section, blocks: section.blocks.filter(block => block.id !== 'p2') }))
      await settle()
      expect(onRemoved).not.toHaveBeenCalled()
   })

   it('paste reports the ids of the pasted blocks, in order, once', async () => {
      await run(clip => clip.copy('p1'))
      const onPasted = vi.fn()
      await run(clip => clip.pasteAfter('p2', onPasted))
      expect(onPasted).toHaveBeenCalledOnce()
      const [pastedIds] = onPasted.mock.calls[0] as [string[]]
      expect(pastedIds).toHaveLength(1)
      expect(idsOf(stage.tabs.a, 'sec-a')[2]).toBe(pastedIds[0])
   })

   it('paste does not report a refused, empty, vanished or wrong-tab paste', async () => {
      const onPasted = vi.fn()
      await run(clip => clip.pasteAfter('p1', onPasted))
      await run(clip => clip.copy('box'))
      await run(clip => clip.pasteAfter('left-1', onPasted))
      stage.preview = true
      await run(clip => clip.pasteAfter('p1', onPasted))
      stage.preview = false
      await run(clip => clip.copy('p1'))
      render()
      act(() => { stage.clip!.pasteAfter('p2', onPasted) })
      stage.active = 'b'
      await settle()
      expect(onPasted).not.toHaveBeenCalled()
   })

   it('the menu path passes no callback and behaves as before', async () => {
      await run(clip => clip.cut('p1'))
      await run(clip => clip.pasteAfter('p2'))
      expect(idsOf(stage.tabs.a, 'sec-a')).toHaveLength(4)
      expect(lastToast().message).toBe('Block pasted')
   })
})
