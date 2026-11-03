// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement, useEffect, useRef, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../../contexts/LangContext'
import { SampleWindowProvider, useSampleWindow } from '../../contexts/SampleWindowContext'
import { ToastProvider, useToast } from '../../contexts/ToastContext'
import { TypstEditingProvider, type TypstEditing } from '../../contexts/TypstEditingContext'
import { translations, type Lang } from '../../lib/i18n'
import { shortcutText } from '../../lib/shortcuts/shortcutText'
import { TYPST_STRUCTURE_UNDO_KIND } from '../../lib/typst/model/undoKinds'
import { buildTreeInvoiceDocument, CUSTOM_NUMBERING, TREE_SAMPLES, TREE_TABLE_ID } from '../../lib/typst/pressGate/invoiceTreeDocument'
import { SampleDataWindow } from '.'
import type { BlockNode, NodeId, OperationResult, SampleId, TreeNumbering, TypstDocument } from '../../lib/typst/model/types'

// The Sample data window's outline over a stand-in editing seam that applies every commit and keeps the history an
// Undo toast steps back through: the number cell's keys, the row buttons and menu, folding, the warnings and Show.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const en = translations.en
const fr = translations.fr

interface Commit { kind: string; coalesce: boolean | undefined }

let container: HTMLDivElement
let root: Root
let commits: Commit[]
let history: TypstDocument[]
const scene: { document: TypstDocument } = { document: buildTreeInvoiceDocument() }

interface Line { label: string; qty: number; total: number; billed?: boolean; sub_lines?: Line[] }

function lines(sampleId: SampleId = TREE_SAMPLES.march): Line[] {
   return JSON.parse(scene.document.press!.samples.find(sample => sample.id === sampleId)!.json).lines
}

type ShowToast = (action: { label: string; onClick: () => void } | undefined) => string

// The editing seam's pieces live outside the component: they move the shared document and its history.
function applyCommit(kind: string, operation: (value: TypstDocument) => OperationResult, options: { coalesce?: boolean } | undefined, setDocument: (document: TypstDocument) => void): readonly string[] {
   const result = operation(scene.document)
   if (result.document === scene.document) return []
   commits.push({ kind, coalesce: options?.coalesce })
   history.push(scene.document)
   scene.document = result.document
   setDocument(result.document)
   return result.touched
}

function undoStep(setDocument: (document: TypstDocument) => void): void {
   const previous = history.pop()
   if (previous === undefined) return
   scene.document = previous
   setDocument(previous)
}

function offerUndoStep(label: string, edit: () => void, show: ShowToast, setDocument: (document: TypstDocument) => void): void {
   const before = history.length
   edit()
   show(history.length > before ? { label, onClick: () => undoStep(setDocument) } : undefined)
}

function Harness({ initial, sampleId, selectedId }: { initial: TypstDocument; sampleId: SampleId; selectedId: NodeId | null }) {
   const [document, setDocument] = useState(initial)
   const editing = {
      document,
      commit: (kind: string, operation: (value: TypstDocument) => OperationResult, options?: { coalesce?: boolean }) => applyCommit(kind, operation, options, setDocument),
      offerUndo: (label: string, edit: () => void, show: ShowToast) => offerUndoStep(label, edit, show, setDocument),
      applyView: () => {},
      selectedId,
      sampleRequest: null,
      requestSample: () => {},
   } as unknown as TypstEditing
   return createElement(TypstEditingProvider, { value: editing, children: createElement(SampleWindowProvider, { children: createElement(Opener, { sampleId }) }) })
}

function Opener({ sampleId }: { sampleId: SampleId }) {
   const { open } = useSampleWindow()
   const opened = useRef(false)
   useEffect(() => {
      if (opened.current) return
      opened.current = true
      open(sampleId)
   }, [open, sampleId])
   return createElement(SampleDataWindow)
}

function ToastList() {
   const { toasts } = useToast()
   return createElement('div', { 'data-toasts': true }, toasts.map(toast => createElement('p', { key: toast.id },
      createElement('span', null, toast.message),
      toast.action === undefined ? null : createElement('button', { type: 'button', 'data-toast-action': true, onClick: toast.action.onClick }, toast.action.label),
   )))
}

function show(document: TypstDocument = buildTreeInvoiceDocument(), options: { lang?: Lang; sampleId?: SampleId; selectedId?: NodeId } = {}): void {
   scene.document = document
   history = []
   act(() => root.render(createElement(LangProvider, {
      lang: options.lang ?? 'en', setLang: () => {},
      children: createElement(ToastProvider, {
         children: [
            createElement(ToastList, { key: 'toasts' }),
            createElement(Harness, { key: 'harness', initial: document, sampleId: options.sampleId ?? TREE_SAMPLES.march, selectedId: options.selectedId ?? null }),
         ],
      }),
   })))
}

