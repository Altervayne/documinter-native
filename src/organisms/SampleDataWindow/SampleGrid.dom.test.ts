// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement, useEffect, useRef, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../../contexts/LangContext'
import { SampleWindowProvider, useSampleWindow } from '../../contexts/SampleWindowContext'
import { ToastProvider } from '../../contexts/ToastContext'
import { TypstEditingProvider, type TypstEditing } from '../../contexts/TypstEditingContext'
import { translations } from '../../lib/i18n'
import { SAMPLE_CELLS_SAMPLE_ID, buildSampleCellsDocument } from '../../lib/typst/pressGate/sampleCellsDocument'
import { TEXT_MAX, TEXT_MIN } from '../../lib/typst/press/sampleTableLayout'
import { sampleInputId } from '../../lib/typst/press/sampleValues'
import { SampleDataWindow } from '.'
import type { DataField, OperationResult, SampleTableLayout, TypstDocument } from '../../lib/typst/model/types'

// The Sample data window's tables over a stand-in editing seam that applies every commit and every view write:
// widths from the committed content, a drag that writes once on release, double-click to fit, Fit columns, and the
// text cells that wrap idle and grow while edited, and the pins that stick columns to the left while the window has
// room for them.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const en = translations.en
const SAMPLE_ID = SAMPLE_CELLS_SAMPLE_ID
const LONG_NOTE = 'Iron-gall, walnut and oak-gall inks made in small batches since 1987, with workshop demonstrations every afternoon.'

let container: HTMLDivElement
let root: Root
let commits: string[]
let views: (Record<string, SampleTableLayout> | undefined)[]
const scene: { document: TypstDocument } = { document: buildSampleCellsDocument() }

// The room the tables' scrollers report (jsdom lays nothing out) and the observers watching them.
let scrollerWidth = 0
const observers = new Set<{ callback: () => void }>()

class FakeResizeObserver {
   private readonly entry: { callback: () => void }
   constructor(callback: () => void) { this.entry = { callback } }
   observe(): void {
      observers.add(this.entry)
      this.entry.callback()
   }
   unobserve(): void {}
   disconnect(): void { observers.delete(this.entry) }
}

function resizeScrollers(width: number): void {
   scrollerWidth = width
   act(() => observers.forEach(observer => observer.callback()))
}

const EXHIBITOR_FIELDS: DataField[] = [
   { key: 'name', type: 'string' },
   { key: 'area', type: 'number' },
   { key: 'stands', type: 'array', itemType: 'object', fields: [{ key: 'code', type: 'string' }] },
]

/** A press with one array of exhibitors (a text, a number, and stands that open under each item). */
function tableDocument(names: string[], sampleTables?: Record<string, SampleTableLayout>): TypstDocument {
   const base = buildSampleCellsDocument()
   const exhibitors = names.map((name, index) => ({ name, area: index + 1, stands: [{ code: `A-0${index}` }] }))
   return {
      ...base,
      press: {
         ...base.press!,
         fields:  [{ key: 'exhibitors', type: 'array', itemType: 'object', fields: EXHIBITOR_FIELDS }],
         samples: [{ id: SAMPLE_ID, name: 'Fair', json: `${JSON.stringify({ exhibitors }, null, 2)}\n` }],
         ...(sampleTables === undefined ? {} : { sampleTables }),
      },
   }
}

function names(): string[] {
   return (JSON.parse(scene.document.press!.samples[0].json) as { exhibitors: { name: string }[] }).exhibitors.map(item => item.name)
}

/** Runs an operation on the document as the last write left it; the changed document, or null when nothing changed. */
function apply(operation: (value: TypstDocument) => OperationResult, show: (document: TypstDocument) => void): TypstDocument | null {
   const result = operation(scene.document)
   if (result.document === scene.document) return null
   scene.document = result.document
   show(result.document)
   return result.document
}

