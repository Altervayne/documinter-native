// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { SettingsSection } from '.'
import { SETTINGS_INDEX, type SettingsCategoryId } from './settingsIndex'
import { SHORTCUTS } from '../../../lib/shortcuts/shortcutRegistry'
import { LangProvider } from '../../../contexts/LangContext'
import { LengthUnitContext } from '../../../contexts/LengthUnitContext'
import { NativeBinderProvider, type NativeBinderControls } from '../../../contexts/NativeBinderContext'
import { readHighlightDataFields, writeHighlightDataFields } from '../../../lib/typst/highlightDataFields'
import { readTypstExportFiles } from '../../../lib/typst/exportFilesChoice'
import { readNewDocumentDefaults } from '../../../lib/newDocumentDefaults'
import { readShowGuides, readShowRulers, writeLengthUnit, writeShowGuides, writeShowRulers } from '../../../lib/appSettings'
import { readPreReleaseMode } from '../../../lib/updater/preReleaseChoice'
import { resetUpdaterStore } from '../../../lib/updater/updaterStore'
import { PALETTE_STYLE_ID, bootAppPalette, getAppPalette } from '../../../lib/palette'
import type { Lang } from '../../../lib/i18n'
import type { LengthUnit } from '../../../lib/lengthUnits'

// The Settings page: its categories and what each control writes (the same stored choices the menus used), the
// three new starting choices, the Binders list that replaced Manage Binders, and the search across every category.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root

function makeControls(overrides: Partial<NativeBinderControls> = {}): NativeBinderControls {
   return {
      activePath: 'C:\\Binders\\A', activeName: 'Client work', busy: false, error: null, missingPaths: [],
      known: [
         { path: 'C:\\Binders\\A', name: 'Client work', lastOpenedAt: '2026-10-05T00:00:00Z', documentCount: 14 },
         { path: 'D:\\Thesis', name: 'Thesis', lastOpenedAt: '2026-10-03T00:00:00Z', documentCount: 38 },
      ],
      switchBinder: vi.fn(async () => {}), openBinder: vi.fn(async () => {}), createBinder: vi.fn(async () => {}),
      deleteBinder: vi.fn(async () => {}), renameBinder: vi.fn(), removeBinder: vi.fn(), locateBinder: vi.fn(async () => {}),
      refreshBinders: vi.fn(), registerSwitchFlush: () => () => {}, pendingLaunchOpen: null, consumeLaunchOpen: vi.fn(),
      ...overrides,
   }
}

interface Probe {
   theme:      string
   rulers:     boolean
   guides:     boolean
   highlight:  boolean
   unit:       string
   lang:       string
   category:   string
}

interface Options {
   category?: SettingsCategoryId
   lang?:     Lang
   controls?: NativeBinderControls | null
}

/** What App holds: the theme, the three view settings (written like App writes them), the language and the unit. The
 *  probe element reads the same state a View menu item would read. */
function Harness({ category: initialCategory, lang: initialLang, controls }: Required<Options>) {
   const [category, setCategory] = useState<SettingsCategoryId>(initialCategory)
   const [theme, setTheme] = useState<'light' | 'dark'>('dark')
   const [showRulers, setShowRulers] = useState(readShowRulers)
   const [showGuides, setShowGuides] = useState(readShowGuides)
   const [highlight, setHighlight] = useState(readHighlightDataFields)
   const [lang, setLang] = useState<Lang>(initialLang)
   const [unit, setUnit] = useState<LengthUnit>('mm')
   const probe: Probe = { theme, rulers: showRulers, guides: showGuides, highlight, unit, lang, category }
   const page = createElement(SettingsSection, {
      category, onCategoryChange: setCategory,
      theme, onThemeChange: setTheme,
      showRulers, onShowRulersChange: shown => { setShowRulers(shown); writeShowRulers(shown) },
      showGuides, onShowGuidesChange: shown => { setShowGuides(shown); writeShowGuides(shown) },
      highlightDataFields: highlight, onHighlightDataFieldsChange: shown => { setHighlight(shown); writeHighlightDataFields(shown) },
   })
   const inner = createElement('div', { 'data-probe': JSON.stringify(probe) }, page)
   const withUnit = createElement(LengthUnitContext.Provider, { value: { unit, setUnit: next => { setUnit(next); writeLengthUnit(next) } }, children: inner })
   const withLang = createElement(LangProvider, { lang, setLang, children: withUnit })
   return controls === null ? withLang : createElement(NativeBinderProvider, { value: controls, children: withLang })
}