// ###########
// # HELPERS #
// ###########

function click(element: Element | null | undefined): void {
   if (element === null || element === undefined) throw new Error('nothing to click')
   act(() => (element as HTMLElement).click())
}

function key(element: Element, name: string, modifiers: { shift?: boolean; alt?: boolean } = {}): KeyboardEvent {
   const event = new KeyboardEvent('keydown', { key: name, shiftKey: modifiers.shift, altKey: modifiers.alt, bubbles: true, cancelable: true })
   act(() => { element.dispatchEvent(event) })
   return event
}

function rowOf(trail: string): HTMLElement {
   const found = document.body.querySelector<HTMLElement>(`tr[data-trail="${trail}"]`)
   if (found === null) throw new Error(`no row ${trail}`)
   return found
}

function numberCell(trail: string): HTMLElement {
   return rowOf(trail).querySelector<HTMLElement>('[data-outline-number]')!
}

function badgeOf(trail: string): HTMLElement {
   return numberCell(trail).querySelector<HTMLElement>('[data-level-badge]')!
}

function numberHeader(): HTMLElement {
   return document.body.querySelector<HTMLElement>('thead th')!
}

function labelInput(trail: string): HTMLInputElement {
   return rowOf(trail).querySelector<HTMLInputElement>('input[aria-label="label"]')!
}

function totalInput(trail: string): HTMLInputElement {
   return rowOf(trail).querySelector<HTMLInputElement>('input[aria-label="total"]')!
}

function rowButton(trail: string, label: string): HTMLButtonElement {
   const found = rowOf(trail).querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)
   if (found === null) throw new Error(`no ${label} button on ${trail}`)
   return found
}

function typeInto(input: HTMLInputElement, text: string, then: 'blur' | 'stay' = 'blur'): void {
   act(() => input.focus())
   act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, text)
      input.dispatchEvent(new Event('input', { bubbles: true }))
   })
   if (then === 'blur') act(() => input.blur())
}

function labelsShown(): string[] {
   return Array.from(document.body.querySelectorAll<HTMLInputElement>('tr[data-trail] input[aria-label="label"]')).map(input => input.value)
}

function outlinesShown(): string[] {
   return Array.from(document.body.querySelectorAll<HTMLElement>('tr[data-trail] [data-outline-text]')).map(cell => cell.textContent ?? '')
}

function focusedOutline(): string | null {
   const active = document.activeElement
   return active instanceof HTMLElement && active.hasAttribute('data-outline-number') ? active.querySelector('[data-outline-text]')!.textContent : null
}

function footerText(): string {
   return Array.from(document.body.querySelectorAll('.border-t')).map(element => element.textContent).join(' | ')
}

function toastTexts(): string[] {
   return Array.from(document.body.querySelectorAll('[data-toasts] span')).map(element => element.textContent ?? '')
}

function toastAction(): HTMLButtonElement {
   const found = document.body.querySelector<HTMLButtonElement>('[data-toast-action]')
   if (found === null) throw new Error('no toast action')
   return found
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
   commits = []
   history = []
   // jsdom lays nothing out, so it has no scrolling.
   Element.prototype.scrollIntoView = () => {}
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   document.body.innerHTML = ''
})

// #########
// # DRAWN #
// #########

describe('the outline', () => {
   it('draws the tree in reading order with the outline number and the level in the number cell', () => {
      show()
      expect(outlinesShown()).toHaveLength(18)
      expect(outlinesShown().slice(0, 6)).toEqual(['1', '1.1', '1.2', '1.2.1', '1.2.2', '1.3'])
      expect(labelsShown().slice(0, 3)).toEqual(['Guest books, bound', 'Cover, cloth', 'Sewn text block'])
      expect(numberCell('0.1.0').getAttribute('title')).toBe('1.2.1, Level 3')
      expect(numberCell('0.1.0').getAttribute('aria-label')).toBe('1.2.1, Level 3')
      expect(numberCell('0.1.0').querySelector('[data-level-badge]')!.textContent).toBe('L3')
      expect(document.body.textContent).toContain('18 items, 3 levels')
   })

   it('steps the first cell in 12 px per level, stopping at the depth the page stops indenting at', () => {
      show(undefined, { sampleId: TREE_SAMPLES.deep })
      const indent = (trail: string) => (labelInput(trail).closest('div[style]') as HTMLElement).style.paddingLeft
      expect(indent('0')).toBe('0px')
      expect(indent('0.0')).toBe('12px')
      expect(indent('0.0.0.0.0.0')).toBe('60px')
      expect(indent('0.0.0.0.0.1.0.0')).toBe('60px')
   })

   it('lists the keys of the number cell in the footer, and only for a tree', () => {
      show()
      expect(footerText()).toContain(en.typstTreeKeysHint)
      expect(footerText()).toContain('Shift+Tab')
      expect(footerText()).toContain(shortcutText('sampleMoveUp', en))
   })

   it('words everything in French with its accents', () => {
      show(undefined, { lang: 'fr' })
      expect(document.body.textContent).toContain('18 éléments, 3 niveaux')
      expect(footerText()).toContain(fr.typstTreeKeysHint)
      expect(rowButton('0', fr.typstTreeAddSub)).not.toBeNull()
      expect(numberCell('0').getAttribute('title')).toBe('1, Niveau 1')
      expect(numberCell('0').querySelector('[data-level-badge]')!.textContent).toBe('N1')
   })
})

