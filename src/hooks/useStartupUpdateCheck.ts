/*
 * The quiet update check after launch. It waits past boot so the request never competes with the Binder load, runs
 * only inside the desktop shell, and runs once per launch: a Binder switch remounts the app and must not ask
 * again. Nothing shows unless an update exists.
 */

// -- React Imports --
import { useEffect } from 'react'

// -- Utils Imports --
import { isTauri } from '../lib/platform'
import { checkForUpdates } from '../lib/updater/updaterStore'
import { watchForTyping } from '../lib/updater/workSinceLaunch'

/** How long after boot the check waits. */
export const STARTUP_UPDATE_DELAY_MS = 5000

let scheduled = false

/** Forgets the launch's check, so a test can schedule it again. */
export function resetStartupUpdateCheck(): void {
   scheduled = false
}

export function useStartupUpdateCheck(): void {
   useEffect(watchForTyping, [])

   useEffect(() => {
      if (scheduled || !isTauri()) return
      const timer = window.setTimeout(() => {
         scheduled = true
         void checkForUpdates('startup')
      }, STARTUP_UPDATE_DELAY_MS)
      return () => window.clearTimeout(timer)
   }, [])
}