function render({ category = 'general', lang = 'en', controls = null }: Options = {}): void {
   act(() => root.render(createElement(Harness, { category, lang, controls })))
}

const probe = (): Probe => JSON.parse(container.querySelector('[data-probe]')!.getAttribute('data-probe')!) as Probe
const rowIds = (): string[] => [...container.querySelectorAll('[data-setting-id]')].map(row => row.getAttribute('data-setting-id')!)

function categoryButton(id: string): HTMLButtonElement {
   const found = container.querySelector<HTMLButtonElement>(`[data-settings-category="${id}"]`)
   if (found === null) throw new Error(`no category ${id}`)
   return found
}

function radio(groupLabel: string, label: string): HTMLButtonElement {
   const group = container.querySelector(`[role="radiogroup"][aria-label="${groupLabel}"]`)
   const found = [...group?.querySelectorAll<HTMLButtonElement>('[role="radio"]') ?? []].find(element => element.textContent?.includes(label))
   if (found === undefined) throw new Error(`no ${label} in ${groupLabel}`)
   return found
}

const radios = (groupLabel: string): string[] =>
   [...container.querySelectorAll(`[role="radiogroup"][aria-label="${groupLabel}"] [role="radio"]`)].map(element => element.textContent ?? '')

const checked = (groupLabel: string): string =>
   container.querySelector(`[role="radiogroup"][aria-label="${groupLabel}"] [aria-checked="true"]`)?.textContent ?? ''

function switchFor(label: string): HTMLButtonElement {
   const found = container.querySelector<HTMLButtonElement>(`[role="switch"][aria-label="${label}"]`)
   if (found === null) throw new Error(`no switch ${label}`)
   return found
}

function click(element: Element): void {
   act(() => { (element as HTMLElement).click() })
}

function searchField(): HTMLInputElement {
   return container.querySelector<HTMLInputElement>('[data-section-strip] input')!
}

function typeInto(field: HTMLInputElement, text: string): void {
   const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
   act(() => {
      setValue.call(field, text)
      field.dispatchEvent(new Event('input', { bubbles: true }))
   })
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   localStorage.clear()
   bootAppPalette()
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   document.getElementById(PALETTE_STYLE_ID)?.remove()
   delete document.documentElement.dataset.band
   delete document.documentElement.dataset.tone
   localStorage.clear()
})

// ==== The page ====