// ##########
// # CUSTOM #
// ##########

describe('the outline under a custom numbering', () => {
   /** The tree invoice numbered by `numbering` on its table. */
   function numbered(numbering: TreeNumbering): TypstDocument {
      return buildTreeInvoiceDocument({ numbering })
   }

   it('writes every number as the page prints it, with the level in a badge', () => {
      show(numbered(CUSTOM_NUMBERING))
      expect(outlinesShown().slice(0, 6)).toEqual(['Art. 1', '1-A', '1-B', '1-B-a)', '1-B-b)', '1-C'])
      expect(badgeOf('0').textContent).toBe('L1')
      expect(badgeOf('0.1.0').textContent).toBe('L3')
      expect(numberCell('0.1.0').getAttribute('title')).toBe('1-B-a), Level 3')
      expect(numberCell('0.1.0').getAttribute('aria-label')).toBe('1-B-a), Level 3')
      expect(badgeOf('0.1.0').className).not.toContain('text-yellow')
   })

   it('words the badge and the tooltip in French', () => {
      show(numbered(CUSTOM_NUMBERING), { lang: 'fr' })
      expect(badgeOf('0.1.0').textContent).toBe('N3')
      expect(numberCell('0.1.0').getAttribute('title')).toBe('1-B-a), Niveau 3')
   })

   it('draws a level that prints no number as its badge alone, and tells the level in the tooltip', () => {
      show(numbered(CUSTOM_NUMBERING), { sampleId: TREE_SAMPLES.deep })
      expect(outlinesShown()[3]).toBe('')
      expect(badgeOf('0.0.0.0').textContent).toBe('L4')
      expect(numberCell('0.0.0.0').getAttribute('title')).toBe('Level 4')
      expect(numberCell('0.0.0.0').getAttribute('aria-label')).toBe('Level 4')
   })

   it('turns the badge, the number and the warning amber from level 5, as before', () => {
      show(numbered(CUSTOM_NUMBERING), { sampleId: TREE_SAMPLES.deep })
      expect(outlinesShown()[4]).toBe('(1-A-a-I)')
      const fifth = numberCell('0.0.0.0.0')
      expect(badgeOf('0.0.0.0.0').textContent).toBe('L5')
      expect(badgeOf('0.0.0.0.0').className).toContain('text-yellow')
      expect(badgeOf('0.0.0.0.0').className).toContain('border-yellow')
      expect(fifth.querySelector('[data-outline-text]')!.className).toContain('text-yellow')
      expect(fifth.querySelector('svg.text-yellow')).not.toBeNull()
      expect(badgeOf('0.0.0.0').className).not.toContain('text-yellow')
      expect(numberCell('0.0.0.0').querySelector('svg.text-yellow')).toBeNull()
   })

   it('keeps the cell at 108 px for a short number, with the header column to match', () => {
      show()
      expect(numberCell('0').style.width).toBe('108px')
      expect(numberHeader().style.width).toBe('116px')
   })

   it('grows the cell to the widest number, the header column going along', () => {
      show(numbered({ levels: [{ style: 'decimal', before: 'Article ' }, { style: 'decimal', parents: true }] }))
      expect(outlinesShown()[0]).toBe('Article 1')
      expect(numberCell('0').style.width).toBe('115px')
      expect(numberHeader().style.width).toBe('123px')
      expect(numberCell('0.1').style.width).toBe('115px')
   })

   it('stops growing at 170 px, and the tooltip holds the whole number', () => {
      show(numbered(CUSTOM_NUMBERING), { sampleId: TREE_SAMPLES.deep })
      expect(numberCell('0').style.width).toBe('170px')
      expect(numberHeader().style.width).toBe('178px')
      const deepest = numberCell('0.0.0.0.0.1.0.0')
      expect(deepest.querySelector('[data-outline-text]')!.textContent!.length).toBeGreaterThan(14)
      expect(deepest.getAttribute('title')).toBe(`${deepest.querySelector('[data-outline-text]')!.textContent}, Level 8`)
   })

   /** The custom-numbered table, then a second one walking the same tree in letters. */
   function twoTables(): TypstDocument {
      const base = buildTreeInvoiceDocument({ numbering: CUSTOM_NUMBERING })
      const table = base.flow.find((node): node is BlockNode => node.id === TREE_TABLE_ID)!
      const second: BlockNode = { ...table, id: 'second-lines', rowBindings: table.rowBindings!.map(binding => ({ ...binding, numbering: 'letters' as const })) }
      return { ...base, flow: [...base.flow, second] }
   }

   it('numbers the outline as the first tree table does when none is selected', () => {
      show(twoTables())
      expect(outlinesShown().slice(0, 4)).toEqual(['Art. 1', '1-A', '1-B', '1-B-a)'])
   })

   it('numbers the outline as the selected tree table does when it prints the array', () => {
      show(twoTables(), { selectedId: 'second-lines' })
      expect(outlinesShown().slice(0, 4)).toEqual(['1', '1.a', '1.b', '1.b.i'])
   })

   it('words the sum warning with the printed number', () => {
      show(numbered(CUSTOM_NUMBERING))
      typeInto(totalInput('0.1'), '560')
      click(Array.from(document.body.querySelectorAll('button')).find(button => button.textContent!.includes('2 warnings')))
      expect(footerText()).toContain('Guest books, bound (Art. 1)')
      expect(footerText()).toContain('Sewn text block (1-B)')
   })
})

