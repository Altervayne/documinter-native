/*
 * The echo's switch, kept in localStorage and turned from the perf trace panel as a debug control; a release has no
 * such control and is always `gated`. `gated`, the
 * default, draws an echo only where the gate says the swap stays invisible; `all` draws one for every typed edit, so
 * every kind of line can be measured; `off` draws none. The native side walks the runs the echo reads only while the
 * echo is on, so with it off nothing is asked for and nothing extra is sent.
 */

// -- Library Imports --
import { invoke } from '@tauri-apps/api/core'

// -- Utils Imports --
import { HAS_DEVELOPER_TOOLS } from '../../developerTools'

// #########
// # TYPES #
// #########

export type EchoMode = 'off' | 'all' | 'gated'

// #############
// # CONSTANTS #
// #############

const STORAGE_KEY = 'documinter-typst-echo'

const MODES: readonly EchoMode[] = ['off', 'all', 'gated']

// ##############
// # PUBLIC API #
// ##############

export function echoMode(): EchoMode {
   if (!HAS_DEVELOPER_TOOLS) return 'gated'
   try {
      const stored = window.localStorage.getItem(STORAGE_KEY)
      return MODES.find(mode => mode === stored) ?? 'gated'
   } catch {
      return 'gated'
   }
}

export function nextEchoMode(mode: EchoMode): EchoMode {
   return MODES[(MODES.indexOf(mode) + 1) % MODES.length]
}

/** Tells the native side whether to walk the runs. Best-effort: outside the desktop app there is no native side. */
export async function syncNativeEcho(mode: EchoMode): Promise<void> {
   try {
      await invoke('typst_echo_set', { enabled: mode !== 'off' })
   } catch {
      // No native side.
   }
}

/** Stores a mode and tells the native side; the caller reloads, so every page is walked again under it. */
export async function setEchoMode(mode: EchoMode): Promise<void> {
   try {
      if (mode === 'gated') window.localStorage.removeItem(STORAGE_KEY)
      else window.localStorage.setItem(STORAGE_KEY, mode)
   } catch {
      // Storage refused: the mode stays as it was.
   }
   await syncNativeEcho(mode)
}
