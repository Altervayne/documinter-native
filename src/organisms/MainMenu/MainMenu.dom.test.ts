// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'
import { act, createElement, Fragment, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { MainMenu } from './index'
import { MainMenuActions } from './MainMenuActions'
import { MainMenuRail } from './MainMenuRail'
import { MainMenuRowTwo, type MainMenuBack } from './MainMenuRowTwo'
import { LangProvider } from '../../contexts/LangContext'
import { BinderBackendProvider } from '../../contexts/BinderBackendContext'
import { NativeBinderProvider, type NativeBinderControls } from '../../contexts/NativeBinderContext'
import { RecoveryContext, type RecoveryControls } from '../../contexts/RecoveryContext'
import { APP_VERSION } from '../../lib/appVersion'
import { clearErrorLog, getErrorAttention, getErrorSnapshot, reportError } from '../../lib/errors'
import { createSchemaSession } from '../../lib/schemaSession'
import type { MainMenuSection } from '../../lib/appView'
import type { BinderBackend } from '../../lib/binderBackend'
import type { Lang } from '../../lib/i18n'
import type { CopyRow } from '../../lib/recovery/recoveryView'

// The Main menu shell: the rail (its sections, the counts, the folded form), row 2 (Back with the open count, "No
// document open", the section's verbs), and the sections that live here: Home's landing, the Error log and Recovery
// copies as pages with their questions in the strip, and About.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root

const BACKEND = { listDocuments: async () => [], listAllFolders: async () => [], subscribe: () => () => {} } as unknown as BinderBackend

function copyRow(name: string, title: string): CopyRow {
   return { name, title, standing: { state: 'changes' }, writtenAt: Date.now(), changeCount: 2, lastSavedAt: null, binder: null }
}

function recoveryControls(rows: CopyRow[] = [], overrides: Partial<RecoveryControls> = {}): RecoveryControls {
   return {
      copyCount: rows.length, bar: null, tabMarks: new Set(), copyTabTitles: new Map(), rows: { here: rows, elsewhere: [] },
      openCopies: vi.fn(), restore: vi.fn(), showCopy: vi.fn(), takeCopy: vi.fn(), closeCopy: vi.fn(),
      askDiscard: vi.fn(), cancelDiscard: vi.fn(), discard: vi.fn(), discardAll: vi.fn(), later: vi.fn(), dismissRestored: vi.fn(),
      saveDraft: vi.fn(), open: vi.fn(), openBinder: vi.fn(),
      ...overrides,
   }
}

interface Spies {
   onBack:        Mock<() => void>
   onNewDocument: Mock<() => void>
   onActivateTab: Mock<(tabKey: string) => void>
}

interface HarnessProps {
   initial:  MainMenuSection
   back:     Omit<MainMenuBack, 'onBack'> | null
   spies:    Spies
}

/** What App wires: the section, the shared "asking" flag, row 2 and the rail with its page. */
function Harness({ initial, back, spies }: HarnessProps) {
   const [section, setSection] = useState(initial)
   const [asking, setAsking] = useState(false)
   return createElement(Fragment, null,
      createElement(MainMenuRowTwo, {
         section,
         back: back === null ? null : { ...back, onBack: spies.onBack },
         actions: createElement(MainMenuActions, { section, asking, onAsk: setAsking, onNewDocument: spies.onNewDocument, verbsRef: { current: {} }, schemaSession: createSchemaSession(BACKEND) }),
      }),
      createElement(MainMenu, {
         section, onSelectSection: next => { setSection(next); setAsking(false) },
         binderName: 'Client work', refreshToken: 0,
         openTabs: [{ tabKey: 'a', title: 'Report', kind: 'documint', press: false, active: true }],
         asking, onAsk: setAsking,
         onNewDocument: () => {}, onOpenBinder: () => setSection('binder'), onOpenDocument: () => {}, onActivateTab: spies.onActivateTab,
         binderPage: createElement('div', { 'data-binder-page-stub': '' }), templatesPage: createElement('div', { 'data-templates-page-stub': '' }),
         schemasPage: createElement('div', { 'data-schemas-page-stub': '' }),
         switcherRequested: false, onSwitcherRequestHandled: () => {}, onManageBinders: () => {},
         settings: {
            category: 'general', onCategoryChange: () => {}, theme: 'dark', onThemeChange: () => {},
            showRulers: true, onShowRulersChange: () => {}, showGuides: true, onShowGuidesChange: () => {},
            highlightDataFields: true, onHighlightDataFieldsChange: () => {},
         },
      }))
}

interface Options {
   section?:  MainMenuSection
   lang?:     Lang
   back?:     Omit<MainMenuBack, 'onBack'> | null
   recovery?: RecoveryControls | null
}

function render({ section = 'home', lang = 'en', back = { tabTitle: 'Report', tabCount: 3 }, recovery = recoveryControls() }: Options = {}): Spies {
   const spies: Spies = { onBack: vi.fn<() => void>(), onNewDocument: vi.fn<() => void>(), onActivateTab: vi.fn<(tabKey: string) => void>() }
   act(() => root.render(createElement(BinderBackendProvider, { backend: BACKEND, children:
      createElement(LangProvider, { lang, setLang: () => {}, children:
         createElement(RecoveryContext.Provider, { value: recovery, children: createElement(Harness, { initial: section, back, spies }) }) }) })))
   return spies
}

async function settle(): Promise<void> {
   await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
}

function railItem(section: string): HTMLButtonElement {
   const found = container.querySelector<HTMLButtonElement>(`[data-rail-section="${section}"]`)
   if (found === null) throw new Error(`no rail item ${section}`)
   return found
}

function buttonByText(text: string): HTMLButtonElement {
   const found = [...container.querySelectorAll('button')].find(element => element.textContent?.trim().startsWith(text))
   if (found === undefined) throw new Error(`no "${text}" button`)
   return found
}

function stripButton(label: string): HTMLButtonElement {
   const found = [...container.querySelectorAll<HTMLButtonElement>('[data-section-strip] button')].find(element => element.textContent === label)
   if (found === undefined) throw new Error(`no "${label}" button in the strip`)
   return found
}

const shownSection = () => container.querySelector('[data-main-menu-page]')?.getAttribute('data-main-menu-page')
const strip = () => container.querySelector('[data-section-strip]')?.textContent ?? ''

function setWindowWidth(width: number): void {
   Object.defineProperty(window, 'innerWidth', { configurable: true, value: width })
   act(() => { window.dispatchEvent(new Event('resize')) })
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   clearErrorLog()
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   Reflect.deleteProperty(navigator, 'clipboard')
   Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1024 })
})