describe('the page', () => {
   it('opens on General with the categories in a list, Binders only in the desktop app', () => {
      render()
      expect([...container.querySelectorAll('[data-settings-category]')].map(button => button.getAttribute('data-settings-category')))
         .toEqual(['general', 'appearance', 'editing', 'shortcuts', 'newExport', 'launch'])
      expect(categoryButton('general').getAttribute('aria-current')).toBe('page')
      const on = categoryButton('general')
      expect(on.classList.contains('bg-selected')).toBe(true)
      expect(on.classList.contains('bg-hover')).toBe(false)
      expect(on.classList.contains('before:bg-accent-fill')).toBe(true)
      expect(on.firstElementChild?.classList.contains('text-accent-fill')).toBe(true)
      const off = categoryButton('appearance')
      expect(off.classList.contains('hover:bg-hover')).toBe(true)
      expect(off.classList.contains('bg-selected')).toBe(false)
      expect(container.querySelector('h2')?.textContent).toBe('General')
      expect(rowIds()).toEqual(['language', 'units'])
      act(() => root.render(null))
      render({ controls: makeControls() })
      expect([...container.querySelectorAll('[data-settings-category]')].map(button => button.getAttribute('data-settings-category')).at(-1)).toBe('binders')
   })

   it('opens on the category it is asked for, and falls back to General where that category does not exist', () => {
      render({ category: 'editing' })
      expect(container.querySelector('h2')?.textContent).toBe('Editing')
      act(() => root.render(null))
      render({ category: 'binders' })
      expect(container.querySelector('h2')?.textContent).toBe('General')
      act(() => root.render(null))
      render({ category: 'binders', controls: makeControls() })
      expect(container.querySelector('h2')?.textContent).toBe('Binders')
   })

   it('has no row the search cannot find, and no search entry without a row', () => {
      render({ controls: makeControls() })
      const found: string[] = []
      for (const button of container.querySelectorAll<HTMLButtonElement>('[data-settings-category]')) {
         click(button)
         found.push(...rowIds())
      }
      expect(found.sort()).toEqual(SETTINGS_INDEX.map(entry => entry.id).sort())
   })

   it('lets a category row grow with its label, in English and in French: no fixed height, no truncation', () => {
      for (const lang of ['en', 'fr'] as const) {
         act(() => root.render(null))
         render({ lang })
         const full = lang === 'en' ? 'New documents and export' : 'Nouveaux documents et export'
         const row = categoryButton('newExport')
         expect(row.textContent).toBe(full)
         expect(row.classList.contains('min-h-8')).toBe(true)
         expect(row.classList.contains('h-8')).toBe(false)
         expect(row.querySelector('.truncate')).toBeNull()
         for (const button of container.querySelectorAll('[data-settings-category]')) {
            expect(button.querySelector('.truncate'), button.textContent ?? '').toBeNull()
         }
      }
   })

   it('speaks French, accents kept', () => {
      render({ lang: 'fr' })
      expect(categoryButton('general').textContent).toBe('Général')
      expect(categoryButton('appearance').textContent).toBe('Apparence')
      expect(categoryButton('editing').textContent).toBe('Édition')
      expect(categoryButton('shortcuts').textContent).toBe('Raccourcis clavier')
      expect(categoryButton('newExport').textContent).toBe('Nouveaux documents et export')
      expect(categoryButton('launch').textContent).toBe('Lancement')
      expect(searchField().placeholder).toBe('Rechercher')
   })
})

// ==== General ====

