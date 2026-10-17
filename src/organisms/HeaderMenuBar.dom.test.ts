// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { HeaderMenuBar } from './HeaderMenuBar'
import { LangProvider } from '../contexts/LangContext'
import { RecoveryContext, type RecoveryControls } from '../contexts/RecoveryContext'
import type { MintBody } from '../lib/filesystem/mintFile'
import type { Lang } from '../lib/i18n'
import type { PaneNode } from '../types'

// Row one of the band as the writer meets it: the order of its controls, the band rules (one 28 px box, no
// outline, no chevron), the Main menu entry and Export, the count buttons, the drag regions, and the staged
// give-way that the measuring hook drives.

vi.mock('../contexts/ToastContext', () => ({ useToast: () => ({ showToast: () => {} }) }))
vi.mock('../contexts/BinderBackendContext', () => ({ useBinderBackend: () => ({}) }))

let unseenErrors = 0
vi.mock('../hooks/useErrorAttention', () => ({ useErrorAttention: () => ({ unseen: unseenErrors, windowOpen: false }) }))

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root
let resizeCallbacks: Array<() => void>

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   unseenErrors = 0
   resizeCallbacks = []
   vi.stubGlobal('ResizeObserver', class {
      constructor(callback: () => void) { resizeCallbacks.push(callback) }
      observe() {}
      unobserve() {}
      disconnect() {}
   })
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   vi.unstubAllGlobals()
})

// ==== Rendering ====

type BarProps = Partial<Parameters<typeof HeaderMenuBar>[0]>

const WYSIWYG_ONLY: PaneNode = { kind: 'leaf', paneId: 'wysiwyg' }

function render(props: BarProps = {}, lang: Lang = 'en', recoveryCount = 0): Record<string, ReturnType<typeof vi.fn>> {
   const calls = {
      onToggleMainMenu: vi.fn(), onOpenExport: vi.fn(), onUndo: vi.fn(), onRedo: vi.fn(), onSetMode: vi.fn(),
   }
   const bar = createElement(HeaderMenuBar, {
      mode: 'document', document: {} as unknown as MintBody, kind: 'documint', theme: 'dark', docTheme: 'light',
      docAccent: '#2dcea8', previewMode: 'wysiwyg', paneLayout: WYSIWYG_ONLY, saveStatus: 'saved', neverSaved: false,
      onLoad: () => {}, onToggleTheme: () => {}, onTogglePanel: () => {}, dockPanels: [],
      onManualSave: () => {}, onSaveAs: () => {}, onSaveAsTemplate: () => {}, onPromoteToTypst: () => {},
      canPromoteToTypst: true, canUndo: true, canRedo: false, onNew: () => {}, onAddSection: () => {},
      onImportMarkdownFile: async () => {}, onDocumentImported: () => {}, onSaveTin: () => {}, onOpenTin: () => {},
      onDocThemeChange: () => {}, onDocAccentChange: () => {}, exportOpen: false, onCloseExport: () => {},
      ...calls, ...props,
   } as Parameters<typeof HeaderMenuBar>[0])
   const recovery = recoveryCount === 0 ? null : ({ copyCount: recoveryCount, openWindow: () => {} } as unknown as RecoveryControls)
   act(() => root.render(createElement(LangProvider, {
      lang, setLang: () => {},
      children: createElement(RecoveryContext.Provider, { value: recovery, children: bar }),
   })))
   return calls
}

function bar(): HTMLElement {
   return container.querySelector<HTMLElement>('[data-give-way-level]')!
}

/** Each control of the bar in order: its accessible name (the label, or the aria-label of an icon button). */
function controlNames(): string[] {
   return [...bar().querySelectorAll<HTMLButtonElement>('button')].map(button => button.getAttribute('aria-label') ?? button.textContent ?? '')
}

function button(name: string): HTMLButtonElement {
   const found = [...bar().querySelectorAll<HTMLButtonElement>('button')]
      .find(candidate => (candidate.getAttribute('aria-label') ?? candidate.textContent) === name)
   if (!found) throw new Error(`No button "${name}"`)
   return found
}

// ==== The order ====

