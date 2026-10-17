// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { RecoveryBar } from './RecoveryBar'
import { RecoveryStatusItem } from './RecoveryStatusItem'
import { RecoveryCopiesBody } from '../../organisms/RecoveryCopiesWindow/RecoveryCopiesBody'
import { LangProvider } from '../../contexts/LangContext'
import { RecoveryContext, type RecoveryControls } from '../../contexts/RecoveryContext'
import type { Lang } from '../../lib/i18n'
import type { CopyRow, RecoveryBarModel } from '../../lib/recovery/recoveryView'

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root

const TODAY_1436 = new Date(new Date().setHours(14, 36, 0, 0)).getTime()

function controls(overrides: Partial<RecoveryControls> = {}): RecoveryControls {
   return {
      copyCount: 0, bar: null, tabMarks: new Set(), copyTabTitles: new Map(), rows: { here: [], elsewhere: [] }, windowOpen: false,
      openWindow: vi.fn(), closeWindow: vi.fn(), restore: vi.fn(), showCopy: vi.fn(), takeCopy: vi.fn(), closeCopy: vi.fn(),
      askDiscard: vi.fn(), cancelDiscard: vi.fn(), discard: vi.fn(), discardAll: vi.fn(), later: vi.fn(), dismissRestored: vi.fn(),
      saveDraft: vi.fn(), open: vi.fn(), openBinder: vi.fn(),
      ...overrides,
   }
}

function render(child: ReactNode, value: RecoveryControls, lang: Lang = 'en'): void {
   act(() => root.render(createElement(LangProvider, {
      lang, setLang: () => {},
      children: createElement(RecoveryContext.Provider, { value, children: child }),
   })))
}

function bar(model: RecoveryBarModel, lang: Lang = 'en', overrides: Partial<RecoveryControls> = {}): RecoveryControls {
   const value = controls({ bar: model, ...overrides })
   render(createElement(RecoveryBar), value, lang)
   return value
}

function buttonLabels(): string[] {
   return [...container.querySelectorAll('button')].map(element => element.textContent || element.getAttribute('title') || '')
}

function click(label: string): void {
   const found = [...container.querySelectorAll('button')].find(element => (element.textContent || element.getAttribute('title')) === label)
   if (found === undefined) throw new Error(`no ${label} button`)
   act(() => { found.click() })
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
})

describe('RecoveryBar', () => {
   it('offers the copy written today with Restore first', () => {
      const value = bar({ kind: 'offer', name: 'facture', writtenAt: TODAY_1436, changeCount: 3, fileNewer: null })
      expect(container.textContent).toContain('Recovery copy, 14:36: 3 changes this file does not have.')
      expect(buttonLabels()).toEqual(['Restore the changes', 'Show the copy', 'Discard the copy', 'Decide later'])
      click('Restore the changes')
      expect(value.restore).toHaveBeenCalledWith('facture')
      click('Decide later')
      expect(value.later).toHaveBeenCalledWith('facture')
   })

   it('leads with Show the copy, and says so in yellow, when the file was saved after the copy', () => {
      const earlier = new Date(2026, 9, 3, 9, 12).getTime()
      bar({ kind: 'offer', name: 'facture', writtenAt: earlier, changeCount: 1, fileNewer: { savedAt: earlier } }, 'fr')
      expect(container.textContent).toContain('Copie de récupération, 3 oct. 09:12 : 1 modification absente de ce fichier.')
      expect(container.textContent).toContain('Le fichier a été enregistré de nouveau à 3 oct. 09:12, après cette copie.')
      expect(buttonLabels().slice(0, 2)).toEqual(['Afficher la copie', 'Restaurer les modifications'])
   })

   it('asks before a discard, in the bar', () => {
      const value = bar({ kind: 'confirm', name: 'facture', changeCount: 1, draft: false })
      expect(container.textContent).toContain('Discard this recovery copy? The change in it is lost.')
      click('Discard')
      expect(value.discard).toHaveBeenCalledWith('facture')
   })

   it('frames a never-saved draft and a copy whose file left the Binder', () => {
      const value = bar({ kind: 'draft', name: 'quote', writtenAt: TODAY_1436, gone: false })
      expect(container.textContent).toContain('Reopened from it. This document was never saved.')
      click('Save to the Binder...')
      expect(value.saveDraft).toHaveBeenCalled()
      bar({ kind: 'draft', name: 'delivery', writtenAt: TODAY_1436, gone: true }, 'fr')
      expect(container.textContent).toContain('Son fichier n\'est plus dans ce Classeur.')
   })

   it('frames the read-only tab showing a copy, and a restore that went in', () => {
      const value = bar({ kind: 'copy', name: 'facture', title: 'Facture 2026-0142', writtenAt: TODAY_1436 })
      expect(container.textContent).toContain('The recovery copy of "Facture 2026-0142", 14:36. Shown to compare; nothing here can be edited or saved.')
      expect(buttonLabels()).toEqual(['Use this version', 'Close'])
      click('Use this version')
      expect(value.takeCopy).toHaveBeenCalled()
      bar({ kind: 'restored', changeCount: 1 })
      expect(container.textContent).toBe('Restored 1 change from the recovery copy. Ctrl+Z goes back to the file\'s version.')
   })
})