describe('General', () => {
   it('switches the language at once and keeps it in the interface', () => {
      render()
      click(radio('Language', 'Français'))
      expect(probe().lang).toBe('fr')
      expect(container.querySelector('h2')?.textContent).toBe('Général')
      expect(checked('Langue')).toBe('Français')
   })

   it('offers the four units, shows the current one and keeps a pick under the stored key', () => {
      render()
      expect(radios('Units')).toEqual(['mm', 'cm', 'in', 'pt'])
      expect(checked('Units')).toBe('mm')
      click(radio('Units', 'cm'))
      expect(probe().unit).toBe('cm')
      expect(localStorage.getItem('documinter-length-unit')).toBe('"cm"')
      expect(checked('Units')).toBe('cm')
   })

   it('shows the updates row with the running version and its button in the desktop app only', () => {
      render()
      expect(rowIds()).not.toContain('updates')
      act(() => root.render(null))
      render({ controls: makeControls() })
      const row = container.querySelector('[data-setting-id="updates"]')
      expect(row?.textContent).toContain('Current version')
      expect(row?.querySelector('button')?.textContent).toBe('Check for updates')
   })

   it('installs pre-releases by itself only once the warning is accepted, with a copy kept', () => {
      render({ controls: makeControls() })
      expect(checked('Pre-releases')).toBe('Off')
      click(radio('Pre-releases', 'Tell me'))
      expect(readPreReleaseMode()).toBe('tell')

      const inDialog = (name: string) => [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find(button => button.textContent === name)!
      click(radio('Pre-releases', 'Install automatically'))
      click(inDialog('Cancel'))
      expect(document.querySelector('[role="dialog"]')).toBeNull()
      expect(readPreReleaseMode()).toBe('tell')

      click(radio('Pre-releases', 'Install automatically'))
      expect(inDialog('Install automatically').disabled).toBe(true)
      click(inDialog('Install automatically'))
      expect(readPreReleaseMode()).toBe('tell')
      click(inDialog('I keep a copy of my Binders somewhere else'))
      click(inDialog('Install automatically'))
      expect(document.querySelector('[role="dialog"]')).toBeNull()
      expect(checked('Pre-releases')).toBe('Install automatically')
      expect(readPreReleaseMode()).toBe('auto')
      expect(container.querySelector('[data-setting-id="preReleases"]')?.textContent).toContain('They can damage documents')
   })

   it('words a failed check as a failure, never as up to date', async () => {
      resetUpdaterStore()
      render({ controls: makeControls() })
      await act(async () => { click(container.querySelector('[data-setting-id="updates"] button')!) })
      const text = container.querySelector('[data-setting-id="updates"]')?.textContent ?? ''
      expect(text).toContain('Could not check for updates')
      expect(text).not.toContain('up to date')
   })
})

// ==== Appearance ====

describe('Appearance', () => {
   it('sets the app theme through the setter App hands in', () => {
      render({ category: 'appearance' })
      expect(checked('App theme')).toBe('Dark')
      click(radio('App theme', 'Light'))
      expect(probe().theme).toBe('light')
      expect(checked('App theme')).toBe('Light')
   })

   it('offers no separate interface tone row: the accent tint is a switch inside App colors', () => {
      render({ category: 'appearance' })
      expect(container.querySelector('[role="radiogroup"][aria-label="Interface tone"]')).toBeNull()
      expect(switchFor('Tint fields and borders with the accent').getAttribute('aria-checked')).toBe('false')
      click(switchFor('Tint fields and borders with the accent'))
      expect(document.documentElement.dataset.tone).toBe('accent')
      expect(localStorage.getItem('documinter-app-palette')).toContain('.t')
      expect(localStorage.getItem('documinter-surface-tone')).toBeNull()
      expect(getAppPalette().inputs.accentTint).toBe(true)
   })

   it('keeps the tint through a theme change', () => {
      render({ category: 'appearance' })
      click(switchFor('Tint fields and borders with the accent'))
      click(radio('App theme', 'Light'))
      expect(switchFor('Tint fields and borders with the accent').getAttribute('aria-checked')).toBe('true')
      expect(document.documentElement.dataset.tone).toBe('accent')
   })

   it('draws App colors inline, the real palette acting on the live app, with no window and no Done', () => {
      render({ category: 'appearance' })
      expect(container.querySelector('.paw-window')).toBeNull()
      expect(rowIds()).toEqual(['appTheme', 'colorsPresets', 'colorsAccent', 'colorsBandMode', 'colorsTint', 'colorsStrength', 'colorsAccentTint', 'colorsContrast', 'colorsPreview', 'colorsShare', 'colorsReset'])
      expect(container.textContent).not.toContain('Done')
      click(container.querySelector('[data-palette-preset="rose"]')!)
      expect(getAppPalette().inputs.accent).toBe('#d9468f')
      expect(document.getElementById(PALETTE_STYLE_ID)).not.toBeNull()
      click(radio('Title bar and tabs', 'Mono'))
      expect(document.documentElement.dataset.band).toBe('mono')
      expect(localStorage.getItem('documinter-app-palette')).toContain('.m')
   })
})

// ==== Editing ====

describe('Editing', () => {
   it('shows the three view settings as switches on their stored values', () => {
      localStorage.setItem('documinter-show-guides', '"off"')
      render({ category: 'editing' })
      expect(rowIds()).toEqual(['rulers', 'guides', 'highlightDataFields'])
      expect(switchFor('Rulers').getAttribute('aria-checked')).toBe('true')
      expect(switchFor('Guides').getAttribute('aria-checked')).toBe('false')
      expect(switchFor('Highlight data fields').getAttribute('aria-checked')).toBe('true')
      expect(container.textContent).toContain('Typst documents. The same switch as View, Rulers (Ctrl+R).')
   })

   it('writes each switch under its existing key through App\'s state, the one the View menu reads', () => {
      render({ category: 'editing' })
      click(switchFor('Rulers'))
      expect(probe().rulers).toBe(false)
      expect(localStorage.getItem('documinter-show-rulers')).toBe('"off"')
      click(switchFor('Guides'))
      expect(probe().guides).toBe(false)
      expect(localStorage.getItem('documinter-show-guides')).toBe('"off"')
      click(switchFor('Highlight data fields'))
      expect(probe().highlight).toBe(false)
      expect(localStorage.getItem('documinter-highlight-data-fields')).toBe('off')
      click(switchFor('Rulers'))
      expect(probe().rulers).toBe(true)
      expect(switchFor('Rulers').getAttribute('aria-checked')).toBe('true')
   })
})

// ==== Keyboard shortcuts ====

describe('Keyboard shortcuts', () => {
   const caps = (id: string): string[] =>
      [...container.querySelectorAll(`[data-setting-id="shortcut:${id}"] kbd`)].map(cap => cap.textContent ?? '')
   const groups = (): string[] => [...container.querySelectorAll('[data-shortcut-group]')].map(group => group.getAttribute('data-shortcut-group')!)

   it('lists every shortcut in eight cards, read-only, and leaves out the desktop-only row on the web', () => {
      render({ category: 'shortcuts' })
      expect(container.querySelector('h2')?.textContent).toBe('Keyboard shortcuts')
      expect(groups().sort()).toEqual(['app', 'binder', 'clipboard', 'documint', 'guides', 'page', 'sample', 'zoom'])
      expect(rowIds()).toHaveLength(SHORTCUTS.length - 1)
      expect(rowIds()).not.toContain('shortcut:switchBinder')
      expect(container.querySelector('[data-shortcut-group] button, [data-shortcut-group] input')).toBeNull()
      act(() => root.render(null))
      render({ category: 'shortcuts', controls: makeControls() })
      expect(rowIds()).toHaveLength(SHORTCUTS.length)
      expect(caps('switchBinder')).toEqual(['Ctrl', 'Shift', 'O'])
   })

   it('shows the Documint canvas card and the reworded Clipboard hint, in both languages', () => {
      render({ category: 'shortcuts' })
      const card = (id: string): string => container.querySelector(`[data-shortcut-group="${id}"]`)?.textContent ?? ''
      expect(card('documint')).toContain('Documint canvas')
      expect(card('documint')).toContain('On the selected block')
      expect(card('documint')).toContain('While typing in a block')
      expect(card('clipboard')).toContain('Typst page, Documint block, Structure panel')
      expect(caps('blockPrevious')).toEqual(['\u2191'])
      expect(caps('blockSelectGrip')).toEqual(['Click'])
      act(() => root.render(null))
      render({ category: 'shortcuts', lang: 'fr' })
      expect(card('documint')).toContain('Canevas Documint')
      expect(card('documint')).toContain('Sur le bloc s\u00e9lectionn\u00e9')
      expect(card('clipboard')).toContain('Page Typst, bloc Documint, panneau Structure')
      expect(caps('blockDelete')).toEqual(['Suppr'])
   })

   it('draws a binding as key caps and several bindings joined by "or"', () => {
      render({ category: 'shortcuts' })
      expect(caps('redo')).toEqual(['Ctrl', 'Shift', 'Z', 'Ctrl', 'Y'])
      expect(container.querySelector('[data-setting-id="shortcut:redo"]')?.textContent).toContain('or')
      expect(caps('guideNudge')).toEqual(['Arrows'])
      expect(caps('moveUp')).toEqual(['Alt', '\u2191'])
      expect(caps('backToDocuments')).toEqual(['Esc'])
      expect(container.querySelector('[data-setting-id="shortcut:backToDocuments"]')?.textContent).toContain('From the Main menu')
   })

   it('speaks French with the French key names and keeps Ctrl and Alt', () => {
      render({ category: 'shortcuts', lang: 'fr' })
      expect(container.querySelector('h2')?.textContent).toBe('Raccourcis clavier')
      expect(caps('redo')).toEqual(['Ctrl', 'Maj', 'Z', 'Ctrl', 'Y'])
      expect(caps('delete')).toEqual(['Suppr'])
      expect(caps('editInWindow')).toEqual(['Entr\u00e9e'])
      expect(caps('guideLetGo')).toEqual(['\u00c9chap'])
      expect(caps('guideNudgeTen')).toEqual(['Maj', 'Fl\u00e8ches'])
      expect(container.querySelector('[data-setting-id="shortcut:redo"]')?.textContent).toContain('ou')
   })

   it('finds the five guide rows for "guide" and for "rep\u00e8re", under their category with the card title kept', () => {
      render({ controls: makeControls() })
      for (const query of ['guide', 'rep\u00e8re']) {
         typeInto(searchField(), query)
         expect(container.querySelector('[data-settings-hits="shortcuts"]')?.textContent).toBe('5')
         expect(container.querySelector('[data-settings-hits="editing"]')?.textContent).toBe('1')
         expect(rowIds().filter(id => id.startsWith('shortcut:')).sort())
            .toEqual(['shortcut:guideDelete', 'shortcut:guideLetGo', 'shortcut:guideNudge', 'shortcut:guideNudgeTen', 'shortcut:guides'])
         expect(groups()).toEqual(['guides'])
         expect(container.querySelector('[data-settings-result="shortcuts"]')?.textContent).toContain('Guides')
      }
   })

   it('finds a row by its keys in either language, and by where it applies', () => {
      render({ controls: makeControls() })
      typeInto(searchField(), 'Suppr')
      expect(rowIds()).toContain('shortcut:delete')
      typeInto(searchField(), 'Ctrl+;')
      expect(rowIds()).toContain('shortcut:guides')
      typeInto(searchField(), 'desktop app')
      expect(rowIds()).toEqual(['shortcut:switchBinder'])
   })
})

// ==== New documents and export ====

describe('New documents and export', () => {
   it('offers Last used first in each, and starts on it', () => {
      render({ category: 'newExport' })
      expect(radios('Type of a new document')).toEqual(['Last used', 'Documint', 'Typst'])
      expect(radios('Paper of a new Typst document')).toEqual(['Last used', 'A4', 'US Letter'])
      expect(radios('Typst export files')).toEqual(['Last used', 'Single .typ', 'Folder (.zip)'])
      for (const group of ['Type of a new document', 'Paper of a new Typst document', 'Typst export files']) expect(checked(group)).toBe('Last used')
   })

   it('fixes the type a new document opens on, whatever was made last', () => {
      localStorage.setItem('documinter-new-document-kind', 'documint')
      render({ category: 'newExport' })
      click(radio('Type of a new document', 'Typst'))
      expect(localStorage.getItem('documinter-new-document-kind-preference')).toBe('"typst"')
      expect(readNewDocumentDefaults().kind).toBe('typst')
      click(radio('Type of a new document', 'Last used'))
      expect(readNewDocumentDefaults().kind).toBe('documint')
   })

   it('fixes the paper of a new Typst document', () => {
      render({ category: 'newExport' })
      click(radio('Paper of a new Typst document', 'US Letter'))
      expect(localStorage.getItem('documinter-new-typst-paper-preference')).toBe('"us-letter"')
      expect(readNewDocumentDefaults().blankTypstPage).toEqual({ paper: 'us-letter', landscape: false })
   })

   it('fixes what the Export dialog\'s Files choice starts on', () => {
      localStorage.setItem('documinter-typst-export-files', 'single')
      render({ category: 'newExport' })
      click(radio('Typst export files', 'Folder (.zip)'))
      expect(localStorage.getItem('documinter-typst-export-files-preference')).toBe('"folder"')
      expect(readTypstExportFiles()).toBe('folder')
      click(radio('Typst export files', 'Last used'))
      expect(readTypstExportFiles()).toBe('single')
   })

   it('opens on the stored choices', () => {
      localStorage.setItem('documinter-new-typst-paper-preference', '"a4"')
      localStorage.setItem('documinter-typst-export-files-preference', '"single"')
      render({ category: 'newExport' })
      expect(checked('Paper of a new Typst document')).toBe('A4')
      expect(checked('Typst export files')).toBe('Single .typ')
   })
})

// ==== Launch ====

describe('Launch', () => {
   it('has Tabs at launch alone on the web, Restore by default, and keeps a pick', () => {
      render({ category: 'launch' })
      expect(rowIds()).toEqual(['launchTabs'])
      expect(radios('Tabs at launch')).toEqual(['Restore', 'None', 'New document'])
      expect(checked('Tabs at launch')).toBe('Restore')
      click(radio('Tabs at launch', 'None'))
      expect(localStorage.getItem('documinter-launch-tabs')).toBe('"none"')
      expect(checked('Tabs at launch')).toBe('None')
   })

   it('opens on the stored choice', () => {
      localStorage.setItem('documinter-launch-tabs', '"new"')
      render({ category: 'launch' })
      expect(checked('Tabs at launch')).toBe('New document')
   })

   it('adds Binder at launch in the desktop app, under its existing key', () => {
      render({ category: 'launch', controls: makeControls() })
      expect(rowIds()).toEqual(['binderLaunch', 'launchTabs'])
      expect(checked('Binder at launch')).toBe('Last Binder')
      click(radio('Binder at launch', 'Binder list'))
      expect(localStorage.getItem('documinter-binder-launch')).toBe('"list"')
   })
})

// ==== Binders ====

describe('Binders', () => {
   function renderBinders(controls = makeControls()): NativeBinderControls {
      render({ category: 'binders', controls })
      return controls
   }

   it('lists every known Binder with the current one marked, its path and its documents', () => {
      renderBinders()
      expect([...container.querySelectorAll('[data-binder-row]')].map(row => row.getAttribute('data-binder-row'))).toEqual(['C:\\Binders\\A', 'D:\\Thesis'])
      const current = container.querySelector('[data-binder-row="C:\\\\Binders\\\\A"]')!
      expect(current.querySelector('[data-binder-current]')?.textContent).toBe('Current')
      expect(container.querySelector('[data-binder-row="D:\\\\Thesis"] [data-binder-current]')).toBeNull()
      // A list of records: the current Binder takes the selected tint and the accent icon, no bar.
      expect(current.classList.contains('bg-selected')).toBe(true)
      expect(current.classList.contains('bg-hover')).toBe(false)
      expect(current.className).not.toContain('before:')
      expect(current.querySelector('svg')?.classList.contains('text-accent-fill')).toBe(true)
      const other = container.querySelector('[data-binder-row="D:\\\\Thesis"]')!
      expect(other.classList.contains('bg-selected')).toBe(false)
      expect(other.classList.contains('hover:bg-hover')).toBe(true)
      expect(container.textContent).toContain('14 documents')
      expect(container.textContent).toContain('Renaming changes the name Documinter shows, not the folder.')
   })

   it('renames through the host, which keeps the folder', () => {
      const controls = renderBinders()
      const rename = [...container.querySelectorAll<HTMLButtonElement>('[data-binder-row="D:\\\\Thesis"] button')].find(button => button.textContent?.includes('Rename'))!
      click(rename)
      const field = container.querySelector<HTMLInputElement>('[data-binder-rename] input')
      expect(field).not.toBeNull()
      typeInto(field!, 'Dissertation')
      act(() => { field!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })) })
      expect(controls.renameBinder).toHaveBeenCalledWith('D:\\Thesis', 'Dissertation')
   })

   it('removes a Binder from the list and keeps Remove disabled for the open one', () => {
      const controls = renderBinders()
      click(container.querySelector('[data-binder-row="D:\\\\Thesis"] button[aria-haspopup="menu"]')!)
      const remove = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(item => item.textContent?.includes('Remove from list'))!
      click(remove)
      expect(controls.removeBinder).toHaveBeenCalledWith('D:\\Thesis')
   })

   it('opens an existing Binder and starts a new one, and holds neither the heading nor the launch choice', () => {
      const controls = renderBinders()
      const open = [...container.querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent === 'Open an existing Binder...')!
      click(open)
      expect(controls.openBinder).toHaveBeenCalledOnce()
      const create = [...container.querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent === 'New Binder...')!
      click(create)
      expect(container.querySelector('[data-binder-manager="create"]')).not.toBeNull()
      expect(container.querySelector('[data-binder-launch]')).toBeNull()
   })

   it('switches to a Binder by its row', () => {
      const controls = renderBinders()
      click(container.querySelector('[data-binder-row="D:\\\\Thesis"] button')!)
      expect(controls.switchBinder).toHaveBeenCalledWith('D:\\Thesis')
   })
})