// ########
// # KEYS #
// ########

describe('the number cell keys', () => {
   it('Tab makes the item the last sub-item of the item above, with its own sub-items, and keeps the focus on it', () => {
      show()
      act(() => numberCell('1').focus())
      const event = key(numberCell('1'), 'Tab')
      expect(event.defaultPrevented).toBe(true)
      const data = lines()
      expect(data).toHaveLength(3)
      expect(data[0].sub_lines!.map(line => line.label)).toEqual(['Cover, cloth', 'Sewn text block', 'Endpapers, marbled', 'Slipcases'])
      expect(data[0].sub_lines![3].sub_lines).toHaveLength(3)
      expect(focusedOutline()).toBe('1.4')
      expect(commits).toEqual([{ kind: TYPST_STRUCTURE_UNDO_KIND, coalesce: false }])
   })

   it('Shift+Tab puts the item right after its parent', () => {
      show()
      key(numberCell('0.0'), 'Tab', { shift: true })
      expect(lines().map(line => line.label)).toEqual(['Guest books, bound', 'Cover, cloth', 'Slipcases', 'Proofs and samples', 'Delivery, two pickups'])
      expect(focusedOutline()).toBe('2')
    })

   it('Alt+Down and Alt+Up reorder among siblings, sub-items going along', () => {
      show()
      key(numberCell('0'), 'ArrowDown', { alt: true })
      expect(lines().map(line => line.label).slice(0, 2)).toEqual(['Slipcases', 'Guest books, bound'])
      expect(lines()[1].sub_lines).toHaveLength(3)
      expect(focusedOutline()).toBe('2')
      key(numberCell('1'), 'ArrowUp', { alt: true })
      expect(lines().map(line => line.label).slice(0, 2)).toEqual(['Guest books, bound', 'Slipcases'])
      expect(focusedOutline()).toBe('1')
   })

   it('Enter adds an item below with a quantity of 1 and a total of 0, and focuses its first cell', () => {
      show()
      key(numberCell('1'), 'Enter')
      expect(lines()[2]).toEqual({ label: '', qty: 1, total: 0, billed: false })
      expect(lines()).toHaveLength(5)
      const active = document.activeElement as HTMLInputElement
      expect(active.getAttribute('aria-label')).toBe('label')
      expect(active.value).toBe('')
      expect(rowOf('2').contains(active)).toBe(true)
   })

   it('Delete removes the item with its sub-items and offers Undo on a toast', () => {
      show()
      key(numberCell('0.1'), 'Delete')
      expect(lines()[0].sub_lines!.map(line => line.label)).toEqual(['Cover, cloth', 'Endpapers, marbled'])
      expect(toastTexts()).toEqual(['Deleted Sewn text block and 2 sub-items.'])
      expect(toastAction().textContent).toBe('Undo')
      // The neighbour that took its place is selected and focused.
      expect(focusedOutline()).toBe('1.2')
      click(toastAction())
      expect(lines()[0].sub_lines!.map(line => line.label)).toEqual(['Cover, cloth', 'Sewn text block', 'Endpapers, marbled'])
      expect(lines()[0].sub_lines![1].sub_lines).toHaveLength(2)
   })

   it('names a deleted leaf alone in its toast', () => {
      show()
      key(numberCell('0.0'), 'Backspace')
      expect(toastTexts()).toEqual(['Deleted Cover, cloth.'])
   })

   it('says why a verb cannot run: nothing above to indent under, already at the top level, first and last', () => {
      show()
      // A refused Tab says why and is not taken: the focus moves on, so the number cells are no trap.
      const tab = key(numberCell('0'), 'Tab')
      expect(tab.defaultPrevented).toBe(false)
      expect(key(numberCell('0'), 'Tab', { shift: true }).defaultPrevented).toBe(false)
      key(numberCell('0'), 'ArrowUp', { alt: true })
      key(numberCell('3'), 'ArrowDown', { alt: true })
      expect(toastTexts()).toEqual([en.typstTreeNeedsAbove, en.typstTreeTopLevel, en.typstTreeFirstHere, en.typstTreeLastHere])
      expect(commits).toEqual([])
   })

   it('leaves Ctrl and Meta chords alone', () => {
      show()
      const event = new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true, cancelable: true })
      act(() => { numberCell('0').dispatchEvent(event) })
      expect(event.defaultPrevented).toBe(false)
      expect(commits).toEqual([])
   })
})