function Harness({ initial }: { initial: TypstDocument }) {
   const [document, setDocument] = useState(initial)
   const editing = {
      document,
      commit: (kind: string, operation: (value: TypstDocument) => OperationResult) => {
         if (apply(operation, setDocument) !== null) commits.push(kind)
         return []
      },
      applyView: (operation: (value: TypstDocument) => OperationResult) => {
         const next = apply(operation, setDocument)
         if (next !== null) views.push(next.press?.sampleTables)
      },
      sampleRequest: null,
      requestSample: () => {},
   } as unknown as TypstEditing
   return createElement(TypstEditingProvider, { value: editing, children: createElement(SampleWindowProvider, { children: createElement(Opener) }) })
}

function Opener() {
   const { open } = useSampleWindow()
   const opened = useRef(false)
   useEffect(() => {
      if (opened.current) return
      opened.current = true
      open(SAMPLE_ID)
   }, [open])
   return createElement(SampleDataWindow)
}

function show(document: TypstDocument): void {
   scene.document = document
   act(() => root.render(createElement(LangProvider, {
      lang: 'en', setLang: () => {},
      children: createElement(ToastProvider, { children: createElement(Harness, { initial: document }) }),
   })))
}

function outerTable(): HTMLTableElement {
   const table = document.body.querySelector<HTMLTableElement>('table.sample-grid')
   if (table === null) throw new Error('no table')
   return table
}

/** The widths of the outer table's columns, grip and remove column included. */
function columnWidths(): number[] {
   return Array.from(outerTable().querySelectorAll(':scope > colgroup > col'), col => Number.parseFloat((col as HTMLElement).style.width))
}

function handleOf(column: number): HTMLElement {
   const header = outerTable().querySelectorAll(':scope > thead > tr > th')[column + 1]
   const handle = header?.querySelector<HTMLElement>('.sample-grid-handle')
   if (handle === null || handle === undefined) throw new Error(`no handle for column ${column}`)
   return handle
}

/** The keys of the outer table's columns left to right, as the header lays them out. */
function headerKeys(): string[] {
   return Array.from(outerTable().querySelectorAll(':scope > thead > tr > th'), header => header.textContent ?? '').slice(1, -1)
}

function headerOf(key: string): HTMLElement {
   const header = Array.from(outerTable().querySelectorAll<HTMLElement>(':scope > thead > tr > th')).find(candidate => candidate.textContent === key)
   if (header === undefined) throw new Error(`no header ${key}`)
   return header
}

function pinButton(key: string): HTMLButtonElement {
   const button = headerOf(key).querySelector<HTMLButtonElement>('button.sample-grid-pin')
   if (button === null) throw new Error(`no pin button for ${key}`)
   return button
}

function textCell(index: number): HTMLElement {
   const cell = document.body.querySelectorAll<HTMLElement>('[data-sample-text][aria-label="name"]')[index]
   if (cell === undefined) throw new Error(`no name cell ${index}`)
   return cell
}

function pointer(element: HTMLElement, type: string, clientX: number): void {
   act(() => { element.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX, button: 0, pointerId: 1 })) })
}

function key(element: Element, name: string, options: KeyboardEventInit = {}): KeyboardEvent {
   const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...options })
   act(() => { element.dispatchEvent(event) })
   return event
}

function setText(area: HTMLTextAreaElement, text: string): void {
   act(() => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(area, text)
      area.dispatchEvent(new Event('input', { bubbles: true }))
   })
}

function editedArea(): HTMLTextAreaElement {
   const area = document.activeElement
   if (!(area instanceof HTMLTextAreaElement)) throw new Error('no cell is being edited')
   return area
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
   commits = []
   views = []
   Element.prototype.scrollIntoView = () => {}
   // jsdom has no pointer capture.
   Element.prototype.setPointerCapture = () => {}
   scrollerWidth = 0
   observers.clear()
   vi.stubGlobal('ResizeObserver', FakeResizeObserver)
   Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
      configurable: true,
      get(this: HTMLElement) { return this.hasAttribute('data-sample-grid-scroll') ? scrollerWidth : 0 },
   })
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   document.body.innerHTML = ''
   vi.useRealTimers()
   vi.unstubAllGlobals()
   delete (HTMLElement.prototype as { clientWidth?: number }).clientWidth
})

