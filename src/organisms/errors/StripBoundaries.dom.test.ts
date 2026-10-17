// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { HeaderBoundary } from './HeaderBoundary'
import { TabStripBoundary } from './TabStripBoundary'
import { EditingAreaBoundary } from './EditingAreaBoundary'
import { DialogBoundary } from './DialogBoundary'
import { BinderBoundary } from './BinderBoundary'
import { MainMenuBoundary } from './MainMenuBoundary'
import { TemplatesBoundary } from './TemplatesBoundary'
import { LangProvider } from '../../contexts/LangContext'
import { clearErrorLog, getErrorSnapshot, rootErrorCaptureOptions } from '../../lib/errors'
import { errorArea } from '../../lib/errors/errorLogView'
import type { Lang } from '../../lib/i18n'

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root
let consoleError: ReturnType<typeof vi.spyOn>
const fuse = { lit: true }

function Surface() {
   if (fuse.lit) throw new TypeError('Cannot read properties of undefined (reading \'label\')')
   return createElement('p', null, 'surface body')
}

function render(boundary: ReactNode, lang: Lang = 'en'): void {
   act(() => root.render(createElement(LangProvider, { lang, setLang: () => {}, children: boundary })))
}

function text(): string {
   return document.body.textContent ?? ''
}

function buttons(): string[] {
   return [...document.body.querySelectorAll('button')].map(element => element.textContent ?? '')
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
   clearErrorLog()
   fuse.lit = true
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container, rootErrorCaptureOptions())
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   consoleError.mockRestore()
})

describe('the menu bar fallback', () => {
   it('is one bar that names the menu bar, says Ctrl+S still saves, and keeps the save status', () => {
      render(createElement(HeaderBoundary, { saveStatus: 'dirty', neverSaved: false, children: createElement(Surface) }))
      expect(text()).toContain('The menu bar stopped working')
      expect(text()).toContain('Ctrl+S still saves.')
      expect(text()).toContain('Unsaved changes')
      expect(text()).not.toContain('This panel stopped working')
      expect(buttons()).toEqual(['Reload the menu bar', 'Copy details', 'Error log'])
      expect(getErrorSnapshot().session[0]).toMatchObject({ operation: 'render.header', shown: 'The menu bar stopped working' })
      // The wordmark and the window controls are the band's, outside the boundary: the fallback fills only row one.
      expect(document.body.querySelector('[role="alert"]')?.className).toContain('h-full')

      fuse.lit = false
      act(() => { [...document.body.querySelectorAll('button')][0].click() })
      expect(text()).toContain('surface body')
   })

   it('speaks French with its accents', () => {
      render(createElement(HeaderBoundary, { saveStatus: 'clean', neverSaved: true, children: createElement(Surface) }), 'fr')
      expect(text()).toContain('La barre de menus a cessé de fonctionner')
      expect(text()).toContain('Ctrl+S enregistre toujours.')
      expect(text()).toContain('Jamais enregistré')
   })
})

describe('the tab strip fallback', () => {
   it('is one line filling row two of the band, not the panel card', () => {
      render(createElement(TabStripBoundary, { children: createElement(Surface) }))
      expect(text()).toContain('The tabs stopped working')
      expect(text()).toContain('Your documents are still open.')
      expect(buttons()[0]).toBe('Reload the tabs')
      const alert = document.body.querySelector('[role="alert"]')
      expect(alert?.className).toContain('h-full')
      expect(alert?.hasAttribute('data-tauri-drag-region')).toBe(true)
   })
})

describe('the editing area fallback', () => {
   it('says the documents and their changes are kept, with Reload the editing area', () => {
      render(createElement(EditingAreaBoundary, { children: createElement(Surface) }))
      expect(text()).toContain('The editing area stopped working')
      expect(text()).toContain('Your open documents and their changes are kept. The menus and Save still work.')
      expect(buttons()).toEqual(['Reload the editing area', 'Copy details', 'Error log'])
   })
})

describe('the Main menu page card', () => {
   it('says the documents stay open, offers Reload the page and files the failure under the Main menu', () => {
      render(createElement(MainMenuBoundary, { resetKey: 'home', children: createElement(Surface) }))
      expect(text()).toContain('This page of the Main menu stopped working')
      expect(text()).toContain('Your open documents stay open')
      expect(buttons()).toEqual(['Reload the page', 'Copy details', 'Error log'])
      expect(getErrorSnapshot().session[0]).toMatchObject({ operation: 'render.main-menu', context: { surface: 'main-menu' } })
      fuse.lit = false
      act(() => { [...document.body.querySelectorAll('button')][0].click() })
      expect(text()).toContain('surface body')
   })

   it('starts afresh when another section shows, and speaks French', () => {
      render(createElement(MainMenuBoundary, { resetKey: 'about', children: createElement(Surface) }), 'fr')
      expect(text()).toContain('Cette page du menu principal a cessé de fonctionner')
      fuse.lit = false
      render(createElement(MainMenuBoundary, { resetKey: 'home', children: createElement(Surface) }), 'fr')
      expect(text()).toContain('surface body')
   })
})

describe('the Templates page card', () => {
   it('says the templates are not affected, reloads the page and files the failure under the Binder', () => {
      render(createElement(TemplatesBoundary, { children: createElement(Surface) }))
      expect(text()).toContain('The Templates page stopped working')
      expect(text()).toContain('Your templates are files in your working folder and are not affected, and your open documents stay open.')
      expect(buttons()).toEqual(['Reload the Templates', 'Copy details', 'Error log'])
      const entry = getErrorSnapshot().session[0]
      expect(entry).toMatchObject({ operation: 'render.templates', context: { surface: 'binder' } })
      expect(errorArea(entry)).toBe('binder')
      fuse.lit = false
      act(() => { [...document.body.querySelectorAll('button')][0].click() })
      expect(text()).toContain('surface body')
   })

   it('speaks French', () => {
      render(createElement(TemplatesBoundary, { children: createElement(Surface) }), 'fr')
      expect(text()).toContain('La page Modèles a cessé de fonctionner')
      expect(buttons()[0]).toBe('Recharger les Modèles')
   })
})

describe('the dialog and Binder cards', () => {
   it('say what was not changed', () => {
      const onClose = vi.fn()
      render(createElement(DialogBoundary, { onClose, children: createElement(Surface) }))
      expect(text()).toContain('Nothing was changed. Close it, then open it again to try once more.')
      expect(buttons()).toEqual(['Close', 'Copy details'])
   })

   it('say the working folder is not affected', () => {
      render(createElement(BinderBoundary, { children: createElement(Surface) }), 'fr')
      expect(text()).toContain('Les fichiers de votre dossier de travail ne sont pas touchés, et vos documents ouverts le restent.')
   })
})