describe('the rail', () => {
   it('lists the sections, with About at the foot, and marks the one showing', () => {
      render({ section: 'binder' })
      const names = [...container.querySelectorAll('[data-rail-section]')].map(element => element.getAttribute('data-rail-section'))
      expect(names).toEqual(['home', 'binder', 'templates', 'schemas', 'settings', 'errorLog', 'recovery', 'about'])
      expect(railItem('binder').getAttribute('aria-current')).toBe('page')
      expect(railItem('home').getAttribute('aria-current')).toBeNull()
      expect(railItem('about').textContent).toContain('About Documinter')
      expect(container.querySelector('[data-main-menu-rail]')?.textContent).toContain(APP_VERSION)
   })

   it('marks the section showing with the selected tint, the accent icon and the bar, hover staying the grey', () => {
      render({ section: 'binder' })
      const on = railItem('binder')
      expect(on.classList.contains('bg-selected')).toBe(true)
      expect(on.classList.contains('hover:bg-selected-hover')).toBe(true)
      expect(on.classList.contains('font-semibold')).toBe(true)
      expect(on.classList.contains('before:bg-accent-fill')).toBe(true)
      expect(on.classList.contains('bg-hover')).toBe(false)
      expect(on.firstElementChild?.classList.contains('text-accent-fill')).toBe(true)
      const off = railItem('home')
      expect(off.classList.contains('hover:bg-hover')).toBe(true)
      expect(off.classList.contains('bg-selected')).toBe(false)
      expect(off.classList.contains('before:bg-accent-fill')).toBe(false)
      expect(off.firstElementChild?.classList.contains('text-accent-fill')).toBe(false)
   })

   it('sets each item on a line height that holds descenders, its label truncating inside it', () => {
      render()
      for (const section of ['home', 'binder', 'settings', 'recovery']) {
         const item = railItem(section)
         expect(item.classList.contains('leading-[1.3]'), section).toBe(true)
         expect(item.classList.contains('leading-none'), section).toBe(false)
         expect(item.querySelector('span.truncate'), section).not.toBeNull()
      }
   })

   it('draws a count as SVG digits, so it sits at the middle of its pill at any display scaling', () => {
      act(() => { reportError('document.save.autosave', 'busy', undefined, { shown: 'Could not save.' }) })
      render()
      const digits = railItem('errorLog').querySelector('[data-rail-count] > svg')
      expect(digits?.textContent).toBe('1')
      expect(digits?.querySelector('text')).not.toBeNull()
   })

   it('names the sections, Classeur and Modèles in French', () => {
      render({ lang: 'fr' })
      expect(railItem('home').textContent).toBe('Accueil')
      expect(railItem('binder').textContent).toBe('Classeur')
      expect(railItem('templates').textContent).toBe('Modèles')
      expect(railItem('errorLog').textContent).toBe('Journal des erreurs')
      expect(railItem('recovery').textContent).toBe('Copies de récupération')
      expect(railItem('about').textContent).toContain('À propos de Documinter')
   })

   it('switches the section and the page with it', () => {
      render({ section: 'home' })
      expect(shownSection()).toBe('home')
      act(() => { railItem('binder').click() })
      expect(shownSection()).toBe('binder')
      expect(container.querySelector('[data-binder-page-stub]')).not.toBeNull()
      expect(container.querySelector('[data-main-menu-section]')?.getAttribute('data-main-menu-section')).toBe('binder')
      act(() => { railItem('about').click() })
      expect(shownSection()).toBe('about')
      act(() => { railItem('home').click() })
      expect(container.querySelector('[data-start-surface]')).not.toBeNull()
   })

   it('opens Settings from its rail item, which is no longer disabled or tagged Later', () => {
      render()
      const settings = railItem('settings')
      expect(settings.disabled).toBe(false)
      expect(settings.textContent).toBe('Settings')
      act(() => { settings.click() })
      expect(shownSection()).toBe('settings')
      expect(container.querySelector('[data-settings]')).not.toBeNull()
   })

   it('counts the failures not yet seen in red and the copies waiting, and draws no count at zero', () => {
      render({ recovery: recoveryControls([copyRow('one', 'Invoice'), copyRow('two', 'Letter')]) })
      expect(railItem('errorLog').querySelector('[data-rail-count]')).toBeNull()
      expect(railItem('home').querySelector('[data-rail-count]')).toBeNull()
      act(() => { reportError('document.save.autosave', 'busy', undefined, { shown: 'Couldn\'t save.' }) })
      act(() => { reportError('export.typst.pdf', 'busy', undefined, { shown: 'Couldn\'t export.' }) })
      expect(railItem('errorLog').querySelector('[data-rail-count]')?.textContent).toBe('2')
      expect(railItem('errorLog').querySelector('[data-rail-count]')?.className).toContain('text-red')
      expect(railItem('recovery').querySelector('[data-rail-count]')?.textContent).toBe('2')
   })

   it('leaves a free place for a Binder switcher only natively: none without a native Binder', () => {
      render()
      expect(container.querySelector('[data-rail-binder]')).toBeNull()
   })
})