describe('the column widths', () => {
   it('follow the committed content, between the minimum and maximum of the column type', () => {
      show(tableDocument(['Pli', 'Moulin']))
      const short = columnWidths()[1]
      expect(short).toBeGreaterThanOrEqual(TEXT_MIN)
      expect(short).toBeLessThan(TEXT_MAX)
      expect(views).toEqual([])
   })

   it('stop at the maximum for a long text', () => {
      show(tableDocument(['Pli', LONG_NOTE]))
      expect(columnWidths()[1]).toBe(TEXT_MAX)
      // The table is as wide as its columns, so a short table leaves the rest of the window empty.
      expect(Number.parseFloat(outerTable().style.width)).toBe(columnWidths().reduce((sum, width) => sum + width, 0))
      expect(views).toEqual([])
   })

   it('grow when a longer text is committed, not while it is typed', () => {
      show(tableDocument(['Pli', 'Moulin']))
      const before = columnWidths()[1]
      act(() => textCell(0).focus())
      setText(editedArea(), 'Papeterie du Rhone et des Alpes')
      expect(columnWidths()[1]).toBe(before)
      act(() => editedArea().blur())
      expect(columnWidths()[1]).toBeGreaterThan(before)
      expect(commits).toHaveLength(1)
   })

   it('use a remembered width over the content', () => {
      show(tableDocument(['Pli', 'Moulin'], { exhibitors: { widths: { name: 333 } } }))
      expect(columnWidths()[1]).toBe(333)
   })
})

describe('resizing a column', () => {
   it('shows the width as the edge moves and writes it once, on release', () => {
      show(tableDocument(['Pli', 'Moulin']))
      const start = columnWidths()[1]
      const handle = handleOf(0)
      pointer(handle, 'pointerdown', 100)
      pointer(handle, 'pointermove', 120)
      pointer(handle, 'pointermove', 140)
      expect(columnWidths()[1]).toBe(start + 40)
      expect(handle.querySelector('.sample-grid-guide')).not.toBeNull()
      expect(handle.textContent).toBe(`${start + 40} px`)
      expect(views).toEqual([])
      pointer(handle, 'pointermove', 160)
      pointer(handle, 'pointerup', 160)
      expect(views).toEqual([{ exhibitors: { widths: { name: start + 60 } } }])
      expect(columnWidths()[1]).toBe(start + 60)
      expect(handle.querySelector('.sample-grid-guide')).toBeNull()
      expect(commits).toEqual([])
   })

   it('writes nothing for a press that does not move', () => {
      show(tableDocument(['Pli', 'Moulin']))
      const handle = handleOf(0)
      pointer(handle, 'pointerdown', 100)
      pointer(handle, 'pointerup', 100)
      expect(views).toEqual([])
   })

   it('fits the column to its content on a double-click and shows the width a moment', () => {
      vi.useFakeTimers()
      show(tableDocument(['Pli', 'Moulin'], { exhibitors: { widths: { name: 400 } } }))
      const handle = handleOf(0)
      act(() => { handle.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })) })
      const fitted = views[0]?.exhibitors.widths?.name
      expect(fitted).toBeLessThan(400)
      expect(columnWidths()[1]).toBe(fitted)
      expect(handle.textContent).toBe(en.typstDataFitWidth.replace('{px}', String(fitted)))
      act(() => { vi.advanceTimersByTime(1500) })
      expect(handle.textContent).toBe('')
   })

   it('remembers a drill table under its own path', () => {
      show(tableDocument(['Pli']))
      act(() => document.body.querySelector<HTMLButtonElement>('button[aria-expanded][aria-label="stands"]')!.click())
      const inner = outerTable().querySelector<HTMLTableElement>('td.sample-grid-drill table.sample-grid')!
      const handle = inner.querySelector<HTMLElement>('thead .sample-grid-handle')!
      pointer(handle, 'pointerdown', 0)
      pointer(handle, 'pointermove', 30)
      pointer(handle, 'pointerup', 30)
      expect(Object.keys(views[0] ?? {})).toEqual(['exhibitors[].stands'])
   })
})

describe('Fit columns', () => {
   it('puts every width back to automatic and keeps the pins', () => {
      show(tableDocument(['Pli', 'Moulin'], { exhibitors: { widths: { name: 333, area: 90 }, pinned: ['area'] } }))
      const fitColumns = Array.from(document.body.querySelectorAll('button')).find(button => button.textContent === en.typstDataFitColumns)!
      act(() => fitColumns.click())
      expect(views).toEqual([{ exhibitors: { pinned: ['area'] } }])
      expect(columnWidths()[1]).toBeLessThan(333)
   })
})