describe('the keys in a text field', () => {
   it('never take Tab from a field: it keeps moving between cells', () => {
      show()
      const input = labelInput('1')
      act(() => input.focus())
      for (const shift of [false, true]) {
         const event = key(input, 'Tab', { shift })
         expect(event.defaultPrevented).toBe(false)
      }
      expect(commits).toEqual([])
      expect(lines()).toHaveLength(4)
      // Nor Alt+Arrow, Delete or Backspace: a field keeps its own keys.
      for (const name of ['Delete', 'Backspace']) expect(key(input, name).defaultPrevented).toBe(false)
      expect(commits).toEqual([])
   })

   it('Enter in the first cell commits what was typed and adds an item below', () => {
      show()
      const input = labelInput('1')
      typeInto(input, 'Slipcases, linen', 'stay')
      key(input, 'Enter')
      expect(lines().map(line => line.label)).toEqual(['Guest books, bound', 'Slipcases, linen', '', 'Proofs and samples', 'Delivery, two pickups'])
      expect((document.activeElement as HTMLInputElement).value).toBe('')
      expect(commits.map(commit => commit.kind)).toEqual([expect.stringContaining('sample'), TYPST_STRUCTURE_UNDO_KIND])
   })

   it('Enter in another cell only commits it', () => {
      show()
      const input = totalInput('1')
      typeInto(input, '1000', 'stay')
      key(input, 'Enter')
      expect(lines()[1].total).toBe(1000)
      expect(lines()).toHaveLength(4)
   })

   it('parses a total when the field is left, and puts a non-number back', () => {
      show()
      typeInto(totalInput('3'), '180,5', 'blur')
      expect(lines()[3].total).toBe(180.5)
      const before = commits.length
      typeInto(totalInput('3'), 'about ten', 'blur')
      expect(commits).toHaveLength(before)
      expect(totalInput('3').value).toBe('180.5')
      expect(lines()[3].total).toBe(180.5)
   })
})

// ###########
// # BUTTONS #
// ###########

