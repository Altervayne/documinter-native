// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { WelcomeFrame } from '.'
import { readBinderLaunch } from '../../lib/appSettings'
import type { NativeBinder } from '../../hooks/useNativeBinder'
import type { KnownBinder } from '../../lib/native/binderRegistry'

// Welcome's two states: the first launch explains what a Binder is and creates one with nothing prefilled; later
// visits open on the Binder list (search from six Binders, missing folders with Locate..., the row menu with
// Rename, Remove from list and Delete apart, "What is a Binder?" behind a link, the launch setting).

vi.mock('../../molecules/WindowControls', () => ({ WindowControls: () => null }))

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root

const RECENT = new Date(Date.now() - 2 * 3600 * 1000).toISOString()

function entry(path: string, name: string, extra: Partial<KnownBinder> = {}): KnownBinder {
   return { path, name, lastOpenedAt: RECENT, ...extra }
}

const SIX: KnownBinder[] = [
   entry('D:\\Binders\\Client work', 'Client work', { documentCount: 14 }),
   entry('D:\\Thesis', 'Thesis', { documentCount: 1 }),
   entry('\\\\nas\\team\\handbook', 'Team handbook', { documentCount: 22 }),
   entry('D:\\Notes', 'Personal notes'),
   entry('E:\\Archive\\Maison Varenne', 'Maison Varenne archive', { documentCount: 9 }),
   entry('F:\\USB\\Drafts', 'Old drafts'),
]

function makeBinder(overrides: Partial<NativeBinder> = {}): NativeBinder {
   return {
      phase: 'welcome', backend: null, activePath: null, known: [], missingPaths: [], notice: null, error: null, busy: false,
      pendingLaunchOpen: null, pendingImportKind: null,
      createBinder: vi.fn(async () => {}), openBinder: vi.fn(async () => {}), switchBinder: vi.fn(async () => {}),
      deleteBinder: vi.fn(async () => {}), renameBinder: vi.fn(), removeBinder: vi.fn(), locateBinder: vi.fn(async () => {}),
      refreshBinders: vi.fn(), registerSwitchFlush: () => () => {}, consumeLaunchOpen: vi.fn(), dismissPendingImport: vi.fn(),
      ...overrides,
   }
}

async function render(binder: NativeBinder, pickFolder: () => Promise<string | null> = async () => null): Promise<void> {
   await act(async () => { root.render(createElement(WelcomeFrame, { binder, pickFolder })) })
}

function button(label: string, scope: ParentNode = document): HTMLButtonElement {
   const found = Array.from(scope.querySelectorAll('button')).find(candidate => candidate.textContent?.trim() === label)
   if (found === undefined) throw new Error(`no button "${label}"`)
   return found
}

function typeInto(input: HTMLInputElement, value: string): void {
   const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
   act(() => {
      setter?.call(input, value)
      input.dispatchEvent(new Event('input', { bubbles: true }))
   })
}

function key(target: Element, name: string): void {
   act(() => { target.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })) })
}

function rowPaths(): string[] {
   return Array.from(container.querySelectorAll('[data-binder-row]')).map(row => row.getAttribute('data-binder-row') ?? '')
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   localStorage.clear()
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   document.body.innerHTML = ''
   localStorage.clear()
})

describe('first launch', () => {
   it('explains what a Binder is and offers to create one or open one made before, with no list', async () => {
      await render(makeBinder())
      expect(container.querySelector('[data-welcome="first"]')).not.toBeNull()
      expect(container.textContent).toContain('Your documents live in a Binder')
      expect(container.textContent).toContain('A Binder is a folder on your computer.')
      expect(container.textContent).toContain('Open an existing Binder')
      expect(container.textContent).toContain('Any other folder cannot be opened')
      expect(container.querySelector('[data-binder-row]')).toBeNull()
   })

   it('prefills nothing and keeps Create off until a name and a folder are chosen', async () => {
      const binder = makeBinder()
      await render(binder, async () => 'D:\\Documents')
      const name = container.querySelector<HTMLInputElement>('[data-create-binder] input')
      expect(name?.value).toBe('')
      expect(name?.placeholder).toBe('Name this Binder')
      expect(container.querySelector('[data-binder-location]')?.textContent).toBe('No folder chosen yet')
      const create = button('Create Binder')
      expect(create.disabled).toBe(true)
      expect(create.parentElement?.getAttribute('title')).toBe('Name the Binder and choose its folder first.')

      if (name === null) throw new Error('no name field')
      typeInto(name, 'Client work')
      expect(button('Create Binder').disabled).toBe(true)

      await act(async () => { button('Choose a folder', container.querySelector('[data-create-binder]') ?? document).click() })
      expect(container.querySelector('[data-binder-location]')?.textContent).toBe('D:\\Documents\\client-work')
      expect(button('Create Binder').disabled).toBe(false)
      act(() => button('Create Binder').click())
      expect(binder.createBinder).toHaveBeenCalledWith('Client work', 'D:\\Documents')
   })

   it('opens an existing Binder from its own card', async () => {
      const binder = makeBinder()
      await render(binder)
      const cards = container.querySelectorAll('section')
      act(() => button('Choose a folder', cards[cards.length - 1]).click())
      expect(binder.openBinder).toHaveBeenCalled()
   })

   it('says when the picked folder holds no Binder', async () => {
      await render(makeBinder({ error: { kind: 'not-a-binder' } }))
      expect(container.querySelector('[role="alert"]')?.textContent).toBe('This folder does not hold a Binder. To use it, create a new Binder instead.')
   })
})