describe('a text cell', () => {
   it('shows its whole text idle under a three-line clamp, with no textarea', () => {
      show(tableDocument(['Pli', LONG_NOTE]))
      expect(textCell(1).textContent).toBe(LONG_NOTE)
      expect(textCell(1).querySelector('.sample-grid-text-clamp')).not.toBeNull()
      expect(document.body.querySelector('table.sample-grid textarea')).toBeNull()
   })

   it('becomes a textarea holding all of its text while focused, and goes back on blur', () => {
      show(tableDocument(['Pli', LONG_NOTE]))
      act(() => textCell(1).focus())
      const area = editedArea()
      expect(area.value).toBe(LONG_NOTE)
      expect(area.closest('.sample-grid-text')!.className).toContain('is-editing')
      // The textarea takes the height of its text, so the row grows with it.
      expect(area.style.height).toMatch(/px$/)
      act(() => area.blur())
      expect(document.body.querySelector('table.sample-grid textarea')).toBeNull()
      expect(commits).toEqual([])
   })

   it('commits on Enter and moves to the cell below', () => {
      show(tableDocument(['Pli', 'Moulin']))
      act(() => textCell(0).focus())
      setText(editedArea(), 'Atelier Pli')
      key(editedArea(), 'Enter')
      expect(names()).toEqual(['Atelier Pli', 'Moulin'])
      expect(editedArea().value).toBe('Moulin')
      expect(editedArea().id).toBe(sampleInputId(SAMPLE_ID, ['exhibitors', 1, 'name']))
      // Enter on the last item commits and leaves the table.
      setText(editedArea(), 'Moulin de Vaux')
      key(editedArea(), 'Enter')
      expect(names()).toEqual(['Atelier Pli', 'Moulin de Vaux'])
      expect(document.activeElement).not.toBeInstanceOf(HTMLTextAreaElement)
      expect(commits).toHaveLength(2)
   })

   it('puts the text back on Esc, and the window stays open', () => {
      show(tableDocument(['Pli', 'Moulin']))
      act(() => textCell(0).focus())
      setText(editedArea(), 'Something else')
      const escape = key(editedArea(), 'Escape')
      expect(escape.defaultPrevented).toBe(true)
      expect(names()).toEqual(['Pli', 'Moulin'])
      expect(textCell(0).textContent).toBe('Pli')
      expect(document.body.querySelector('.paw-window')).not.toBeNull()
      expect(commits).toEqual([])
   })

   it('breaks the line on Shift+Enter and keeps editing', () => {
      show(tableDocument(['Pli', 'Moulin']))
      act(() => textCell(0).focus())
      const shiftEnter = key(editedArea(), 'Enter', { shiftKey: true })
      expect(shiftEnter.defaultPrevented).toBe(false)
      expect(editedArea().value).toBe('Pli')
      expect(commits).toEqual([])
   })
})