describe('the line buttons and the More menu', () => {
   it('indent, outdent and add a sub-item are one edit each, disabled where the verb cannot run', () => {
      show()
      expect(rowButton('0', en.typstTreeIndentAction).disabled).toBe(true)
      expect(rowButton('0', en.typstTreeOutdentAction).disabled).toBe(true)
      expect(rowButton('1', en.typstTreeIndentAction).disabled).toBe(false)
      expect(rowButton('0.0', en.typstTreeOutdentAction).disabled).toBe(false)
      click(rowButton('1', en.typstTreeIndentAction))
      expect(lines()[0].sub_lines!.at(-1)!.label).toBe('Slipcases')
      expect(focusedOutline()).toBe('1.4')
      click(rowButton('0.3', en.typstTreeOutdentAction))
      expect(lines().map(line => line.label)).toEqual(['Guest books, bound', 'Slipcases', 'Proofs and samples', 'Delivery, two pickups'])
      click(rowButton('1', en.typstTreeAddSub))
      expect(lines()[1].sub_lines!.at(-1)).toEqual({ label: '', qty: 1, total: 0, billed: false })
      expect(commits).toHaveLength(3)
      expect(commits.every(commit => commit.kind === TYPST_STRUCTURE_UNDO_KIND && commit.coalesce === false)).toBe(true)
      // The new sub-item is drawn (its parent opened if it was folded) and takes the focus.
      expect((document.activeElement as HTMLInputElement).getAttribute('aria-label')).toBe('label')
      expect(rowOf('1.3').contains(document.activeElement)).toBe(true)
   })

   it('More lists the verbs with their keys, and the reason one is off', () => {
      show()
      click(rowButton('0', en.typstTreeRowMenu))
      const menu = document.body.querySelector<HTMLElement>('[role="menu"]')!
      expect(menu).not.toBeNull()
      const text = menu.textContent!
      for (const label of [en.typstTreeAddBelow, en.typstTreeAddSub, en.typstTreeIndentAction, en.typstTreeOutdentAction, en.typstTreeMoveUp, en.typstTreeMoveDown]) expect(text).toContain(label)
      expect(text).toContain(en.typstTreeNeedsAbove)
      expect(text).toContain(en.typstTreeTopLevel)
      expect(text).toContain(en.typstTreeFirstHere)
      expect(text).toContain('Enter')
      expect(text).toContain('Shift+Tab')
      expect(text).toContain(shortcutText('sampleMoveUp', en))
      expect(text).toContain(shortcutText('sampleDelete', en))
      expect(text).toContain('Delete this item and its 5 sub-items')
   })

   it('a verb chosen from More runs the same edit', () => {
      show()
      click(rowButton('3', en.typstTreeRowMenu))
      const item = Array.from(document.body.querySelectorAll<HTMLElement>('[role="menuitem"]')).find(element => element.textContent!.includes(en.typstTreeMoveUp))!
      click(item)
      expect(lines().map(line => line.label).slice(-2)).toEqual(['Delivery, two pickups', 'Proofs and samples'])
      expect(document.body.querySelector('[role="menu"]')).toBeNull()
    })

   it('Delete from More deletes the item and its sub-items, with the toast', () => {
      show()
      click(rowButton('0', en.typstTreeRowMenu))
      const item = Array.from(document.body.querySelectorAll<HTMLElement>('[role="menuitem"]')).find(element => element.textContent!.includes('Delete this item'))!
      click(item)
      expect(lines()).toHaveLength(3)
      expect(toastTexts()).toEqual(['Deleted Guest books, bound and 5 sub-items.'])
   })

   it('Add item adds one at the end of the tree\'s own items', () => {
      show()
      click(Array.from(document.body.querySelectorAll('button')).find(button => button.textContent === en.typstDataAddItem))
      expect(lines()).toHaveLength(5)
      expect(lines()[4]).toEqual({ label: '', qty: 1, total: 0, billed: false })
    })
})

// ###########
// # FOLDING #
// ###########

describe('folding', () => {
  it('hides the sub-items of a parent and counts them, and is never an undo step', () => {
    show()
    click(rowOf('0').querySelector('button[aria-expanded]'))
    expect(labelsShown()).toHaveLength(18 - 5)
    expect(rowOf('0').textContent).toContain('+5')
    expect(commits).toEqual([])
    click(rowOf('0').querySelector('button[aria-expanded]'))
    expect(labelsShown()).toHaveLength(18)
    expect(rowOf('0').textContent).not.toContain('+5')
  })

  it('keeps a fold on the item it belongs to when an edit moves it', () => {
    show()
    click(rowOf('3').querySelector('button[aria-expanded]'))
    expect(labelsShown()).toHaveLength(16)
    key(numberCell('2'), 'Delete')
    // The two items under "Proofs and samples" went with it; "Delivery" is now item 3 and still folded.
    expect(labelsShown()).toEqual(['Guest books, bound', 'Cover, cloth', 'Sewn text block', 'Folding and gathering', 'Sewing on tapes', 'Endpapers, marbled', 'Slipcases', 'Board and cloth', 'Foil stamping', 'Die engraving', 'Stamping run', 'Assembly', 'Delivery, two pickups'])
    expect(rowOf('2').textContent).toContain('+2')
  })

  it('keeps a fold on the item it belongs to when an undo brings back an item above it', () => {
    show()
    click(rowOf('3').querySelector('button[aria-expanded]'))
    key(numberCell('2'), 'Delete')
    expect(rowOf('2').textContent).toContain('+2')
    click(toastAction())
    // "Proofs and samples" and its two sub-items are back; "Delivery" is item 4 again, folded, and the item that
    // took its old place is open.
    expect(labelsShown()).toHaveLength(16)
    expect(rowOf('3').textContent).toContain('+2')
    expect(labelInput('3').value).toContain('Delivery')
    expect(rowOf('2').textContent).not.toContain('+')
  })

  it('shows an item that lands under a folded parent', () => {
    show()
    click(rowOf('0').querySelector('button[aria-expanded]'))
    click(rowButton('0', en.typstTreeAddSub))
    // The parent opens so the new item shows: all 18 and the new one.
    expect(labelsShown()).toHaveLength(19)
    expect(rowOf('0.3').contains(document.activeElement)).toBe(true)
  })
})

// ############
// # WARNINGS #
// ############

