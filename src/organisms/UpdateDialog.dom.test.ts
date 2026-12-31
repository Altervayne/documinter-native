// @vitest-environment jsdom

import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const plugin = vi.hoisted(() => ({ checkForUpdate: vi.fn(), downloadUpdate: vi.fn(), installUpdate: vi.fn(), relaunchApp: vi.fn(), releaseUpdate: vi.fn() }))
vi.mock('../lib/updater/updaterPlugin', () => plugin)

import { UpdateDialog } from './UpdateDialog'
import { LangProvider } from '../contexts/LangContext'
import { ToastProvider, useToast } from '../contexts/ToastContext'
import { APP_VERSION } from '../lib/appVersion'
import { registerBeforeInstall } from '../lib/updater/beforeInstall'
import { readAutomaticInstall, writeAutomaticInstall, writePreReleaseMode } from '../lib/updater/preReleaseChoice'
import { checkForUpdates, resetUpdaterStore } from '../lib/updater/updaterStore'

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let root: Root
let unregister: () => void

const shown = (): string => document.body.textContent ?? ''

function ToastProbe() {
   const { toasts } = useToast()
   return createElement('output', null, toasts.map(toast => `${toast.message} [${toast.action?.label}]`).join())
}

const dialog = (): HTMLElement | null => document.querySelector('[role="dialog"]')

async function open(): Promise<void> {
   root = createRoot(document.body.appendChild(document.createElement('div')))
   const inside = createElement(ToastProvider, null, createElement(UpdateDialog), createElement(ToastProbe))
   await act(async () => root.render(createElement(LangProvider, { lang: 'en', children: inside } as never)))
}

async function press(name: string): Promise<void> {
   const button = [...document.querySelectorAll('button')].find(candidate => candidate.textContent === name)
   await act(async () => { button!.click() })
}

beforeEach(async () => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   localStorage.setItem('documinter-lang', 'en')
   resetUpdaterStore()
   vi.clearAllMocks()
   plugin.checkForUpdate.mockResolvedValue({ version: '2.1.0', body: 'Notes' })
   unregister = registerBeforeInstall({ prepare: async () => 'Not saved: "Report".', abandon: () => {} })
   await open()
   await act(() => checkForUpdates('manual'))
})

afterEach(() => {
   act(() => root.unmount())
   unregister()
   document.body.innerHTML = ''
   localStorage.clear()
})

describe('the update prompt', () => {
   it('says that the work is saved first, and shows what holds the update with a way to try again', async () => {
      expect(shown()).toContain('Your work is saved first and never-saved tabs are kept')
      await press('Update now')
      expect(shown()).toContain('Not saved: "Report".')
      expect(shown()).not.toContain('The update failed')
      await press('Try again')
      expect(plugin.downloadUpdate).toHaveBeenCalledTimes(1)
      expect(plugin.installUpdate).not.toHaveBeenCalled()
      await press('Later')
      expect(shown()).toBe('')
   })

   it('says that a pre-release is one, and not that a finished version is', async () => {
      expect(dialog()!.getAttribute('aria-label')).toBe('Update available')
      expect(shown()).not.toContain('unfinished version')
      plugin.checkForUpdate.mockResolvedValue({ version: '3.0.0-rc.3', body: 'Notes' })
      await act(() => checkForUpdates('manual'))
      expect(dialog()!.getAttribute('aria-label')).toBe('Pre-release available')
      expect(shown()).toContain('This is an unfinished version')
      expect(shown()).toContain('Notes')
   })

   it('counts down before an automatic install, with a way to refuse', async () => {
      await press('Later')
      writePreReleaseMode('auto')
      plugin.checkForUpdate.mockResolvedValue({ version: '3.0.0-rc.3', body: 'Notes' })
      await act(() => checkForUpdates('startup'))
      expect(dialog()!.getAttribute('aria-label')).toBe('Installing a pre-release')
      expect(shown()).toContain('Documinter restarts in 10 seconds')
      await press('Not now')
      expect(dialog()).toBeNull()
   })

   it('says once that an automatic install went through', async () => {
      act(() => root.unmount())
      writeAutomaticInstall(APP_VERSION)
      await open()
      expect(shown()).toContain(`Documinter was updated to ${APP_VERSION}. [What's new]`)
      expect(readAutomaticInstall()).toBeNull()

      act(() => root.unmount())
      writeAutomaticInstall('9.9.9')
      await open()
      expect(shown()).not.toContain('was updated')
      expect(readAutomaticInstall()).toBe('9.9.9')
   })
})
