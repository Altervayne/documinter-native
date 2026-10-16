// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../contexts/LangContext'
import { ToastProvider, useToast, type ToastEntry } from '../contexts/ToastContext'
import { TypstEditingProvider, type TypstEditing } from '../contexts/TypstEditingContext'
import { installFakeClipboard, removeFakeClipboard, type FakeClipboard } from '../lib/typst/clipboard/fakeClipboard'
import { createInAppTransport } from '../lib/typst/clipboard/clipboardTransport'
import { FIELD_CHIP_TEXT } from '../lib/inline'
import { TYPST_STRUCTURE_UNDO_KIND } from '../lib/typst/model/undoKinds'
import { useTypstClipboard, type TypstClipboard } from './useTypstClipboard'
import { useTypstClipboardKeys } from './useTypstClipboardKeys'
import type { Lang } from '../lib/i18n'
import type { FlowNode, NodeId, OperationResult, TypstDocument } from '../lib/typst/model/types'

// Ctrl+X, Ctrl+C and Ctrl+V on a surface wired like the page canvas and the Structure panel, over a stand-in editing
// seam that applies each commit to a local document and a stand-in clipboard.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root
let clipboard: FakeClipboard

interface Stage {
   document:   TypstDocument
   selectedId: NodeId | null
   templateMode: NodeId | null
   commits:    string[]
   selections: (NodeId | null)[]
   revealed:   NodeId[]
   toasts:     string[]
   toastEntries: ToastEntry[]
   direct:     TypstClipboard | null
   lang:       Lang
}

let stage: Stage

function text(id: string, content: string = id): FlowNode {
   return { kind: 'block', id, type: 'p', richText: [{ text: content }] }
}

function baseDocument(): TypstDocument {
   return {
      styles:  { base: 'plain' },
      masters: [{ id: 'master', name: 'Page', paper: 'a4', margins: { top: 20, right: 20, bottom: 20, left: 20 }, items: [], header: [text('header')] }],
      flow:    [{ kind: 'title', id: 'title', richText: [{ text: 'Report' }] }, text('a', 'Alpha'), text('b', 'Beta'), { kind: 'break', id: 'break', break: 'page' }],
      assets:  {},
   }
}

function Surface({ onSelect }: { onSelect: (nodeId: NodeId | null) => void }) {
   const handleKeys = useTypstClipboardKeys(onSelect)
   return createElement('div', { tabIndex: -1, onKeyDown: handleKeys, 'data-surface': '' },
      createElement('button', { type: 'button' }, 'row'),
      createElement('input', { type: 'text' }))
}

function Probe() {
   const { toasts } = useToast()
   // The in app transport, driven directly: the same hook over the other implementation.
   const direct = useTypstClipboard(inApp)
   useEffect(() => {
      stage.toasts = toasts.map(toast => toast.message)
      stage.toastEntries = toasts
      stage.direct = direct
   })
   return null
}

const inApp = createInAppTransport()

function render(): void {
   const editing = {
      document:     stage.document,
      selectedId:   stage.selectedId,
      templateMode: stage.templateMode,
      commit: (undoKind: string, operation: (document: TypstDocument) => OperationResult) => {
         // The seam may run an operation twice against the freshest state.
         operation(stage.document)
         const before = stage.document
         const result = operation(before)
         stage.document = result.document
         // As the app's choke point does: a step is recorded when the document changed (a declaration touches no node).
         if (result.document !== before) stage.commits.push(undoKind)
         return result.touched
      },
      select: (nodeId: NodeId | null) => { stage.selections.push(nodeId) },
      reveal: (nodeId: NodeId) => { stage.revealed.push(nodeId) },
   } as unknown as TypstEditing
   const surface = createElement(Surface, { onSelect: nodeId => stage.selections.push(nodeId) })
   const tree = createElement(ToastProvider, {
      children: createElement(TypstEditingProvider, { value: editing, children: [surface, createElement(Probe, { key: 'probe' })] }),
   })
   act(() => root.render(createElement(LangProvider, { lang: stage.lang, setLang: () => {}, children: tree })))
}

async function settle(): Promise<void> {
   await act(async () => {
      for (let turn = 0; turn < 6; turn++) await new Promise(resolve => setTimeout(resolve, 2))
   })
}