describe('the warnings', () => {
  it('reads Matches the fields when the tree is sound', () => {
    show()
    expect(footerText()).toContain(en.typstDataValid)
  })

  it('counts a total that is not its sub-items\' sum, rings it, and opens the list', () => {
    show()
    typeInto(totalInput('0.1'), '560')
    // The edited total, and the total above it that no longer adds up.
    expect(footerText()).toContain('2 warnings')
    expect(footerText()).not.toContain(en.typstDataValid)
    expect(totalInput('0.1').className).toContain('border-yellow')
    expect(totalInput('0.0').className).not.toContain('border-yellow')
    const toggle = Array.from(document.body.querySelectorAll('button')).find(button => button.textContent!.includes('2 warnings'))!
    click(toggle)
    expect(footerText()).toContain('Guest books, bound (1)')
    expect(footerText()).toContain('Sewn text block (1.2)')
    expect(footerText()).toContain('560.00')
    expect(footerText()).toContain('540.00')
    expect(footerText()).toContain('The page prints the data as it is')
  })

  it('Show selects the item, flashes it and opens the folds above it', () => {
    show()
    typeInto(totalInput('0.1'), '560')
    click(rowOf('0').querySelector('button[aria-expanded]'))
    expect(labelsShown()).toHaveLength(13)
    click(Array.from(document.body.querySelectorAll('button')).find(button => button.textContent!.includes('2 warnings')))
    const shows = Array.from(document.body.querySelectorAll('button')).filter(button => button.textContent === en.typstTreeShow)
    expect(shows).toHaveLength(2)
    click(shows[1])
    expect(labelsShown()).toHaveLength(18)
    expect(rowOf('0.1').className).toContain('sample-row-flash')
    expect(rowOf('0.1').className).toContain('bg-selected')
    expect(commits).toHaveLength(1)
  })

  it('warns of items past four levels, in amber on their numbers, and not of the totals', () => {
    show(undefined, { sampleId: TREE_SAMPLES.deep })
    expect(footerText()).toContain('1 warning')
    click(Array.from(document.body.querySelectorAll('button')).find(button => button.textContent!.includes('1 warning')))
    expect(footerText()).toMatch(/\d+ items are deeper than 4 levels\. They all print; the indent stops growing at level 6\./)
    expect(numberCell('0.0.0.0').querySelector('[data-outline-text]')!.className).not.toContain('text-yellow')
    expect(numberCell('0.0.0.0.0').querySelector('[data-outline-text]')!.className).toContain('text-yellow')
  })

  it('Show on the deep warning unfolds down to its first deep item', () => {
    show(undefined, { sampleId: TREE_SAMPLES.deep })
    click(rowOf('0').querySelector('button[aria-expanded]'))
    expect(labelsShown()).toHaveLength(2)
    click(Array.from(document.body.querySelectorAll('button')).find(button => button.textContent!.includes('1 warning')))
    click(Array.from(document.body.querySelectorAll('button')).find(button => button.textContent === en.typstTreeShow))
    expect(rowOf('0.0.0.0.0').className).toContain('sample-row-flash')
  })

  it('counts both kinds together, and the warning goes when the data is fixed', () => {
    show(undefined, { sampleId: TREE_SAMPLES.deep })
    const original = totalInput('0.0.0.0.0').value
    typeInto(totalInput('0.0.0.0.0'), '999')
    expect(footerText()).toMatch(/[2-9] warnings/)
    typeInto(totalInput('0.0.0.0.0'), original)
    expect(footerText()).toContain('1 warning')
  })

  it('words the warnings in French', () => {
    show(undefined, { lang: 'fr' })
    typeInto(totalInput('0.1'), '560')
    expect(footerText()).toContain('2 avertissements')
    click(Array.from(document.body.querySelectorAll('button')).find(button => button.textContent!.includes('2 avertissements')))
    expect(footerText()).toContain(fr.typstTreeShow)
    expect(footerText()).toContain('Sewn text block (1.2)')
  })
})

// ###########
// # DRILL-IN #
// ###########

