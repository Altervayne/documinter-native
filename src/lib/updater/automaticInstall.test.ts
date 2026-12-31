// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { Update } from '@tauri-apps/plugin-updater'

const plugin = vi.hoisted(() => ({ checkForUpdate: vi.fn(), downloadUpdate: vi.fn(), installUpdate: vi.fn(), relaunchApp: vi.fn(), releaseUpdate: vi.fn() }))
vi.mock('./updaterPlugin', () => plugin)

import { registerBeforeInstall } from './beforeInstall'
import { readAutomaticInstall, readPreReleaseMode, writePreReleaseMode } from './preReleaseChoice'
import { COUNTDOWN_SECONDS, checkForUpdates, dismissUpdatePrompt, installAnnouncedUpdate, readUpdater, resetUpdaterStore } from './updaterStore'
import { noteWork, resetWork, watchForTyping } from './workSinceLaunch'

const found = (version: string): Update => ({ version, body: 'Notes' }) as unknown as Update
const count = (seconds: number) => vi.advanceTimersByTimeAsync(seconds * 1000)

beforeEach(() => {
   vi.useFakeTimers()
   vi.resetAllMocks()
   localStorage.clear()
   document.body.innerHTML = ''
   resetWork()
   resetUpdaterStore()
   writePreReleaseMode('auto')
   plugin.checkForUpdate.mockResolvedValue(found('3.0.0-rc.3'))
})

afterEach(() => vi.useRealTimers())

describe('whether pre-releases are wanted', () => {
   it('follows the running version until something is chosen', () => {
      localStorage.clear()
      expect(readPreReleaseMode('3.0.0-rc.2')).toBe('tell')
      expect(readPreReleaseMode('3.0.0')).toBe('off')
      writePreReleaseMode('off')
      expect(readPreReleaseMode('3.0.0-rc.2')).toBe('off')
   })

   it.each([['off', false], ['tell', true], ['auto', true]] as const)('is what a check asks for: %s', async (mode, isWanted) => {
      writePreReleaseMode(mode)
      await checkForUpdates('manual')
      expect(plugin.checkForUpdate).toHaveBeenCalledWith(isWanted)
   })
})

describe('an automatic install', () => {
   it('downloads without a word, counts down, then installs', async () => {
      let finish!: () => void
      plugin.downloadUpdate.mockReturnValue(new Promise<void>(resolve => { finish = resolve }))
      const check = checkForUpdates('startup')
      await count(0)
      expect(readUpdater().state.kind).toBe('downloading')
      expect(readUpdater().promptOpen).toBe(false)

      finish()
      await check
      expect(readUpdater()).toMatchObject({ promptOpen: true, state: { kind: 'counting', seconds: COUNTDOWN_SECONDS } })
      await count(COUNTDOWN_SECONDS - 1)
      expect(readUpdater().state).toMatchObject({ kind: 'counting', seconds: 1 })
      expect(plugin.installUpdate).not.toHaveBeenCalled()
      await count(1)
      expect(plugin.installUpdate).toHaveBeenCalledTimes(1)
      expect(plugin.relaunchApp).toHaveBeenCalledTimes(1)
      expect(plugin.downloadUpdate).toHaveBeenCalledTimes(1)
      expect(readAutomaticInstall()).toBe('3.0.0-rc.3')
      await count(COUNTDOWN_SECONDS)
      expect(plugin.installUpdate).toHaveBeenCalledTimes(1)
   })

   it('is refused for this launch only', async () => {
      await checkForUpdates('startup')
      dismissUpdatePrompt()
      await count(COUNTDOWN_SECONDS * 2)
      expect(plugin.installUpdate).not.toHaveBeenCalled()
      expect(readUpdater()).toMatchObject({ promptOpen: false, state: { kind: 'available' } })

      resetUpdaterStore()
      await checkForUpdates('startup')
      expect(readUpdater().state.kind).toBe('counting')
   })

   it('starts at once on Restart now, and only once', async () => {
      await checkForUpdates('startup')
      await installAnnouncedUpdate()
      await count(COUNTDOWN_SECONDS * 2)
      expect(plugin.installUpdate).toHaveBeenCalledTimes(1)
   })

   it.each([
      ['a change to a document', () => noteWork()],
      ['typing', () => { const stop = watchForTyping(); document.body.dispatchEvent(new Event('beforeinput', { bubbles: true })); stop() }],
      ['an open dialog', () => { document.body.innerHTML = '<div role="dialog" aria-modal="true"></div>' }],
   ])('gives way to the prompt after %s', async (_name, work) => {
      work()
      await checkForUpdates('startup')
      expect(readUpdater()).toMatchObject({ promptOpen: true, state: { kind: 'available' } })
      await count(COUNTDOWN_SECONDS * 2)
      expect(plugin.installUpdate).not.toHaveBeenCalled()
   })

   it('is not tried again for a version that did not go through', async () => {
      plugin.installUpdate.mockRejectedValue(new Error('refused'))
      await checkForUpdates('startup')
      await count(COUNTDOWN_SECONDS)
      expect(readUpdater()).toMatchObject({ promptOpen: true, state: { kind: 'error', message: 'refused' } })

      resetUpdaterStore()
      await checkForUpdates('startup')
      expect(readUpdater()).toMatchObject({ promptOpen: true, state: { kind: 'available' } })

      resetUpdaterStore()
      plugin.checkForUpdate.mockResolvedValue(found('3.0.0-rc.4'))
      await checkForUpdates('startup')
      expect(readUpdater().state.kind).toBe('counting')
   })

   it('is tried again after work that could not be saved, or a download cut short', async () => {
      const unregister = registerBeforeInstall({ prepare: async () => 'Not saved: "Report".', abandon: () => {} })
      await checkForUpdates('startup')
      await count(COUNTDOWN_SECONDS)
      expect(readUpdater().state.kind).toBe('held')
      expect(readAutomaticInstall()).toBeNull()
      unregister()

      resetUpdaterStore()
      plugin.downloadUpdate.mockRejectedValueOnce(new Error('offline'))
      await checkForUpdates('startup')
      expect(readUpdater()).toMatchObject({ promptOpen: true, state: { kind: 'available' } })
      expect(readAutomaticInstall()).toBeNull()
   })

   it('is for pre-releases at launch only: a finished version and a manual check are offered', async () => {
      await checkForUpdates('manual')
      expect(readUpdater().state.kind).toBe('available')
      resetUpdaterStore()
      plugin.checkForUpdate.mockResolvedValue(found('3.0.0'))
      await checkForUpdates('startup')
      expect(readUpdater()).toMatchObject({ promptOpen: true, state: { kind: 'available' } })
      expect(plugin.downloadUpdate).not.toHaveBeenCalled()
   })
})