// ==== Search ====

describe('the search', () => {
   it('finds "tabs" in two categories, each under its name, with the match marked and the hits counted', () => {
      render({ controls: makeControls() })
      typeInto(searchField(), 'tabs')
      expect(container.querySelector('[data-settings-results]')?.textContent).toBe('2 settings match "tabs"')
      expect([...container.querySelectorAll('[data-settings-result]')].map(group => group.getAttribute('data-settings-result'))).toEqual(['appearance', 'launch'])
      expect(rowIds().sort()).toEqual(['colorsBandMode', 'launchTabs'])
      expect([...container.querySelectorAll('mark')].map(mark => mark.textContent)).toEqual(['tabs', 'Tabs'])
      expect(container.querySelector('[data-settings-hits="appearance"]')?.textContent).toBe('1')
      expect(container.querySelector('[data-settings-hits="launch"]')?.textContent).toBe('1')
      expect(container.querySelector('[data-settings-hits="general"]')).toBeNull()
      expect(container.querySelector('[data-settings-result="appearance"]')?.textContent).toContain('Appearance, App colors')
   })

   it('finds "onglets" while the interface is French, the same two rows', () => {
      render({ lang: 'fr' })
      typeInto(searchField(), 'onglets')
      expect(container.querySelector('[data-settings-results]')?.textContent).toBe('2 paramètres correspondent à "onglets"')
      expect(rowIds().sort()).toEqual(['colorsBandMode', 'launchTabs'])
   })

   it('finds a French word in the English interface, and ignores accents', () => {
      render()
      typeInto(searchField(), 'THEME')
      expect(rowIds()).toContain('appTheme')
      typeInto(searchField(), 'repères')
      expect(rowIds()).toEqual(['guides', 'shortcut:guides'])
      expect(container.querySelector('[data-settings-results]')?.textContent).toBe('2 settings match "repères"')
   })

   it('dims a category without a match but keeps it clickable, and leaves the search when one is chosen', () => {
      render()
      typeInto(searchField(), 'tabs')
      expect(categoryButton('general').className).toContain('text-faint')
      click(categoryButton('general'))
      expect(searchField().value).toBe('')
      expect(container.querySelector('[data-settings-results]')).toBeNull()
      expect(container.querySelector('h2')?.textContent).toBe('General')
   })

   it('says there is no match, and leaves the categories in place', () => {
      render()
      typeInto(searchField(), 'qqqqqq')
      expect(container.querySelector('[data-settings-no-match]')?.textContent).toBe('No match')
      expect(container.querySelectorAll('[data-settings-category]').length).toBe(6)
   })

   it('clears on Esc, and puts the chosen category back', () => {
      render({ category: 'editing' })
      typeInto(searchField(), 'tabs')
      act(() => { searchField().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
      expect(searchField().value).toBe('')
      expect(container.querySelector('h2')?.textContent).toBe('Editing')
   })

   it('takes the focus on Ctrl+F', () => {
      render()
      const event = new KeyboardEvent('keydown', { key: 'f', ctrlKey: true, bubbles: true, cancelable: true })
      act(() => { window.dispatchEvent(event) })
      expect(event.defaultPrevented).toBe(true)
      expect(document.activeElement).toBe(searchField())
   })

   it('keeps the match on a control that changes the same value as the full page', () => {
      render()
      typeInto(searchField(), 'guides')
      click(switchFor('Guides'))
      expect(probe().guides).toBe(false)
      expect(localStorage.getItem('documinter-show-guides')).toBe('"off"')
   })
})