/** Presses Ctrl+`letter` on `selector`; true when the surface took the key (prevented the webview's own). */
async function press(letter: 'x' | 'c' | 'v', selector = 'button', extra: KeyboardEventInit = {}): Promise<boolean> {
   render()
   const target = container.querySelector(selector)
   if (target === null) throw new Error(`no ${selector}`)
   const event = new KeyboardEvent('keydown', { key: letter, code: `Key${letter.toUpperCase()}`, ctrlKey: true, bubbles: true, cancelable: true, ...extra })
   act(() => { target.dispatchEvent(event) })
   await settle()
   return event.defaultPrevented
}

function select(nodeId: NodeId | null, templateMode: NodeId | null = null): void {
   stage.selectedId = nodeId
   stage.templateMode = templateMode
}

function flowIds(): NodeId[] {
   return stage.document.flow.map(node => node.id)
}

function paragraphTexts(): string[] {
   return stage.document.flow.flatMap(node => node.kind === 'block' && node.type === 'p' ? [node.richText?.map(run => run.text).join('') ?? ''] : [])
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   clipboard = installFakeClipboard()
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
   stage = { document: baseDocument(), selectedId: null, templateMode: null, commits: [], selections: [], revealed: [], toasts: [], toastEntries: [], direct: null, lang: 'en' }
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   removeFakeClipboard()
})

describe('Ctrl+C then Ctrl+V', () => {
   it('pastes a copy after the selected node as one structural step, under a fresh id, and selects it', async () => {
      select('a')
      expect(await press('c')).toBe(true)
      expect(stage.toasts).toEqual(['Block copied'])
      expect(stage.commits).toEqual([])
      expect(await press('v')).toBe(true)
      expect(stage.commits).toEqual([TYPST_STRUCTURE_UNDO_KIND])
      expect(paragraphTexts()).toEqual(['Alpha', 'Alpha', 'Beta'])
      expect(flowIds().slice(0, 3)).toEqual(['title', 'a', flowIds()[2]])
      expect(flowIds()[2]).not.toBe('a')
      expect(stage.revealed).toEqual([flowIds()[2]])
      expect(stage.toasts.at(-1)).toBe('Block pasted')
   })

   it('leaves the text of the copy on the clipboard for other programs', async () => {
      select('b')
      await press('c')
      expect(clipboard.items).toHaveLength(1)
      const plain = clipboard.items[0].entries['text/plain']
      expect(await new Promise<string>(resolve => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.readAsText(plain) })).toBe('Beta')
   })

   it('says it in French when the app is', async () => {
      stage.lang = 'fr'
      select('a')
      await press('c')
      expect(stage.toasts).toEqual(['Bloc copié'])
      await press('v')
      expect(stage.toasts.at(-1)).toBe('Bloc collé')
      clipboard.copyElsewhere('mots')
      await press('v')
      expect(stage.toasts.at(-1)).toBe('Rien à coller : le presse-papiers ne contient aucun bloc.')
   })

   it('pastes at the end of the main flow with nothing selected', async () => {
      select('a')
      await press('c')
      select(null)
      expect(await press('v')).toBe(true)
      expect(flowIds().length).toBe(5)
      expect(paragraphTexts().at(-1)).toBe('Alpha')
   })

   it('asks for a block in template mode with nothing selected, and pastes nothing', async () => {
      select('a')
      await press('c')
      select(null, 'master')
      expect(await press('v')).toBe(true)
      expect(stage.commits).toEqual([])
      expect(stage.toasts.at(-1)).toBe('Select a block to paste after.')
   })

   it('pastes into the edited page template in template mode', async () => {
      select('a')
      await press('c')
      select('header', 'master')
      await press('v')
      expect(stage.document.masters[0].header?.length).toBe(2)
      expect(flowIds()).toEqual(['title', 'a', 'b', 'break'])
   })

   it('copies a node with the placed items anchored to it and pastes them together', async () => {
      stage.document = {
         ...baseDocument(),
         flow: [
            { kind: 'placed', id: 'note', dx: { unit: 'mm', value: 1 }, dy: { unit: 'mm', value: 2 }, body: [text('note-text')] },
            text('a', 'Alpha'),
            text('b', 'Beta'),
         ],
      }
      select('a')
      await press('c')
      expect(stage.toasts.at(-1)).toBe('2 blocks copied (the block and its placed items)')
      select('b')
      await press('v')
      expect(stage.document.flow.map(node => node.kind)).toEqual(['placed', 'block', 'block', 'placed', 'block'])
      expect(stage.toasts.at(-1)).toBe('2 blocks pasted')
   })
})

