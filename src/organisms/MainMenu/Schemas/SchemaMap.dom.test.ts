// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { disk } from '../../../lib/filesystem/fakeDisk'
import { SchemasSection } from './index'
import { MainMenuActions } from '../MainMenuActions'
import { BinderBackendProvider } from '../../../contexts/BinderBackendContext'
import { LangProvider } from '../../../contexts/LangContext'
import { ToastContainer } from '../../../atoms/ToastContainer'
import { ToastProvider } from '../../../contexts/ToastContext'
import { openTextFile } from '../../../lib/platform/fileTransfer'
import { createSchemaSession } from '../../../lib/schemaSession'
import { NO_REVIEW, TEST_BINDER, schemaOnDisk, schemaTestBackend } from '../../../lib/schemaTestBackend'

import type { BinderBackend } from '../../../lib/binderBackend'
import type { Lang } from '../../../lib/i18n'
import type { SchemaSession } from '../../../lib/schemaSession'
import type { DataField } from '../../../lib/typst/model/types'
import type { SectionVerbsRef } from '../sectionVerbs'

vi.mock('@tauri-apps/plugin-fs', async () => ({ ...(await import('../../../lib/filesystem/fakeDisk')).fakeFileSystem }))
vi.mock('../../../lib/platform/fileTransfer', () => ({ openTextFile: vi.fn() }))

// The Map view of an open schema over the real store of schema files: its drags and its keys.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root
let backend: BinderBackend
let session: SchemaSession
const verbsRef: SectionVerbsRef = { current: {} }

const INVOICE_JSON = JSON.stringify({ number: '2026-043', due: 'end of January', total: 1380, client: { name: 'Brasserie Lumen' }, lines: [{ label: 'Menu design', price: 620 }] })

function Connected() {
   useEffect(() => session.connect(() => {}), [])
   return createElement('div', null,
      createElement(MainMenuActions, { section: 'schemas', asking: false, onAsk: () => {}, onNewDocument: () => {}, verbsRef, schemaSession: session }),
      createElement(SchemasSection, { session, refreshToken: 0, verbsRef, ...NO_REVIEW }), createElement(ToastContainer))
}

async function settle(): Promise<void> {
   for (let round = 0; round < 4; round += 1) await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
}

async function render(lang: Lang = 'en'): Promise<void> {
   await act(async () => {
      root.render(createElement(BinderBackendProvider, { backend, children:
         createElement(ToastProvider, { children: createElement(LangProvider, { lang, setLang: () => {}, children: createElement(Connected) }) }) }))
   })
   await settle()
}

const all = <Found extends HTMLElement = HTMLElement>(selector: string): Found[] => [...document.querySelectorAll<Found>(selector)]

function button(name: string): HTMLButtonElement {
   const found = all<HTMLButtonElement>('button, [role="menuitem"]').find(element => element.textContent === name || element.getAttribute('aria-label') === name)
   if (found === undefined) throw new Error(`no button ${name}, but ${all('button').map(element => element.textContent).join(' | ')}`)
   return found
}

async function click(element: HTMLElement): Promise<void> {
   act(() => { element.focus(); element.click() })
   await settle()
}

const press = (name: string): Promise<void> => click(button(name))

function writeIn(input: HTMLInputElement, value: string): void {
   act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
      input.dispatchEvent(new Event('input', { bubbles: true }))
   })
}

function key(name: string, options: KeyboardEventInit = {}): KeyboardEvent {
   const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...options })
   act(() => { (document.activeElement ?? document.body).dispatchEvent(event) })
   return event
}

async function openWithSample(): Promise<void> {
   vi.mocked(openTextFile).mockResolvedValue({ name: 'lumen.json', text: INVOICE_JSON })
   await press('Read fields from a JSON...')
   writeIn(document.querySelector<HTMLInputElement>('input[aria-label="Name"]')!, 'Invoice')
}


async function openMap(): Promise<void> {
   await render()
   await openWithSample()
   act(() => (document.activeElement as HTMLElement).blur())
}

const fields = (): DataField[] => session.getOpen()!.record.draft
const keysOf = (level: readonly DataField[] | undefined): string => (level ?? []).map(field => `${field.key}${field.fields === undefined ? '' : `(${keysOf(field.fields)})`}`).join(' ')
const SHAPE = 'number due total client(name) lines(label price)'

