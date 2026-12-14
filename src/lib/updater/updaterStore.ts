/*
 * The updater's live state, shared by the prompt, the Settings row and the startup check. A small external store
 * read through useSyncExternalStore: the dialog and the page sit in different trees, and the state must outlive
 * both. The plugin's Update handle is a backend resource, so it lives beside the state; a newer check releases
 * the one it replaces.
 */

// -- React Imports --
import { useSyncExternalStore } from 'react'

// -- Utils Imports --
import { readDismissedUpdate, writeDismissedUpdate } from '../appSettings'
import { createProgressFeed } from './downloadProgress'
import { IDLE, errorMessage, reduceUpdater, runCheck, shouldPrompt, type UpdateInfo, type UpdaterEvent, type UpdaterState } from './updaterMachine'
import { checkForUpdate, installUpdate, relaunchApp, releaseUpdate } from './updaterPlugin'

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

// #########
// # STATE #
// #########

const INITIAL: UpdaterSnapshot = { state: IDLE, promptOpen: false }

let snapshot: UpdaterSnapshot = INITIAL
let held: Update | null = null
const listeners = new Set<() => void>()

function publish(next: Partial<UpdaterSnapshot>): void {
   snapshot = { ...snapshot, ...next }
   for (const listener of listeners) listener()
}

function dispatch(event: UpdaterEvent): void {
   publish({ state: reduceUpdater(snapshot.state, event) })
}

/** Swaps in the handle from a fresh check, releasing the one it replaces. */
function hold(next: Update | null): void {
   if (held && held !== next) releaseUpdate(held)
   held = next
}

function subscribe(listener: () => void): () => void {
   listeners.add(listener)
   return () => { listeners.delete(listener) }
}

/** Puts the store back to its first state. For tests. */
export function resetUpdaterStore(): void {
   held = null
   snapshot = INITIAL
   for (const listener of listeners) listener()
}

// ###########
// # ACTIONS #
// ###########

/** Runs a check. A running check or download is left alone. A failure at startup stays silent; a manual one shows. */
export async function checkForUpdates(source: CheckSource): Promise<void> {
   const kind = snapshot.state.kind
   if (kind === 'checking' || kind === 'downloading' || kind === 'ready') return
   dispatch({ type: 'check' })
   const outcome = await runCheck(async (): Promise<UpdateInfo | null> => {
      const update = await checkForUpdate()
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
   if (source === 'manual' || shouldPrompt(outcome.update.version, readDismissedUpdate())) publish({ promptOpen: true })
}

/** Downloads, installs and relaunches onto the announced update. A failure keeps the update for a retry. */
export async function installAnnouncedUpdate(): Promise<void> {
   const update = held
   if (!update) return
   dispatch({ type: 'download' })
   try {
      await installUpdate(update, createProgressFeed(progress => dispatch({ type: 'progress', progress })))
      dispatch({ type: 'installed' })
      await relaunchApp()
   } catch (error) {
      dispatch({ type: 'installFailed', message: errorMessage(error) })
   }
}

/** Closes the prompt and remembers the version, so startup stays quiet about it until a newer one ships. */
export function dismissUpdatePrompt(): void {
   const { state } = snapshot
   if (state.kind === 'downloading' || state.kind === 'ready') return
   if (state.kind === 'available' || state.kind === 'error') {
      if (state.update) writeDismissedUpdate(state.update.version)
   }
   publish({ promptOpen: false })
}

// #########
// # HOOK  #
// #########

/** The store's current snapshot. */
export function useUpdater(): UpdaterSnapshot {
   return useSyncExternalStore(subscribe, () => snapshot)
}
