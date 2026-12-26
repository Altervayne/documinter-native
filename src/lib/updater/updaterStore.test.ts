// @vitest-environment jsdom

import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { Update } from '@tauri-apps/plugin-updater'

const plugin = vi.hoisted(() => ({
   checkForUpdate: vi.fn(),
   downloadUpdate: vi.fn(),
   installUpdate:  vi.fn(),
   relaunchApp:    vi.fn(),
   releaseUpdate:  vi.fn(),
}))
vi.mock('./updaterPlugin', () => plugin)

import { checkForUpdates, dismissUpdatePrompt, installAnnouncedUpdate, resetUpdaterStore } from './updaterStore'
import * as store from './updaterStore'
import { registerBeforeInstall } from './beforeInstall'
import { readDismissedUpdate } from '../appSettings'

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const found = (version: string): Update => ({ version, body: 'Notes', close: vi.fn() }) as unknown as Update

/** The store's state, read through the one subscription the hook uses. */
async function state() {
   let latest!: ReturnType<typeof store.useUpdater>
   const probe = () => { latest = store.useUpdater(); return null }
   const container = document.createElement('div')
   await act(async () => { createRoot(container).render(createElement(probe)) })
   return () => latest
}

beforeEach(() => {
   localStorage.clear()
   resetUpdaterStore()
   vi.resetAllMocks()
})

describe('the updater store', () => {
   it('announces an update and opens the prompt for a manual check', async () => {
      plugin.checkForUpdate.mockResolvedValue(found('2.1.0'))
      await checkForUpdates('manual')
      const read = await state()
      expect(read().state).toEqual({ kind: 'available', update: { version: '2.1.0', notes: 'Notes' } })
      expect(read().promptOpen).toBe(true)
   })

   it('reads a null check as up to date, with no prompt', async () => {
      plugin.checkForUpdate.mockResolvedValue(null)
      await checkForUpdates('manual')
      const read = await state()
      expect(read().state.kind).toBe('upToDate')
      expect(read().promptOpen).toBe(false)
   })

   it('shows a failed manual check as an error, never as up to date', async () => {
      plugin.checkForUpdate.mockRejectedValue(new Error('no route'))
      await checkForUpdates('manual')
      const read = await state()
      expect(read().state).toEqual({ kind: 'error', message: 'no route', update: null })
   })

   it('stays silent when the startup check fails', async () => {
      plugin.checkForUpdate.mockRejectedValue(new Error('offline'))
      await checkForUpdates('startup')
      const read = await state()
      expect(read().state.kind).toBe('idle')
      expect(read().promptOpen).toBe(false)
   })

   it('keeps the startup quiet for a dismissed version, and prompts for a newer one or a manual check', async () => {
      plugin.checkForUpdate.mockResolvedValue(found('2.1.0'))
      await checkForUpdates('startup')
      dismissUpdatePrompt()
      expect(readDismissedUpdate()).toBe('2.1.0')

      await checkForUpdates('startup')
      let read = await state()
      expect(read().promptOpen).toBe(false)

      plugin.checkForUpdate.mockResolvedValue(found('2.2.0'))
      await checkForUpdates('startup')
      read = await state()
      expect(read().promptOpen).toBe(true)

      dismissUpdatePrompt()
      plugin.checkForUpdate.mockResolvedValue(found('2.2.0'))
      await checkForUpdates('manual')
      read = await state()
      expect(read().promptOpen).toBe(true)
   })

   it('installs the announced update and relaunches, or keeps it for a retry when the install fails', async () => {
      plugin.checkForUpdate.mockResolvedValue(found('2.1.0'))
      await checkForUpdates('manual')
      plugin.installUpdate.mockRejectedValueOnce(new Error('disk full'))
      await installAnnouncedUpdate()
      const read = await state()
      expect(read().state).toEqual({ kind: 'error', message: 'disk full', update: { version: '2.1.0', notes: 'Notes' } })
      expect(plugin.relaunchApp).not.toHaveBeenCalled()

      plugin.installUpdate.mockResolvedValueOnce(undefined)
      await installAnnouncedUpdate()
      expect(plugin.relaunchApp).toHaveBeenCalledTimes(1)
      expect(plugin.downloadUpdate).toHaveBeenCalledTimes(1)
   })
})

describe('the work the app holds, when an update is installed', () => {
   const steps: string[] = []
   const work = { prepare: vi.fn(async (): Promise<string | null> => null), abandon: vi.fn() }
   let unregister: () => void

   beforeEach(async () => {
      steps.length = 0
      work.prepare.mockImplementation(async () => { steps.push('save'); return null })
      work.abandon.mockImplementation(() => { steps.push('abandon') })
      plugin.downloadUpdate.mockImplementation(async () => { steps.push('download') })
      plugin.installUpdate.mockImplementation(async () => { steps.push('install') })
      plugin.relaunchApp.mockImplementation(async () => { steps.push('relaunch') })
      plugin.checkForUpdate.mockImplementation(async () => found('2.1.0'))
      unregister = registerBeforeInstall(work)
      await checkForUpdates('manual')
   })
   afterEach(() => unregister())

   it('is saved between the download and the installer', async () => {
      await installAnnouncedUpdate()
      expect(steps).toEqual(['download', 'save', 'install', 'relaunch'])
   })

   it('holds the installer with the reason, each time, and is not downloaded twice', async () => {
      work.prepare.mockResolvedValue('Not saved: "Report".')
      const read = await state()
      for (let press = 0; press < 3; press += 1) {
         await act(() => installAnnouncedUpdate())
         expect(read().state).toEqual({ kind: 'held', message: 'Not saved: "Report".', update: { version: '2.1.0', notes: 'Notes' } })
      }
      expect(plugin.installUpdate).not.toHaveBeenCalled()
      dismissUpdatePrompt()
      expect(readDismissedUpdate()).toBeNull()
      await checkForUpdates('manual')
      work.prepare.mockResolvedValue(null)
      await installAnnouncedUpdate()
      expect(plugin.downloadUpdate).toHaveBeenCalledTimes(1)
      expect(plugin.installUpdate).toHaveBeenCalledTimes(1)
   })

   it('is given back when the installer does not start', async () => {
      plugin.installUpdate.mockRejectedValue(new Error('refused'))
      await installAnnouncedUpdate()
      expect(steps).toEqual(['download', 'save', 'abandon'])
      expect(document.body.inert).toBe(false)
   })

   it('takes no edit from the moment it is saved until the app ends', async () => {
      const typed = vi.fn()
      let held: { isInert: boolean; isTyped: boolean } | null = null
      document.body.addEventListener('keydown', typed)
      const press = (): boolean => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'x', bubbles: true, cancelable: true }))
      plugin.installUpdate.mockImplementation(async () => {
         held = { isInert: document.body.inert, isTyped: press() }
         throw new Error('refused')
      })
      await installAnnouncedUpdate()
      expect(held).toEqual({ isInert: true, isTyped: false })
      expect(typed).not.toHaveBeenCalled()
      expect(press()).toBe(true)
      expect(typed).toHaveBeenCalledTimes(1)
      document.body.removeEventListener('keydown', typed)
   })

   it('is not asked for without a Binder open', async () => {
      unregister()
      await installAnnouncedUpdate()
      expect(steps).toEqual(['download', 'install', 'relaunch'])
   })

   it('runs once when Update now is pressed twice', async () => {
      await Promise.all([installAnnouncedUpdate(), installAnnouncedUpdate()])
      expect(steps).toEqual(['download', 'save', 'install', 'relaunch'])
   })
})