describe('row 2', () => {
   it('names the way back, counts the open tabs and says which tab it returns to', () => {
      const spies = render({ section: 'about', back: { tabTitle: 'Invoice 2026-031', tabCount: 5 } })
      const back = container.querySelector<HTMLButtonElement>('[data-main-menu-back]')
      expect(back?.textContent).toBe('Back to documents5')
      expect(back?.title).toBe('Back to "Invoice 2026-031" (Esc)')
      act(() => { back?.click() })
      expect(spies.onBack).toHaveBeenCalledOnce()
   })

   it('holds descenders in Back and the section tab, and centres the count by its digits', () => {
      render({ section: 'settings', back: { tabTitle: 'Invoice', tabCount: 5 } })
      const back = container.querySelector<HTMLElement>('[data-main-menu-back]')!
      const tab = container.querySelector<HTMLElement>('[data-main-menu-section]')!
      for (const element of [back, tab]) {
         expect(element.classList.contains('leading-[1.3]')).toBe(true)
         expect(element.classList.contains('leading-none')).toBe(false)
      }
      const digits = back.querySelector('span.rounded-full > svg')
      expect(digits?.textContent).toBe('5')
      expect(digits?.querySelector('text')).not.toBeNull()
   })

   it('says so quietly with nothing open, and draws no Back button', () => {
      render({ back: null })
      expect(container.querySelector('[data-main-menu-no-document]')?.textContent).toBe('No document open')
      expect(container.querySelector('[data-main-menu-back]')).toBeNull()
   })

   it('shows the section as a tab, and its verbs on the right', () => {
      render({ section: 'home' })
      expect(container.querySelector('[data-main-menu-section]')?.textContent).toBe('Home')
      expect(container.querySelector('[data-main-menu-actions]')?.textContent).toBe('New document')
      act(() => { railItem('about').click() })
      expect(container.querySelector('[data-main-menu-actions]')).toBeNull()
   })

   it('opens the New document dialog from Home', () => {
      const spies = render()
      act(() => { buttonByText('New document').click() })
      expect(spies.onNewDocument).toHaveBeenCalledOnce()
   })
})

