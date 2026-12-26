// @vitest-environment jsdom

import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const plugin = vi.hoisted(() => ({ checkForUpdate: vi.fn(), downloadUpdate: vi.fn(), installUpdate: vi.fn(), relaunchApp: vi.fn(), releaseUpdate: vi.fn() }))
vi.mock('../lib/updater/updaterPlugin', () => plugin)

import { UpdateDialog } from './UpdateDialog'
import { LangProvider } from '../contexts/LangContext'
import { registerBeforeInstall } from '../lib/updater/beforeInstall'
import { checkForUpdates, resetUpdaterStore } from '../lib/updater/updaterStore'

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let root: Root
let unregister: () => void

const shown = (): string => document.body.textContent ?? ''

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
   root = createRoot(document.body.appendChild(document.createElement('div')))
   await act(async () => root.render(createElement(LangProvider, { lang: 'en', children: createElement(UpdateDialog) } as never)))
   await act(() => checkForUpdates('manual'))
})

afterEach(() => {
   act(() => root.unmount())
   unregister()
   document.body.innerHTML = ''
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
})