describe('Ctrl+X', () => {
   it('copies the node, removes it as one structural step, selects the next one and says so', async () => {
      select('a')
      expect(await press('x')).toBe(true)
      expect(flowIds()).toEqual(['title', 'b', 'break'])
      expect(stage.commits).toEqual([TYPST_STRUCTURE_UNDO_KIND])
      expect(stage.selections).toEqual(['b'])
      expect(stage.toasts).toEqual(['Block cut'])
      select('title')
      await press('v')
      expect(paragraphTexts()).toEqual(['Alpha', 'Beta'])
   })

   it('removes nothing when the clipboard refuses the write, and says why', async () => {
      clipboard.failWrite = true
      select('a')
      expect(await press('x')).toBe(true)
      expect(flowIds()).toEqual(['title', 'a', 'b', 'break'])
      expect(stage.commits).toEqual([])
      expect(stage.toasts).toEqual(['The clipboard could not be written (NotAllowedError). Nothing was cut.'])
   })

   it('refuses page template content outside template mode, as Delete does, and leaves the clipboard alone', async () => {
      select('header')
      expect(await press('x')).toBe(true)
      expect(stage.document.masters[0].header?.length).toBe(1)
      expect(clipboard.items).toEqual([])
      expect(stage.toasts).toEqual(['This block cannot be cut here.'])
   })

   it('cuts page template content in template mode', async () => {
      select('header', 'master')
      await press('x')
      expect(stage.document.masters[0].header).toEqual([])
      expect(stage.toasts).toEqual(['Block cut'])
   })
})

describe('what a paste says when it cannot paste', () => {
   it('reports an empty clipboard and a foreign copy as nothing to paste', async () => {
      select('a')
      await press('v')
      expect(stage.toasts.at(-1)).toBe('Nothing to paste: the clipboard holds no blocks.')
      clipboard.copyElsewhere('words')
      await press('v')
      expect(stage.toasts.at(-1)).toBe('Nothing to paste: the clipboard holds no blocks.')
      expect(stage.commits).toEqual([])
   })

   it('reports a refused read with the reason, never silently', async () => {
      select('a')
      await press('c')
      clipboard.failRead = true
      await press('v')
      expect(stage.toasts.at(-1)).toBe('The clipboard could not be read (NotAllowedError).')
      expect(stage.commits).toEqual([])
   })

   it('reports a clipboard that kept the text of the copy but dropped the blocks', async () => {
      clipboard.textOnly = true
      select('a')
      await press('c')
      await press('v')
      expect(stage.toasts.at(-1)).toBe('The clipboard could not be read: it kept the text of the copy but not the blocks.')
   })

   it('reports blocks it cannot read, and blocks from a newer Documinter', async () => {
      select('a')
      await press('c')
      const payload = await new Promise<string>(resolve => {
         const reader = new FileReader()
         reader.onload = () => resolve(String(reader.result))
         reader.readAsText(clipboard.items[0].entries['web application/x-documinter-typst-nodes+json'])
      })
      const withEnvelope = (change: (envelope: Record<string, unknown>) => void): void => {
         const envelope = JSON.parse(payload) as Record<string, unknown>
         change(envelope)
         clipboard.items[0].entries['web application/x-documinter-typst-nodes+json'] = new Blob([JSON.stringify(envelope)])
      }
      withEnvelope(envelope => { envelope.nodes = 'nope' })
      await press('v')
      expect(stage.toasts.at(-1)).toBe('The clipboard holds blocks that Documinter cannot read.')
      withEnvelope(envelope => { envelope.version = 99 })
      await press('v')
      expect(stage.toasts.at(-1)).toBe('These blocks were copied by a newer Documinter and cannot be pasted here.')
      expect(stage.commits).toEqual([])
   })

   it('names the reason when the place refuses the blocks', async () => {
      select('break')
      await press('c')
      select('header', 'master')
      await press('v')
      expect(stage.toasts.at(-1)).toBe('Cannot paste here: a page break or a Repeat cannot go in a page template.')
      expect(stage.commits).toEqual([])
   })
})