describe('RecoveryStatusItem', () => {
   it('counts every copy kept and opens the window', () => {
      const value = controls({ copyCount: 1 })
      render(createElement(RecoveryStatusItem), value, 'fr')
      // The button is an icon and the count in a pill; the tooltip says the count and where it goes.
      expect(container.textContent).toBe('1')
      expect(container.querySelector('button')?.title).toBe('1 copie de récupération. Ouvrir les copies de récupération')
      act(() => { container.querySelector('button')?.click() })
      expect(value.openWindow).toHaveBeenCalled()
      render(createElement(RecoveryStatusItem), controls({ copyCount: 4 }))
      expect(container.textContent).toBe('4')
      expect(container.querySelector('button')?.title).toBe('4 recovery copies. Open the recovery copies')
      render(createElement(RecoveryStatusItem), controls())
      expect(container.textContent).toBe('')
   })
})

describe('RecoveryCopiesBody', () => {
   function row(overrides: Partial<CopyRow>): CopyRow {
      return { name: 'copy', title: 'Invoice', standing: { state: 'changes' }, writtenAt: TODAY_1436, changeCount: 3, lastSavedAt: null, binder: null, ...overrides }
   }

   it('lists this Binder, then the other Binders, and asks in the row before deleting', () => {
      const value = controls({
         rows: {
            here:      [row({ name: 'facture' }), row({ name: 'delivery', title: 'Delivery note', standing: { state: 'gone' } })],
            elsewhere: [row({ name: 'report', title: 'Annual report', standing: { state: 'elsewhere' }, binder: { path: 'D:/Archive', name: 'Cairn Archive' } })],
         },
      })
      render(createElement(RecoveryCopiesBody, { recovery: value }), value)
      expect(container.textContent).toContain('This Binder2 copies')
      expect(container.textContent).toContain('Other Binders1 copy')
      expect(container.textContent).toContain('File no longer in this Binder')
      expect(container.textContent).toContain('In Cairn Archive. Offered when you open that Binder.')
      click('Open that Binder')
      expect(value.openBinder).toHaveBeenCalledWith('D:/Archive')
      const bins = [...container.querySelectorAll('button[title="Discard the copy"]')] as HTMLButtonElement[]
      act(() => { bins[1].click() })
      expect(container.textContent).toContain('The document was never saved, so it is lost and its tab closes.')
      click('Discard')
      expect(value.discard).toHaveBeenCalledWith('delivery')
   })

   it('says none are left, keeping the privacy line', () => {
      const value = controls()
      render(createElement(RecoveryCopiesBody, { recovery: value }), value, 'fr')
      expect(container.textContent).toContain('Plus aucune copie de récupération.')
      expect(container.textContent).toContain('jusqu\'à ce que vous les restauriez ou les supprimiez.')
   })
})