describe('the narrow window', () => {
   it('folds the rail to icons, the names kept as tooltips, and Back to its arrow', () => {
      setWindowWidth(800)
      render({ section: 'home' })
      expect(container.querySelector('[data-main-menu-rail]')?.hasAttribute('data-folded')).toBe(true)
      expect(railItem('binder').textContent).toBe('')
      expect(railItem('binder').title).toBe('Binder')
      expect(railItem('binder').getAttribute('aria-label')).toBe('Binder')
      const back = container.querySelector<HTMLButtonElement>('[data-main-menu-back]')
      expect(back?.textContent).toBe('')
      expect(back?.getAttribute('aria-label')).toBe('Back to documents')
      expect(back?.title).toBe('Back to "Report" (Esc)')
   })

   it('draws the full rail at a normal width', () => {
      render({ section: 'home' })
      expect(container.querySelector('[data-main-menu-rail]')?.hasAttribute('data-folded')).toBe(false)
      expect(railItem('binder').textContent).toBe('Binder')
   })
})

describe('Home', () => {
   it('lists the open documents, and a row asks to activate its tab', async () => {
      const spies = render({ section: 'home' })
      await settle()
      expect(container.querySelector('[data-start-surface]')?.textContent).toContain('1 document open')
      act(() => { container.querySelector<HTMLElement>('[data-open-tab="a"]')?.click() })
      expect(spies.onActivateTab).toHaveBeenCalledWith('a')
   })
})