describe('later visits', () => {
   it('open on the Binder list: name, path, document count and when it was last opened', async () => {
      await render(makeBinder({ known: SIX.slice(0, 2) }))
      expect(container.querySelector('[data-welcome="list"]')).not.toBeNull()
      expect(container.textContent).not.toContain('A Binder is a folder on your computer.')
      expect(rowPaths()).toEqual(['D:\\Binders\\Client work', 'D:\\Thesis'])
      const rows = container.querySelectorAll('[data-binder-row]')
      expect(rows[0].textContent).toContain('14 documents')
      expect(rows[0].textContent).toContain('Opened 2 hours ago')
      expect(rows[1].textContent).toContain('1 document')
      expect(container.querySelector('[aria-label="Delete Binder"]')).toBeNull()
   })

   it('opens a Binder from its row', async () => {
      const binder = makeBinder({ known: SIX.slice(0, 2) })
      await render(binder)
      act(() => container.querySelector<HTMLButtonElement>('[data-binder-row="D:\\\\Thesis"] button')?.click())
      expect(binder.switchBinder).toHaveBeenCalledWith('D:\\Thesis')
   })

   it('keeps a missing folder listed with "Folder not found" and Locate...', async () => {
      const binder = makeBinder({ known: SIX.slice(0, 2), missingPaths: ['D:\\Thesis'] })
      await render(binder)
      const row = container.querySelector('[data-binder-row="D:\\\\Thesis"]')
      expect(row?.textContent).toContain('Folder not found')
      expect(row?.querySelector('button')?.disabled).toBe(true)
      act(() => button('Locate...', row ?? document).click())
      expect(binder.locateBinder).toHaveBeenCalledWith('D:\\Thesis')
   })

   it('shows the search from six Binders, filters names and paths, and opens the first match on Enter', async () => {
      await render(makeBinder({ known: SIX.slice(0, 5) }))
      expect(container.querySelector('input[aria-label="Search Binders"]')).toBeNull()

      const binder = makeBinder({ known: SIX })
      await render(binder)
      const search = container.querySelector<HTMLInputElement>('input[aria-label="Search Binders"]')
      if (search === null) throw new Error('no search')
      typeInto(search, 'nas')
      expect(rowPaths()).toEqual(['\\\\nas\\team\\handbook'])
      typeInto(search, 'es')
      expect(rowPaths()).toEqual(['D:\\Thesis', 'D:\\Notes'])
      key(search, 'ArrowDown')
      key(search, 'Enter')
      expect(binder.switchBinder).toHaveBeenCalledWith('D:\\Notes')
      typeInto(search, 'zzz')
      expect(container.textContent).toContain('No Binder matches "zzz".')
   })

   it('keeps "What is a Binder?" behind a link', async () => {
      await render(makeBinder({ known: SIX.slice(0, 2) }))
      expect(container.querySelector('[data-binder-explained]')).toBeNull()
      act(() => button('What is a Binder?').click())
      expect(container.querySelector('[data-binder-explained]')?.textContent).toContain('A Binder is a folder on your computer.')
   })

   it('sets what opens at launch from the list', async () => {
      await render(makeBinder({ known: SIX.slice(0, 2) }))
      expect(readBinderLaunch()).toBe('last')
      act(() => button('Show this list').click())
      expect(readBinderLaunch()).toBe('list')
   })
})