const one = (selector: string): HTMLElement => {
   const element = document.querySelector<HTMLElement>(selector)
   if (element === null) throw new Error(`nothing for ${selector}`)
   return element
}
function idOf(path: string): string {
   let level: readonly DataField[] = fields()
   let id = 'root'
   for (const name of path === 'root' ? [] : path.split('.')) {
      const field = level.find(entry => entry.key === name)!
      id = field.schemaFieldId!
      level = field.fields ?? []
   }
   return id
}
const card = (path: string): HTMLElement => one(`[data-map-card="${idOf(path)}"]`)
const head = (path: string): HTMLButtonElement => card(path).querySelector<HTMLButtonElement>('.map-press')!
const row = (path: string): HTMLButtonElement => one(`[data-map-row="${idOf(path)}"] .map-press`) as HTMLButtonElement
const placeOf = (path: string): string => card(path).style.transform
const focus = (element: HTMLElement): void => act(() => element.focus())
const focused = (): string | null => document.activeElement!.getAttribute('aria-label')
const picked = (): (string | null)[] => all('[data-picked] .map-head > .map-press').map(element => element.getAttribute('aria-label'))

// ==== The page a browser would lay out: rows of 27 under a head of 38, on a canvas of 1200 by 800. ====

const CANVAS = { width: 1200, height: 800 }

function stubLayout(): void {
   const rowTop = (element: HTMLElement): number => 43 + 27 * [...element.closest('[data-map-card]')!.querySelectorAll('[data-map-row]')].indexOf(element)
   const isRow = (element: HTMLElement): boolean => element.dataset.mapRow !== undefined
   const isCanvas = (element: Element): boolean => element.classList.contains('map-canvas')
   vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) { return isRow(this) ? rowTop(this) : 0 })
   vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) { return isRow(this) ? 27 : 0 })
   vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(function (this: Element) { return isCanvas(this) ? CANVAS.width : 0 })
   vi.spyOn(Element.prototype, 'clientHeight', 'get').mockImplementation(function (this: Element) { return isCanvas(this) ? CANVAS.height : 0 })
}

interface Point {
   x: number
   y: number
}

/** A point of a card, as the page has it. */
function pointOn(path: string, across: number, down: number): Point {
   const read = (style: string): number[] => (style.match(/-?[\d.]+(?=px)/g) ?? []).map(Number)
   const [left, top] = read(one('.map-world').style.transform)
   const [x, y] = read(placeOf(path))
   return { x: left + x + across, y: top + y + down }
}

function pointer(target: EventTarget, type: string, { x, y }: Point, options: MouseEventInit = {}): void {
   act(() => { target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, buttons: type === 'pointerup' ? 0 : 1, ...options })) })
}

/** Presses and moves, still held. */
function hold(target: HTMLElement, from: Point, to: Point, options: MouseEventInit = {}): void {
   pointer(target, 'pointerdown', from, options)
   for (const part of [0.1, 0.5, 1]) pointer(window, 'pointermove', { x: from.x + (to.x - from.x) * part, y: from.y + (to.y - from.y) * part }, options)
}

async function drag(target: HTMLElement, from: Point, to: Point, options: MouseEventInit = {}): Promise<void> {
   hold(target, from, to, options)
   pointer(window, 'pointerup', to, options)
   // The click after a drag is ignored until the browser would have sent it.
   await settle()
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   stubLayout()
   vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
   disk.reset(TEST_BINDER)
   const store = schemaTestBackend()
   backend = { ...store.backend, listDocuments: async () => [], listTemplates: async () => [] } as unknown as BinderBackend
   session = createSchemaSession(backend)
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   vi.unstubAllGlobals()
   vi.restoreAllMocks()
})

// Many steps through the page: over the default limit on a busy machine.
vi.setConfig({ testTimeout: 20_000 })