describe('an array of objects that is not the tree', () => {
  function ordersDocument(): TypstDocument {
    const document = buildTreeInvoiceDocument()
    return {
      ...document,
      press: {
        fields: [
          { key: 'orders', type: 'array', itemType: 'object', fields: [
            { key: 'name', type: 'string' },
            { key: 'items', type: 'array', itemType: 'object', fields: [{ key: 'sku', type: 'string' }, { key: 'qty', type: 'number' }] },
          ] },
        ],
        samples: [{ id: 'orders', name: 'Orders', json: JSON.stringify({ orders: [{ name: 'First', items: [{ sku: 'A', qty: 1 }, { sku: 'B', qty: 2 }] }, { name: 'Second' }] }) }],
        activeSample: 'orders',
      },
    }
  }

  it('shows the item count where the form dropped the array, and opens it under the item', () => {
    show(ordersDocument(), { sampleId: 'orders' })
    const buttons = Array.from(document.body.querySelectorAll<HTMLButtonElement>('button[aria-label="items"]'))
    expect(buttons.map(button => button.textContent)).toEqual(['2 items', '0 items'])
    click(buttons[0])
    // The drill is a Sample data table: its text cells show their text idle and edit it in a textarea when focused.
    const skus = Array.from(document.body.querySelectorAll<HTMLElement>('[data-sample-text][aria-label="sku"]')).map(cell => cell.textContent)
    expect(skus).toEqual(['A', 'B'])
    act(() => document.body.querySelectorAll<HTMLElement>('[data-sample-text][aria-label="sku"]')[1].focus())
    const area = document.activeElement as HTMLTextAreaElement
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(area, 'C')
      area.dispatchEvent(new Event('input', { bubbles: true }))
    })
    act(() => area.blur())
    expect(JSON.parse(scene.document.press!.samples[0].json).orders[0].items[1]).toEqual({ sku: 'C', qty: 2 })
  })
})

// ##########
// # SPEED #
// ##########

describe('a large tree', () => {
  function bigDocument(): TypstDocument {
    const document = buildTreeInvoiceDocument()
    let count = 0
    const make = (): Line => {
      count += 1
      return { label: `L${count}`, qty: 1, total: count, sub_lines: [] }
    }
    // 136 items on 5 levels: 8 top-level lines, each with a chain and two branches.
    const top: Line[] = []
    for (let line = 0; line < 8; line += 1) {
      const root = make()
      top.push(root)
      let node = root
      for (let depth = 2; depth <= 5; depth += 1) {
        const child = make()
        node.sub_lines!.push(child)
        const sibling = make()
        node.sub_lines!.push(sibling)
        node = child
      }
    }
    while (count < 136) top.push(make())
    return {
      ...document,
      press: { ...document.press!, samples: [{ id: 'big', name: 'Big', json: JSON.stringify({ invoice: {}, customer: {}, lines: top }) }], activeSample: 'big' },
    }
  }

  it('draws 136 items and takes an edit well inside a frame budget per row', () => {
    const document = bigDocument()
    const started = performance.now()
    show(document, { sampleId: 'big' })
    const drawn = performance.now() - started
    expect(outlinesShown()).toHaveLength(136)
    const edited = performance.now()
    key(numberCell('1'), 'Tab')
    const edit = performance.now() - edited
    expect(commits).toHaveLength(1)
    // Loose bounds: jsdom is far slower than the app's webview; the measurements are reported by the builder.
    expect(drawn).toBeLessThan(4000)
    expect(edit).toBeLessThan(2000)
    console.info(`outline 136 rows: draw ${drawn.toFixed(0)} ms, one indent ${edit.toFixed(0)} ms`)
  })
})

// ###########
// # DEEPEST #
// ###########

describe('the deepest tree Typst reads', () => {
  function chainDocument(levels: number): TypstDocument {
    const document = buildTreeInvoiceDocument()
    let chain: Line = { label: `D${levels - 1}`, qty: 1, total: 12.5, sub_lines: [] }
    for (let depth = levels - 2; depth >= 0; depth -= 1) chain = { label: `D${depth}`, qty: 1, total: 12.5, sub_lines: [chain] }
    return {
      ...document,
      press: { ...document.press!, samples: [{ id: 'chain', name: 'Chain', json: JSON.stringify({ invoice: {}, customer: {}, lines: [chain] }) }], activeSample: 'chain' },
    }
  }

  it('draws a chain of 62 levels, its outline running down to 1.1.1 and so on, and one warning for the depth', () => {
    show(chainDocument(62), { sampleId: 'chain' })
    const outlines = outlinesShown()
    expect(outlines).toHaveLength(62)
    expect(outlines[61]).toBe(Array.from({ length: 62 }, () => '1').join('.'))
    expect(labelsShown()[61]).toBe('D61')
    expect(rowOf(Array.from({ length: 62 }, () => '0').join('.')).querySelector('[data-outline-number]')).not.toBeNull()
    expect(footerText()).toContain('1 warning')
  })

  it('outdents the deepest item of the chain and indents it back', () => {
    show(chainDocument(62), { sampleId: 'chain' })
    const deepest = Array.from({ length: 62 }, () => '0').join('.')
    key(numberCell(deepest), 'Tab', { shift: true })
    expect(commits).toHaveLength(1)
    expect(outlinesShown()).toHaveLength(62)
    expect(outlinesShown()[61]).toBe([...Array.from({ length: 60 }, () => '1'), '2'].join('.'))
  })
})