describe('the row menu', () => {
   async function openMenu(binder: NativeBinder, path = 'D:\\Thesis'): Promise<HTMLElement> {
      await render(binder)
      const row = container.querySelector(`[data-binder-row="${path.replace(/\\/g, '\\\\')}"]`)
      act(() => row?.querySelector<HTMLButtonElement>('[aria-label="More actions"]')?.click())
      const menu = document.querySelector<HTMLElement>('[data-menu-title]')?.parentElement
      if (menu === null || menu === undefined) throw new Error('no menu')
      return menu
   }

   it('holds Open Binder, Rename..., Remove from list with its note, then Delete Binder... apart', async () => {
      const menu = await openMenu(makeBinder({ known: SIX.slice(0, 2) }))
      expect(menu.querySelector('[data-menu-title]')?.textContent).toBe('Thesis')
      const labels = Array.from(menu.querySelectorAll('button')).map(item => item.textContent)
      expect(labels).toEqual(['Open Binder', 'Rename...', 'Remove from list', 'Delete Binder...'])
      expect(menu.querySelector('[data-menu-note]')?.textContent).toBe('The folder and its documents stay on disk.')
   })

   it('removes a Binder from the list', async () => {
      const binder = makeBinder({ known: SIX.slice(0, 2) })
      const menu = await openMenu(binder)
      act(() => button('Remove from list', menu).click())
      expect(binder.removeBinder).toHaveBeenCalledWith('D:\\Thesis')
   })

   it('asks the typed confirmation before deleting', async () => {
      const binder = makeBinder({ known: SIX.slice(0, 2) })
      const menu = await openMenu(binder)
      act(() => button('Delete Binder...', menu).click())
      expect(document.querySelector('[aria-modal="true"]')?.textContent).toContain('Type Thesis to confirm')
      expect(binder.deleteBinder).not.toHaveBeenCalled()
   })

   it('renames in place: the name selected, an empty name refused, Enter keeps, Escape cancels', async () => {
      const binder = makeBinder({ known: SIX.slice(0, 2) })
      const menu = await openMenu(binder)
      act(() => button('Rename...', menu).click())
      const field = container.querySelector<HTMLInputElement>('[data-binder-rename] input')
      if (field === null) throw new Error('no rename field')
      expect(field.value).toBe('Thesis')
      expect(container.querySelector('[data-binder-rename]')?.textContent).toContain('Renames the Binder, not its folder.')
      typeInto(field, '  ')
      key(field, 'Enter')
      expect(container.querySelector('[role="alert"]')?.textContent).toBe('A Binder needs a name.')
      expect(binder.renameBinder).not.toHaveBeenCalled()
      typeInto(field, 'Thesis, final')
      key(field, 'Enter')
      expect(binder.renameBinder).toHaveBeenCalledWith('D:\\Thesis', 'Thesis, final')
      expect(container.querySelector('[data-binder-rename]')).toBeNull()

      const again = await openMenu(binder)
      act(() => button('Rename...', again).click())
      const second = container.querySelector<HTMLInputElement>('[data-binder-rename] input')
      if (second === null) throw new Error('no rename field')
      typeInto(second, 'Something else')
      key(second, 'Escape')
      expect(container.querySelector('[data-binder-rename]')).toBeNull()
      expect(binder.renameBinder).toHaveBeenCalledTimes(1)
   })

   it('keeps a missing Binder from opening or deleting, and the open one from leaving the list', async () => {
      const menu = await openMenu(makeBinder({ known: SIX.slice(0, 2), missingPaths: ['D:\\Thesis'] }))
      expect(button('Open Binder', menu).getAttribute('aria-disabled')).toBe('true')
      expect(button('Delete Binder...', menu).getAttribute('aria-disabled')).toBe('true')
      act(() => root.unmount())
      root = createRoot(container)
      const active = await openMenu(makeBinder({ known: SIX.slice(0, 2), activePath: 'D:\\Thesis' }))
      expect(button('Remove from list', active).getAttribute('aria-disabled')).toBe('true')
      expect(button('Remove from list', active).title).toBe('This Binder is open. Switch to another one first.')
   })
})

describe('in French', () => {
   it('writes Classeur with a capital C', async () => {
      localStorage.setItem('documinter-lang', 'fr')
      await render(makeBinder({ known: SIX.slice(0, 2) }))
      expect(container.textContent).toContain('Classeurs')
      expect(container.textContent).toContain('Nouveau Classeur')
      expect(container.textContent).toContain('Ouvrir un Classeur existant')
      expect(container.textContent).toContain('Qu\'est-ce qu\'un Classeur ?')
      expect(container.textContent).not.toMatch(/\bclasseur/)
   })
})

describe('the band', () => {
   it('wears the shared two-row band: the wordmark in row one, a plain title and the language choice in row two', async () => {
      await render(makeBinder())
      const rowOne = container.querySelector('[data-band-row="one"]')
      const rowTwo = container.querySelector<HTMLElement>('[data-band-row="two"]')
      expect(rowOne?.textContent).toContain('Documinter')
      expect(rowTwo?.textContent).toContain('Welcome')
      const group = rowTwo?.querySelector('[role="group"]')
      expect(group?.getAttribute('aria-label')).toBe('Language')
      expect(container.querySelector('[data-welcome="first"] [role="group"]')).toBeNull()
   })

   it('switches the language from row two, and the title follows', async () => {
      await render(makeBinder())
      act(() => button('FR', container.querySelector('[data-band-row="two"]') ?? document).click())
      expect(container.querySelector('[data-band-row="two"]')?.textContent).toContain('Bienvenue')
      expect(localStorage.getItem('documinter-lang')).toBe('fr')
   })

   it('keeps the same band on a later visit', async () => {
      await render(makeBinder({ known: SIX.slice(0, 2) }))
      expect(container.querySelector('[data-band-row="one"]')?.textContent).toContain('Documinter')
      expect(container.querySelector('[data-band-row="two"]')?.textContent).toContain('Welcome')
   })
})