describe('row one, in order', () => {
   it('runs Main menu, the menus, history, then Preview and Export on a Documint document', () => {
      render()
      expect(controlNames()).toEqual(['Main menu', 'File', 'View', 'Document', 'Preferences', 'Undo', 'Redo', 'Preview', 'Export'])
   })

   it('has no Preview on a Typst document, and keeps Export', () => {
      render({ kind: 'typst' })
      expect(controlNames()).not.toContain('Preview')
      expect(controlNames().slice(-3)).toEqual(['Undo', 'Redo', 'Export'])
   })

   it('puts the counts first on the right, then the save state, then Undo', () => {
      unseenErrors = 2
      render({}, 'en', 1)
      const names = controlNames()
      expect(names.indexOf('2 errors not seen yet. Open the error log')).toBeLessThan(names.indexOf('1 recovery copy. Open the recovery copies'))
      expect(names.indexOf('1 recovery copy. Open the recovery copies')).toBeLessThan(names.indexOf('Undo'))
      const save = bar().querySelector('[data-save-state]')!
      const counts = bar().querySelector('[data-band-count]')!
      const undo = button('Undo')
      expect(counts.compareDocumentPosition(save) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(save.compareDocumentPosition(undo) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
   })

   it('on the Main menu keeps the entry, File and the stand-ins, and drops the document controls', () => {
      render({ mode: 'binder' })
      expect(controlNames()).toEqual(['Main menu', 'File', 'Preferences'])
      expect(bar().querySelector('[data-save-state]')).toBeNull()
   })

   it('speaks French', () => {
      render({}, 'fr')
      expect(controlNames()).toEqual(['Menu principal', 'Fichier', 'Vue', 'Document', 'Préférences', 'Annuler', 'Rétablir', 'Aperçu', 'Exporter'])
   })
})

// ==== The band rules ====

describe('the band rules', () => {
   it('give every control one 28 px box, with no outline and no chevron', () => {
      unseenErrors = 1
      render({}, 'en', 1)
      for (const control of bar().querySelectorAll<HTMLButtonElement>('button')) {
         const classes = control.className.split(/\s+/)
         expect(classes, control.getAttribute('aria-label') ?? control.textContent ?? '').toContain('h-7')
         expect(classes.some(name => /^border(-(?!0$)|$)/.test(name) || name.startsWith('ring') || name.startsWith('outline'))).toBe(false)
      }
      expect(bar().querySelector('.lucide-chevron-down')).toBeNull()
   })

   it('draw every icon at 16 px and no label in mono', () => {
      render()
      for (const icon of bar().querySelectorAll('button svg')) expect(icon.getAttribute('width')).toBe('16')
      expect(bar().querySelector('.font-mono')).toBeNull()
   })

   it('shows "on" by the hover fill only: the Main menu while the Binder view shows', () => {
      render({ mode: 'binder' })
      expect(button('Main menu').hasAttribute('data-on')).toBe(true)
      expect(button('Main menu').className).toContain('data-[on]:bg-band-hover')
      render({ mode: 'document' })
      expect(button('Main menu').hasAttribute('data-on')).toBe(false)
   })

   it('draws the Preview toggle on in preview mode', () => {
      render({ previewMode: 'preview' })
      expect(button('Preview').hasAttribute('data-on')).toBe(true)
   })

   it('draws the Preview toggle off when there is no WYSIWYG pane to preview', () => {
      render({ previewMode: 'preview', paneLayout: { kind: 'leaf', paneId: 'markdown' } })
      expect(button('Preview').hasAttribute('data-on')).toBe(false)
      expect(button('Preview').disabled).toBe(true)
   })
})

// ==== The verbs ====

describe('Main menu and Export', () => {
   it('open the Main menu from its entry, titled with the shortcut', () => {
      const calls = render()
      act(() => { button('Main menu').click() })
      expect(calls.onToggleMainMenu).toHaveBeenCalledTimes(1)
      expect(button('Main menu').title).toBe('Main menu: Home, Binder, Templates, Settings (Ctrl+O opens the Binder)')
   })

   it('open the Export dialog from the Export button', () => {
      const calls = render()
      act(() => { button('Export').click() })
      expect(calls.onOpenExport).toHaveBeenCalledTimes(1)
      expect(button('Export').title).toBe('Export (Ctrl+E)')
   })

   it('disable Export with no document open', () => {
      render({ document: null })
      expect(button('Export').disabled).toBe(true)
   })

   it('run Undo and Redo, disabled at the ends of the stack', () => {
      const calls = render({ canUndo: true, canRedo: false })
      act(() => { button('Undo').click() })
      expect(calls.onUndo).toHaveBeenCalledTimes(1)
      expect(button('Redo').disabled).toBe(true)
   })
})

// ==== The counts ====

describe('the error and recovery counts', () => {
   it('are an icon and a count pill in a box that grows, 57 px at one digit', () => {
      unseenErrors = 2
      render({}, 'en', 1)
      const errors = button('2 errors not seen yet. Open the error log')
      const classes = errors.className.split(/\s+/)
      expect(classes).toEqual(expect.arrayContaining(['h-7', 'gap-1.5', 'pl-[9px]', 'pr-2', 'hover:bg-band-hover']))
      const pill = errors.querySelector('[data-band-count]')!
      expect(pill.textContent).toBe('2')
      expect(pill.className).toContain('min-w-[18px]')
      expect(pill.className).toContain('h-[18px]')
      expect(button('1 recovery copy. Open the recovery copies').querySelector('[data-band-count]')?.textContent).toBe('1')
   })

   it('say the count in their tooltip, singular and plural, in French too', () => {
      unseenErrors = 1
      render({}, 'fr', 3)
      expect(controlNames()).toContain('1 erreur pas encore vue. Ouvrir le journal des erreurs')
      expect(controlNames()).toContain('3 copies de récupération. Ouvrir les copies de récupération')
   })

   it('are absent with nothing to report, and leave no empty cluster behind', () => {
      render()
      expect(bar().querySelector('[data-band-count]')).toBeNull()
   })
})

// ==== The drag regions ====

describe('the drag regions', () => {
   it('are the bar, its two groups and the space between them, all bare', () => {
      render()
      const regions = [...bar().querySelectorAll<HTMLElement>('[data-tauri-drag-region]')]
      expect(bar().getAttribute('data-tauri-drag-region')).toBe('true')
      expect(regions).toHaveLength(3)
      for (const region of regions) expect(region.getAttribute('data-tauri-drag-region')).toBe('true')
   })

   it('keep 48 px of drag space that grows', () => {
      render()
      const spacer = [...bar().children].find(child => child.className.includes('flex-1'))!
      expect(spacer.className).toContain('min-w-12')
      expect(spacer.hasAttribute('data-tauri-drag-region')).toBe(true)
      expect(spacer.children).toHaveLength(0)
   })

   it('never sit on a control', () => {
      unseenErrors = 1
      render({}, 'en', 1)
      for (const control of bar().querySelectorAll<HTMLElement>('button, [role="button"], [tabindex]')) {
         expect(control.hasAttribute('data-tauri-drag-region'), control.outerHTML.slice(0, 80)).toBe(false)
      }
   })

   it('reach every spot an indicator is hidden: nothing empty or faded takes a press', () => {
      render({ saveStatus: 'clean' })
      const rightGroup = [...bar().children].filter(child => child.hasAttribute('data-tauri-drag-region')).at(-1)!
      // No counts: no cluster box, no button, nothing but the save state, Undo / Redo and the verbs.
      expect(rightGroup.querySelector('[data-band-count]')).toBeNull()
      for (const child of rightGroup.children) expect(child.childElementCount, child.outerHTML.slice(0, 80)).toBeGreaterThan(0)
      // The faded save state sits straight under the group (whose own attribute drags) and lets the press through.
      const save = bar().querySelector<HTMLElement>('[data-save-state]')!
      expect(save.parentElement).toBe(rightGroup)
      expect(save.className).toContain('opacity-0')
      expect(save.className).toContain('pointer-events-none')
   })

   it('add no padding of its own, so the budget is the band\'s slot', () => {
      render()
      expect(bar().className).not.toMatch(/\b(p|px|pl|pr)-/)
   })
})

// ==== The give-way, through the real hook ====

describe('the give-way', () => {
   // The width row one needs at each level (left group, right group), standing in for layout, which jsdom lacks. The
   // bar's own width is `available`. With the 48 px of drag space the row needs 668, 638, 548 and 518 px.
   const LEFT  = [360, 345, 280, 265]
   const RIGHT = [260, 245, 220, 205]
   let available = 0

   function levelOf(element: HTMLElement): number {
      return Number(element.closest('[data-give-way-level]')?.getAttribute('data-give-way-level') ?? 0)
   }

   beforeEach(() => {
      Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
         configurable: true,
         get(this: HTMLElement) { return this.hasAttribute('data-give-way-level') ? available : 0 },
      })
      Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
         configurable: true,
         get(this: HTMLElement) {
            const parent = this.parentElement
            if (parent === null || !parent.hasAttribute('data-give-way-level') || this.className.includes('flex-1')) return 0
            const isLeft = this === parent.firstElementChild
            return (isLeft ? LEFT : RIGHT)[levelOf(this)]
         },
      })
   })

   afterEach(() => {
      Reflect.deleteProperty(HTMLElement.prototype, 'clientWidth')
      Reflect.deleteProperty(HTMLElement.prototype, 'offsetWidth')
   })

   function resizeTo(width: number): void {
      available = width
      act(() => { for (const callback of resizeCallbacks) callback() })
   }

   function level(): number {
      return Number(bar().getAttribute('data-give-way-level'))
   }

   it('draws the full form when the row fits', () => {
      available = 700
      render()
      expect(level()).toBe(0)
      expect(controlNames()).toContain('Export')
      expect(bar().querySelector('[data-save-state]')!.textContent).toBe('Saved')
   })

   it('keeps a folded save state from taking presses once it has faded, and takes them while it shows', () => {
      available = 650
      render({ saveStatus: 'clean' })
      expect(level()).toBe(1)
      const faded = bar().querySelector<HTMLElement>('[data-save-state]')!
      expect(faded.className).toContain('opacity-0')
      expect(faded.className).toContain('pointer-events-none')
      render({ saveStatus: 'dirty' })
      expect(level()).toBe(1)
      expect(bar().querySelector<HTMLElement>('[data-save-state]')!.className).not.toContain('pointer-events-none')
   })

   it('folds the save label first', () => {
      available = 650
      render()
      expect(level()).toBe(1)
      expect(bar().querySelector('[data-save-state] .sr-only')).not.toBeNull()
      expect(bar().querySelector<HTMLElement>('[data-save-state]')!.title).toBe('Saved')
      expect(button('Main menu').textContent).toBe('Main menu')
      expect(button('Export').textContent).toBe('Export')
   })

   it('then turns Main menu, Preview, Export and the Preferences stand-in into icons', () => {
      available = 600
      render()
      expect(level()).toBe(2)
      for (const name of ['Main menu', 'Preview', 'Export', 'Preferences']) expect(button(name).textContent).toBe('')
      // File, View and Document keep their words: the drawn row never folds them.
      for (const name of ['File', 'View', 'Document']) expect(button(name).textContent).toBe(name)
   })

   it('then tightens the counts and the gaps, and stops there', () => {
      unseenErrors = 1
      available = 400
      render({}, 'en', 1)
      expect(level()).toBe(3)
      const errors = button('1 error not seen yet. Open the error log')
      expect(errors.className).toContain('pl-2')
      expect(errors.className).toContain('pr-[7px]')
      expect(errors.className).toContain('gap-1 ')
      expect(errors.querySelector('[data-band-count]')!.className).toContain('h-4')
      expect(bar().children[0].className).toContain('gap-2')
   })

   it('steps back up only once the level above fits', () => {
      available = 400
      render()
      expect(level()).toBe(3)
      resizeTo(547)
      expect(level()).toBe(3)
      resizeTo(548)
      expect(level()).toBe(2)
      resizeTo(637)
      expect(level()).toBe(2)
      resizeTo(638)
      expect(level()).toBe(1)
      resizeTo(667)
      expect(level()).toBe(1)
      resizeTo(668)
      expect(level()).toBe(0)
   })

   it('starts again from the full form when a label changes, so French gives way by itself', () => {
      available = 600
      render()
      expect(level()).toBe(2)
      render({}, 'fr')
      expect(level()).toBe(2)
      expect(button('Menu principal').textContent).toBe('')
   })
})
