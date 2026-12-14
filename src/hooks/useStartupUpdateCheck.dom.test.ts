// @vitest-environment jsdom

import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ isTauri: vi.fn(() => true), checkForUpdates: vi.fn(async () => {}) }))
vi.mock('../lib/platform', () => ({ isTauri: mocks.isTauri }))
vi.mock('../lib/updater/updaterStore', () => ({ checkForUpdates: mocks.checkForUpdates }))

import { STARTUP_UPDATE_DELAY_MS, resetStartupUpdateCheck, useStartupUpdateCheck } from './useStartupUpdateCheck'

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

function Probe() {
   useStartupUpdateCheck()
   return null
}

function mount(): () => void {
   const container = document.createElement('div')
   const root = createRoot(container)
   act(() => root.render(createElement(Probe)))
   return () => act(() => root.unmount())
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   vi.useFakeTimers()
   vi.clearAllMocks()
   mocks.isTauri.mockReturnValue(true)
   resetStartupUpdateCheck()
})

afterEach(() => {
   vi.useRealTimers()
})

describe('the startup update check', () => {
   it('runs once, quietly, a few seconds after boot', () => {
      const unmount = mount()
      vi.advanceTimersByTime(STARTUP_UPDATE_DELAY_MS - 1)
      expect(mocks.checkForUpdates).not.toHaveBeenCalled()
      vi.advanceTimersByTime(1)
      expect(mocks.checkForUpdates).toHaveBeenCalledWith('startup')
      unmount()
      const again = mount()
      vi.advanceTimersByTime(STARTUP_UPDATE_DELAY_MS)
      expect(mocks.checkForUpdates).toHaveBeenCalledTimes(1)
      again()
   })

   it('does nothing outside the desktop shell', () => {
      mocks.isTauri.mockReturnValue(false)
      const unmount = mount()
      vi.advanceTimersByTime(STARTUP_UPDATE_DELAY_MS * 2)
      expect(mocks.checkForUpdates).not.toHaveBeenCalled()
      unmount()
   })
})