describe('the wait between the key and the paste', () => {
   it('does nothing when the node it was to land after is gone by the time the clipboard is read', async () => {
      select('a')
      await press('c')
      select('b')
      render()
      const target = container.querySelector('button')!
      act(() => { target.dispatchEvent(new KeyboardEvent('keydown', { key: 'v', code: 'KeyV', ctrlKey: true, bubbles: true, cancelable: true })) })
      // The node is deleted before the read comes back.
      stage.document = { ...stage.document, flow: stage.document.flow.filter(node => node.id !== 'b') }
      const toastsBefore = stage.toasts.length
      await settle()
      expect(flowIds()).toEqual(['title', 'a', 'break'])
      expect(stage.commits).toEqual([])
      expect(stage.revealed).toEqual([])
      expect(stage.toasts.length).toBe(toastsBefore)
   })

   it('lands on the document as it is when the clipboard answers, not as it was at the key', async () => {
      select('a')
      await press('c')
      render()
      const target = container.querySelector('button')!
      act(() => { target.dispatchEvent(new KeyboardEvent('keydown', { key: 'v', code: 'KeyV', ctrlKey: true, bubbles: true, cancelable: true })) })
      stage.document = { ...stage.document, flow: [...stage.document.flow.slice(0, 2), text('late', 'Late'), ...stage.document.flow.slice(2)] }
      await settle()
      expect(paragraphTexts()).toEqual(['Alpha', 'Alpha', 'Late', 'Beta'])
   })
})

describe('what a landed paste says', () => {
   it('counts the data fields the document does not declare', async () => {
      stage.document = {
         ...baseDocument(),
         flow: [text('plain'), { kind: 'block', id: 'chipped', type: 'p', richText: [{ text: FIELD_CHIP_TEXT, field: 'customer' }] }],
      }
      select('chipped')
      await press('c')
      select('plain')
      await press('v')
      expect(stage.toasts.at(-1)).toContain('Block pasted. It reads 1 data field this document does not declare.')
      expect(stage.document.flow).toHaveLength(3)
   })
})

describe('where the keys step aside', () => {
   it('leaves native copy and paste to a text field', async () => {
      select('a')
      for (const letter of ['x', 'c', 'v'] as const) expect(await press(letter, 'input')).toBe(false)
      expect(clipboard.items).toEqual([])
      expect(stage.toasts).toEqual([])
   })

   it('leaves the keys to a menu or modal open over the surface', async () => {
      const menu = document.createElement('div')
      menu.className = 'z-[9999]'
      document.body.appendChild(menu)
      select('a')
      for (const letter of ['x', 'c', 'v'] as const) expect(await press(letter)).toBe(false)
      menu.remove()
      expect(clipboard.items).toEqual([])
   })

   it('takes neither Cut nor Copy with nothing selected, and no held key', async () => {
      select(null)
      expect(await press('x')).toBe(false)
      expect(await press('c')).toBe(false)
      select('a')
      expect(await press('c', 'button', { repeat: true })).toBe(false)
      expect(await press('c', 'button', { shiftKey: true })).toBe(false)
      expect(clipboard.items).toEqual([])
   })
})

describe('the other transport', () => {
   it('copies and pastes the same way through the in app store', async () => {
      select('a')
      render()
      await act(async () => { stage.direct?.copy('a') })
      await settle()
      expect(clipboard.items[0].types).toEqual(['text/plain'])
      await act(async () => { stage.direct?.paste({ kind: 'after', nodeId: 'b' }) })
      await settle()
      expect(paragraphTexts()).toEqual(['Alpha', 'Beta', 'Alpha'])
      clipboard.copyElsewhere('something else')
      await act(async () => { stage.direct?.paste({ kind: 'after', nodeId: 'b' }) })
      await settle()
      expect(paragraphTexts()).toEqual(['Alpha', 'Beta', 'Alpha'])
      expect(stage.toasts.at(-1)).toBe('Nothing to paste: the clipboard holds no blocks.')
   })
})