describe('pinning columns', () => {
   it('pins the first column by default, with the divider on its edge', () => {
      show(tableDocument(['Pli', 'Moulin']))
      expect(headerKeys()).toEqual(['name', 'area', 'stands'])
      expect(pinButton('name').getAttribute('aria-pressed')).toBe('true')
      expect(pinButton('area').getAttribute('aria-pressed')).toBe('false')
      expect(headerOf('name').className).toContain('is-pinned')
      expect(headerOf('name').className).toContain('is-edge')
      expect(headerOf('name').style.left).toBe('26px')
      expect(headerOf('area').className).not.toContain('is-pinned')
      expect(views).toEqual([])
   })

   it('pins a second column behind the first and writes the choice as a view', () => {
      show(tableDocument(['Pli', 'Moulin']))
      act(() => pinButton('area').click())
      expect(views).toEqual([{ exhibitors: { pinned: ['name', 'area'] } }])
      expect(commits).toEqual([])
      expect(headerKeys()).toEqual(['name', 'area', 'stands'])
      expect(headerOf('name').className).not.toContain('is-edge')
      expect(headerOf('area').className).toContain('is-edge')
      expect(Number.parseFloat(headerOf('area').style.left)).toBe(26 + columnWidths()[1])
      expect(pinButton('area').getAttribute('aria-pressed')).toBe('true')
   })

   it('unpins the first column and leaves the row number as the edge', () => {
      show(tableDocument(['Pli', 'Moulin']))
      act(() => pinButton('name').click())
      expect(views).toEqual([{ exhibitors: { pinned: [] } }])
      expect(headerOf('name').className).not.toContain('is-pinned')
      expect(pinButton('name').getAttribute('aria-pressed')).toBe('false')
      expect(outerTable().querySelector('thead th.sample-grid-grip')!.className).toContain('is-edge')
      expect(outerTable().querySelector('tbody td.sample-grid-grip')!.className).toContain('is-edge')
   })

   it('keeps several pinned columns in field order, ahead of the others', () => {
      show(tableDocument(['Pli'], { exhibitors: { pinned: ['stands', 'name'] } }))
      expect(headerKeys()).toEqual(['name', 'stands', 'area'])
      const cells = Array.from(outerTable().querySelectorAll<HTMLElement>(':scope > tbody > tr:first-child > td'))
      expect(cells.map(cell => cell.className.includes('is-pinned'))).toEqual([false, true, true, false, false])
      expect(cells[1].querySelector('[data-sample-text]')).not.toBeNull()
      expect(cells[2].querySelector('button[aria-expanded]')).not.toBeNull()
      expect(Number.parseFloat(headerOf('stands').style.left)).toBe(26 + columnWidths()[1])
      expect(headerOf('stands').className).toContain('is-edge')
   })

   it('disables the pin of a column the pinned block has no room for, and says why', () => {
      show(tableDocument(['Pli'], { exhibitors: { widths: { name: 100, area: 100 } } }))
      resizeScrollers(300)
      const button = pinButton('area')
      expect(button.getAttribute('aria-disabled')).toBe('true')
      expect(button.dataset.tip).toBe(en.typstDataPinNoRoom)
      expect(button.getAttribute('aria-label')).toBe(`${en.typstDataPinNoRoom}: area`)
      act(() => button.click())
      expect(views).toEqual([])
      // An unpin always works.
      expect(pinButton('name').getAttribute('aria-disabled')).toBe('false')
      resizeScrollers(500)
      expect(pinButton('area').getAttribute('aria-disabled')).toBe('false')
      expect(pinButton('area').dataset.tip).toBe(en.typstDataPinColumn)
   })

   it('suspends the pins in a narrow window, keeps them stored and restores them when it widens', () => {
      show(tableDocument(['Pli'], { exhibitors: { widths: { name: 200 }, pinned: ['name'] } }))
      resizeScrollers(600)
      expect(headerOf('name').className).toContain('is-pinned')
      resizeScrollers(300)
      expect(headerOf('name').className).not.toContain('is-pinned')
      expect(outerTable().querySelector('thead th.sample-grid-grip')!.className).toContain('is-edge')
      // The button keeps its on state and explains the suspension.
      expect(pinButton('name').getAttribute('aria-pressed')).toBe('true')
      expect(pinButton('name').dataset.tip).toBe(en.typstDataPinsSuspended)
      resizeScrollers(600)
      expect(headerOf('name').className).toContain('is-pinned')
      expect(pinButton('name').dataset.tip).toBe(en.typstDataUnpinColumn)
      expect(views).toEqual([])
   })

   it('commits an open cell before the pin changes, and flashes the moved column once', () => {
      vi.useFakeTimers()
      show(tableDocument(['Pli', 'Moulin']))
      act(() => textCell(0).focus())
      setText(editedArea(), 'Atelier Pli')
      act(() => pinButton('area').click())
      expect(names()).toEqual(['Atelier Pli', 'Moulin'])
      expect(commits).toHaveLength(1)
      expect(views).toEqual([{ exhibitors: { pinned: ['name', 'area'] } }])
      expect(headerOf('area').className).toContain('is-moved')
      expect(headerOf('name').className).not.toContain('is-moved')
      act(() => { vi.advanceTimersByTime(1500) })
      expect(headerOf('area').className).not.toContain('is-moved')
   })
})
