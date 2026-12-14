// @vitest-environment jsdom

import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { Update } from '@tauri-apps/plugin-updater'

const plugin = vi.hoisted(() => ({
   checkForUpdate: vi.fn(),
   installUpdate:  vi.fn(),
   relaunchApp:    vi.fn(),
   releaseUpdate:  vi.fn(),
}))
vi.mock('./updaterPlugin', () => plugin)

import { checkForUpdates, dismissUpdatePrompt, installAnnouncedUpdate, resetUpdaterStore } from './updaterStore'
import * as store from './updaterStore'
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
   vi.clearAllMocks()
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
   })
})