describe('a card dragged on the map', () => {
   it('is moved by its transform alone, and written once, at the drop', async () => {
      await openMap()
      const { draft } = session.getOpen()!
      const before = placeOf('client')
      const from = pointOn('client', 60, 19)
      hold(head('client'), from, { x: from.x + 40, y: from.y + 300 }, { altKey: true })
      expect(placeOf('client')).not.toBe(before)
      expect(session.getOpen()!.draft).toBe(draft)
      pointer(window, 'pointerup', { x: from.x + 40, y: from.y + 300 }, { altKey: true })
      await settle()
      const { record } = session.getOpen()!
      expect(placeOf('client')).toBe(`translate(${record.cards[idOf('client')].x}px, ${record.cards[idOf('client')].y}px)`)
      expect(record.placed).toEqual([idOf('client')])
      await act(async () => { await session.flush() })
      expect(schemaOnDisk('invoice').cards).toEqual(record.cards)
      await press('Undo')
      expect(placeOf('client')).toBe(before)
      expect(session.getOpen()!.draft.document).toBe(draft.document)
   })

   it.each([
      ['Escape', () => { key('Escape') }],
      ['a lost pointer', () => pointer(window, 'pointercancel', { x: 0, y: 0 })],
      ['a button let go outside', () => pointer(window, 'pointermove', { x: 5, y: 5 }, { buttons: 0 })],
   ])('goes back on %s, without a step', async (_, giveUp) => {
      await openMap()
      const { draft } = session.getOpen()!
      const before = placeOf('client')
      const from = pointOn('client', 60, 19)
      hold(head('client'), from, { x: from.x + 40, y: from.y + 300 })
      expect(document.querySelector('[data-state="lifted"]')).not.toBeNull()
      giveUp()
      expect(placeOf('client')).toBe(before)
      expect(document.querySelector('[data-state]')).toBeNull()
      pointer(window, 'pointerup', { x: from.x + 40, y: from.y + 300 })
      expect(session.getOpen()!.draft).toBe(draft)
   })

   it('takes along the others that are picked, as one step and no change of the schema', async () => {
      await openMap()
      await press('Save version...')
      await press('Save version 1')
      const canvas = one('.map-canvas')
      await drag(canvas, { ...pointOn('client', -20, -20) }, pointOn('lines', 300, 60), { shiftKey: true })
      expect(picked()).toEqual(['client', 'lines'])
      const [client, lines] = [pointOn('client', 0, 0), pointOn('lines', 0, 0)]
      const from = pointOn('lines', 60, 19)
      await drag(head('lines'), from, { x: from.x + 33, y: from.y + 51 }, { altKey: true })
      expect(pointOn('client', 0, 0)).toEqual({ x: client.x + 33, y: client.y + 51 })
      expect(pointOn('lines', 0, 0)).toEqual({ x: lines.x + 33, y: lines.y + 51 })
      expect(button('Save version...').disabled).toBe(true)
      await press('Undo')
      expect(pointOn('client', 0, 0)).toEqual(client)
   })
})

describe('a field dragged on the map', () => {
   it('lands between two rows of another card, as one step', async () => {
      await openMap()
      await drag(row('client.name'), pointOn('client', 60, 55), pointOn('lines', 60, 43 + 27))
      expect(keysOf(fields())).toBe('number due total client() lines(label name price)')
      expect(focused()).toBe('name')
      await press('Undo')
      expect(keysOf(fields())).toBe(SHAPE)
   })

   it('is refused before the drop, with why', async () => {
      await openMap()
      await drag(row('client'), pointOn('root', 60, 43 + 27 * 3 + 9), pointOn('client', 60, 50))
      expect(one('.map-notice').textContent).toBe('client: client cannot go inside itself.')
      focus(row('client.name'))
      key('F2')
      writeIn(one('[data-map-field] [data-map-name]') as HTMLInputElement, 'total')
      key('Enter')
      hold(row('total'), pointOn('root', 60, 43 + 27 * 2 + 9), pointOn('client', 60, 50))
      expect(card('client').dataset.state).toBe('refuses')
      expect(card('client').hasAttribute('data-aimed')).toBe(true)
      expect(card('client').querySelector('.map-reason')?.textContent).toBe('A field named total already exists in client.')
      expect(card('lines').dataset.state).toBe('takes')
      pointer(window, 'pointerup', pointOn('client', 60, 50))
      expect(keysOf(fields())).toBe('number due total client(total) lines(label price)')
   })

   it('stays where it was when it is dropped on the ground, and may be put in a new object there', async () => {
      await openMap()
      const { draft } = session.getOpen()!
      await drag(row('total'), pointOn('root', 60, 43 + 27 * 2 + 9), pointOn('root', 60, 300))
      expect(session.getOpen()!.draft).toBe(draft)
      expect(one('.map-notice').textContent).toContain('total stayed where it was: a field lives in a card.')
      await press('Put it in a new object here')
      expect(keysOf(fields())).toBe('number due client(name) lines(label price) object(total)')
      writeIn(document.activeElement as HTMLInputElement, 'sums')
      key('Enter')
      expect(focused()).toBe('sums')
      await press('Undo')
      await press('Undo')
      expect(session.getOpen()!.draft.document).toBe(draft.document)
   })
})