describe('the Error log section', () => {
   it('marks every failure seen while it is on screen, and stops marking when it leaves', () => {
      act(() => { reportError('document.save.autosave', 'busy', undefined, { shown: 'Couldn\'t save.' }) })
      render({ section: 'home' })
      expect(getErrorAttention()).toMatchObject({ unseen: 1, logOpen: false })
      act(() => { railItem('errorLog').click() })
      expect(getErrorAttention()).toMatchObject({ unseen: 0, logOpen: true })
      act(() => { reportError('export.typst.pdf', 'busy', undefined, { shown: 'Couldn\'t export.' }) })
      expect(getErrorAttention().unseen).toBe(0)
      act(() => { railItem('home').click() })
      expect(getErrorAttention().logOpen).toBe(false)
      act(() => { reportError('export.typst.pdf', 'busy', undefined, { shown: 'Couldn\'t export again.' }) })
      expect(getErrorAttention().unseen).toBe(1)
   })

   it('keeps the privacy line in the strip and lists the log under it', () => {
      act(() => { reportError('document.save.autosave', 'busy', undefined, { shown: 'Couldn\'t save "Invoice".' }) })
      render({ section: 'errorLog' })
      expect(strip()).toContain('Kept on this computer for 30 days.')
      expect(container.textContent).toContain('This session')
      expect(container.textContent).toContain('Couldn\'t save "Invoice".')
   })

   it('draws Copy all and Clear on row 2 only when there is something to copy', () => {
      render({ section: 'errorLog' })
      expect(container.querySelector('[data-main-menu-actions]')).toBeNull()
      expect(container.textContent).toContain('No errors')
      act(() => { reportError('document.save.autosave', 'busy', undefined, { shown: 'Couldn\'t save.' }) })
      expect(container.querySelector('[data-main-menu-actions]')?.textContent).toBe('Copy allClear')
   })

   it('asks in the strip before clearing: Cancel keeps the log, Clear empties it', () => {
      act(() => { reportError('tin.open', 'corrupt', undefined, { shown: 'This file is not a valid Tin' }) })
      render({ section: 'errorLog' })
      act(() => { buttonByText('Clear').click() })
      expect(strip()).toContain('Clear this error? This cannot be undone.')
      expect(strip()).not.toContain('Kept on this computer')
      act(() => { stripButton('Cancel').click() })
      expect(strip()).toContain('Kept on this computer')
      expect(getErrorSnapshot().session).toHaveLength(1)
      act(() => { buttonByText('Clear').click() })
      act(() => { stripButton('Clear').click() })
      expect(getErrorSnapshot().session).toHaveLength(0)
      expect(container.textContent).toContain('No errors')
      expect(strip()).toContain('Kept on this computer')
   })

   it('drops a question left open when another section shows', () => {
      act(() => { reportError('tin.open', 'corrupt', undefined, { shown: 'This file is not a valid Tin' }) })
      render({ section: 'errorLog' })
      act(() => { buttonByText('Clear').click() })
      act(() => { railItem('about').click() })
      act(() => { railItem('errorLog').click() })
      expect(strip()).toContain('Kept on this computer')
   })

   it('copies the whole log from row 2 and says so', async () => {
      const writeText = vi.fn(async () => {})
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
      act(() => { reportError('tin.open', 'corrupt', undefined, { shown: 'This file is not a valid Tin' }) })
      render({ section: 'errorLog' })
      await act(async () => { buttonByText('Copy all').click() })
      expect(writeText).toHaveBeenCalledOnce()
      expect((writeText.mock.calls[0] as unknown as [string])[0]).toContain(getErrorSnapshot().session[0].id)
      expect(container.querySelector('[data-main-menu-actions]')?.textContent).toContain('Copied')
   })
})

describe('the Recovery copies section', () => {
   it('lists the copies under the privacy line, and discards the whole list after asking in the strip', () => {
      const recovery = recoveryControls([copyRow('one', 'Invoice'), copyRow('two', 'Letter')])
      render({ section: 'recovery', recovery })
      expect(strip()).toContain('Kept on this computer, in the app\'s data folder')
      expect(container.textContent).toContain('This Binder2 copies')
      expect(container.textContent).toContain('Invoice')
      act(() => { buttonByText('Discard all').click() })
      expect(strip()).toContain('Discard all 2 recovery copies?')
      expect(recovery.discardAll).not.toHaveBeenCalled()
      act(() => { stripButton('Discard all').click() })
      expect(recovery.discardAll).toHaveBeenCalledOnce()
      expect(strip()).toContain('Kept on this computer')
   })

   it('opens a copy from its row', () => {
      const recovery = recoveryControls([copyRow('one', 'Invoice')])
      render({ section: 'recovery', recovery })
      act(() => { [...container.querySelectorAll('button')].find(element => element.textContent === 'Open')?.click() })
      expect(recovery.open).toHaveBeenCalledWith('one')
   })

   it('says none are left, draws no Discard all, and speaks French', () => {
      render({ section: 'recovery', lang: 'fr' })
      expect(container.textContent).toContain('Plus aucune copie de récupération.')
      expect(container.querySelector('[data-main-menu-actions]')).toBeNull()
      expect(strip()).toContain('jusqu\'à ce que vous les restauriez ou les supprimiez.')
   })
})

