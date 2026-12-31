/*
 * The updater's live state, shared by the prompt, the Settings row and the startup check. A small external store
 * read through useSyncExternalStore: the dialog and the page sit in different trees, and the state must outlive
 * both. The plugin's Update handle is a backend resource, so it lives beside the state; a newer check releases
 * the one it replaces.
 *
 * An automatic install (pre-releases only, Settings) downloads quietly at launch, then counts down before it restarts
 * the app. It gives way to the prompt when the writer has started to work, and for a version it already tried.
 */

// -- React Imports --
import { useSyncExternalStore } from 'react'

// -- Utils Imports --
import { readDismissedUpdate, writeDismissedUpdate } from '../appSettings'
import { holdInput } from '../heldInput'
import { readBeforeInstall } from './beforeInstall'
import { createProgressFeed } from './downloadProgress'
import { readAutomaticInstall, readPreReleaseMode, writeAutomaticInstall } from './preReleaseChoice'
import { isPreRelease } from './releaseVersion'
import { IDLE, errorMessage, reduceUpdater, runCheck, shouldPrompt, type UpdateInfo, type UpdaterEvent, type UpdaterState } from './updaterMachine'
import { checkForUpdate, downloadUpdate, installUpdate, relaunchApp, releaseUpdate } from './updaterPlugin'
import { isWorking } from './workSinceLaunch'

// -- Type Imports --
import type { Update } from '@tauri-apps/plugin-updater'

// #########
// # TYPES #
// #########

/** Where a check came from: the quiet one after boot, or the Settings button. */
export type CheckSource = 'startup' | 'manual'

export interface UpdaterSnapshot {
   state:      UpdaterState
   promptOpen: boolean
}

// #############
// # CONSTANTS #
// #############

/** How long an automatic install leaves to refuse it. */
export const COUNTDOWN_SECONDS = 10

// #########
// # STATE #
// #########

const INITIAL: UpdaterSnapshot = { state: IDLE, promptOpen: false }

let snapshot: UpdaterSnapshot = INITIAL
let held: Update | null = null
/** The handle whose installer is downloaded. */
let downloaded: Update | null = null
let countdown: ReturnType<typeof setInterval> | null = null
const listeners = new Set<() => void>()

function publish(next: Partial<UpdaterSnapshot>): void {
   snapshot = { ...snapshot, ...next }
   for (const listener of listeners) listener()
}

function dispatch(event: UpdaterEvent): void {
   publish({ state: reduceUpdater(snapshot.state, event) })
}

/** Swaps in the handle from a fresh check, releasing the one it replaces. A downloaded installer is kept while its
 *  version is still the one announced. */
function hold(next: Update | null): void {
   if (held === next) return
   if (next && held && downloaded === held && next.version === held.version) {
      releaseUpdate(next)
      return
   }
   if (held) releaseUpdate(held)
   held = next
   downloaded = null
}

function subscribe(listener: () => void): () => void {
   listeners.add(listener)
   return () => { listeners.delete(listener) }
}

/** Puts the store back to its first state. For tests. */
export function resetUpdaterStore(): void {
   stopCountdown()
   held = null
   downloaded = null
   snapshot = INITIAL
   for (const listener of listeners) listener()
}

// ###########
// # ACTIONS #
// ###########

function stopCountdown(): void {
   if (countdown !== null) clearInterval(countdown)
   countdown = null
}

/** Downloads the update held, unless it is there already. */
async function downloadHeld(update: Update, onProgress: (progress: number | null) => void): Promise<void> {
   if (downloaded === update) return
   await downloadUpdate(update, createProgressFeed(onProgress))
   downloaded = update
}

/** Downloads the announced pre-release without a word, then counts down to the restart. */
async function installAutomatically(update: Update): Promise<void> {
   dispatch({ type: 'download' })
   try {
      await downloadHeld(update, progress => dispatch({ type: 'progress', progress }))
   } catch {
      // Offline or cut short: the prompt offers it, and the next launch tries again.
      dispatch({ type: 'offer' })
      publish({ promptOpen: true })
      return
   }
   if (isWorking()) {
      dispatch({ type: 'offer' })
      publish({ promptOpen: true })
      return
   }
   // Kept before the countdown, not before the install: the installer ends the app too soon for a late write to last.
   writeAutomaticInstall(update.version)
   let seconds = COUNTDOWN_SECONDS
   dispatch({ type: 'count', seconds })
   publish({ promptOpen: true })
   countdown = setInterval(() => {
      seconds -= 1
      if (seconds > 0) dispatch({ type: 'count', seconds })
      else void installAnnouncedUpdate()
   }, 1000)
}