describe('"Declare them"', () => {
   const SOURCE_PRESS = { fields: [{ key: 'customer', type: 'string' as const }, { key: 'total', type: 'number' as const }], samples: [] }

   function chipped(id: string, field: string): FlowNode {
      return { kind: 'block', id, type: 'p', richText: [{ text: FIELD_CHIP_TEXT, field }] }
   }

   /** Copies a block reading `customer` from a document declaring it, then moves to one that does not. */
   async function pasteIntoDocumentWithoutFields(): Promise<void> {
      stage.document = { ...baseDocument(), press: SOURCE_PRESS, flow: [text('plain'), chipped('chipped', 'customer')] }
      select('chipped')
      await press('c')
      stage.document = { ...baseDocument(), flow: [text('plain')] }
      select('plain')
      await press('v')
   }

   function declareAction(): { label: string; onClick: () => void } | undefined {
      return stage.toastEntries.at(-1)?.action
   }

   it('is offered on the paste toast that reports unknown fields, and declares them as one more undo step with no sample value', async () => {
      await pasteIntoDocumentWithoutFields()
      expect(stage.toasts.at(-1)).toContain('1 data field this document does not declare')
      expect(declareAction()?.label).toBe('Declare them')
      expect(stage.commits).toEqual([TYPST_STRUCTURE_UNDO_KIND])
      act(() => declareAction()?.onClick())
      expect(stage.commits).toEqual([TYPST_STRUCTURE_UNDO_KIND, TYPST_STRUCTURE_UNDO_KIND])
      expect(stage.document.press?.fields).toEqual([{ key: 'customer', type: 'string' }])
      expect(stage.document.press?.samples).toEqual([])
      expect(stage.toasts.at(-1)).toBe('Declared 1 data field.')
   })

   it('is not offered when the paste reported nothing unknown, or when the copy carried no declaration for it', async () => {
      select('a')
      await press('c')
      await press('v')
      expect(declareAction()).toBeUndefined()
      stage.document = { ...baseDocument(), flow: [text('plain'), chipped('chipped', 'customer')] }
      select('chipped')
      await press('c')
      select('plain')
      await press('v')
      expect(stage.toasts.at(-1)).toContain('1 data field this document does not declare')
      expect(declareAction()).toBeUndefined()
   })

   it('declares only what is still missing, counts it, and never reads the clipboard again', async () => {
      stage.document = { ...baseDocument(), press: SOURCE_PRESS, flow: [text('plain'), { kind: 'block', id: 'both', type: 'p', richText: [{ text: FIELD_CHIP_TEXT, field: 'customer' }, { text: FIELD_CHIP_TEXT, field: 'total' }] }] }
      select('both')
      await press('c')
      stage.document = { ...baseDocument(), flow: [text('plain')] }
      select('plain')
      await press('v')
      expect(stage.toasts.at(-1)).toContain('2 data fields this document does not declare')
      // The author declared `total` by hand in the meantime, and the clipboard changed under the toast.
      stage.document = { ...stage.document, press: { fields: [{ key: 'total', type: 'number' }], samples: [] } }
      clipboard.copyElsewhere('something else')
      act(() => declareAction()?.onClick())
      expect(stage.document.press?.fields.map(field => field.key)).toEqual(['total', 'customer'])
      expect(stage.toasts.at(-1)).toBe('Declared 1 data field.')
   })

   it('does nothing once the pasted block is gone, and says there is nothing left', async () => {
      await pasteIntoDocumentWithoutFields()
      const action = declareAction()
      stage.document = { ...stage.document, flow: stage.document.flow.filter(node => node.id === 'plain') }
      const commitsBefore = stage.commits.length
      act(() => action?.onClick())
      expect(stage.commits.length).toBe(commitsBefore)
      expect(stage.document.press).toBeUndefined()
      expect(stage.toasts.at(-1)).toBe('Nothing left to declare.')
   })

   it('speaks French', async () => {
      stage.lang = 'fr'
      await pasteIntoDocumentWithoutFields()
      expect(declareAction()?.label).toBe('Les déclarer')
      act(() => declareAction()?.onClick())
      expect(stage.toasts.at(-1)).toBe('1 champ de données déclaré.')
   })
})