describe('the About page', () => {
   it('shows the version, the trademark notice and the license link', () => {
      render({ section: 'about' })
      const page = container.querySelector('[data-about]')
      expect(page?.textContent).toContain('Documinter')
      expect(page?.textContent).toContain(`Version ${APP_VERSION}`)
      expect(page?.textContent).toContain('Documinter and its logo are trademarks of Florian Douay. The code is under the GNU AGPL 3.0 license.')
      const link = page?.querySelector('a')
      expect(link?.getAttribute('href')).toBe('https://www.gnu.org/licenses/agpl-3.0.html')
      expect(link?.textContent).toBe('GNU AGPL 3.0 license')
   })

   it('is a centred card with the logo and the name in the mint, the version and the tagline', () => {
      render({ section: 'about' })
      const card = container.querySelector<HTMLElement>('[data-about]')!
      expect(card.className).toContain('items-center')
      expect(card.className).toContain('text-center')
      expect(card.parentElement?.className).toContain('justify-center')
      const mint = 'var(--color-kind-documint)'
      expect(card.querySelector<HTMLElement>('svg')?.style.color).toBe(mint)
      expect(card.querySelector<HTMLElement>('[data-about-name]')?.style.color).toBe(mint)
      expect(card.querySelector('[data-about-name]')?.textContent).toBe('Documinter')
      expect(card.querySelector('[data-about-version]')?.textContent).toBe(`Version ${APP_VERSION}`)
      expect(card.textContent).toContain('Personal documentation builder')
   })

   it('holds no link to the Error log: the rail is the way there', () => {
      render({ section: 'about' })
      expect(container.querySelector('[data-about]')?.textContent).not.toContain('Error log')
   })

   it('speaks French', () => {
      render({ section: 'about', lang: 'fr' })
      expect(container.querySelector('[data-about]')?.textContent).toContain('Documinter et son logo sont des marques de Florian Douay.')
   })
})

describe('the Settings section', () => {
   it('draws the page under its joined tab, with no verbs in row 2', () => {
      render({ section: 'settings' })
      expect(container.querySelector('[data-main-menu-section]')?.textContent).toBe('Settings')
      expect(container.querySelector('[data-settings]')).not.toBeNull()
      expect(container.querySelector('[data-main-menu-actions]')).toBeNull()
   })

   it('hands Manage Binders to App, which opens Settings on Binders', () => {
      const onManageBinders = vi.fn()
      const controls = {
         activePath: 'C:/Binders/A', activeName: 'Client work', busy: false, error: null, missingPaths: [],
         known: [{ path: 'C:/Binders/A', name: 'Client work', lastOpenedAt: '2026-10-05T00:00:00Z' }],
         switchBinder: vi.fn(), openBinder: vi.fn(), createBinder: vi.fn(), deleteBinder: vi.fn(), renameBinder: vi.fn(), removeBinder: vi.fn(),
         locateBinder: vi.fn(), refreshBinders: vi.fn(), registerSwitchFlush: () => () => {}, pendingLaunchOpen: null, consumeLaunchOpen: vi.fn(),
      } as unknown as NativeBinderControls
      act(() => root.render(createElement(LangProvider, { lang: 'en', setLang: () => {}, children:
         createElement(RecoveryContext.Provider, { value: null, children:
            createElement(NativeBinderProvider, { value: controls, children:
               createElement(MainMenuRail, { section: 'home', onSelect: () => {}, tabCount: 1, switcherRequested: false, onSwitcherRequestHandled: () => {}, onManageBinders }) }) }) })))
      act(() => { container.querySelector<HTMLElement>('[data-rail-binder]')?.click() })
      const manage = [...document.querySelectorAll('button')].find(button => button.textContent === 'Manage Binders...')
      act(() => { manage?.click() })
      expect(onManageBinders).toHaveBeenCalledOnce()
   })
})