describe('the map without a pointer', () => {
   it('walks, moves, names and removes fields', async () => {
      await openMap()
      focus(row('number'))
      key('ArrowDown')
      expect(focused()).toBe('due')
      key('ArrowDown', { altKey: true })
      expect(keysOf(fields())).toBe('number total due client(name) lines(label price)')
      expect(focused()).toBe('due')
      key('ArrowUp', { altKey: true })
      expect(keysOf(fields())).toBe(SHAPE)
      key('F2')
      writeIn(document.activeElement as HTMLInputElement, 'pay by')
      key('Enter')
      expect(keysOf(fields())).toBe('number pay_by total client(name) lines(label price)')
      expect(focused()).toBe('pay_by')
      key('Delete')
      expect(keysOf(fields())).toBe('number total client(name) lines(label price)')
      expect(focused()).toBe('total')
   })

   it('opens a field, changes it, sends it to another card and closes it', async () => {
      await openMap()
      await click(row('total'))
      expect(row('total').getAttribute('aria-expanded')).toBe('true')
      await press('Number')
      await click(all('[data-map-open] button').find(element => element.textContent === 'client')!)
      expect(keysOf(fields())).toBe('number due client(name total) lines(label price)')
      expect(row('client.total').getAttribute('aria-expanded')).toBe('true')
      expect(focused()).toBe('total')
      expect(key('Escape').defaultPrevented).toBe(true)
      expect(document.querySelector('[data-map-open]')).toBeNull()
      expect(focused()).toBe('total')
      key('Escape')
      expect(key('Escape').defaultPrevented).toBe(false)
   })

   it('nudges the picked cards, a run as one step', async () => {
      await openMap()
      focus(head('client'))
      await click(head('client'))
      expect(picked()).toEqual(['client'])
      const before = pointOn('client', 0, 0)
      key('ArrowRight')
      key('ArrowRight')
      key('ArrowDown', { shiftKey: true })
      expect(pointOn('client', 0, 0)).toEqual({ x: before.x + 2, y: before.y + 10 })
      await press('Undo')
      expect(pointOn('client', 0, 0)).toEqual(before)
      expect(session.getOpen()!.canUndo).toBe(true)
   })

   it('picks every card and removes the picked ones but the first', async () => {
      await openMap()
      expect(key('a', { ctrlKey: true }).defaultPrevented).toBe(true)
      expect(picked()).toEqual(['Invoice', 'client', 'lines'])
      key('Delete')
      expect(keysOf(fields())).toBe('number due total')
      await press('Undo')
      expect(keysOf(fields())).toBe(SHAPE)
   })

   it('hangs a new object on a card, turns it into a list and names it', async () => {
      await openMap()
      await click(card('client').querySelector<HTMLElement>('.map-grow')!)
      writeIn(document.activeElement as HTMLInputElement, 'contacts')
      key('Enter')
      expect(keysOf(fields())).toBe('number due total client(name contacts()) lines(label price)')
      await press('List')
      expect(card('client.contacts').dataset.kind).toBe('list')
      await click(card('client.contacts').querySelector<HTMLElement>('.map-start > button')!)
      writeIn(document.activeElement as HTMLInputElement, 'email')
      key('Enter')
      expect(keysOf(fields())).toBe('number due total client(name contacts(email)) lines(label price)')
   })

   it('zooms and pans the view, and changes nothing', async () => {
      await openMap()
      const { draft } = session.getOpen()!
      key('+')
      expect(one('.map-world').style.transform).toContain('scale(1.25)')
      key('0')
      const [before] = one('.map-world').style.transform.match(/-?\d+(?=px)/)!
      key('ArrowRight')
      expect(one('.map-world').style.transform).toContain(`translate(${Number(before) - 60}px`)
      expect(session.getOpen()!.draft).toBe(draft)
   })
})

describe('what the views share with the map', () => {
   it('is the field that is open, both ways, and the folds', async () => {
      await openMap()
      await click(row('client.name'))
      await press('Cases')
      expect(document.querySelector('[data-case-settings]')).not.toBeNull()
      await press('Map')
      expect(row('client.name').getAttribute('aria-expanded')).toBe('true')
      await press('Written')
      expect(document.querySelector<HTMLInputElement>('[data-active] input')?.value).toMatch(/name +string/)
      await press('Map')
      await click(card('client').querySelector<HTMLElement>('button[aria-label="Fold"]')!)
      expect(card('client').textContent).toContain('1 field')
      await press('Written')
      expect(document.querySelector('[data-line][aria-label="client.name"]')).toBeNull()
   })
})