/** Runs a check. A running check or download is left alone. A failure at startup stays silent; a manual one shows. */
export async function checkForUpdates(source: CheckSource): Promise<void> {
   const kind = snapshot.state.kind
   if (kind === 'checking' || kind === 'downloading' || kind === 'ready' || kind === 'counting') return
   const mode = readPreReleaseMode()
   dispatch({ type: 'check' })
   const outcome = await runCheck(async (): Promise<UpdateInfo | null> => {
      const update = await checkForUpdate(mode !== 'off')
      hold(update)
      return update ? { version: update.version, notes: update.body ?? '' } : null
   })
   // Offline at launch is not worth a word.
   if (outcome.type === 'checkFailed' && source === 'startup') {
      publish({ state: IDLE })
      return
   }
   dispatch(outcome)
   if (outcome.type !== 'checked' || !outcome.update) return
   const { version } = outcome.update
   const isAutomatic = source === 'startup' && mode === 'auto' && isPreRelease(version)
   if (isAutomatic && held !== null && readAutomaticInstall() !== version) {
      await installAutomatically(held)
      return
   }
   if (source === 'manual' || shouldPrompt(version, readDismissedUpdate())) publish({ promptOpen: true })
}

/** Downloads the announced update, saves the work the app holds, then installs and relaunches. What cannot be saved
 *  holds the install, and a failure keeps the update: a retry installs what is already downloaded. */
export async function installAnnouncedUpdate(): Promise<void> {
   const update = held
   if (!update || snapshot.state.kind === 'downloading' || snapshot.state.kind === 'ready') return
   const isAutomatic = snapshot.state.kind === 'counting'
   stopCountdown()
   dispatch({ type: 'download' })
   try {
      await downloadHeld(update, progress => dispatch({ type: 'progress', progress }))
   } catch (error) {
      dispatch({ type: 'installFailed', message: errorMessage(error) })
      return
   }
   dispatch({ type: 'progress', progress: 1 })

   const work = readBeforeInstall()
   // The installer ends the app at a moment of its own: nothing is typed from here on.
   const releaseInput = holdInput()
   let isInstalled = false
   try {
      const reason = work === null ? null : await work.prepare()
      if (reason !== null) {
         if (isAutomatic) writeAutomaticInstall(null)
         dispatch({ type: 'held', message: reason })
         return
      }
      await installUpdate(update)
      isInstalled = true
      dispatch({ type: 'installed' })
      await relaunchApp()
   } catch (error) {
      dispatch({ type: 'installFailed', message: errorMessage(error) })
   } finally {
      // Reached when the app did not end. Once installed, the copies made for the restart stay.
      releaseInput()
      if (!isInstalled) work?.abandon()
   }
}

/** Closes the prompt and remembers the version, so startup stays quiet about it until a newer one ships. An update the
 *  writer asked for and could not have is offered again. */
export function dismissUpdatePrompt(): void {
   const { state } = snapshot
   if (state.kind === 'downloading' || state.kind === 'ready') return
   if (state.kind === 'counting') {
      // Refused for this launch only.
      stopCountdown()
      writeAutomaticInstall(null)
      dispatch({ type: 'offer' })
   } else if (state.kind === 'available' || state.kind === 'error') {
      if (state.update) writeDismissedUpdate(state.update.version)
   }
   publish({ promptOpen: false })
}

// #########
// # HOOK  #
// #########

/** The snapshot outside React. */
export function readUpdater(): UpdaterSnapshot {
   return snapshot
}

/** The store's current snapshot. */
export function useUpdater(): UpdaterSnapshot {
   return useSyncExternalStore(subscribe, () => snapshot)
}
